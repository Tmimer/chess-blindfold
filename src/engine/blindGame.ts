// Pillar 3 game loop, pure. Play Elo-limited Stockfish with the board progressively
// hidden; pause at fixed moves to rebuild the position from memory.
// The page owns the engine; this module owns the rules and the record.

import { Chess } from 'chess.js';
import type { Orientation } from '../db/schema';
import { parseMoveInput, playUci } from './chess';

/** Visibility stage of a game. 'normal' is the warm-up stage before blindfold. */
export type GameVisibility = 'normal' | 'disks' | 'pawns' | 'empty';

/** Full-move numbers at which the game pauses for a reconstruction. */
export const CHECKPOINT_MOVES = [12, 22, 32] as const;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type Termination = 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty_moves' | 'resign';
export type GameResult = '1-0' | '0-1' | '1/2-1/2';

export interface GameMove {
  uci: string;
  san: string;
  by: 'user' | 'engine';
}

export interface BlindGame {
  id: string;
  startedAt: number;
  userColor: Orientation;
  engineElo: number;
  visibility: GameVisibility;
  startFen: string;
  moves: GameMove[];
  /** Checkpoint move numbers already reconstructed (or skipped). */
  checkpointsDone: number[];
  status: 'playing' | 'over';
  result?: GameResult;
  termination?: Termination;
}

export function newBlindGame(opts: {
  id: string;
  userColor: Orientation;
  engineElo: number;
  visibility: GameVisibility;
  startFen?: string;
  now?: number;
}): BlindGame {
  return {
    id: opts.id,
    startedAt: opts.now ?? Date.now(),
    userColor: opts.userColor,
    engineElo: opts.engineElo,
    visibility: opts.visibility,
    startFen: opts.startFen ?? START_FEN,
    moves: [],
    checkpointsDone: [],
    status: 'playing',
  };
}

function replay(g: BlindGame): Chess {
  const c = new Chess(g.startFen);
  for (const m of g.moves) c.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] });
  return c;
}

export function currentFen(g: BlindGame): string {
  return replay(g).fen();
}

export function sideToMoveOf(g: BlindGame): Orientation {
  return replay(g).turn() === 'w' ? 'white' : 'black';
}

/**
 * The checkpoint due now, or null. Checkpoint N is due once both sides have played N
 * moves from the start position (2N plies when White starts) and it is not done yet.
 * Only one is due at a time (the earliest).
 */
export function dueCheckpoint(g: BlindGame): number | null {
  if (g.status !== 'playing') return null;
  const whiteStarts = g.startFen.split(' ')[1] !== 'b';
  for (const n of CHECKPOINT_MOVES) {
    if (g.checkpointsDone.includes(n)) continue;
    const plies = whiteStarts ? 2 * n : 2 * n - 1;
    if (g.moves.length >= plies) return n;
  }
  return null;
}

export function isUserTurn(g: BlindGame): boolean {
  return g.status === 'playing' && sideToMoveOf(g) === g.userColor && dueCheckpoint(g) === null;
}

export function isEngineTurn(g: BlindGame): boolean {
  return g.status === 'playing' && sideToMoveOf(g) !== g.userColor && dueCheckpoint(g) === null;
}

function withResult(g: BlindGame): BlindGame {
  const c = replay(g);
  let termination: Termination | undefined;
  if (c.isCheckmate()) termination = 'checkmate';
  else if (c.isStalemate()) termination = 'stalemate';
  else if (c.isThreefoldRepetition()) termination = 'repetition';
  else if (c.isInsufficientMaterial()) termination = 'insufficient';
  else if (c.isDraw()) termination = 'fifty_moves';
  if (!termination) return g;
  const result: GameResult =
    termination === 'checkmate' ? (c.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2';
  return { ...g, status: 'over', result, termination };
}

export type MoveError = 'game_over' | 'checkpoint_pending' | 'not_your_turn' | 'illegal';

export function applyUserMove(g: BlindGame, input: string): { game: BlindGame; error?: MoveError } {
  if (g.status !== 'playing') return { game: g, error: 'game_over' };
  if (dueCheckpoint(g) !== null) return { game: g, error: 'checkpoint_pending' };
  if (sideToMoveOf(g) !== g.userColor) return { game: g, error: 'not_your_turn' };
  const parsed = parseMoveInput(currentFen(g), input);
  if (!parsed) return { game: g, error: 'illegal' };
  return { game: withResult({ ...g, moves: [...g.moves, { uci: parsed.uci, san: parsed.san, by: 'user' }] }) };
}

/** Apply the engine's move. Throws on an illegal move or when it is not the engine's turn. */
export function applyEngineMove(g: BlindGame, uci: string): BlindGame {
  if (!isEngineTurn(g)) throw new Error('Not the engine’s turn');
  const { san } = playUci(currentFen(g), uci);
  return withResult({ ...g, moves: [...g.moves, { uci, san, by: 'engine' }] });
}

export function markCheckpointDone(g: BlindGame, move: number): BlindGame {
  return g.checkpointsDone.includes(move) ? g : { ...g, checkpointsDone: [...g.checkpointsDone, move] };
}

export function resign(g: BlindGame): BlindGame {
  if (g.status !== 'playing') return g;
  return { ...g, status: 'over', termination: 'resign', result: g.userColor === 'white' ? '0-1' : '1-0' };
}

/** "1. e4 e5 2. Nf3 Nc6 ..." from the game's start position. */
export function moveText(g: BlindGame): string {
  const blackStarts = g.startFen.split(' ')[1] === 'b';
  let num = Number(g.startFen.split(' ')[5] ?? '1') || 1;
  const out: string[] = [];
  g.moves.forEach((m, i) => {
    const white = blackStarts ? i % 2 === 1 : i % 2 === 0;
    if (white) out.push(`${num}. ${m.san}`);
    else {
      out.push(i === 0 ? `${num}... ${m.san}` : m.san);
      num++;
    }
  });
  return out.join(' ');
}

export function toPgn(g: BlindGame, date = new Date(g.startedAt)): string {
  const d = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  const user = 'You';
  const engine = `Stockfish (${g.engineElo})`;
  const headers = [
    ['Event', `Blindfold training (${g.visibility})`],
    ['Date', d],
    ['White', g.userColor === 'white' ? user : engine],
    ['Black', g.userColor === 'black' ? user : engine],
    ['Result', g.result ?? '*'],
  ];
  if (g.startFen !== START_FEN) headers.push(['SetUp', '1'], ['FEN', g.startFen]);
  return `${headers.map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${moveText(g)} ${g.result ?? '*'}\n`;
}
