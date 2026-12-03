import type { AttemptLog, DrillType, Orientation, Square } from '../db/schema';

let clock = 1_700_000_000_000;

/** A valid AttemptLog with sensible defaults; override what the test cares about. */
export function makeAttempt(partial: Partial<AttemptLog> = {}): AttemptLog {
  clock += 1000;
  return {
    sessionId: 'test',
    timestamp: clock,
    drill: 'color_parity',
    drillVersion: 1,
    orientation: 'white',
    inputMethod: 'keyboard',
    targetSquare: 'e4',
    expected: 'light',
    userAnswer: 'light',
    isCorrect: true,
    errorType: 'none',
    ambiguous: false,
    latencyMs: 800,
    latencyValid: true,
    ...partial,
  };
}

/** n attempts on one drill/orientation with a given accuracy (misses first) and latency. */
export function makeRun(
  n: number,
  opts: {
    drill?: DrillType;
    orientation?: Orientation;
    correct?: number;
    latencyMs?: number;
    square?: Square;
    inputMethod?: AttemptLog['inputMethod'];
  } = {},
): AttemptLog[] {
  const correct = opts.correct ?? n;
  return Array.from({ length: n }, (_, i) =>
    makeAttempt({
      drill: opts.drill ?? 'color_parity',
      orientation: opts.orientation ?? 'white',
      targetSquare: opts.square ?? 'e4',
      isCorrect: i >= n - correct,
      errorType: i >= n - correct ? 'none' : 'other',
      latencyMs: opts.latencyMs ?? 800,
      inputMethod: opts.inputMethod ?? 'keyboard',
    }),
  );
}
