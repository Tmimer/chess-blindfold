// REFERENCE DRILL. Copy this shape for the other drills:
// a prompt type, an answer type, and a DrillDefinition built from pure functions.

import type { Square, SquareColor } from '../db/schema';
import { sampleSquare, SAMPLER_TARGET_MS } from '../engine/adaptive';
import type { DrillDefinition } from '../engine/drill';
import { getSquareColor, parityHint } from '../engine/geometry';

export interface ColorPrompt {
  key: string;
  square: Square;
}

export const colorParityDrill: DrillDefinition<ColorPrompt, SquareColor> = {
  id: 'color_parity',
  version: 1,
  title: 'Color Parity',

  nextPrompt({ history, previous, rng }) {
    const square = sampleSquare({
      history,
      rng,
      targetMs: SAMPLER_TARGET_MS.color_parity,
      exclude: previous?.square,
    });
    return { key: square, square };
  },

  grade(prompt, answer) {
    const expected = getSquareColor(prompt.square);
    const isCorrect = answer === expected;
    return {
      isCorrect,
      expected,
      errorType: isCorrect ? 'none' : 'other',
      ambiguous: false,
      feedback: isCorrect ? null : parityHint(prompt.square),
    };
  },

  toLog(prompt, answer) {
    return { orientation: 'white', targetSquare: prompt.square, userAnswer: answer };
  },

  speak(prompt) {
    return prompt.square;
  },

  feedbackMs: { correct: 0, miss: 1400 },
};
