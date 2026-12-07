// Relative Square drill (M5): a square named from a side's own point of view -> type its real
// name. Black-side prompts dominate (that is where the inversion happens); White-side prompts
// stay as a control. Kinds and sides you miss come up more often.

import type { AttemptLog, Orientation, Square } from '../db/schema';
import type { DrillDefinition } from '../engine/drill';
import { ERROR_LABELS, classifyCoordinateError } from '../engine/geometry';
import {
  describeRelative,
  relativeExplanation,
  relativeToSquare,
  type RelativeKind,
  type RelativeSpec,
} from '../engine/relativeSquare';
import { randomInt } from '../engine/rng';

export interface RelativePrompt extends RelativeSpec {
  key: string;
  square: Square;
  text: string;
  spoken: string;
}

/** Base share of Black-side prompts. */
export const RELATIVE_BLACK_SHARE = 0.7;
/** Base share of grid (file and rank) prompts; the rest only invert the rank. */
export const RELATIVE_GRID_SHARE = 0.5;
/** Each miss of a kind in the last 50 moves its share this far toward that kind, capped. */
export const RELATIVE_MISS_STEP = 0.05;

type Hist = readonly Pick<AttemptLog, 'isCorrect' | 'meta' | 'orientation'>[];

export function relativeGridShare(history: Hist): number {
  const recent = history.slice(-50).filter((a) => !a.isCorrect);
  const grid = recent.filter((a) => a.meta?.kind === 'grid').length;
  const rank = recent.filter((a) => a.meta?.kind === 'rank').length;
  return Math.min(0.8, Math.max(0.2, RELATIVE_GRID_SHARE + RELATIVE_MISS_STEP * (grid - rank)));
}

export function relativeBlackShare(history: Hist): number {
  const recent = history.slice(-50).filter((a) => !a.isCorrect);
  const black = recent.filter((a) => a.orientation === 'black').length;
  const white = recent.filter((a) => a.orientation === 'white').length;
  return Math.min(0.85, Math.max(0.55, RELATIVE_BLACK_SHARE + RELATIVE_MISS_STEP * (black - white)));
}

export function buildRelativePrompt(spec: RelativeSpec): RelativePrompt {
  const d = describeRelative(spec);
  return { ...spec, square: relativeToSquare(spec), key: `${spec.side}:${spec.kind}:${spec.relFile}${spec.relRank}`, ...d };
}

export function createRelativeSquareDrill(): DrillDefinition<RelativePrompt, Square> {
  return {
    id: 'relative_square',
    version: 1,
    title: 'Relative Square',

    nextPrompt({ history, previous, rng }) {
      let p: RelativePrompt | null = null;
      for (let i = 0; i < 10; i++) {
        const side: Orientation = rng() < relativeBlackShare(history) ? 'black' : 'white';
        const kind: RelativeKind = rng() < relativeGridShare(history) ? 'grid' : 'rank';
        p = buildRelativePrompt({ side, kind, relRank: 1 + randomInt(rng, 8), relFile: 1 + randomInt(rng, 8) });
        if (p.square !== previous?.square) break;
      }
      return p!;
    },

    grade(prompt, answer) {
      const { type, ambiguous } = classifyCoordinateError(prompt.square, answer);
      const isCorrect = type === 'none';
      return {
        isCorrect,
        expected: prompt.square,
        errorType: type,
        ambiguous,
        feedback: isCorrect ? null : `${ERROR_LABELS[type]}: you said ${answer}. ${relativeExplanation(prompt)}`,
      };
    },

    toLog(prompt, answer) {
      return {
        orientation: prompt.side,
        targetSquare: prompt.square,
        userAnswer: answer,
        meta: { kind: prompt.kind, relRank: prompt.relRank, relFile: prompt.relFile },
      };
    },

    speak(prompt) {
      return prompt.spoken;
    },

    feedbackMs: { correct: 0, miss: 2400 },
  };
}
