// ROUND 2 ACCEPTANCE SPEC (written by Claude). Antigravity: make these pass by
// implementing coordinateLock.ts, nameSquare.ts and geometryLink.ts. Do not edit this
// file; add your own extra tests in separate files.

import { describe, expect, it } from 'vitest';
import type { Square } from '../db/schema';
import { isBishopLinked, isKnightLinked } from '../engine/geometry';
import { seededRng } from '../engine/rng';
import { makeCtx } from '../test/drillContext';
import { makeRun } from '../test/factories';
import { coordinateLockDrill, type CoordinatePrompt } from './coordinateLock';
import { createGeometryDrill, type GeometryPrompt } from './geometryLink';
import { nameSquareDrill, type NamePrompt } from './nameSquare';

describe('coordinateLockDrill', () => {
  const d = coordinateLockDrill;
  const p: CoordinatePrompt = { key: 'black:e3', square: 'e3', orientation: 'black' };

  it('grades with the inversion classifier', () => {
    expect(d.grade(p, 'e3')).toMatchObject({ isCorrect: true, expected: 'e3', errorType: 'none', feedback: null });
    expect(d.grade(p, 'e6')).toEqual({
      isCorrect: false,
      expected: 'e3',
      errorType: 'rank_flip',
      ambiguous: false,
      feedback: 'Rank flip: clicked e6 instead of e3',
    });
    expect(d.grade({ ...p, square: 'e4' }, 'e5')).toMatchObject({ errorType: 'rank_flip', ambiguous: true });
    expect(d.grade(p, 'd6').errorType).toBe('full_180_flip');
  });

  it('logs orientation and squares', () => {
    expect(d.toLog(p, 'e6')).toEqual({ orientation: 'black', targetSquare: 'e3', userAnswer: 'e6' });
  });

  it('auto mode with no history is about 70% Black', () => {
    const rng = seededRng(10);
    let black = 0;
    let prev: CoordinatePrompt | null = null;
    for (let i = 0; i < 3000; i++) {
      const next: CoordinatePrompt = d.nextPrompt(makeCtx<CoordinatePrompt>({ rng, previous: prev }));
      if (prev) expect(next.square).not.toBe(prev.square);
      expect(next.key).toBe(`${next.orientation}:${next.square}`);
      if (next.orientation === 'black') black++;
      prev = next;
    }
    expect(black / 3000).toBeGreaterThan(0.67);
    expect(black / 3000).toBeLessThan(0.73);
  });

  it('honours a fixed ratio and an unlocked parity gate', () => {
    const rng = seededRng(11);
    for (let i = 0; i < 200; i++) {
      expect(d.nextPrompt(makeCtx<CoordinatePrompt>({ rng, settings: { forceBlackRatio: 0 } })).orientation).toBe('white');
    }
    const history = [
      ...makeRun(50, { drill: 'coordinate_lock', orientation: 'white', latencyMs: 900, inputMethod: 'pointer' }),
      ...makeRun(50, { drill: 'coordinate_lock', orientation: 'black', latencyMs: 950, inputMethod: 'pointer' }),
    ];
    let black = 0;
    for (let i = 0; i < 3000; i++) if (d.nextPrompt(makeCtx<CoordinatePrompt>({ rng, history })).orientation === 'black') black++;
    expect(black / 3000).toBeGreaterThan(0.47);
    expect(black / 3000).toBeLessThan(0.53);
  });

  it('weights squares by misses from the prompted orientation only', () => {
    // Many fresh black misses on a8; white history clean. Black prompts should over-sample a8.
    const history = [
      ...makeRun(64, { drill: 'coordinate_lock', orientation: 'white', square: 'h1' }),
      ...makeRun(10, { drill: 'coordinate_lock', orientation: 'black', square: 'a8', correct: 0 }),
    ];
    const rng = seededRng(12);
    let blackA8 = 0;
    let blackN = 0;
    let whiteA8 = 0;
    let whiteN = 0;
    for (let i = 0; i < 4000; i++) {
      const q = d.nextPrompt(makeCtx<CoordinatePrompt>({ rng, history }));
      if (q.orientation === 'black') {
        blackN++;
        if (q.square === 'a8') blackA8++;
      } else {
        whiteN++;
        if (q.square === 'a8') whiteA8++;
      }
    }
    expect(blackA8 / blackN).toBeGreaterThan(0.12); // expected about 0.16 (uniform would be 0.016)
    expect(whiteA8 / whiteN).toBeLessThan(0.05);
  });
});

