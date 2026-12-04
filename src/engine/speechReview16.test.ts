import { describe, expect, it } from 'vitest';
import { speechFallbackMs } from './speech';

describe('speechFallbackMs (R16 review)', () => {
  it('allows long Ray-Casting spoken prompts > 8 s without cutting off at 2.5 s, bounded at 18 s', () => {
    const longPrompt =
      'White: king g1, rook d1, bishop c2, knight f5, pawn e4. Black: king g8, queen d8, rook a8, bishop f8, knight c6. Is the white knight on f5 defended?';
    expect(longPrompt.length).toBeGreaterThan(140);
    expect(speechFallbackMs(longPrompt)).toBeGreaterThan(8000);
    expect(speechFallbackMs('a'.repeat(500))).toBeLessThanOrEqual(18_000);
    expect(speechFallbackMs('e4')).toBeGreaterThanOrEqual(400);
  });
});
