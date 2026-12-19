// Missed-item review for the drills (R32): the Ghost-Ply 1 / 3 / 7-day queue, for the Knight
// Route pairs, Slider Route set-ups and Relative Square squares you get wrong. Pure and
// chess.js-free (the Dashboard imports it).
//
// Rules (history OLDEST FIRST), the same as ghostReview.ts:
// - A miss of item X (review or not) puts X on stage 0, due from local midnight 1 day later.
// - A right answer to X while it is due moves it up a stage (3 days, then 7). Passing the
//   7-day review retires X. A right answer before X is due changes nothing.
// - Knight a1-c2 and c2-a1 are the same item.

import type { AttemptLog, DrillType } from '../db/schema';
import { isSquare } from './geometry';
import { REVIEW_INTERVALS_DAYS, startOfDayPlus } from './ghostReview';
import { relativeToSquare, type RelativeKind } from './relativeSquare';

export const REVIEW_DRILLS = ['knight_route', 'slider_route', 'relative_square'] as const;
export type ReviewDrill = (typeof REVIEW_DRILLS)[number];

/** A review session asks at most this many items (the most overdue first). */
export const DRILL_REVIEW_MAX = 20;

export type ReviewSource = Pick<AttemptLog, 'drill' | 'targetSquare' | 'secondarySquare' | 'orientation' | 'meta'>;

export interface DrillReviewItem {
  key: string;
  drill: ReviewDrill;
  /** 0, 1 or 2: index into REVIEW_INTERVALS_DAYS of the wait in progress. */
  stage: number;
  dueAt: number;
  /** The miss that started (or last reset) the item: the review asks exactly this again. */
  source: ReviewSource;
}

type Hist = readonly Pick<AttemptLog, 'drill' | 'targetSquare' | 'secondarySquare' | 'orientation' | 'meta' | 'timestamp' | 'isCorrect'>[];

export function isReviewDrill(drill: DrillType): drill is ReviewDrill {
  return (REVIEW_DRILLS as readonly string[]).includes(drill);
}

/** The item an attempt asked about, or null for other drills or a log without valid details. */
export function reviewKeyOf(a: ReviewSource): string | null {
  const m = a.meta ?? {};
  if (a.drill === 'knight_route') {
    if (!isSquare(a.targetSquare) || typeof a.secondarySquare !== 'string' || !isSquare(a.secondarySquare)) return null;
    if (a.targetSquare === a.secondarySquare) return null;
    const [x, y] = [a.targetSquare, a.secondarySquare].sort();
    return `knight_route:${x}-${y}`;
  }
  if (a.drill === 'slider_route') {
    if (!isSquare(a.targetSquare) || typeof a.secondarySquare !== 'string' || !isSquare(a.secondarySquare)) return null;
    if (a.targetSquare === a.secondarySquare) return null;
    if (m.piece !== 'rook' && m.piece !== 'bishop' && m.piece !== 'queen') return null;
    if (!Array.isArray(m.blockers) || !m.blockers.every((b): b is string => typeof b === 'string' && isSquare(b))) return null;
    return `slider_route:${m.piece}:${a.targetSquare}-${a.secondarySquare}:${[...m.blockers].sort().join(',')}`;
  }
  if (a.drill === 'relative_square') {
    if (a.orientation !== 'white' && a.orientation !== 'black') return null;
    if (m.kind !== 'rank' && m.kind !== 'grid') return null;
    const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 8;
    if (!ok(m.relRank) || !ok(m.relFile) || !isSquare(a.targetSquare)) return null;
    if (relativeToSquare({ side: a.orientation, kind: m.kind as RelativeKind, relRank: m.relRank, relFile: m.relFile }) !== a.targetSquare) {
      return null;
    }
    return `relative_square:${a.orientation}:${m.kind}:${a.targetSquare}`;
  }
  return null;
}

/** Every drill item still in review, ordered by dueAt then key. */
export function drillReviewQueue(history: Hist): DrillReviewItem[] {
  const items = new Map<string, DrillReviewItem>();
  for (const a of history) {
    if (!isReviewDrill(a.drill)) continue;
    const key = reviewKeyOf(a);
    if (key === null) continue;
    if (!a.isCorrect) {
      items.set(key, { key, drill: a.drill, stage: 0, dueAt: startOfDayPlus(a.timestamp, REVIEW_INTERVALS_DAYS[0]), source: a });
      continue;
    }
    const item = items.get(key);
    if (!item || a.timestamp < item.dueAt) continue;
    const stage = item.stage + 1;
    if (stage >= REVIEW_INTERVALS_DAYS.length) items.delete(key);
    else items.set(key, { ...item, stage, dueAt: startOfDayPlus(a.timestamp, REVIEW_INTERVALS_DAYS[stage]!) });
  }
  return [...items.values()].sort((x, y) => x.dueAt - y.dueAt || x.key.localeCompare(y.key));
}

/** Items of one drill due at `now`, most overdue first, at most DRILL_REVIEW_MAX. */
export function dueDrillReviews(queue: readonly DrillReviewItem[], drill: ReviewDrill, now: number): DrillReviewItem[] {
  return queue.filter((i) => i.drill === drill && i.dueAt <= now).slice(0, DRILL_REVIEW_MAX);
}

/** Due count per drill (all due items, not capped). */
export function drillDueCounts(queue: readonly DrillReviewItem[], now: number): Record<ReviewDrill, number> {
  const counts = { knight_route: 0, slider_route: 0, relative_square: 0 } as Record<ReviewDrill, number>;
  for (const i of queue) if (i.dueAt <= now) counts[i.drill]++;
  return counts;
}

/** The earliest future dueAt, or null. */
export function nextDrillDueAt(queue: readonly DrillReviewItem[], now: number): number | null {
  const later = queue.filter((i) => i.dueAt > now);
  return later.length ? later[0]!.dueAt : null;
}
