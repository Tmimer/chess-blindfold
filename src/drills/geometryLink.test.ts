import { describe, expect, it } from 'vitest';
import { geometryFeedback } from './geometryLink';

describe('geometryFeedback', () => {
  it('explains linked and unlinked bishop pairs', () => {
    expect(geometryFeedback({ piece: 'bishop', a: 'b2', b: 'g7', linked: true })).toBe(
      'b2 and g7 are on the same diagonal (5 steps apart)',
    );
    expect(geometryFeedback({ piece: 'bishop', a: 'b2', b: 'g6', linked: false })).toBe(
      'b2 and g6 are not on a diagonal (5 files vs 4 ranks; different colours)',
    );
    expect(geometryFeedback({ piece: 'bishop', a: 'c1', b: 'e5', linked: false })).toBe(
      'c1 and e5 are not on a diagonal (2 files vs 4 ranks)',
    );
  });

  it('explains linked and unlinked knight pairs', () => {
    expect(geometryFeedback({ piece: 'knight', a: 'g1', b: 'f3', linked: true })).toBe(
      'g1 and f3 are a knight move apart',
    );
    expect(geometryFeedback({ piece: 'knight', a: 'e4', b: 'e6', linked: false })).toBe(
      'e4 and e6 are not a knight move apart (0 files, 2 ranks; a knight needs 1 and 2)',
    );
  });
});
