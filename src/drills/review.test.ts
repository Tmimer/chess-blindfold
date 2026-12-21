import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../db/schema';
import { seededRng } from '../engine/rng';
import { SLIDER_NEVER } from '../engine/sliderRoute';
import { coordinateLockDrill } from './coordinateLock';
import { createKnightRouteDrill, type KnightRoutePrompt } from './knightRoute';
import { nameSquareDrill } from './nameSquare';
import { createRelativeSquareDrill } from './relativeSquare';
import {
  coordinateLockPromptFrom,
  knightPromptFrom,
  nameSquarePromptFrom,
  relativePromptFrom,
  sliderPromptFrom,
  withReview,
} from './review';
import { createSliderRouteDrill } from './sliderRoute';

describe('prompts rebuilt from a missed attempt', () => {
  it('knight: the same pair, same direction', () => {
    expect(knightPromptFrom({ drill: 'knight_route', targetSquare: 'a1', secondarySquare: 'b2', orientation: 'white' })).toMatchObject({
      a: 'a1',
      b: 'b2',
      distance: 4,
    });
    expect(knightPromptFrom({ drill: 'knight_route', targetSquare: 'a1', orientation: 'white' })).toBeNull();
    expect(knightPromptFrom({ drill: 'knight_route', targetSquare: 'a1', secondarySquare: 'a1', orientation: 'white' })).toBeNull();
  });

  it('slider: distance and kind recomputed', () => {
    const p = sliderPromptFrom({
      drill: 'slider_route',
      targetSquare: 'c1',
      secondarySquare: 'c8',
      orientation: 'white',
      meta: { piece: 'bishop', blockers: ['e3'], distance: 3 },
    });
    // c1 and c8 differ in colour: a bishop never gets there, whatever the log said.
    expect(p).toMatchObject({ piece: 'bishop', from: 'c1', to: 'c8', distance: SLIDER_NEVER, kind: 'never', blockers: ['e3'] });
    expect(sliderPromptFrom({ drill: 'slider_route', targetSquare: 'c1', secondarySquare: 'c8', orientation: 'white', meta: { piece: 'king', blockers: [] } })).toBeNull();
    expect(sliderPromptFrom({ drill: 'slider_route', targetSquare: 'a1', secondarySquare: 'a1', orientation: 'white', meta: { piece: 'rook', blockers: ['a4'] } })).toBeNull();
  });

  it("relative: Black's 3rd rank, c-file is c6", () => {
    const p = relativePromptFrom({ drill: 'relative_square', targetSquare: 'c6', orientation: 'black', meta: { kind: 'rank', relRank: 3, relFile: 3 } });
    expect(p?.square).toBe('c6');
    expect(relativePromptFrom({ drill: 'relative_square', targetSquare: 'c6', orientation: 'black', meta: { kind: 'rank', relRank: 9, relFile: 3 } })).toBeNull();
    expect(relativePromptFrom({ drill: 'relative_square', targetSquare: 'c6', orientation: 'black', meta: { kind: 'rank', relRank: 4, relFile: 3 } })).toBeNull();
  });

  it('coordinate lock and name square: same square and orientation', () => {
    expect(coordinateLockPromptFrom({ drill: 'coordinate_lock', targetSquare: 'e4', orientation: 'black' })).toEqual({
      key: 'black:e4',
      square: 'e4',
      orientation: 'black',
    });
    expect(coordinateLockPromptFrom({ drill: 'name_square', targetSquare: 'e4', orientation: 'black' })).toBeNull();
    expect(coordinateLockPromptFrom({ drill: 'coordinate_lock', targetSquare: 'z9' as 'a1', orientation: 'white' })).toBeNull();

    expect(nameSquarePromptFrom({ drill: 'name_square', targetSquare: 'c6', orientation: 'black' })).toEqual({
      key: 'black:c6',
      square: 'c6',
      orientation: 'black',
    });
    expect(nameSquarePromptFrom({ drill: 'coordinate_lock', targetSquare: 'c6', orientation: 'black' })).toBeNull();
  });
});

