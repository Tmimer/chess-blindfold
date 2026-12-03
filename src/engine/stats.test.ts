import { describe, expect, it } from 'vitest';
import { makeAttempt, makeRun } from '../test/factories';
import {
  accuracyColor,
  errorBreakdown,
  filterAttempts,
  latencyColor,
  perSquareStats,
  perspectiveGap,
} from './stats';

describe('filterAttempts', () => {
  it('filters by drill, orientation and input method', () => {
    const xs = [
      makeAttempt({ drill: 'coordinate_lock', orientation: 'black' }),
      makeAttempt({ drill: 'coordinate_lock', orientation: 'white' }),
      makeAttempt({ drill: 'name_square', orientation: 'black', inputMethod: 'voice' }),
    ];
    expect(filterAttempts(xs, { drills: ['coordinate_lock'] })).toHaveLength(2);
    expect(filterAttempts(xs, { orientation: 'black' })).toHaveLength(2);
    expect(filterAttempts(xs, { orientation: 'all' })).toHaveLength(3);
    expect(filterAttempts(xs, { inputMethods: ['keyboard'] })).toHaveLength(2);
  });
});

describe('perSquareStats', () => {
  it('covers all 64 squares and aggregates by target', () => {
    const xs = [
      makeAttempt({ targetSquare: 'e3', latencyMs: 1000 }),
      makeAttempt({ targetSquare: 'e3', latencyMs: 2000, isCorrect: false, errorType: 'rank_flip' }),
      makeAttempt({ targetSquare: 'e3', latencyMs: 9000, latencyValid: false }),
    ];
    const m = perSquareStats(xs);
    expect(m.size).toBe(64);
    expect(m.get('e3')).toEqual({
      square: 'e3',
      n: 3,
      correct: 2,
      accuracy: 2 / 3,
      medianMs: 1500,
      errors: { rank_flip: 1 },
    });
    expect(m.get('a1')).toMatchObject({ n: 0, accuracy: null, medianMs: null });
  });
});

describe('errorBreakdown', () => {
  it('buckets misses; ambiguous ones separately', () => {
    const xs = [
      makeAttempt({ isCorrect: false, errorType: 'rank_flip' }),
      makeAttempt({ isCorrect: false, errorType: 'rank_flip', ambiguous: true }),
      makeAttempt({ isCorrect: false, errorType: 'adjacent_slip' }),
      makeAttempt({ isCorrect: false, errorType: 'other' }),
      makeAttempt({ isCorrect: true }),
    ];
    const b = errorBreakdown(xs);
    expect(b.misses).toBe(4);
    expect(b.counts).toEqual({
      rank_flip: 1,
      file_mirror: 0,
      full_180_flip: 0,
      adjacent_slip: 1,
      ambiguous: 1,
      other: 1,
    });
  });
});

describe('perspectiveGap', () => {
  it('compares the last window of each side', () => {
    const xs = [
      ...makeRun(10, { drill: 'coordinate_lock', orientation: 'black', latencyMs: 5000 }),
      ...makeRun(50, { drill: 'coordinate_lock', orientation: 'black', latencyMs: 1300, correct: 45 }),
      ...makeRun(50, { drill: 'coordinate_lock', orientation: 'white', latencyMs: 1000 }),
    ];
    const g = perspectiveGap(xs);
    expect(g.black).toEqual({ n: 50, accuracy: 0.9, medianMs: 1300 });
    expect(g.white.medianMs).toBe(1000);
    expect(g.gapMs).toBe(300);
    expect(perspectiveGap([]).gapMs).toBeNull();
  });
});

describe('heat colours', () => {
  it('maps the ends of the scale', () => {
    expect(accuracyColor(null)).toBeUndefined();
    expect(accuracyColor(1)).toBe('hsl(120 60% 36%)');
    expect(accuracyColor(0.5)).toBe('hsl(0 60% 36%)');
    expect(latencyColor(500, 1000)).toBe('hsl(120 60% 36%)');
    expect(latencyColor(2000, 1000)).toBe('hsl(0 60% 36%)');
    expect(latencyColor(null, 1000)).toBeUndefined();
  });
});
