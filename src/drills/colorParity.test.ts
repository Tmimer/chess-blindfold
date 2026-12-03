import { describe, expect, it } from 'vitest';
import { buildAttempt, measureLatency } from '../engine/drill';
import { seededRng } from '../engine/rng';
import { makeCtx } from '../test/drillContext';
import { colorParityDrill as d, type ColorPrompt } from './colorParity';

describe('colorParityDrill', () => {
  it('grades and hints', () => {
    const p: ColorPrompt = { key: 'f6', square: 'f6' };
    expect(d.grade(p, 'dark')).toEqual({ isCorrect: true, expected: 'dark', errorType: 'none', ambiguous: false, feedback: null });
    const miss = d.grade(p, 'light');
    expect(miss.isCorrect).toBe(false);
    expect(miss.errorType).toBe('other');
    expect(miss.feedback).toContain('f6 (even) is dark');
  });

  it('never repeats the previous square', () => {
    const rng = seededRng(9);
    let prev: ColorPrompt | null = null;
    for (let i = 0; i < 500; i++) {
      const p: ColorPrompt = d.nextPrompt(makeCtx<ColorPrompt>({ previous: prev, rng }));
      if (prev) expect(p.square).not.toBe(prev.square);
      expect(p.key).toBe(p.square);
      prev = p;
    }
  });

  it('builds a complete attempt log', () => {
    const p: ColorPrompt = { key: 'a1', square: 'a1' };
    const g = d.grade(p, 'light');
    const a = buildAttempt(d, p, 'light', g, { latencyMs: 700, latencyValid: true }, 'keyboard', 'sess', 123);
    expect(a).toEqual({
      sessionId: 'sess',
      timestamp: 123,
      drill: 'color_parity',
      drillVersion: 1,
      orientation: 'white',
      inputMethod: 'keyboard',
      targetSquare: 'a1',
      expected: 'dark',
      userAnswer: 'light',
      isCorrect: false,
      errorType: 'other',
      ambiguous: false,
      latencyMs: 700,
      latencyValid: true,
    });
  });
});

describe('measureLatency', () => {
  it('rounds and validates', () => {
    expect(measureLatency(1000, 1700.4, false)).toEqual({ latencyMs: 700, latencyValid: true });
    expect(measureLatency(1000, 1050, false)).toEqual({ latencyMs: 50, latencyValid: false });
    expect(measureLatency(1000, 12000, false)).toEqual({ latencyMs: 11000, latencyValid: false });
    expect(measureLatency(1000, 1700, true)).toEqual({ latencyMs: 700, latencyValid: false });
    expect(measureLatency(1000, 900, false)).toEqual({ latencyMs: 0, latencyValid: false });
  });
});
