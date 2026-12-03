import { describe, expect, it } from 'vitest';
import { boardMoveToUci, legalDests } from './chess';

describe('legalDests and boardMoveToUci', () => {
  it('computes legal destinations per origin square', () => {
    const dests = legalDests('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(dests.get('e2')).toEqual(['e3', 'e4']);
    expect(dests.get('g1')).toEqual(['f3', 'h3']);
    expect(dests.get('e1')).toBeUndefined();
  });

  it('auto-promotes pawns reaching the back rank and deduplicates promotion dests', () => {
    const promo = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    const dests = legalDests(promo);
    expect(dests.get('e7')).toEqual(['e8']);
    expect(boardMoveToUci(promo, 'e7', 'e8')).toBe('e7e8q');
    expect(boardMoveToUci(promo, 'e1', 'd1')).toBe('e1d1');
  });
});