describe('nameSquareDrill', () => {
  const d = nameSquareDrill;
  const p: NamePrompt = { key: 'white:c4', square: 'c4', orientation: 'white' };

  it('grades with the inversion classifier', () => {
    expect(d.grade(p, 'c4')).toMatchObject({ isCorrect: true, expected: 'c4', errorType: 'none', feedback: null });
    expect(d.grade(p, 'f4')).toEqual({
      isCorrect: false,
      expected: 'c4',
      errorType: 'file_mirror',
      ambiguous: false,
      feedback: 'File mirror: you said f4, it was c4',
    });
  });

  it('prompts use its own history and never repeat', () => {
    const rng = seededRng(13);
    let prev: NamePrompt | null = null;
    for (let i = 0; i < 500; i++) {
      const q: NamePrompt = d.nextPrompt(makeCtx<NamePrompt>({ rng, previous: prev }));
      if (prev) expect(q.square).not.toBe(prev.square);
      prev = q;
    }
    expect(d.id).toBe('name_square');
    expect(d.toLog(p, 'f4')).toEqual({ orientation: 'white', targetSquare: 'c4', userAnswer: 'f4' });
  });
});

describe('geometry drill', () => {
  const linkedFor = (q: GeometryPrompt) => (q.piece === 'bishop' ? isBishopLinked(q.a, q.b) : isKnightLinked(q.a, q.b));

  it('mode fixes the piece; mixed is about half and half; about half are linked', () => {
    const rng = seededRng(14);
    for (const mode of ['bishop', 'knight'] as const) {
      const d = createGeometryDrill(mode);
      for (let i = 0; i < 200; i++) expect(d.nextPrompt(makeCtx<GeometryPrompt>({ rng })).piece).toBe(mode);
    }
    const d = createGeometryDrill('mixed');
    let bishops = 0;
    let linked = 0;
    let prev: GeometryPrompt | null = null;
    for (let i = 0; i < 3000; i++) {
      const q: GeometryPrompt = d.nextPrompt(makeCtx<GeometryPrompt>({ rng, previous: prev }));
      expect(q.linked).toBe(linkedFor(q));
      expect(q.key).toBe(`${q.piece}:${q.a}-${q.b}`);
      if (prev) expect(q.key).not.toBe(prev.key);
      if (q.piece === 'bishop') bishops++;
      if (q.linked) linked++;
      prev = q;
    }
    expect(bishops / 3000).toBeGreaterThan(0.46);
    expect(bishops / 3000).toBeLessThan(0.54);
    expect(linked / 3000).toBeGreaterThan(0.46);
    expect(linked / 3000).toBeLessThan(0.54);
  });

  it('grades yes/no and explains misses', () => {
    const d = createGeometryDrill('mixed');
    const yes: GeometryPrompt = { key: 'bishop:b2-g7', piece: 'bishop', a: 'b2', b: 'g7', linked: true, trap: 'linked' };
    const no: GeometryPrompt = { key: 'bishop:b2-g6', piece: 'bishop', a: 'b2', b: 'g6', linked: false, trap: 'bishop_off_by_one' };
    expect(d.grade(yes, 'yes')).toMatchObject({ isCorrect: true, expected: 'yes', errorType: 'none', feedback: null });
    const miss = d.grade(no, 'yes');
    expect(miss).toMatchObject({ isCorrect: false, expected: 'no', errorType: 'other', ambiguous: false });
    expect(miss.feedback).toBeTruthy();
    expect(miss.feedback).toContain('b2');
    expect(d.toLog(no, 'yes')).toEqual({
      orientation: 'white',
      targetSquare: 'b2',
      secondarySquare: 'g6' as Square,
      pieceType: 'bishop',
      userAnswer: 'yes',
      meta: { trap: 'bishop_off_by_one', mode: 'mixed' },
    });
    expect(d.speak(yes)).toBe('Bishop, b2, g7');
  });
});
