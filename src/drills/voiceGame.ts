// R33: voice-only blindfold game (commute). Pure: spoken checkpoint checks and the lines said.

import type { ReconstructionRecord, VoiceCheck } from '../db/schema';
import { currentFen, type BlindGame } from '../engine/blindGame';
import type { PieceCode } from '../engine/chess';
import { pickSquareCheck, type SquareCheck } from '../engine/ghostPly';
import type { Rng } from '../engine/rng';
import { checkFeedbackLine } from './listenStretch';

/** Squares asked at each checkpoint (12, 22, 32). */
export const VOICE_CHECKS_PER_CHECKPOINT = 3;
/** The checks come from the squares the last this-many plies touched (or near the last move). */
const RECENT_PLIES = 8;

/** Distinct square checks on the current position, on squares recent moves touched. */
export function pickVoiceChecks(game: BlindGame, rng: Rng, n = VOICE_CHECKS_PER_CHECKPOINT): SquareCheck[] {
  const fen = currentFen(game);
  const narration = game.moves.slice(-RECENT_PLIES).map((m) => ({ uci: m.uci, san: m.san, color: 'white' as const, label: '' }));
  const checks: SquareCheck[] = [];
  if (narration.length === 0) return checks;
  for (let i = 0; i < 40 && checks.length < n; i++) {
    const c = pickSquareCheck(narration, fen, rng);
    if (!checks.some((x) => x.square === c.square)) checks.push(c);
  }
  return checks;
}

/**
 * The checkpoint as a reconstruction record: `skipped: true` (no board was rebuilt, so board
 * stats ignore it), with the spoken checks in `voice`.
 */
export function voiceCheckpointRecord(
  move: number,
  fen: string,
  checks: readonly SquareCheck[],
  answers: readonly (PieceCode | 'empty' | null)[],
  latencyMs: number,
): ReconstructionRecord {
  const voice: VoiceCheck[] = checks.map((c, i) => ({ square: c.square, expected: c.answer, answer: answers[i] ?? null }));
  return {
    move,
    fen,
    placed: {},
    accuracy: 0,
    correct: 0,
    displaced: 0,
    wrong: 0,
    missing: 0,
    phantom: 0,
    latencyMs,
    skipped: true,
    voice,
  };
}

export function voiceChecksRight(voice: readonly VoiceCheck[]): number {
  return voice.filter((v) => v.answer === v.expected).length;
}

export function voiceCheckpointIntro(move: number, n: number): string {
  return `Checkpoint, move ${move}. ${n === 1 ? 'One square.' : `${n} squares.`}`;
}

export function voiceCheckQuestion(c: SquareCheck): string {
  return `What is on ${c.square}?`;
}

export { checkFeedbackLine as voiceCheckFeedback };

export function voiceCheckpointDone(voice: readonly VoiceCheck[]): string {
  return `${voiceChecksRight(voice)} of ${voice.length} right. Back to the game.`;
}

/** White: said at the start. Black: said with Stockfish's first move ("You play Black. Stockfish plays e4."). */
export function voiceGameStartLine(userColor: 'white' | 'black', engineFirstMove?: string): string {
  return userColor === 'white' ? 'You play White. Your move.' : `You play Black. Stockfish plays ${engineFirstMove ?? '…'}.`;
}

export const VOICE_NOT_A_MOVE = 'Not a legal move. Say it again, or say repeat.';
/** After "no" to "did you mean …?". */
export const VOICE_CANCELLED = 'Okay. Say your move.';

/** What is said when the game ends, from the user's side. */
export function gameOverLine(g: Pick<BlindGame, 'userColor' | 'result' | 'termination'>): string {
  const won = (g.result === '1-0' && g.userColor === 'white') || (g.result === '0-1' && g.userColor === 'black');
  const outcome = g.result === '1/2-1/2' ? 'Draw.' : won ? 'You win.' : 'Stockfish wins.';
  switch (g.termination) {
    case 'checkmate':
      return `Checkmate. ${outcome}`;
    case 'resign':
      return 'You resigned. Stockfish wins.';
    case 'stalemate':
      return 'Stalemate. Draw.';
    case 'repetition':
      return 'Draw by repetition.';
    case 'insufficient':
      return 'Draw: not enough material to mate.';
    case 'fifty_moves':
      return 'Draw by the fifty-move rule.';
    default:
      return `Game over. ${outcome}`;
  }
}
