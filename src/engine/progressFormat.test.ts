import { describe, expect, it } from 'vitest';
import type { WindowStat } from './trends';
import { formatAccuracyDelta, formatMedianDelta } from './progressFormat';

const stat = (accuracy: number | null, medianMs: number | null, n = 10): WindowStat => ({
  n,
  accuracy,
  medianMs,
});

describe('formatAccuracyDelta', () => {
  it('returns null when either side lacks accuracy', () => {
    expect(formatAccuracyDelta(stat(null, 1000, 0), stat(0.8, 1000))).toBeNull();
    expect(formatAccuracyDelta(stat(0.8, 1000), stat(null, 1000, 0))).toBeNull();
    expect(formatAccuracyDelta(stat(null, null, 0), stat(null, null, 0))).toBeNull();
  });

  it('formats improvements with up arrow, plus sign, and good tone', () => {
    expect(formatAccuracyDelta(stat(0.9, 1000), stat(0.8, 1000))).toEqual({
      text: '▲ +10%',
      tone: 'good',
    });
    expect(formatAccuracyDelta(stat(0.854, 1000), stat(0.8, 1000))).toEqual({
      text: '▲ +5%',
      tone: 'good',
    });
  });

  it('formats regressions with down arrow, minus sign, and bad tone', () => {
    expect(formatAccuracyDelta(stat(0.68, 1000), stat(0.8, 1000))).toEqual({
      text: '▼ -12%',
      tone: 'bad',
    });
  });

  it('formats zero change as neutral 0%', () => {
    expect(formatAccuracyDelta(stat(0.8, 1000), stat(0.8, 1000))).toEqual({
      text: '0%',
      tone: 'neutral',
    });
    // Tiny negative difference that rounds to -0 should still render as '0%'
    expect(formatAccuracyDelta(stat(0.8, 1000), stat(0.801, 1000))).toEqual({
      text: '0%',
      tone: 'neutral',
    });
  });
});

describe('formatMedianDelta', () => {
  it('returns null when either side lacks a median', () => {
    expect(formatMedianDelta(stat(0.9, null), stat(0.8, 1200))).toBeNull();
    expect(formatMedianDelta(stat(0.9, 1200), stat(0.8, null))).toBeNull();
    expect(formatMedianDelta(stat(null, null, 0), stat(null, null, 0))).toBeNull();
  });

  it('colours faster medians (negative diff) as good', () => {
    expect(formatMedianDelta(stat(0.9, 950), stat(0.8, 1200))).toEqual({
      text: '▼ 250 ms',
      tone: 'good',
    });
    expect(formatMedianDelta(stat(0.9, 999.4), stat(0.8, 1000))).toEqual({
      text: '▼ 1 ms',
      tone: 'good',
    });
  });

  it('colours slower medians (positive diff) as bad', () => {
    expect(formatMedianDelta(stat(0.9, 1500), stat(0.8, 1200))).toEqual({
      text: '▲ +300 ms',
      tone: 'bad',
    });
  });

  it('formats zero change as neutral 0 ms', () => {
    expect(formatMedianDelta(stat(0.9, 1200), stat(0.8, 1200))).toEqual({
      text: '0 ms',
      tone: 'neutral',
    });
    expect(formatMedianDelta(stat(0.9, 1199.8), stat(0.8, 1200))).toEqual({
      text: '0 ms',
      tone: 'neutral',
    });
  });
});
