// Progress over time (M4): per-day buckets, week-over-week comparison and the training
// streak. Pure; "today" is always passed in as `now` so tests are deterministic.
// Days are LOCAL calendar days (YYYY-MM-DD), so a session at 23:30 counts for that evening.

import type { AttemptLog, DrillType, GhostAttempt, InputMethod } from '../db/schema';
import { GATE_INPUT_METHODS } from './adaptive';
import { median, ratio } from './math';

// Same rule as ghostLadder.ghostSuccess, inlined: importing ghostLadder would pull chess.js
// into the Dashboard's first-load bundle (R15 split it out). Keep this module chess.js-free.
const ghostSuccess = (a: GhostAttempt) => a.checkCorrect && a.moveCorrect;

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day of a timestamp, "2026-12-06". */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day after `key` (DST-safe: works on calendar fields, not on 24 h steps). */
export function nextDayKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return dayKey(new Date(y, m - 1, d + 1, 12).getTime());
}

/** The last `days` local days ending with today, OLDEST FIRST. */
export function lastDays(now: number, days: number): string[] {
  const t = new Date(now);
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    out.push(dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - i, 12).getTime()));
  }
  return out;
}

/** Group items by local day, for the last `days` days only. Every day is present (maybe empty). */
export function bucketByDay<T>(items: readonly T[], getTs: (x: T) => number, days: number, now: number): Map<string, T[]> {
  const out = new Map<string, T[]>(lastDays(now, days).map((k) => [k, []]));
  for (const x of items) out.get(dayKey(getTs(x)))?.push(x);
  return out;
}

export interface DayStat {
  day: string;
  reps: number;
  correct: number;
  /** null on a day without reps. */
  accuracy: number | null;
  /** Median of the day's valid latencies; null when there are none. */
  medianMs: number | null;
}

export interface TrendOptions {
  days: number;
  now: number;
  /** Only this drill (default: all drills). */
  drill?: DrillType;
  /** Like-for-like: same default as the gates, so voice (much slower) stays out. */
  inputMethods?: readonly InputMethod[];
}

function select(attempts: readonly AttemptLog[], o: Pick<TrendOptions, 'drill' | 'inputMethods'>): AttemptLog[] {
  const methods = o.inputMethods ?? GATE_INPUT_METHODS;
  return attempts.filter((a) => (o.drill === undefined || a.drill === o.drill) && methods.includes(a.inputMethod));
}

function stat(xs: readonly AttemptLog[]): Omit<DayStat, 'day'> {
  const correct = xs.filter((a) => a.isCorrect).length;
  return {
    reps: xs.length,
    correct,
    accuracy: ratio(correct, xs.length),
    medianMs: median(xs.filter((a) => a.latencyValid).map((a) => a.latencyMs)),
  };
}

/** One DayStat per day for the last `days` days, OLDEST FIRST. */
export function dailyTrend(attempts: readonly AttemptLog[], o: TrendOptions): DayStat[] {
  const buckets = bucketByDay(select(attempts, o), (a) => a.timestamp, o.days, o.now);
  return [...buckets].map(([day, xs]) => ({ day, ...stat(xs) }));
}

export interface WindowStat {
  n: number;
  accuracy: number | null;
  medianMs: number | null;
}

/**
 * The last 7 days (today included) against the 7 before them. Use it for "this week vs last
 * week" deltas; compare medians only when both sides have them.
 */
export function weekOverWeek(
  attempts: readonly AttemptLog[],
  o: Omit<TrendOptions, 'days'>,
): { thisWeek: WindowStat; lastWeek: WindowStat } {
  const days = lastDays(o.now, 14);
  const lastWeekDays = new Set(days.slice(0, 7));
  const thisWeekDays = new Set(days.slice(7));
  const xs = select(attempts, o);
  const pick = (set: Set<string>) => {
    const s = stat(xs.filter((a) => set.has(dayKey(a.timestamp))));
    return { n: s.reps, accuracy: s.accuracy, medianMs: s.medianMs };
  };
  return { thisWeek: pick(thisWeekDays), lastWeek: pick(lastWeekDays) };
}

export interface GhostDayStat {
  day: string;
  n: number;
  /** Square check and move both right; null on a day without tasks. */
  successRate: number | null;
  /** Highest narrated plies attempted that day; null on a day without tasks. */
  maxPlies: number | null;
}

/** Ghost-Ply per day, OLDEST FIRST. `boardless` filters to one mode; omit for both. */
export function ghostDailyTrend(
  history: readonly GhostAttempt[],
  o: { days: number; now: number; boardless?: boolean },
): GhostDayStat[] {
  const xs = o.boardless === undefined ? history : history.filter((a) => (a.boardless === true) === o.boardless);
  return [...bucketByDay(xs, (a) => a.timestamp, o.days, o.now)].map(([day, list]) => ({
    day,
    n: list.length,
    successRate: ratio(list.filter(ghostSuccess).length, list.length),
    maxPlies: list.length ? Math.max(...list.map((a) => a.plies)) : null,
  }));
}

export interface Streak {
  /** Consecutive training days ending today, or ending yesterday when today has nothing yet. */
  current: number;
  /** Longest run ever. */
  best: number;
  activeToday: boolean;
}

/** Streak from the timestamps of everything trained (attempts, ghost tasks, games, replays). */
export function trainingStreak(timestamps: readonly number[], now: number): Streak {
  const days = [...new Set(timestamps.map(dayKey))].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of days) {
    run = prev !== null && nextDayKey(prev) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  const have = new Set(days);
  const [yesterday, today] = lastDays(now, 2) as [string, string];
  const activeToday = have.has(today);
  let current = 0;
  let cursor: string | null = activeToday ? today : have.has(yesterday) ? yesterday : null;
  while (cursor !== null && have.has(cursor)) {
    current++;
    cursor = lastDays(new Date(`${cursor}T12:00:00`).getTime(), 2)[0]!;
  }
  return { current, best, activeToday };
}
