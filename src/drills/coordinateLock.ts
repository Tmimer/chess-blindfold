// Coordinate Lock drill: find the named square on a label-free board.

import type { Orientation, Square } from '../db/schema';
import { SAMPLER_TARGET_MS } from '../engine/adaptive';
import type { DrillDefinition } from '../engine/drill';
import { ERROR_LABELS, classifyCoordinateError } from '../engine/geometry';
import { nextOrientedSquare } from './orientedSquare';

export interface CoordinatePrompt {
  key: string;
  square: Square;
  orientation: Orientation;
}

export const coordinateLockDrill: DrillDefinition<CoordinatePrompt, Square> = {
  id: 'coordinate_lock',
  version: 1,
  title: 'Coordinate Lock',

  nextPrompt(ctx) {
    return nextOrientedSquare(ctx, SAMPLER_TARGET_MS.coordinate_lock);
  },

  grade(prompt, answer) {
    const { type, ambiguous } = classifyCoordinateError(prompt.square, answer);
    const isCorrect = type === 'none';
    return {
      isCorrect,
      expected: prompt.square,
      errorType: type,
      ambiguous,
      feedback: isCorrect ? null : `${ERROR_LABELS[type]}: clicked ${answer} instead of ${prompt.square}`,
    };
  },

  toLog(prompt, answer) {
    return {
      orientation: prompt.orientation,
      targetSquare: prompt.square,
      userAnswer: answer,
    };
  },

  speak: (p) => p.square,
  feedbackMs: { correct: 0, miss: 700 },
};
