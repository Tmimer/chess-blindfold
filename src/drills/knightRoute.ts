// Knight Route drill (M4): two squares, no board -> the fewest knight moves between them.
// Distances you miss come up more often, and so do the trap pairs (touching squares,
// and a corner with its diagonal neighbour) once you miss one of those.

import type { AttemptLog, Square } from '../db/schema';
import type { DrillDefinition } from '../engine/drill';
import {
  KNIGHT_MAX_DISTANCE,
  classifyKnightPair,
  knightDistance,
  knightRouteExplanation,
  pairAtDistance,
  trapPair,
  type KnightTrap,
} from '../engine/knightRoute';
import { pickWeighted, type Rng } from '../engine/rng';

export interface KnightRoutePrompt {
  key: string;
  a: Square;
  b: Square;
  distance: number;
  trap: KnightTrap;
}

/** Answers are the move count, 1..6. */
export type KnightRouteAnswer = number;

/**
 * Base share of each distance. 1 is the Diagonal & Knight drill's job, so it is rare; 6 exists
 * only for the four long-diagonal corner pairs (a1-h8, h1-a8 both ways), so it is rarer still.
 */
export const KNIGHT_DISTANCE_WEIGHTS: Record<number, number> = { 1: 0.5, 2: 1.5, 3: 2, 4: 1.5, 5: 1, 6: 0.2 };
/** Each miss at a distance in the last 50 attempts adds this fraction of its base weight. */
export const KNIGHT_MISS_BOOST = 0.5;
/** Chance of a trap pair: `base`, plus `missStep` per trap miss in the last 50, capped at `max`. */
export const TRAP_SHARE = { base: 0.15, missStep: 0.05, max: 0.4 } as const;

type Hist = readonly Pick<AttemptLog, 'isCorrect' | 'meta'>[];

export function knightDistanceWeights(history: Hist): Record<number, number> {
  const w = { ...KNIGHT_DISTANCE_WEIGHTS };
  for (const a of history.slice(-50)) {
    const d = a.meta?.distance;
    const base = typeof d === 'number' ? KNIGHT_DISTANCE_WEIGHTS[d] : undefined;
    if (!a.isCorrect && base !== undefined) w[d as number] = (w[d as number] ?? 0) + base * KNIGHT_MISS_BOOST;
  }
  return w;
}

export function knightTrapShare(history: Hist): number {
  const misses = history.slice(-50).filter((a) => !a.isCorrect && (a.meta?.trap === 'adjacent' || a.meta?.trap === 'corner_diagonal')).length;
  return Math.min(TRAP_SHARE.max, TRAP_SHARE.base + TRAP_SHARE.missStep * misses);
}

function pickPair(history: Hist, rng: Rng): [Square, Square] {
  if (rng() < knightTrapShare(history)) {
    // Corner-diagonal pairs are only 8 of the ~420 touching pairs: give them a third of the trap share.
    return trapPair(rng, rng() < 1 / 3 ? 'corner_diagonal' : 'adjacent');
  }
  const w = knightDistanceWeights(history);
  const ds = Array.from({ length: KNIGHT_MAX_DISTANCE }, (_, i) => i + 1);
  return pairAtDistance(rng, pickWeighted(rng, ds, ds.map((d) => w[d]!)));
}

export function createKnightRouteDrill(): DrillDefinition<KnightRoutePrompt, KnightRouteAnswer> {
  return {
    id: 'knight_route',
    version: 1,
    title: 'Knight Route',

    nextPrompt({ history, previous, rng }) {
      let prompt: KnightRoutePrompt | null = null;
      for (let i = 0; i < 10; i++) {
        const [a, b] = pickPair(history, rng);
        prompt = { key: `${a}-${b}`, a, b, distance: knightDistance(a, b), trap: classifyKnightPair(a, b) };
        if (prompt.key !== previous?.key) break;
      }
      return prompt!;
    },

    grade(prompt, answer) {
      const isCorrect = answer === prompt.distance;
      return {
        isCorrect,
        expected: String(prompt.distance),
        errorType: isCorrect ? 'none' : 'other',
        ambiguous: false,
        feedback: isCorrect ? null : knightRouteExplanation(prompt.a, prompt.b),
      };
    },

    toLog(prompt, answer) {
      return {
        orientation: 'white',
        targetSquare: prompt.a,
        secondarySquare: prompt.b,
        pieceType: 'knight',
        userAnswer: String(answer),
        meta: { distance: prompt.distance, trap: prompt.trap },
      };
    },

    speak(prompt) {
      return `Knight, ${prompt.a} to ${prompt.b}`;
    },

    feedbackMs: { correct: 0, miss: 2200 },
  };
}
