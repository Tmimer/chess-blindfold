import { describe, expect, it } from 'vitest';
import type { Square } from '../db/schema';
import {
  ALL_SQUARES,
  chebyshev,
  classifyCoordinateError,
  coordsToSquare,
  getSquareColor,
  isBishopLinked,
  isKnightLinked,
  isSquare,
  parityHint,
  raysFrom,
  screenToSquare,
  squareToCoords,
  squareToScreen,
  squaresBetween,
} from './geometry';

describe('squares and coordinates', () => {
  it('has 64 unique squares in a1..h8 order', () => {
    expect(ALL_SQUARES).toHaveLength(64);
    expect(new Set(ALL_SQUARES).size).toBe(64);
    expect(ALL_SQUARES[0]).toBe('a1');
    expect(ALL_SQUARES[7]).toBe('h1');
    expect(ALL_SQUARES[63]).toBe('h8');
  });

  it('maps a1 and h8 to the corners', () => {
    expect(squareToCoords('a1')).toEqual({ file: 0, rank: 0 });
    expect(squareToCoords('h8')).toEqual({ file: 7, rank: 7 });
    expect(squareToCoords('e4')).toEqual({ file: 4, rank: 3 });
  });

  it('round-trips every square', () => {
    for (const sq of ALL_SQUARES) {
      const { file, rank } = squareToCoords(sq);
      expect(coordsToSquare(file, rank)).toBe(sq);
    }
  });

  it('rejects bad input', () => {
    expect(isSquare('i1')).toBe(false);
    expect(isSquare('a9')).toBe(false);
    expect(isSquare('A1')).toBe(false);
    expect(isSquare('e4 ')).toBe(false);
    expect(() => squareToCoords('z9' as Square)).toThrow();
    expect(() => coordsToSquare(8, 0)).toThrow();
    expect(() => coordsToSquare(0, -1)).toThrow();
  });
});

describe('getSquareColor', () => {
  it('knows the anchors', () => {
    expect(getSquareColor('a1')).toBe('dark');
    expect(getSquareColor('h1')).toBe('light');
    expect(getSquareColor('a8')).toBe('light');
    expect(getSquareColor('h8')).toBe('dark');
    expect(getSquareColor('d1')).toBe('light'); // white queen on her colour
    expect(getSquareColor('d8')).toBe('dark'); // black queen on hers
    expect(getSquareColor('e4')).toBe('light');
    expect(getSquareColor('f6')).toBe('dark');
  });

  it('is 32/32 and alternates', () => {
    expect(ALL_SQUARES.filter((s) => getSquareColor(s) === 'dark')).toHaveLength(32);
    expect(getSquareColor('c3')).not.toBe(getSquareColor('c4'));
    expect(getSquareColor('c3')).not.toBe(getSquareColor('d3'));
    expect(getSquareColor('c3')).toBe(getSquareColor('d4'));
  });

  it('parity hint states the right colour', () => {
    expect(parityHint('f6')).toBe('f-file: odd ranks are light, so f6 (even) is dark');
    expect(parityHint('a1')).toBe('a-file: odd ranks are dark, so a1 (odd) is dark');
    for (const sq of ALL_SQUARES) expect(parityHint(sq).endsWith(getSquareColor(sq))).toBe(true);
  });
});

