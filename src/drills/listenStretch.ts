// Listening stretch (M5 commute, R30): the opening of a classic game read aloud from move 1,
// no board, then two "what is on e5?" checks answered by voice. Pure.

import { playLine, pieceAt, type PieceCode } from '../engine/chess';
import { pickSquareCheck, type SquareCheck } from '../engine/ghostPly';
import type { ParsedGame, ReplayMove } from '../engine/repertoire';
import { pickOne, type Rng } from '../engine/rng';
import { spokenSan } from '../engine/speech';

export interface ListenStretch {
  /** "Kasparov – Topalov" */
  title: string;
  moves: ReplayMove[];
  /** One spoken line per ply: "1. e4" -> "One. e4", Black's plies just the move. */
  spoken: string[];
  /** Position after the read plies. */
  fen: string;
  checks: SquareCheck[];
}

const NUM = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** Games that are standard-start and long enough for `plies`. */
export function stretchCandidates(games: readonly ParsedGame[], plies: number, startFen: string): ParsedGame[] {
  return games.filter((g) => g.startFen === startFen && g.moves.length > plies);
}

/**
 * The first `plies` plies of `game`, spoken, plus `checkCount` distinct square checks on squares
 * the moves touched (or near the last one), as in Ghost-Ply.
 */
export function buildListenStretch(game: ParsedGame, plies: number, rng: Rng, checkCount = 2): ListenStretch {
  const moves = game.moves.slice(0, plies);
  const played = playLine(game.startFen, moves.map((m) => m.uci));
  const fen = played.length ? played[played.length - 1]!.fenAfter : game.startFen;
  const spoken = moves.map((m, i) => (i % 2 === 0 ? `${NUM[i / 2] ?? String(i / 2 + 1)}. ${spokenSan(m.san)}` : spokenSan(m.san)));
  const narration = moves.map((m) => ({ uci: m.uci, san: m.san, color: 'white' as const, label: '' }));
  const checks: SquareCheck[] = [];
  for (let i = 0; i < 20 && checks.length < checkCount; i++) {
    const c = pickSquareCheck(narration, fen, rng);
    if (!checks.some((x) => x.square === c.square)) checks.push(c);
  }
  return {
    title: `${game.headers.White ?? '?'} – ${game.headers.Black ?? '?'}`,
    moves,
    spoken,
    fen,
    checks,
  };
}

export function pickStretch(games: readonly ParsedGame[], plies: number, startFen: string, rng: Rng): ListenStretch | null {
  const pool = stretchCandidates(games, plies, startFen);
  return pool.length ? buildListenStretch(pickOne(rng, pool), plies, rng) : null;
}

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

/** "a white knight" / "nothing". */
export function spokenPiece(p: PieceCode | 'empty'): string {
  return p === 'empty' ? 'nothing' : `a ${p[0] === 'w' ? 'white' : 'black'} ${NAMES[p[1]!]}`;
}

/** What is said after a check answer. */
export function checkFeedbackLine(check: SquareCheck, answer: PieceCode | 'empty' | null): string {
  if (answer === check.answer) return 'Right.';
  return `No, ${check.square} has ${spokenPiece(check.answer)}.`;
}

/** Re-derive the answer from the FEN (used by tests and as a guard). */
export function answerAt(fen: string, square: SquareCheck['square']): PieceCode | 'empty' {
  return pieceAt(fen, square) ?? 'empty';
}
