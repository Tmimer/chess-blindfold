// Name the Square drill: a square is highlighted on a label-free board, and the user names it.

import type { Orientation, Square } from '../db/schema';
import { SAMPLER_TARGET_MS } from '../engine/adaptive';
import type { DrillDefinition } from '../engine/drill';
import { ERROR_LABELS, classifyCoordinateError } from '../engine/geometry';
import { nextOrientedSquare } from './orientedSquare';

export interface NamePrompt {
  key: string;
  square: Square;
  orientation: Orientation;
}

export const nameSquareDrill: DrillDefinition<NamePrompt, Square> = {
  id: 'name_square',
  version: 1,
  title: 'Name the Square',

  nextPrompt(ctx) {
    return nextOrientedSquare(ctx, SAMPLER_TARGET_MS.name_square);
  },

  grade(prompt, answer) {
    const { type, ambiguous } = classifyCoordinateError(prompt.square, answer);
    const isCorrect = type === 'none';
    return {
      isCorrect,
      expected: prompt.square,
      errorType: type,
      ambiguous,
      feedback: isCorrect ? null : `${ERROR_LABELS[type]}: you said ${answer}, it was ${prompt.square}`,
    };
  },

  toLog(prompt, answer) {
    return {
      orientation: prompt.orientation,
      targetSquare: prompt.square,
      userAnswer: answer,
    };
  },

  speak: () => 'Name the highlighted square',
  feedbackMs: { correct: 0, miss: 1000 },
};
