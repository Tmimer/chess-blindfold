// Pillar 4 - repertoire / master-game audio replay, pure parts.

import { Chess } from 'chess.js';
import type { Square } from '../db/schema';
import { START_FEN } from './blindGame';
import { gradeReconstruction, placementFromFen, placementToFen, type Placement, type ReconstructionGrade } from './reconstruct';

export interface ReplayMove {
  uci: string;
  san: string;
}

export interface ParsedGame {
  /** PGN tag pairs, e.g. { White: 'Kasparov', Black: 'Topalov', Result: '1-0' }. */
  headers: Record<string, string>;
  /** The FEN tag when present, else the standard start position. */
  startFen: string;
  /** Main line only. */
  moves: ReplayMove[];
}

const TAG_RE = /^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]$/;
const RESULT_RE = /^(1-0|0-1|1\/2-1\/2|\*)$/;

/** Remove {comments}, ;line comments, $NAGs and (nested) variations from PGN movetext. */
export function stripMovetext(text: string): string {
  let s = text.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ').replace(/\$\d+/g, ' ');
  // Peel innermost variations until none are left; an unbalanced "(" drops the rest.
  for (let prev = ''; prev !== s; ) {
    prev = s;
    s = s.replace(/\([^()]*\)/g, ' ');
  }
  return s.replace(/[()]/g, ' ');
}

function playMovetext(startFen: string, movetext: string): ReplayMove[] | null {
  let chess: Chess;
  try {
    chess = new Chess(startFen);
  } catch {
    return null;
  }
  const tokens = stripMovetext(movetext)
    .replace(/(^|\s)\d+\s*\.+/g, ' ')
    .replace(/\.{2,}|\u2026/g, ' ') // "1. ... e5"
    .replace(/\be\.\s?p\./g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const moves: ReplayMove[] = [];
  for (const raw of tokens) {
    if (RESULT_RE.test(raw)) break;
    const san = raw.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
    if (!san) continue;
    try {
      const m = chess.move(san);
      moves.push({ uci: `${m.from}${m.to}${m.promotion ?? ''}`, san: m.san });
    } catch {
      return null;
    }
  }
  return moves;
}

/**
 * Parse a PGN file that may hold several games.
 * - A new game starts at a tag line that follows movetext.
 * - Comments, NAGs and (nested) variations are stripped; only the main line is kept.
 * - A game that fails to parse, or has no moves, is skipped (never throws).
 */
export function parsePgnGames(text: string): ParsedGame[] {
  const raw: { tags: string[]; moves: string[] }[] = [];
  let cur: { tags: string[]; moves: string[] } | null = null;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('[') && TAG_RE.test(t)) {
      if (!cur || cur.moves.length > 0) raw.push((cur = { tags: [], moves: [] }));
      cur.tags.push(t);
    } else {
      if (!cur) raw.push((cur = { tags: [], moves: [] }));
      cur.moves.push(line);
    }
  }

  const games: ParsedGame[] = [];
  for (const g of raw) {
    const headers: Record<string, string> = {};
    for (const t of g.tags) {
      const m = TAG_RE.exec(t);
      if (m) headers[m[1]!] = m[2]!.replace(/\\(.)/g, '$1');
    }
    const startFen = headers.FEN?.trim() || START_FEN;
    const moves = playMovetext(startFen, g.moves.join('\n'));
    if (moves && moves.length > 0) games.push({ headers, startFen, moves });
  }
  return games;
}

/**
 * Ply indices (0-based, AFTER which the audit happens) for an audit every `everyMoves`
 * full moves: plies 2*N-1, 4*N-1, ... strictly less than totalPlies - 1 (no audit after
 * the final move). everyMoves <= 0 -> [].
 */
export function auditSchedule(totalPlies: number, everyMoves: number): number[] {
  if (!(everyMoves > 0)) return [];
  const step = Math.round(everyMoves * 2);
  const out: number[] = [];
  for (let p = step - 1; p < totalPlies - 1; p += step) out.push(p);
  return out;
}

export type Quadrant = 'white_queenside' | 'white_kingside' | 'black_queenside' | 'black_kingside';

export const QUADRANTS: readonly Quadrant[] = ['white_queenside', 'white_kingside', 'black_queenside', 'black_kingside'];

export const QUADRANT_LABELS: Record<Quadrant, string> = {
  white_queenside: "White's queenside (a–d, ranks 1–4)",
  white_kingside: "White's kingside (e–h, ranks 1–4)",
  black_queenside: "Black's queenside (a–d, ranks 5–8)",
  black_kingside: "Black's kingside (e–h, ranks 5–8)",
};

/** The 16 squares of a quadrant, in a1..h8 order. */
export function quadrantSquares(q: Quadrant): Square[] {
  const files = q.endsWith('queenside') ? 'abcd' : 'efgh';
  const ranks = q.startsWith('white') ? [1, 2, 3, 4] : [5, 6, 7, 8];
  return ranks.flatMap((r) => [...files].map((f) => `${f}${r}` as Square));
}

