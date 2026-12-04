import { describe, expect, it } from 'vitest';
import { parseSpokenCount, parseSpokenRayAnswer } from './rayVoice';

describe('parseSpokenCount', () => {
  it('reads digits and number words, none is zero', () => {
    expect(parseSpokenCount('two')).toBe(2);
    expect(parseSpokenCount('3')).toBe(3);
    expect(parseSpokenCount('none')).toBe(0);
    expect(parseSpokenCount('zero.')).toBe(0);
    expect(parseSpokenCount('five')).toBe(5);
  });
  it('rejects ambiguous or out of range answers', () => {
    expect(parseSpokenCount('two or three')).toBeNull();
    expect(parseSpokenCount('seven')).toBeNull();
    expect(parseSpokenCount('')).toBeNull();
  });
});

describe('parseSpokenRayAnswer', () => {
  it('parses each answer kind', () => {
    expect(parseSpokenRayAnswer('yes', 'yesno')).toBe('yes');
    expect(parseSpokenRayAnswer('nope', 'yesno')).toBe('no');
    expect(parseSpokenRayAnswer('one', 'count')).toBe(1);
    expect(parseSpokenRayAnswer('e four', 'square_or_none')).toBe('e4');
    expect(parseSpokenRayAnswer('none', 'square_or_none')).toBe('none');
    expect(parseSpokenRayAnswer('banana', 'square_or_none')).toBeNull();
  });
});
