import { describe, expect, it } from 'vitest';
import type { Square } from '../db/schema';
import { ALL_SQUARES, getSquareColor, isKnightLinked } from './geometry';
import {
  classifyKnightPair,
  knightDistance,
  knightNeighbors,
  knightParityHint,
  knightRoute,
  knightRouteExplanation,
  pairAtDistance,
  pairsAtDistance,
  trapPair,
} from './knightRoute';
import { seededRng } from './rng';

describe('knightDistance', () => {
  it('knows the classic values', () => {
    expect(knightDistance('e4', 'e4')).toBe(0);
    expect(knightDistance('g1', 'f3')).toBe(1);
    expect(knightDistance('e4', 'e5')).toBe(3);
    expect(knightDistance('e4', 'f5')).toBe(2);
    expect(knightDistance('a1', 'b2')).toBe(4); // the corner trap
    expect(knightDistance('h8', 'g7')).toBe(4);
    expect(knightDistance('a1', 'h8')).toBe(6);
    expect(knightDistance('b2', 'c3')).toBe(2); // not a corner, so no trap
  });

  it('is symmetric, never above 6, and its parity matches the square colours', () => {
    for (const a of ALL_SQUARES) {
      for (const b of ALL_SQUARES) {
        const d = knightDistance(a, b);
        expect(d).toBe(knightDistance(b, a));
        expect(d).toBeLessThanOrEqual(6);
        expect(d % 2 === 0).toBe(getSquareColor(a) === getSquareColor(b));
      }
    }
  });

  it('is 1 exactly for knight-linked pairs', () => {
    for (const a of ALL_SQUARES) {
      for (const b of ALL_SQUARES) {
        expect(knightDistance(a, b) === 1).toBe(isKnightLinked(a, b));
      }
    }
  });
});

describe('knightRoute', () => {
  it('is a legal shortest route with both ends', () => {
    for (const [a, b] of [['a1', 'b2'], ['a1', 'h8'], ['e4', 'e5'], ['c3', 'c3']] as [Square, Square][]) {
      const r = knightRoute(a, b);
      expect(r[0]).toBe(a);
      expect(r[r.length - 1]).toBe(b);
      expect(r.length - 1).toBe(knightDistance(a, b));
      for (let i = 1; i < r.length; i++) expect(knightNeighbors(r[i - 1]!)).toContain(r[i]);
    }
  });

  it('is deterministic', () => {
    expect(knightRoute('a1', 'b2')).toEqual(knightRoute('a1', 'b2'));
  });
});

describe('pairs and traps', () => {
  it('classifies corner diagonals, touching squares and the rest', () => {
    expect(classifyKnightPair('a1', 'b2')).toBe('corner_diagonal');
    expect(classifyKnightPair('g7', 'h8')).toBe('corner_diagonal');
    expect(classifyKnightPair('a1', 'a2')).toBe('adjacent');
    expect(classifyKnightPair('d4', 'e5')).toBe('adjacent');
    expect(classifyKnightPair('d4', 'f6')).toBe('none');
  });

  it('every distance 1..6 has pairs, and the sampler returns the asked distance', () => {
    const rng = seededRng(3);
    for (let d = 1; d <= 6; d++) {
      expect(pairsAtDistance(d)).toBeGreaterThan(0);
      for (let i = 0; i < 20; i++) {
        const [a, b] = pairAtDistance(rng, d);
        expect(a).not.toBe(b);
        expect(knightDistance(a, b)).toBe(d);
      }
    }
    expect(pairsAtDistance(7)).toBe(0);
    expect(() => pairAtDistance(rng, 7)).toThrow();
  });

  it('trap pairs are what they say', () => {
    const rng = seededRng(4);
    for (let i = 0; i < 30; i++) {
      const [a, b] = trapPair(rng, 'corner_diagonal');
      expect(classifyKnightPair(a, b)).toBe('corner_diagonal');
      expect(knightDistance(a, b)).toBe(4);
      const [c, e] = trapPair(rng, 'adjacent');
      expect(classifyKnightPair(c, e)).toBe('adjacent');
      expect([2, 3]).toContain(knightDistance(c, e));
    }
  });
});

describe('explanations', () => {
  it('ties the parity to the square colours', () => {
    expect(knightParityHint('a1', 'b2')).toMatch(/same colour.*even/);
    expect(knightParityHint('e4', 'e5')).toMatch(/different colours.*odd/);
  });

  it('gives the count and a route', () => {
    const text = knightRouteExplanation('a1', 'b2');
    expect(text).toMatch(/^a1 to b2 is 4 moves: a1–[a-h][1-8]–[a-h][1-8]–[a-h][1-8]–b2 \(same colour/);
    expect(knightRouteExplanation('g1', 'f3')).toMatch(/is 1 move:/);
  });
});
