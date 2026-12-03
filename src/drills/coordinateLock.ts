// TODO(R2, Antigravity): implement. Spec in coordinateLock.test.ts and AGENT_COLLAB.md.
//
// Rules:
// - nextPrompt: orientation = pickOrientation(orientationStatus(history, settings.forceBlackRatio,
//   settings.coordinateParityUnlocked).blackRatio, rng). Then square = sampleSquare over the history
//   FILTERED TO THAT ORIENTATION (a square can be weak only from Black), targetMs
//   SAMPLER_TARGET_MS.coordinate_lock, exclude previous?.square. key = `${orientation}:${square}`.
// - grade: classifyCoordinateError(prompt.square, answer). expected = prompt.square.
//   Miss feedback: `${ERROR_LABELS[type]}: clicked ${answer} instead of ${prompt.square}`
//   (e.g. "Rank flip: clicked e6 instead of e3").
// - toLog: { orientation: prompt.orientation, targetSquare: prompt.square, userAnswer: answer }.
// - speak: the square. feedbackMs: { correct: 0, miss: 700 }.

import type { Orientation, Square } from '../db/schema';
import type { DrillDefinition } from '../engine/drill';

export interface CoordinatePrompt {
  key: string;
  square: Square;
  orientation: Orientation;
}

const todo = (): never => {
  throw new Error('TODO(R2): coordinateLockDrill');
};

export const coordinateLockDrill: DrillDefinition<CoordinatePrompt, Square> = {
  id: 'coordinate_lock',
  version: 1,
  title: 'Coordinate Lock',
  nextPrompt: todo,
  grade: todo,
  toLog: todo,
  speak: (p) => p.square,
  feedbackMs: { correct: 0, miss: 700 },
};
