import { describe, expect, it } from 'vitest';
import { dueCounts, dueReviews, nextDueAt, reviewQueue, reviewSummary, startOfDayPlus } from './ghostReview';
import { accuracyByMeta } from './replayStats';

// Local times, so the tests hold in any time zone.
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour, 0, 0).getTime();
const midnight = (day: number) => new Date(2026, 11, day, 0, 0, 0).getTime();

const miss = (puzzleId: string, t: number, extra: { boardless?: boolean; plies?: number } = {}) => ({
  puzzleId,
  timestamp: t,
  plies: extra.plies ?? 3,
  checkCorrect: true,
  moveCorrect: false,
  ...(extra.boardless ? { boardless: true } : {}),
});
const pass = (puzzleId: string, t: number, extra: { boardless?: boolean } = {}) => ({
  ...miss(puzzleId, t, extra),
  moveCorrect: true,
});

describe('startOfDayPlus', () => {
  it('counts calendar days from local midnight', () => {
    expect(startOfDayPlus(at(7, 22), 1)).toBe(midnight(8));
    expect(startOfDayPlus(at(7, 0), 3)).toBe(midnight(10));
    expect(startOfDayPlus(at(30, 9), 7)).toBe(new Date(2027, 0, 6).getTime());
  });
});

describe('reviewQueue', () => {
  it('a miss is due from midnight the next day, with the plies of the miss', () => {
    const q = reviewQueue([miss('p1', at(7, 22), { plies: 5 })]);
    expect(q).toEqual([{ puzzleId: 'p1', boardless: false, plies: 5, stage: 0, dueAt: midnight(8) }]);
    expect(dueReviews(q, false, at(7, 23))).toHaveLength(0);
    expect(dueReviews(q, false, midnight(8))).toHaveLength(1);
  });

  it('a wrong square check counts as a miss too', () => {
    const q = reviewQueue([{ ...pass('p1', at(7)), checkCorrect: false }]);
    expect(q).toHaveLength(1);
  });

  it('walks 1 -> 3 -> 7 days and retires after the 7-day review', () => {
    const h = [miss('p1', at(7)), pass('p1', at(8))];
    expect(reviewQueue(h)[0]).toMatchObject({ stage: 1, dueAt: midnight(11) });
    h.push(pass('p1', at(11)));
    expect(reviewQueue(h)[0]).toMatchObject({ stage: 2, dueAt: midnight(18) });
    h.push(pass('p1', at(18)));
    expect(reviewQueue(h)).toEqual([]);
  });

  it('a success before the item is due gives no credit', () => {
    const q = reviewQueue([miss('p1', at(7, 9)), pass('p1', at(7, 10))]);
    expect(q[0]).toMatchObject({ stage: 0, dueAt: midnight(8) });
  });

  it('a miss at any stage resets to 1 day', () => {
    const q = reviewQueue([miss('p1', at(7)), pass('p1', at(8)), pass('p1', at(11)), miss('p1', at(18), { plies: 1 })]);
    expect(q[0]).toMatchObject({ stage: 0, plies: 1, dueAt: midnight(19) });
  });

  it('a success without a prior miss adds nothing', () => {
    expect(reviewQueue([pass('p1', at(7))])).toEqual([]);
  });

  it('keeps board and no-board queues apart', () => {
    const q = reviewQueue([miss('p1', at(7)), pass('p1', at(8), { boardless: true })]);
    expect(q).toEqual([{ puzzleId: 'p1', boardless: false, plies: 3, stage: 0, dueAt: midnight(8) }]);
    expect(dueCounts(q, at(8))).toEqual({ board: 1, boardless: 0 });
  });

  it('orders by due time, then puzzle id; dueReviews keeps that order', () => {
    const q = reviewQueue([miss('b', at(7)), miss('a', at(7)), miss('c', at(5))]);
    expect(q.map((i) => i.puzzleId)).toEqual(['c', 'a', 'b']);
    expect(dueReviews(q, false, at(9)).map((i) => i.puzzleId)).toEqual(['c', 'a', 'b']);
  });

  it('nextDueAt gives the earliest future due time of a mode', () => {
    const q = reviewQueue([miss('a', at(7)), miss('b', at(9)), miss('c', at(9), { boardless: true })]);
    expect(nextDueAt(q, false, at(8))).toBe(midnight(10));
    expect(nextDueAt(q, false, at(11))).toBeNull();
    expect(nextDueAt(q, true, at(8))).toBe(midnight(10));
  });
});

describe('reviewSummary (R26)', () => {
  it('counts waiting, due, retired and review answers', () => {
    const h = [
      miss('p1', at(1)),
      { ...pass('p1', at(2)), review: true },
      { ...pass('p1', at(5)), review: true },
      { ...pass('p1', at(12)), review: true }, // retired
      miss('p2', at(10)),
      { ...miss('p3', at(9)), review: true },
    ];
    expect(reviewSummary(h, at(11))).toEqual({ waiting: 2, due: 2, retired: 1, reviews: 4, reviewsPassed: 3 });
    expect(reviewSummary(h, at(10, 13)).due).toBe(1);
  });
});

describe('accuracyByMeta (R26)', () => {
  it('groups by a string meta field in the listed order, skipping other values', () => {
    const a = (ok: boolean, kind?: string) => ({ isCorrect: ok, meta: kind === undefined ? undefined : { kind } });
    expect(accuracyByMeta([a(true, 'open'), a(false, 'open'), a(true, 'never'), a(true, 'odd'), a(true)], 'kind', ['open', 'blocked_line', 'never'])).toEqual([
      { value: 'open', n: 2, correct: 1 },
      { value: 'blocked_line', n: 0, correct: 0 },
      { value: 'never', n: 1, correct: 1 },
    ]);
  });
});
