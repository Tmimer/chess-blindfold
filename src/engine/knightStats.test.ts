import { describe, expect, it } from 'vitest';
import { makeAttempt } from '../test/factories';
import { knightAccuracyByDistance } from './replayStats';

describe('knightAccuracyByDistance', () => {
  it('returns zero counts for distances 1..6 when attempts are empty', () => {
    expect(knightAccuracyByDistance([])).toEqual({
      1: { n: 0, correct: 0 },
      2: { n: 0, correct: 0 },
      3: { n: 0, correct: 0 },
      4: { n: 0, correct: 0 },
      5: { n: 0, correct: 0 },
      6: { n: 0, correct: 0 },
    });
  });

  it('aggregates correct and total counts by meta.distance and ignores invalid entries', () => {
    const stats = knightAccuracyByDistance([
      makeAttempt({ drill: 'knight_route', isCorrect: true, meta: { distance: 1 } }),
      makeAttempt({ drill: 'knight_route', isCorrect: false, meta: { distance: 2 } }),
      makeAttempt({ drill: 'knight_route', isCorrect: true, meta: { distance: 2 } }),
      makeAttempt({ drill: 'knight_route', isCorrect: true, meta: { distance: 6 } }),
      makeAttempt({ drill: 'knight_route', isCorrect: true }),
      makeAttempt({ drill: 'knight_route', isCorrect: true, meta: { distance: 0 } }),
      makeAttempt({ drill: 'knight_route', isCorrect: true, meta: { distance: 7 } }),
      makeAttempt({ drill: 'knight_route', isCorrect: true, meta: { distance: '3' } }),
      makeAttempt({ drill: 'knight_route', isCorrect: true, meta: { distance: 2.5 } }),
    ]);

    expect(stats).toEqual({
      1: { n: 1, correct: 1 },
      2: { n: 2, correct: 1 },
      3: { n: 0, correct: 0 },
      4: { n: 0, correct: 0 },
      5: { n: 0, correct: 0 },
      6: { n: 1, correct: 1 },
    });
  });
});
