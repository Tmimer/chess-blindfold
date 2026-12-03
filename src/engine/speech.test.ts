import { describe, expect, it } from 'vitest';
import { canSpeak, speak, spokenSan } from './speech';

describe('spokenSan', () => {
  it('speaks standard tactical and positional SAN moves', () => {
    expect(spokenSan('Nxf7+')).toBe('Knight takes f7, check');
    expect(spokenSan('O-O')).toBe('castles kingside');
    expect(spokenSan('O-O-O')).toBe('castles queenside');
    expect(spokenSan('exd8=Q#')).toBe('e takes d8, promotes to queen, checkmate');
    expect(spokenSan('Rab8')).toBe('Rook a b8');
    expect(spokenSan('Kh1')).toBe('King h1');
    expect(spokenSan('e4')).toBe('e4');
  });

  it('handles zero-castling, annotations, disambiguation, and unmatched strings', () => {
    expect(spokenSan('0-0#')).toBe('castles kingside, checkmate');
    expect(spokenSan('0-0-0+')).toBe('castles queenside, check');
    expect(spokenSan('Nxf7!?')).toBe('Knight takes f7');
    expect(spokenSan('e8=N')).toBe('e8, promotes to knight');
    expect(spokenSan('invalid')).toBe('invalid');
  });
});

describe('speak', () => {
  it('does not throw in Node when speechSynthesis is absent', () => {
    expect(canSpeak()).toBe(false);
    expect(() => speak('test')).not.toThrow();
  });
});
