import { describe, expect, it } from 'vitest';
import type { AttemptLog } from '../db/schema';
import {
  DRILL_REVIEW_MAX,
  drillDueCounts,
  drillReviewQueue,
  dueDrillReviews,
  nextDrillDueAt,
  reviewKeyOf,
} from './drillReview';
import { startOfDayPlus } from './ghostReview';

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 7, 22, 0).getTime(); // a 22:00 miss

type A = Pick<AttemptLog, 'drill' | 'targetSquare' | 'secondarySquare' | 'orientation' | 'meta' | 'timestamp' | 'isCorrect'>;
const knight = (a: string, b: string, timestamp: number, isCorrect: boolean): A => ({
  drill: 'knight_route',
  targetSquare: a as AttemptLog['targetSquare'],
  secondarySquare: b as AttemptLog['targetSquare'],
  orientation: 'white',
  meta: { distance: 2, trap: 'none' },
  timestamp,
  isCorrect,
});

const RAY_FEN = '3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w - - 0 1';

describe('reviewKeyOf', () => {
  it('names the item each drill asked', () => {
    expect(reviewKeyOf({ drill: 'coordinate_lock', targetSquare: 'e4', orientation: 'black' })).toBe('coordinate_lock:black:e4');
    expect(reviewKeyOf({ drill: 'coordinate_lock', targetSquare: 'e4', orientation: 'white' })).toBe('coordinate_lock:white:e4');
    expect(reviewKeyOf({ drill: 'name_square', targetSquare: 'c6', orientation: 'black' })).toBe('name_square:black:c6');
    expect(reviewKeyOf(knight('a1', 'c2', 0, false))).toBe('knight_route:a1-c2');
    // Reversed pair: the same question.
    expect(reviewKeyOf(knight('c2', 'a1', 0, false))).toBe('knight_route:a1-c2');
    expect(
      reviewKeyOf({
        drill: 'slider_route',
        targetSquare: 'a1',
        secondarySquare: 'a8',
        orientation: 'white',
        meta: { piece: 'rook', blockers: ['a4', 'b2'] },
      }),
    ).toBe('slider_route:rook:a1-a8:a4,b2');
    expect(
      reviewKeyOf({ drill: 'relative_square', targetSquare: 'c6', orientation: 'black', meta: { kind: 'rank', relRank: 3, relFile: 3 } }),
    ).toBe('relative_square:black:rank:c6');
    expect(
      reviewKeyOf({ drill: 'ray_cast', targetSquare: 'f5', orientation: 'white', meta: { type: 'defended', fen: RAY_FEN } }),
    ).toBe('ray_cast:defended:3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w:f5');
    expect(
      reviewKeyOf({
        drill: 'ray_cast',
        targetSquare: 'c2',
        secondarySquare: 'f5',
        orientation: 'white',
        meta: { type: 'attacks', fen: RAY_FEN, target: 'f5' },
      }),
    ).toBe('ray_cast:attacks:3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w:c2-f5');
    expect(
      reviewKeyOf({ drill: 'ray_cast', targetSquare: 'g1', orientation: 'white', meta: { type: 'hanging', fen: RAY_FEN } }),
    ).toBe('ray_cast:hanging:3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w:white');
    expect(
      reviewKeyOf({ drill: 'ray_cast', targetSquare: 'g1', orientation: 'white', meta: { type: 'can_check', fen: RAY_FEN } }),
    ).toBe('ray_cast:can_check:3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w');
  });

  it('is null for other drills and for logs without the details', () => {
    expect(reviewKeyOf({ drill: 'color_parity', targetSquare: 'e4', orientation: 'white' })).toBeNull();
    expect(reviewKeyOf({ drill: 'geometry_link', targetSquare: 'e4', orientation: 'white' })).toBeNull();
    expect(reviewKeyOf({ drill: 'knight_route', targetSquare: 'e4', orientation: 'white' })).toBeNull();
    expect(reviewKeyOf({ drill: 'slider_route', targetSquare: 'a1', secondarySquare: 'a8', orientation: 'white', meta: {} })).toBeNull();
    expect(reviewKeyOf({ drill: 'relative_square', targetSquare: 'c6', orientation: 'black' })).toBeNull();
    // Pre-M7 ray_cast 'attacks' log without target / secondarySquare: safely skipped.
    expect(reviewKeyOf({ drill: 'ray_cast', targetSquare: 'c2', orientation: 'white', meta: { type: 'attacks', fen: RAY_FEN } })).toBeNull();
    // Invalid FEN, missing piece, king on defended, or wrong king on can_check.
    expect(reviewKeyOf({ drill: 'ray_cast', targetSquare: 'f5', orientation: 'white', meta: { type: 'defended', fen: 'bad fen' } })).toBeNull();
    expect(reviewKeyOf({ drill: 'ray_cast', targetSquare: 'a1', orientation: 'white', meta: { type: 'defended', fen: RAY_FEN } })).toBeNull();
    expect(reviewKeyOf({ drill: 'ray_cast', targetSquare: 'g1', orientation: 'white', meta: { type: 'pinned', fen: RAY_FEN } })).toBeNull();
    expect(reviewKeyOf({ drill: 'ray_cast', targetSquare: 'g8', orientation: 'white', meta: { type: 'can_check', fen: RAY_FEN } })).toBeNull();
    expect(reviewKeyOf({ drill: 'ray_cast', targetSquare: 'e4', secondarySquare: 'f5', orientation: 'white', meta: { type: 'attacks', fen: RAY_FEN } })).toBeNull();
  });

  it('R34.1: rejects malformed or mismatched logs so unreviewable items never get stuck in the due list', () => {
    expect(reviewKeyOf(knight('a1', 'a1', 0, false))).toBeNull();
    expect(reviewKeyOf(knight('a1', 'z9', 0, false))).toBeNull();
    expect(
      reviewKeyOf({
        drill: 'slider_route',
        targetSquare: 'a1',
        secondarySquare: 'a8',
        orientation: 'white',
        meta: { piece: 'king', blockers: ['a4'] },
      }),
    ).toBeNull();
    expect(
      reviewKeyOf({
        drill: 'slider_route',
        targetSquare: 'a1',
        secondarySquare: 'a8',
        orientation: 'white',
        meta: { piece: 'rook', blockers: ['z9'] },
      }),
    ).toBeNull();
    expect(
      reviewKeyOf({
        drill: 'slider_route',
        targetSquare: 'a1',
        secondarySquare: 'a1',
        orientation: 'white',
        meta: { piece: 'rook', blockers: ['a4'] },
      }),
    ).toBeNull();
    expect(
      reviewKeyOf({
        drill: 'relative_square',
        targetSquare: 'c6',
        orientation: 'black',
        meta: { kind: 'rank' },
      }),
    ).toBeNull();
    expect(
      reviewKeyOf({
        drill: 'relative_square',
        targetSquare: 'c6',
        orientation: 'black',
        meta: { kind: 'rank', relRank: 9, relFile: 3 },
      }),
    ).toBeNull();
    // Black's 4th rank c-file is c5, not c6.
    expect(
      reviewKeyOf({
        drill: 'relative_square',
        targetSquare: 'c6',
        orientation: 'black',
        meta: { kind: 'rank', relRank: 4, relFile: 3 },
      }),
    ).toBeNull();
  });
});

