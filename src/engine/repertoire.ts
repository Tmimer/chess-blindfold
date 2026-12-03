// Pillar 4 - repertoire / master-game audio replay, pure parts.
// TODO(R14, Antigravity): implement every function. Spec: repertoire.test.ts.

import type { Square } from '../db/schema';
import type { Placement, ReconstructionGrade } from './reconstruct';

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

/**
 * Parse a PGN file that may hold several games.
 * - Games are separated by a blank line before the next "[Event" (or any first tag) block.
 * - Strip {comments}, ;line comments, $NAGs and (variations, nested) before handing the
 *   movetext to chess.js `loadPgn`; keep only the main line.
 * - A game that fails to parse is skipped (do not throw); the result lists only good games.
 */
export function parsePgnGames(text: string): ParsedGame[] {
  void text;
  throw new Error('TODO(R14): parsePgnGames');
}

/**
 * Ply indices (0-based, AFTER which the audit happens) for an audit every `everyMoves`
 * full moves: plies 2*N-1, 4*N-1, ... strictly less than totalPlies - 1 (no audit after
 * the final move). everyMoves <= 0 -> [].
 */
export function auditSchedule(totalPlies: number, everyMoves: number): number[] {
  void totalPlies;
  void everyMoves;
  throw new Error('TODO(R14): auditSchedule');
}

export type Quadrant = 'white_queenside' | 'white_kingside' | 'black_queenside' | 'black_kingside';

export const QUADRANT_LABELS: Record<Quadrant, string> = {
  white_queenside: "White's queenside (a–d, ranks 1–4)",
  white_kingside: "White's kingside (e–h, ranks 1–4)",
  black_queenside: "Black's queenside (a–d, ranks 5–8)",
  black_kingside: "Black's kingside (e–h, ranks 5–8)",
};

/** The 16 squares of a quadrant, in a1..h8 order. */
export function quadrantSquares(q: Quadrant): Square[] {
  void q;
  throw new Error('TODO(R14): quadrantSquares');
}

/**
 * gradeReconstruction restricted to one quadrant: only actual pieces inside the quadrant
 * count, and placed pieces outside it are ignored. Same result shape and pairing rules.
 */
export function gradeQuadrant(actualFen: string, placed: Placement, q: Quadrant): ReconstructionGrade {
  void actualFen;
  void placed;
  void q;
  throw new Error('TODO(R14): gradeQuadrant');
}

/** Stockfish score from the mover's point of view, as used by candidate grading. */
export interface EngineScore {
  cp?: number;
  /** Moves to mate; positive = the mover mates. */
  mate?: number;
}

/** Mate scores become huge centipawn values: sign(m) * (100000 - |m| * 100). cp passes through; neither -> 0. */
export function scoreToCp(s: EngineScore): number {
  void s;
  throw new Error('TODO(R14): scoreToCp');
}

export type CandidateGrade = 'best' | 'good' | 'inaccuracy' | 'mistake';

/**
 * Grade a candidate move by centipawn loss = scoreToCp(best) - scoreToCp(played), both from
 * the mover's point of view (clamped at 0). <= 30 best, <= 80 good, <= 200 inaccuracy, else mistake.
 */
export function gradeCandidate(best: EngineScore, played: EngineScore): { loss: number; grade: CandidateGrade } {
  void best;
  void played;
  throw new Error('TODO(R14): gradeCandidate');
}
