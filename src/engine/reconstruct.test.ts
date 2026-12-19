import { describe, expect, it } from 'vitest';
import { START_FEN } from './blindGame';
import { gradeReconstruction, placementFromFen, placementToFen, type Placement } from './reconstruct';

const KQK = '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1';

describe('placementFromFen', () => {
  it('reads every piece', () => {
    const p = placementFromFen(START_FEN);
    expect(Object.keys(p)).toHaveLength(32);
    expect(p.e1).toBe('wK');
    expect(p.d8).toBe('bQ');
    expect(p.e4).toBeUndefined();
    expect(placementFromFen(KQK)).toEqual({ e8: 'bK', d2: 'wQ', e1: 'wK' });
  });
});

describe('gradeReconstruction', () => {
  it('a perfect rebuild', () => {
    const g = gradeReconstruction(START_FEN, placementFromFen(START_FEN));
    expect(g.perfect).toBe(true);
    expect(g.accuracy).toBe(1);
    expect(g.correct).toHaveLength(32);
  });

  it('separates displaced, wrong, missing and phantom', () => {
    const placed: Placement = {
      e8: 'bK', // correct
      d3: 'wQ', // displaced from d2 (distance 1)
      e1: 'wR', // wrong piece on e1 (was wK)
      a7: 'bP', // phantom
    };
    const g = gradeReconstruction(KQK, placed);
    expect(g.correct).toEqual(['e8']);
    expect(g.displaced).toEqual([{ piece: 'wQ', actual: 'd2', placed: 'd3', distance: 1 }]);
    expect(g.wrong).toEqual([{ square: 'e1', expected: 'wK', got: 'wR' }]);
    expect(g.missing).toEqual([]);
    expect(g.phantom).toEqual([{ square: 'a7', piece: 'bP' }]);
    // 1 right out of 3 real pieces + 1 invented one (the extra piece was free before the 2026-12-19 audit).
    expect(g.accuracy).toBeCloseTo(1 / 4);
    expect(g.perfect).toBe(false);
  });

  it('pairs displaced pieces by nearest distance', () => {
    // Two white rooks on a1 and h1; user put them on a2 and g1 (each one step off).
    const fen = '4k3/8/8/8/8/8/8/R3K2R w - - 0 1';
    const g = gradeReconstruction(fen, { e8: 'bK', e1: 'wK', a2: 'wR', g1: 'wR' });
    expect(g.displaced).toEqual([
      { piece: 'wR', actual: 'a1', placed: 'a2', distance: 1 },
      { piece: 'wR', actual: 'h1', placed: 'g1', distance: 1 },
    ]);
    expect(g.missing).toEqual([]);
    expect(g.phantom).toEqual([]);
  });

  it('an empty answer misses everything', () => {
    const g = gradeReconstruction(KQK, {});
    expect(g.accuracy).toBe(0);
    expect(g.missing.map((m) => m.square)).toEqual(['e1', 'd2', 'e8']);
  });
});

describe('placementToFen', () => {
  it('round-trips the board part', () => {
    expect(placementToFen(placementFromFen(START_FEN)).split(' ')[0]).toBe(START_FEN.split(' ')[0]);
    expect(placementToFen({})).toBe('8/8/8/8/8/8/8/8 w - - 0 1');
    expect(placementToFen({ e8: 'bK', d2: 'wQ', e1: 'wK' })).toBe('4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1');
  });
});