function restrict(p: Placement, squares: Set<Square>): Placement {
  const out: Placement = {};
  for (const [sq, piece] of Object.entries(p) as [Square, Placement[Square]][]) {
    if (piece && squares.has(sq)) out[sq] = piece;
  }
  return out;
}

/**
 * gradeReconstruction restricted to one quadrant: only actual pieces inside the quadrant
 * count, and placed pieces outside it are ignored. Same result shape and pairing rules.
 */
export function gradeQuadrant(actualFen: string, placed: Placement, q: Quadrant): ReconstructionGrade {
  const squares = new Set(quadrantSquares(q));
  const actual = restrict(placementFromFen(actualFen), squares);
  return gradeReconstruction(placementToFen(actual), restrict(placed, squares));
}

/** The quadrant with the most pieces; ties go to the followed side's quadrants, then queenside first. */
export function busiestQuadrant(fen: string, follow: 'w' | 'b'): Quadrant {
  const placed = placementFromFen(fen);
  const own = (q: Quadrant) => (q.startsWith('white') ? 'w' : 'b') === follow;
  let best: Quadrant = follow === 'w' ? 'white_queenside' : 'black_queenside';
  let bestN = -1;
  for (const q of [...QUADRANTS].sort((a, b) => Number(own(b)) - Number(own(a)))) {
    const n = quadrantSquares(q).filter((s) => placed[s]).length;
    if (n > bestN) {
      best = q;
      bestN = n;
    }
  }
  return best;
}

/** What weakestQuadrant needs from a past audit (ReplaySession['audits'][number] fits). */
export interface PastAudit {
  quadrant: string;
  accuracy: number;
  skipped: boolean;
}

export const WEAKEST_QUADRANT = {
  /** Only a quadrant's last N audits count. */
  window: 10,
  /** A quadrant with fewer pieces than this right now is not worth auditing. */
  minPieces: 2,
} as const;

/**
 * M4 "weakest quadrant" audit mode. `past` is every earlier audit, OLDEST FIRST, across sessions.
 * - Candidates: quadrants with >= WEAKEST_QUADRANT.minPieces pieces in `fen`. None -> busiestQuadrant.
 * - Score: mean accuracy over the quadrant's last WEAKEST_QUADRANT.window audits, a skipped
 *   audit counting as 0. A quadrant never audited scores -1, so it is asked first.
 * - Lowest score wins. Ties: more pieces, then the followed side's quadrants, then QUADRANTS order.
 */
export function weakestQuadrant(fen: string, follow: 'w' | 'b', past: readonly PastAudit[]): Quadrant {
  const placed = placementFromFen(fen);
  const pieces = (q: Quadrant) => quadrantSquares(q).filter((s) => placed[s]).length;
  const candidates = QUADRANTS.filter((q) => pieces(q) >= WEAKEST_QUADRANT.minPieces);
  if (candidates.length === 0) return busiestQuadrant(fen, follow);
  const score = (q: Quadrant) => {
    const mine = past.filter((a) => a.quadrant === q).slice(-WEAKEST_QUADRANT.window);
    if (mine.length === 0) return -1;
    return mine.reduce((s, a) => s + (a.skipped ? 0 : a.accuracy), 0) / mine.length;
  };
  const own = (q: Quadrant) => ((q.startsWith('white') ? 'w' : 'b') === follow ? 1 : 0);
  return [...candidates].sort(
    (a, b) => score(a) - score(b) || pieces(b) - pieces(a) || own(b) - own(a) || QUADRANTS.indexOf(a) - QUADRANTS.indexOf(b),
  )[0]!;
}

/** Stockfish score from the mover's point of view, as used by candidate grading. */
export interface EngineScore {
  cp?: number;
  /** Moves to mate; positive = the mover mates. */
  mate?: number;
}

/** Mate scores become huge centipawn values: sign(m) * (100000 - |m| * 100). cp passes through; neither -> 0. */
export function scoreToCp(s: EngineScore): number {
  if (s.mate !== undefined) return Math.sign(s.mate) * (100000 - Math.abs(s.mate) * 100);
  return s.cp ?? 0;
}

/** Negate a score (the opponent's point of view after a move). */
export function negateScore(s: EngineScore): EngineScore {
  if (s.mate !== undefined) return { mate: -s.mate };
  return { cp: -(s.cp ?? 0) };
}

export type CandidateGrade = 'best' | 'good' | 'inaccuracy' | 'mistake';

/**
 * Grade a candidate move by centipawn loss = scoreToCp(best) - scoreToCp(played), both from
 * the mover's point of view (clamped at 0). <= 30 best, <= 80 good, <= 200 inaccuracy, else mistake.
 */
export function gradeCandidate(best: EngineScore, played: EngineScore): { loss: number; grade: CandidateGrade } {
  const loss = Math.max(0, scoreToCp(best) - scoreToCp(played));
  const grade: CandidateGrade = loss <= 30 ? 'best' : loss <= 80 ? 'good' : loss <= 200 ? 'inaccuracy' : 'mistake';
  return { loss, grade };
}