describe('withReview', () => {
  const ctx = (previous: ReturnType<typeof knightPromptFrom>) => ({
    history: [],
    previous,
    rng: seededRng(7),
    settings: { ...DEFAULT_SETTINGS, id: 'default' as const },
  });

  it('asks the review prompts in order, then the usual ones', () => {
    const p1 = knightPromptFrom({ drill: 'knight_route', targetSquare: 'a1', secondarySquare: 'b2', orientation: 'white' })!;
    const p2 = knightPromptFrom({ drill: 'knight_route', targetSquare: 'g7', secondarySquare: 'h8', orientation: 'white' })!;
    const def = withReview(createKnightRouteDrill(), [p1, p2]);
    expect(def.nextPrompt(ctx(null))).toEqual(p1);
    expect(def.nextPrompt(ctx(p1))).toEqual(p2);
    const after = def.nextPrompt(ctx(p2));
    expect([p1.key, p2.key]).not.toContain(after.key);
    // And it stays on the usual prompts.
    expect([p1.key, p2.key]).not.toContain(def.nextPrompt(ctx(after)).key);
  });

  it('marks review answers in the log; grading is unchanged', () => {
    const p1 = knightPromptFrom({ drill: 'knight_route', targetSquare: 'a1', secondarySquare: 'b2', orientation: 'white' })!;
    const base = createKnightRouteDrill();
    const def = withReview(base, [p1]);
    expect(def.toLog(p1, 4).meta).toMatchObject({ review: true, distance: 4 });
    expect(def.grade(p1, 4)).toEqual(base.grade(p1, 4));
    const other = knightPromptFrom({ drill: 'knight_route', targetSquare: 'a1', secondarySquare: 'c2', orientation: 'white' })!;
    expect(def.toLog(other, 1).meta?.review).toBeUndefined();
  });

  it('works for all non-chess.js review drills', () => {
    const s = sliderPromptFrom({ drill: 'slider_route', targetSquare: 'a1', secondarySquare: 'a8', orientation: 'white', meta: { piece: 'rook', blockers: ['a4'] } })!;
    const sDef = withReview(createSliderRouteDrill(), [s]);
    expect(sDef.nextPrompt({ ...ctx(null), previous: null })).toEqual(s);
    const r = relativePromptFrom({ drill: 'relative_square', targetSquare: 'c6', orientation: 'black', meta: { kind: 'rank', relRank: 3, relFile: 3 } })!;
    const rDef = withReview(createRelativeSquareDrill(), [r]);
    expect(rDef.nextPrompt({ ...ctx(null), previous: null })).toEqual(r);
    const c = coordinateLockPromptFrom({ drill: 'coordinate_lock', targetSquare: 'd5', orientation: 'black' })!;
    const cDef = withReview(coordinateLockDrill, [c]);
    expect(cDef.nextPrompt({ ...ctx(null), previous: null })).toEqual(c);
    expect(cDef.toLog(c, 'd5').meta).toEqual({ review: true });
    const n = nameSquarePromptFrom({ drill: 'name_square', targetSquare: 'f3', orientation: 'black' })!;
    const nDef = withReview(nameSquareDrill, [n]);
    expect(nDef.nextPrompt({ ...ctx(null), previous: null })).toEqual(n);
    expect(nDef.toLog(n, 'f3').meta).toEqual({ review: true });
  });

  it('R34.1: does not re-enter the review list or tag review:true when a post-review prompt shares a key with a reviewed item', () => {
    const p1 = knightPromptFrom({ drill: 'knight_route', targetSquare: 'a1', secondarySquare: 'b2', orientation: 'white' })!;
    const p2 = knightPromptFrom({ drill: 'knight_route', targetSquare: 'g7', secondarySquare: 'h8', orientation: 'white' })!;
    const stub = { ...createKnightRouteDrill(), nextPrompt: () => ({ ...p1 }) };
    const def = withReview<KnightRoutePrompt, number>(stub, [p1, p2]);
    const r1 = def.nextPrompt(ctx(null));
    expect(r1).toEqual(p1);
    expect(def.toLog(r1, 4).meta?.review).toBe(true);
    const r2 = def.nextPrompt(ctx(r1));
    expect(r2).toEqual(p2);
    expect(def.toLog(r2, 4).meta?.review).toBe(true);
    const r3 = def.nextPrompt(ctx(r2));
    expect(r3.key).toBe(p1.key);
    expect(def.toLog(r3, 4).meta?.review).toBeUndefined();
    const r4 = def.nextPrompt(ctx(r3));
    expect(r4.key).toBe(p1.key);
  });
});
