// TODO(R2, Antigravity): implement. Spec in nameSquare.test.ts and AGENT_COLLAB.md.
//
// The reverse of Coordinate Lock: a square is highlighted on a label-free board, the user names it.
// Rules:
// - nextPrompt: same orientation logic as coordinateLock (orientationStatus over THIS drill's history),
//   square = sampleSquare over history filtered to the orientation, targetMs SAMPLER_TARGET_MS.name_square,
//   exclude previous?.square. key = `${orientation}:${square}`.
// - grade: classifyCoordinateError(prompt.square, answer). expected = prompt.square.
//   Miss feedback: `${ERROR_LABELS[type]}: you said ${answer}, it was ${prompt.square}`.
// - toLog: { orientation: prompt.orientation, targetSquare: prompt.square, userAnswer: answer }.
// - speak: 'Name the highlighted square'. feedbackMs: { correct: 0, miss: 1000 }.

import type { Orientation, Square } from '../db/schema';
import type { DrillDefinition } from '../engine/drill';

export interface NamePrompt {
  key: string;
  square: Square;
  orientation: Orientation;
}

const todo = (): never => {
  throw new Error('TODO(R2): nameSquareDrill');
};

export const nameSquareDrill: DrillDefinition<NamePrompt, Square> = {
  id: 'name_square',
  version: 1,
  title: 'Name the Square',
  nextPrompt: todo,
  grade: todo,
  toLog: todo,
  speak: () => 'Name the highlighted square',
  feedbackMs: { correct: 0, miss: 1000 },
};
