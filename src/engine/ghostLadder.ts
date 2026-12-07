// Ghost-Ply difficulty ladder and puzzle choice.
// TODO(R7, Antigravity): implement every function. Spec: ghostLadder.test.ts.
// Conventions: history is OLDEST FIRST. A task counts as a success only when both the
// square check and the move are correct.

import type { GhostAttempt, Orientation } from '../db/schema';
import { GHOST_LEVELS, maxPlies, pieceCount, puzzleSolverSide, type Puzzle } from './ghostPly';
import { pickWeighted, type Rng } from './rng';

export const LADDER_UP = { window: 6, minSuccesses: 5 } as const;
export const LADDER_DOWN = { window: 4, maxSuccesses: 1 } as const;
/** Weight for puzzles within RATING_BAND of the centre; others weigh 1. */
export const RATING_BAND = 150;
export const IN_BAND_WEIGHT = 3;

export function ghostSuccess(a: GhostAttempt): boolean {
  return a.checkCorrect && a.moveCorrect;
}

/**
 * M4: board mode and boardless mode climb separate ladders. Attempts without the flag are
 * board mode (everything logged before M4).
 * M5: missed-puzzle reviews (`review: true`) are left out. They repeat a puzzle at the plies it
 * was missed, which would break the ladder's run and inflate its success rate.
 */
export function ghostHistoryFor(history: readonly GhostAttempt[], boardless: boolean): GhostAttempt[] {
  return history.filter((a) => (a.boardless === true) === boardless && a.review !== true);
}

/**
 * The level (narrated plies) for the next task, from GHOST_LEVELS = [1, 3, 5, 7, 9].
 * - No history: 1.
 * - L = plies of the most recent attempt (snap down to a GHOST_LEVELS value if it is not one).
 *   The "run" is the trailing attempts whose plies === the last attempt's plies.
 * - Up: run length >= LADDER_UP.window and successes in the last LADDER_UP.window of the run
 *   >= LADDER_UP.minSuccesses -> the next level (9 stays 9).
 * - Down (checked only if not up): run length >= LADDER_DOWN.window and successes in the last
 *   LADDER_DOWN.window of the run <= LADDER_DOWN.maxSuccesses -> the previous level (1 stays 1).
 * - Otherwise L.
 */
export function currentLevel(history: readonly GhostAttempt[]): number {
  if (history.length === 0) return 1;
  const lastPlies = history[history.length - 1]!.plies;
  let idx = 0;
  for (let i = 0; i < GHOST_LEVELS.length; i++) {
    if (GHOST_LEVELS[i]! <= lastPlies) idx = i;
  }
  const level = GHOST_LEVELS[idx]!;

  let runStart = history.length;
  while (runStart > 0 && history[runStart - 1]!.plies === lastPlies) {
    runStart--;
  }
  const run = history.slice(runStart);

  if (
    run.length >= LADDER_UP.window &&
    run.slice(-LADDER_UP.window).filter(ghostSuccess).length >= LADDER_UP.minSuccesses
  ) {
    return GHOST_LEVELS[Math.min(GHOST_LEVELS.length - 1, idx + 1)]!;
  }
  if (
    run.length >= LADDER_DOWN.window &&
    run.slice(-LADDER_DOWN.window).filter(ghostSuccess).length <= LADDER_DOWN.maxSuccesses
  ) {
    return GHOST_LEVELS[Math.max(0, idx - 1)]!;
  }
  return level;
}

/**
 * Puzzle rating to aim for. No history: 1800. Otherwise, with r = success rate over the last
 * 20 attempts: round(1500 + 700 * r), clamped to [1500, 2200].
 */
export function ratingCenter(history: readonly GhostAttempt[]): number {
  if (history.length === 0) return 1800;
  const win = history.slice(-20);
  const r = win.filter(ghostSuccess).length / win.length;
  return Math.min(2200, Math.max(1500, Math.round(1500 + 700 * r)));
}

export interface PickOptions {
  /** Puzzle ids to avoid (recently seen). */
  recentIds: ReadonlySet<string>;
  rng: Rng;
  ratingCenter: number;
  /** M4 boardless mode: only puzzles with at most this many pieces (see BOARDLESS_MAX_PIECES). */
  maxPieces?: number;
  /** M5 "Solve as": only puzzles solved by this side (see puzzleSolverSide). */
  side?: Orientation;
}

/**
 * Eligible = maxPlies(p) >= plies (and pieceCount(p.fen) <= maxPieces when given). Prefer those
 * not in recentIds; if none are fresh, use all eligible. Weighted pick: IN_BAND_WEIGHT when
 * |rating - ratingCenter| <= RATING_BAND, else 1. Returns null when nothing is eligible.
 */
export function pickPuzzle(puzzles: readonly Puzzle[], plies: number, options: PickOptions): Puzzle | null {
  const { maxPieces: max, side } = options;
  const eligible = puzzles.filter(
    (p) =>
      maxPlies(p) >= plies &&
      (max === undefined || pieceCount(p.fen) <= max) &&
      (side === undefined || puzzleSolverSide(p) === side),
  );
  if (eligible.length === 0) return null;
  const fresh = eligible.filter((p) => !options.recentIds.has(p.id));
  const pool = fresh.length > 0 ? fresh : eligible;
  const weights = pool.map((p) => (Math.abs(p.rating - options.ratingCenter) <= RATING_BAND ? IN_BAND_WEIGHT : 1));
  return pickWeighted(options.rng, pool, weights);
}

export interface LevelStat {
  plies: number;
  n: number;
  successes: number;
}

export interface GhostSummary {
  attempts: number;
  /** null when there are no attempts. */
  successRate: number | null;
  checkAccuracy: number | null;
  moveAccuracy: number | null;
  /** One entry per GHOST_LEVELS value that has attempts, ascending. */
  byLevel: LevelStat[];
  /** Highest level with >= 3 attempts and success rate >= 0.6, else null. */
  bestLevel: number | null;
}

export function ghostSummary(history: readonly GhostAttempt[]): GhostSummary {
  if (history.length === 0) {
    return {
      attempts: 0,
      successRate: null,
      checkAccuracy: null,
      moveAccuracy: null,
      byLevel: [],
      bestLevel: null,
    };
  }
  const attempts = history.length;
  const successRate = history.filter(ghostSuccess).length / attempts;
  const checkAccuracy = history.filter((a) => a.checkCorrect).length / attempts;
  const moveAccuracy = history.filter((a) => a.moveCorrect).length / attempts;

  const byLevel: LevelStat[] = [];
  for (const plies of GHOST_LEVELS) {
    const xs = history.filter((a) => a.plies === plies);
    if (xs.length > 0) {
      byLevel.push({ plies, n: xs.length, successes: xs.filter(ghostSuccess).length });
    }
  }

  let bestLevel: number | null = null;
  for (const { plies, n, successes } of byLevel) {
    if (n >= 3 && successes / n >= 0.6) {
      bestLevel = plies;
    }
  }

  return { attempts, successRate, checkAccuracy, moveAccuracy, byLevel, bestLevel };
}