describe('drillReviewQueue', () => {
  it('a miss is due from midnight the next day', () => {
    const q = drillReviewQueue([knight('a1', 'c2', T0, false)]);
    expect(q).toHaveLength(1);
    expect(q[0]!.stage).toBe(0);
    expect(q[0]!.dueAt).toBe(startOfDayPlus(T0, 1));
    expect(q[0]!.source.targetSquare).toBe('a1');
  });

  it('passing when due moves to 3 days, then 7, then retires; early passes earn nothing', () => {
    const due1 = startOfDayPlus(T0, 1);
    let h: A[] = [knight('a1', 'c2', T0, false), knight('a1', 'c2', T0 + 60_000, true)];
    expect(drillReviewQueue(h)[0]!.stage).toBe(0);
    h = [...h, knight('c2', 'a1', due1 + 1000, true)];
    expect(drillReviewQueue(h)[0]).toMatchObject({ stage: 1, dueAt: startOfDayPlus(due1 + 1000, 3) });
    const due3 = startOfDayPlus(due1 + 1000, 3);
    h = [...h, knight('a1', 'c2', due3 + 1000, true)];
    expect(drillReviewQueue(h)[0]).toMatchObject({ stage: 2, dueAt: startOfDayPlus(due3 + 1000, 7) });
    h = [...h, knight('a1', 'c2', startOfDayPlus(due3 + 1000, 7) + 1000, true)];
    expect(drillReviewQueue(h)).toEqual([]);
  });

  it('a miss resets the item, at any stage', () => {
    const due1 = startOfDayPlus(T0, 1);
    const h = [knight('a1', 'c2', T0, false), knight('a1', 'c2', due1 + 1000, true), knight('a1', 'c2', due1 + 2000, false)];
    expect(drillReviewQueue(h)[0]).toMatchObject({ stage: 0, dueAt: startOfDayPlus(due1 + 2000, 1) });
  });

  it('a right answer to an item never missed adds nothing', () => {
    expect(drillReviewQueue([knight('a1', 'c2', T0, true)])).toEqual([]);
  });
});

describe('due lists', () => {
  it('per drill, most overdue first, capped', () => {
    const h: A[] = [];
    const files = 'abcdefgh';
    for (let i = 0; i < 30; i++) h.push(knight(`${files[i % 8]}${1 + Math.floor(i / 8)}`, 'h8', T0 + i * DAY, false));
    h.push({ drill: 'relative_square', targetSquare: 'c6', orientation: 'black', meta: { kind: 'rank', relRank: 3, relFile: 3 }, timestamp: T0, isCorrect: false });
    h.push({ drill: 'coordinate_lock', targetSquare: 'e4', orientation: 'black', timestamp: T0, isCorrect: false });
    h.push({ drill: 'coordinate_lock', targetSquare: 'e4', orientation: 'white', timestamp: T0, isCorrect: false });
    h.push({ drill: 'name_square', targetSquare: 'b7', orientation: 'black', timestamp: T0, isCorrect: false });
    h.push({ drill: 'ray_cast', targetSquare: 'f5', orientation: 'white', meta: { type: 'defended', fen: RAY_FEN }, timestamp: T0, isCorrect: false });
    const q = drillReviewQueue(h);
    const now = T0 + 40 * DAY;
    const due = dueDrillReviews(q, 'knight_route', now);
    expect(due).toHaveLength(DRILL_REVIEW_MAX);
    expect(due[0]!.source.targetSquare).toBe('a1');
    expect(drillDueCounts(q, now)).toEqual({
      coordinate_lock: 2,
      name_square: 1,
      knight_route: 30,
      slider_route: 0,
      relative_square: 1,
      ray_cast: 1,
    });
    expect(drillDueCounts(q, T0)).toEqual({
      coordinate_lock: 0,
      name_square: 0,
      knight_route: 0,
      slider_route: 0,
      relative_square: 0,
      ray_cast: 0,
    });
    expect(nextDrillDueAt(q, T0)).toBe(startOfDayPlus(T0, 1));
    expect(nextDrillDueAt(q, now)).toBeNull();
  });
});
