// Stats and stage progression for blindfold games (Pillar 3).
// TODO(R9, Antigravity): implement. Spec: blindStats.test.ts. History is OLDEST FIRST.

import type { BlindGameRecord } from '../db/schema';
import { CHECKPOINT_MOVES, type GameVisibility } from './blindGame';
import { gradeReconstruction, placementFromFen, type Placement } from './reconstruct';

/** Progression order of the visibility stages. */
export const STAGE_ORDER: readonly GameVisibility[] = ['normal', 'disks', 'pawns', 'empty'];

type PieceLetter = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
const PIECE_LETTERS: readonly PieceLetter[] = ['K', 'Q', 'R', 'B', 'N', 'P'];

function mean(values: readonly number[]): number {
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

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
  decayByPiece: Record<PieceLetter, { seen: number; lost: number }>;
}

export function blindSummary(games: readonly BlindGameRecord[]): BlindSummary {
  const finishedGames = games.filter((g) => g.result !== undefined);
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let illegalSum = 0;

  for (const g of finishedGames) {
    illegalSum += g.illegalAttempts;
    if (g.result === '1/2-1/2') {
      draws++;
    } else if (
      (g.result === '1-0' && g.userColor === 'white') ||
      (g.result === '0-1' && g.userColor === 'black')
    ) {
      wins++;
    } else {
      losses++;
    }
  }

  const allRecons = games.flatMap((g) => g.reconstructions.filter((r) => !r.skipped));

  const byCheckpoint = CHECKPOINT_MOVES.map((move) => {
    const accuracies = allRecons.filter((r) => r.move === move).map((r) => r.accuracy);
    return {
      move,
      n: accuracies.length,
      accuracy: accuracies.length > 0 ? mean(accuracies) : null,
    };
  });

  const byVisibility = STAGE_ORDER.flatMap((visibility) => {
    const stageGames = games.filter((g) => g.visibility === visibility);
    if (stageGames.length === 0) return [];
    const accuracies = stageGames.flatMap((g) =>
      g.reconstructions.filter((r) => !r.skipped).map((r) => r.accuracy),
    );
    return [
      {
        visibility,
        games: stageGames.length,
        avgAccuracy: accuracies.length > 0 ? mean(accuracies) : null,
      },
    ];
  });

  const decayByPiece = Object.fromEntries(
    PIECE_LETTERS.map((letter) => [letter, { seen: 0, lost: 0 }]),
  ) as Record<PieceLetter, { seen: number; lost: number }>;

  for (const r of allRecons) {
    const actual = placementFromFen(r.fen);
    for (const code of Object.values(actual)) {
      if (code) decayByPiece[code[1] as PieceLetter].seen++;
    }
    const graded = gradeReconstruction(r.fen, r.placed as Placement);
    for (const m of graded.missing) decayByPiece[m.piece[1] as PieceLetter].lost++;
    for (const d of graded.displaced) decayByPiece[d.piece[1] as PieceLetter].lost++;
    for (const w of graded.wrong) decayByPiece[w.expected[1] as PieceLetter].lost++;
  }

  return {
    games: games.length,
    finished: finishedGames.length,
    wins,
    draws,
    losses,
    byCheckpoint,
    byVisibility,
    illegalPerGame: finishedGames.length > 0 ? illegalSum / finishedGames.length : null,
    decayByPiece,
  };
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
  if (games.length === 0) return 'disks';

  const S = games[games.length - 1]!.visibility;
  const idx = STAGE_ORDER.indexOf(S);

  const trailing: BlindGameRecord[] = [];
  for (let i = games.length - 1; i >= 0; i--) {
    const g = games[i]!;
    if (g.visibility !== S) break;
    trailing.push(g);
  }
  trailing.reverse();

  const scored: number[] = [];
  for (const g of trailing) {
    const valid = g.reconstructions.filter((r) => !r.skipped);
    if (valid.length === 0) continue;
    scored.push(mean(valid.map((r) => r.accuracy)));
  }

  if (scored.length >= 3 && mean(scored.slice(-3)) >= 0.9) {
    return STAGE_ORDER[Math.min(STAGE_ORDER.length - 1, idx + 1)]!;
  }
  if (scored.length >= 2 && mean(scored.slice(-2)) < 0.6) {
    return STAGE_ORDER[Math.max(0, idx - 1)]!;
  }
  return S;
}