describe('classifyCoordinateError', () => {
  const c = classifyCoordinateError;

  it('exact match is none', () => {
    expect(c('e3', 'e3')).toEqual({ type: 'none', ambiguous: false });
  });

  it('detects the clear perspective errors', () => {
    expect(c('e3', 'e6')).toEqual({ type: 'rank_flip', ambiguous: false });
    expect(c('c4', 'f4')).toEqual({ type: 'file_mirror', ambiguous: false });
    expect(c('c3', 'f6')).toEqual({ type: 'full_180_flip', ambiguous: false });
    expect(c('a1', 'h8')).toEqual({ type: 'full_180_flip', ambiguous: false });
    expect(c('b7', 'b2')).toEqual({ type: 'rank_flip', ambiguous: false });
  });

  it('flags the centre overlaps as ambiguous', () => {
    expect(c('e4', 'e5')).toEqual({ type: 'rank_flip', ambiguous: true });
    expect(c('d3', 'e3')).toEqual({ type: 'file_mirror', ambiguous: true });
    expect(c('d4', 'e5')).toEqual({ type: 'full_180_flip', ambiguous: true });
    expect(c('e4', 'd5')).toEqual({ type: 'full_180_flip', ambiguous: true });
  });

  it('adjacent slips and others', () => {
    expect(c('e3', 'e4')).toEqual({ type: 'adjacent_slip', ambiguous: false });
    expect(c('e3', 'f4')).toEqual({ type: 'adjacent_slip', ambiguous: false });
    expect(c('a1', 'b2')).toEqual({ type: 'adjacent_slip', ambiguous: false });
    expect(c('e3', 'g5')).toEqual({ type: 'other', ambiguous: false });
    expect(c('a1', 'a3')).toEqual({ type: 'other', ambiguous: false });
  });

  it('is total: every pair gets exactly one type, ambiguous only on flips at distance 1', () => {
    for (const t of ALL_SQUARES) {
      for (const k of ALL_SQUARES) {
        const r = c(t, k);
        if (t === k) expect(r.type).toBe('none');
        else expect(r.type).not.toBe('none');
        if (r.ambiguous) {
          expect(['rank_flip', 'file_mirror', 'full_180_flip']).toContain(r.type);
          expect(chebyshev(t, k)).toBe(1);
        }
      }
    }
  });

  it('a Black-perspective screen misread is a 180 flip', () => {
    // User reads the flipped board as if it were White's: clicks where the target would be for White.
    for (const target of ALL_SQUARES) {
      const whereWhiteWouldDrawIt = squareToScreen(target, 'white');
      const clicked = screenToSquare(whereWhiteWouldDrawIt, 'black');
      if (clicked !== target) expect(c(target, clicked).type).toBe('full_180_flip');
    }
  });
});

describe('piece links', () => {
  it('bishop', () => {
    expect(isBishopLinked('b2', 'g7')).toBe(true);
    expect(isBishopLinked('a8', 'h1')).toBe(true);
    expect(isBishopLinked('c1', 'h6')).toBe(true);
    expect(isBishopLinked('b2', 'g6')).toBe(false);
    expect(isBishopLinked('e4', 'e4')).toBe(false);
    expect(isBishopLinked('a1', 'a8')).toBe(false);
  });

  it('knight', () => {
    expect(isKnightLinked('g1', 'f3')).toBe(true);
    expect(isKnightLinked('b1', 'd2')).toBe(true);
    expect(isKnightLinked('e4', 'f6')).toBe(true);
    expect(isKnightLinked('e4', 'g6')).toBe(false);
    expect(isKnightLinked('e4', 'e6')).toBe(false);
    expect(isKnightLinked('e4', 'e4')).toBe(false);
  });

  it('links are symmetric', () => {
    for (const a of ALL_SQUARES) {
      for (const b of ALL_SQUARES) {
        expect(isBishopLinked(a, b)).toBe(isBishopLinked(b, a));
        expect(isKnightLinked(a, b)).toBe(isKnightLinked(b, a));
      }
    }
  });

  it('rays agree with the link predicates', () => {
    for (const a of ALL_SQUARES) {
      const bishop = new Set(raysFrom(a, 'bishop'));
      const knight = new Set(raysFrom(a, 'knight'));
      for (const b of ALL_SQUARES) {
        expect(bishop.has(b)).toBe(isBishopLinked(a, b));
        expect(knight.has(b)).toBe(isKnightLinked(a, b));
      }
    }
    expect(raysFrom('d4', 'bishop')).toHaveLength(13);
    expect(raysFrom('a1', 'bishop')).toHaveLength(7);
    expect(raysFrom('a1', 'knight').sort()).toEqual(['b3', 'c2']);
    expect(raysFrom('e4', 'knight')).toHaveLength(8);
  });

  it('squaresBetween', () => {
    expect(squaresBetween('b2', 'e5')).toEqual(['c3', 'd4']);
    expect(squaresBetween('e5', 'b2')).toEqual(['d4', 'c3']);
    expect(squaresBetween('b2', 'c3')).toEqual([]);
    expect(squaresBetween('b2', 'b5')).toEqual([]);
  });
});

describe('screen mapping', () => {
  it('white: a1 bottom-left, h8 top-right', () => {
    expect(squareToScreen('a1', 'white')).toEqual({ col: 0, row: 7 });
    expect(squareToScreen('h8', 'white')).toEqual({ col: 7, row: 0 });
  });

  it('black: h8 bottom-left, a1 top-right', () => {
    expect(squareToScreen('h8', 'black')).toEqual({ col: 0, row: 7 });
    expect(squareToScreen('a1', 'black')).toEqual({ col: 7, row: 0 });
    expect(squareToScreen('e1', 'black')).toEqual({ col: 3, row: 0 });
  });

  it('round-trips in both orientations', () => {
    for (const o of ['white', 'black'] as const) {
      for (const sq of ALL_SQUARES) expect(screenToSquare(squareToScreen(sq, o), o)).toBe(sq);
    }
  });
});
