// Stats and stage progression for blindfold games (Pillar 3).
// TODO(R9, Antigravity): implement. Spec: blindStats.test.ts. History is OLDEST FIRST.

import type { BlindGameRecord } from '../db/schema';
import type { GameVisibility } from './blindGame';

/** Progression order of the visibility stages. */
export const STAGE_ORDER: readonly GameVisibility[] = ['normal', 'disks', 'pawns', 'empty'];

export interface BlindSummary {
  games: number;
  /** Games with a result. */
  finished: number;
  /** From the user's side, over finished games. */
  wins: number;
  draws: number;
  losses: number;
  /** Mean accuracy of non-skipped reconstructions at each checkpoint (12, 22, 32), null when none. */
  byCheckpoint: { move: number; n: number; accuracy: number | null }[];
  /** One entry per stage in STAGE_ORDER that has at least one game. avgAccuracy over its non-skipped reconstructions. */
  byVisibility: { visibility: GameVisibility; games: number; avgAccuracy: number | null }[];
  /** Mean illegalAttempts over finished games, null when none finished. */
  illegalPerGame: number | null;
  /**
   * Per piece letter (K Q R B N P, colour ignored), over non-skipped reconstructions:
   * seen = pieces of that letter in the real position; lost = how many of them were not
   * placed correctly (missing + displaced + wrong, by the expected piece). Use gradeReconstruction.
   */
  decayByPiece: Record<'K' | 'Q' | 'R' | 'B' | 'N' | 'P', { seen: number; lost: number }>;
}

export function blindSummary(games: readonly BlindGameRecord[]): BlindSummary {
  void games;
  throw new Error('TODO(R9): blindSummary');
}

/**
 * Next stage to suggest:
 * - No games: 'disks' (stage 1 of the blindfold progression).
 * - Let S = the visibility of the most recent game, and G = the most recent games at S
 *   (consecutive from the end, any length), each scored by the mean of its non-skipped
 *   reconstructions (games with none are ignored for scoring).
 * - Up: the last 3 scored games at S all exist and average >= 0.9 -> the next stage in
 *   STAGE_ORDER ('empty' stays 'empty').
 * - Down: otherwise, the last 2 scored games at S average < 0.6 -> the previous stage
 *   ('normal' stays 'normal').
 * - Otherwise S.
 */
export function suggestedStage(games: readonly BlindGameRecord[]): GameVisibility {
  void games;
  throw new Error('TODO(R9): suggestedStage');
}
