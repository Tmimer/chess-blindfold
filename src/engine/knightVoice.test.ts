import { describe, expect, it } from 'vitest';
import { parseSpokenKnightDistance } from './rayVoice';

describe('parseSpokenKnightDistance', () => {
  it('parses digits and number words from 1 to 6', () => {
    expect(parseSpokenKnightDistance('one')).toBe(1);
    expect(parseSpokenKnightDistance('won')).toBe(1);
    expect(parseSpokenKnightDistance('two')).toBe(2);
    expect(parseSpokenKnightDistance('to')).toBe(2);
    expect(parseSpokenKnightDistance('too')).toBe(2);
    expect(parseSpokenKnightDistance('three')).toBe(3);
    expect(parseSpokenKnightDistance('tree')).toBe(3);
    expect(parseSpokenKnightDistance('four')).toBe(4);
    expect(parseSpokenKnightDistance('for')).toBe(4);
    expect(parseSpokenKnightDistance('five')).toBe(5);
    expect(parseSpokenKnightDistance('six')).toBe(6);

    for (let d = 1; d <= 6; d++) {
      expect(parseSpokenKnightDistance(String(d))).toBe(d);
    }
  });

  it('rejects zero, out-of-range, empty, and ambiguous transcripts', () => {
    expect(parseSpokenKnightDistance('zero')).toBeNull();
    expect(parseSpokenKnightDistance('none')).toBeNull();
    expect(parseSpokenKnightDistance('seven')).toBeNull();
    expect(parseSpokenKnightDistance('7')).toBeNull();
    expect(parseSpokenKnightDistance('')).toBeNull();
    expect(parseSpokenKnightDistance('two or four')).toBeNull();
  });
});
