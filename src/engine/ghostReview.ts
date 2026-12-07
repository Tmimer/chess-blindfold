// Missed-puzzle review (M5): a Ghost-Ply task you got wrong comes back after 1, 3 and then
// 7 days. Pure, and chess.js-free on purpose: the Dashboard imports it for its due count.
//
// Rules (history is OLDEST FIRST, one queue per mode: board and no-board are separate):
// - A miss (square check or move wrong, or gave up) of puzzle P puts P on stage 0, due at the
//   start of the local day 1 day later. A miss always resets, review or not.
// - A success of P while P is due (timestamp >= dueAt) moves it up a stage: due 3 days later,
//   then 7 days later. Passing the 7-day review retires P.
// - A success before P is due changes nothing (no cramming credit).
// - "N days later" counts local calendar days from the day of the answer, so a 22:00 miss is
//   due from midnight, not from 22:00 the next day.

import type { GhostAttempt } from '../db/schema';

/** Days after the answer that each stage waits (stage 0, 1, 2). */
export const REVIEW_INTERVALS_DAYS = [1, 3, 7] as const;

export interface ReviewItem {
  puzzleId: string;
  boardless: boolean;
  /** Narrated plies of the miss that started (or last reset) this item; the review uses the same. */
  plies: number;
  /** 0, 1 or 2: index into REVIEW_INTERVALS_DAYS of the wait in progress. */
  stage: number;
  /** Epoch ms from which the item is due (local midnight). */
  dueAt: number;
}

type Hist = readonly Pick<GhostAttempt, 'puzzleId' | 'timestamp' | 'plies' | 'checkCorrect' | 'moveCorrect' | 'boardless'>[];

/** Local midnight `days` calendar days after the day of `t` (DST-safe). */
export function startOfDayPlus(t: number, days: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

const keyOf = (puzzleId: string, boardless: boolean) => `${boardless ? 'nb' : 'b'}:${puzzleId}`;

/** Every item still in review (not retired), ordered by dueAt then puzzleId. */
export function reviewQueue(history: Hist): ReviewItem[] {
  return walk(history).queue;
}

export interface ReviewSummary {
  /** Puzzles still in review (due or not). */
  waiting: number;
  /** Of those, due now. */
  due: number;
  /** Retirements: a puzzle passed its 7-day review (a puzzle missed again later can retire twice). */
  retired: number;
  /** Review answers given (attempts logged with review: true) and how many were right. */
  reviews: number;
  reviewsPassed: number;
}

/** Diagnostics numbers for the missed-puzzle review (both modes together). */
export function reviewSummary(
  history: readonly (Pick<GhostAttempt, 'puzzleId' | 'timestamp' | 'plies' | 'checkCorrect' | 'moveCorrect' | 'boardless' | 'review'>)[],
  now: number,
): ReviewSummary {
  const { queue, retired } = walk(history);
  const reviews = history.filter((a) => a.review === true);
  return {
    waiting: queue.length,
    due: queue.filter((i) => i.dueAt <= now).length,
    retired,
    reviews: reviews.length,
    reviewsPassed: reviews.filter((a) => a.checkCorrect && a.moveCorrect).length,
  };
}

function walk(history: Hist): { queue: ReviewItem[]; retired: number } {
  let retired = 0;
  const items = new Map<string, ReviewItem>();
  for (const a of history) {
    const boardless = a.boardless === true;
    const key = keyOf(a.puzzleId, boardless);
    const success = a.checkCorrect && a.moveCorrect;
    if (!success) {
      items.set(key, {
        puzzleId: a.puzzleId,
        boardless,
        plies: a.plies,
        stage: 0,
        dueAt: startOfDayPlus(a.timestamp, REVIEW_INTERVALS_DAYS[0]),
      });
      continue;
    }
    const item = items.get(key);
    if (!item || a.timestamp < item.dueAt) continue;
    const stage = item.stage + 1;
    if (stage >= REVIEW_INTERVALS_DAYS.length) {
      items.delete(key);
      retired++;
    } else {
      items.set(key, { ...item, stage, dueAt: startOfDayPlus(a.timestamp, REVIEW_INTERVALS_DAYS[stage]!) });
    }
  }
  const queue = [...items.values()].sort((x, y) => x.dueAt - y.dueAt || x.puzzleId.localeCompare(y.puzzleId));
  return { queue, retired };
}

/** Items of one mode that are due at `now`, most overdue first. */
export function dueReviews(queue: readonly ReviewItem[], boardless: boolean, now: number): ReviewItem[] {
  return queue.filter((i) => i.boardless === boardless && i.dueAt <= now);
}

/** Due counts for both modes (the Dashboard card). */
export function dueCounts(queue: readonly ReviewItem[], now: number): { board: number; boardless: number } {
  return { board: dueReviews(queue, false, now).length, boardless: dueReviews(queue, true, now).length };
}

/** The earliest future dueAt of a mode, or null when nothing is waiting. */
export function nextDueAt(queue: readonly ReviewItem[], boardless: boolean, now: number): number | null {
  const later = queue.filter((i) => i.boardless === boardless && i.dueAt > now);
  return later.length ? later[0]!.dueAt : null;
}
