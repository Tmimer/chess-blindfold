// M6 (R38): "what to train today", from data the app already has. Pure: the Dashboard's Today
// card (R39) gathers the inputs and turns items into links. Acceptance spec: today.test.ts.
//
// Order of the list:
//   1. the Daily Warmup, unless a warmup was finished today (local day);
//   2. missed Ghost-Ply puzzles due again (board + no board together);
//   3. missed drill items due again, one item per drill in REVIEW_DRILLS order;
//   4. the nearest gate not met yet (at most one item; see nearestGate()).
// Nothing to do -> an empty list (the card says "All caught up").

import type { DrillType, SessionRecord } from '../db/schema';
import type { GateMetric, GateResult } from './adaptive';
import { REVIEW_DRILLS, type ReviewDrill } from './drillReview';
import { dayKey } from './trends';

/** A gate side counts as started (and can be "nearest") from this many reps in its window. */
export const TODAY_MIN_GATE_REPS = 10;

export type GateSide = 'all' | 'white' | 'black';
/** The requirement furthest from the target, which is what the side should work on. */
export type GateLimit = 'reps' | 'accuracy' | 'speed';

export interface GateGap {
  drill: DrillType;
  side: GateSide;
  limit: GateLimit;
  /** Reps still missing from the window (window - n, at least 0). */
  repsShort: number;
  /** Percentage points below minAccuracy (0 when at or above). */
  accuracyShortPts: number;
  /** Median minus maxMedianMs when the median is not under the limit, else 0. */
  slowByMs: number;
  /** max(reps %, accuracy points, speed %): see nearestGate(). Smaller is nearer. */
  distance: number;
}

export type TodayItem =
  | { kind: 'warmup' }
  | { kind: 'ghost_review'; count: number }
  | { kind: 'drill_review'; drill: ReviewDrill; count: number }
  | ({ kind: 'gate' } & GateGap);

export interface TodayInput {
  now: number;
  /** Session records; only finished ('endedAt') warmups count. Other kinds are ignored. */
  sessions: readonly Pick<SessionRecord, 'kind' | 'startedAt' | 'endedAt'>[];
  /** Missed Ghost-Ply puzzles due now, board and no-board together. */
  ghostDue: number;
  /** Missed drill items due now, per review drill (a missing key counts as 0). */
  drillDue: Partial<Record<ReviewDrill, number>>;
  /** evaluateGate() results, in adaptive.ts GATES order. */
  gates: readonly GateResult[];
}

/** True when a warmup session ended on the same local day as `now`. */
export function warmupDoneToday(sessions: TodayInput['sessions'], now: number): boolean {
  const today = dayKey(now);
  return sessions.some((s) => s.kind === 'warmup' && s.endedAt !== undefined && dayKey(s.endedAt) === today);
}

/**
 * How far one gate side is from its target, or null when it is met or has fewer than
 * TODAY_MIN_GATE_REPS reps in its window (not started: "nearest" would be meaningless).
 *   reps %      = repsShort / window * 100
 *   accuracy    = max(0, minAccuracy - accuracy) * 100   (percentage points)
 *   speed %     = median >= maxMedianMs ? (median - maxMedianMs) / maxMedianMs * 100 : 0
 *                 (no valid latency: 0)
 *   distance    = the largest of the three; `limit` names it, chosen only among requirements that
 *                 fail (a median of exactly maxMedianMs fails at 0 %). Ties go reps, accuracy, speed.
 */
export function gateGap(result: GateResult, side: GateSide): GateGap | null {
  const m: GateMetric | undefined = side === 'all' ? result.overall : side === 'white' ? result.white : result.black;
  if (!m || m.met || m.n < TODAY_MIN_GATE_REPS) return null;
  const spec = result.spec;
  const repsShort = Math.max(0, spec.window - m.n);
  const accuracyShortPts = m.accuracy === null ? 0 : Math.max(0, spec.minAccuracy - m.accuracy) * 100;
  const slowByMs = m.medianMs !== null && m.medianMs >= spec.maxMedianMs ? m.medianMs - spec.maxMedianMs : 0;
  // Only requirements that actually fail can be the limit (a median exactly at maxMedianMs fails
  // with a 0 % gap, and must not be reported as "reps").
  const parts: [GateLimit, number, boolean][] = [
    ['reps', (repsShort / spec.window) * 100, repsShort > 0],
    ['accuracy', accuracyShortPts, m.accuracy === null || m.accuracy < spec.minAccuracy],
    ['speed', (slowByMs / spec.maxMedianMs) * 100, m.medianMs === null || m.medianMs >= spec.maxMedianMs],
  ];
  const failing = parts.filter((p) => p[2]);
  let [limit, distance] = (failing[0] ?? parts[0])!;
  for (const [l, d] of failing.slice(1)) {
    if (d > distance) [limit, distance] = [l, d];
  }
  return { drill: result.drill, side, limit, repsShort, accuracyShortPts, slowByMs, distance };
}

/**
 * The unmet, started gate side with the smallest distance; ties go to the earlier gate in
 * `gates` order, then White before Black. Per-orientation gates are judged per side (a met side
 * is skipped); other gates on their overall window. Null when no side qualifies.
 */
export function nearestGate(gates: readonly GateResult[]): GateGap | null {
  let best: GateGap | null = null;
  for (const g of gates) {
    const sides: GateSide[] = g.spec.perOrientation ? ['white', 'black'] : ['all'];
    for (const side of sides) {
      const gap = gateGap(g, side);
      if (gap && (best === null || gap.distance < best.distance)) best = gap;
    }
  }
  return best;
}

/** The Today list, in the order described at the top of this file. */
export function todayPlan(input: TodayInput): TodayItem[] {
  const items: TodayItem[] = [];
  if (!warmupDoneToday(input.sessions, input.now)) items.push({ kind: 'warmup' });
  if (input.ghostDue > 0) items.push({ kind: 'ghost_review', count: input.ghostDue });
  for (const drill of REVIEW_DRILLS) {
    const count = input.drillDue[drill] ?? 0;
    if (count > 0) items.push({ kind: 'drill_review', drill, count });
  }
  const gate = nearestGate(input.gates);
  if (gate) items.push({ kind: 'gate', ...gate });
  return items;
}
