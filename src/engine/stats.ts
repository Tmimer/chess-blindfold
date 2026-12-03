// Aggregations for Diagnostics and the Dashboard. Pure; history is oldest first.

import type { AttemptLog, DrillType, InputMethod, InversionErrorType, Orientation, Square } from '../db/schema';
import { ALL_SQUARES } from './geometry';
import { median, ratio } from './math';

export interface StatsFilter {
  drills?: readonly DrillType[];
  /** 'all' or omitted = both. */
  orientation?: Orientation | 'all';
  inputMethods?: readonly InputMethod[];
}

export function filterAttempts(attempts: readonly AttemptLog[], f: StatsFilter): AttemptLog[] {
  return attempts.filter(
    (a) =>
      (f.drills === undefined || f.drills.includes(a.drill)) &&
      (f.orientation === undefined || f.orientation === 'all' || a.orientation === f.orientation) &&
      (f.inputMethods === undefined || f.inputMethods.includes(a.inputMethod)),
  );
}

export interface SquareStat {
  square: Square;
  n: number;
  correct: number;
  accuracy: number | null;
  /** Median of valid latencies (all answers, right or wrong). */
  medianMs: number | null;
  /** Miss counts by error type (ambiguous misses counted under their type here). */
  errors: Partial<Record<InversionErrorType, number>>;
}

/** One entry per square (all 64), keyed by the attempt's targetSquare. */
export function perSquareStats(attempts: readonly AttemptLog[]): Map<Square, SquareStat> {
  const bySquare = new Map<Square, AttemptLog[]>();
  for (const a of attempts) {
    const list = bySquare.get(a.targetSquare);
    if (list) list.push(a);
    else bySquare.set(a.targetSquare, [a]);
  }
  const out = new Map<Square, SquareStat>();
  for (const sq of ALL_SQUARES) {
    const xs = bySquare.get(sq) ?? [];
    const correct = xs.filter((a) => a.isCorrect).length;
    const errors: Partial<Record<InversionErrorType, number>> = {};
    for (const a of xs) if (!a.isCorrect) errors[a.errorType] = (errors[a.errorType] ?? 0) + 1;
    out.set(sq, {
      square: sq,
      n: xs.length,
      correct,
      accuracy: ratio(correct, xs.length),
      medianMs: median(xs.filter((a) => a.latencyValid).map((a) => a.latencyMs)),
      errors,
    });
  }
  return out;
}

export type BreakdownBucket = 'rank_flip' | 'file_mirror' | 'full_180_flip' | 'adjacent_slip' | 'ambiguous' | 'other';

export const BREAKDOWN_BUCKETS: readonly BreakdownBucket[] = [
  'rank_flip',
  'file_mirror',
  'full_180_flip',
  'adjacent_slip',
  'ambiguous',
  'other',
];

export const BUCKET_LABELS: Record<BreakdownBucket, string> = {
  rank_flip: 'Rank flip',
  file_mirror: 'File mirror',
  full_180_flip: '180° flip',
  adjacent_slip: 'Adjacent slip',
  ambiguous: 'Ambiguous (flip or slip)',
  other: 'Other',
};

export interface ErrorBreakdown {
  misses: number;
  counts: Record<BreakdownBucket, number>;
}

/** Misses by bucket. A miss flagged `ambiguous` goes to 'ambiguous', not to its flip type. */
export function errorBreakdown(attempts: readonly AttemptLog[]): ErrorBreakdown {
  const counts = Object.fromEntries(BREAKDOWN_BUCKETS.map((b) => [b, 0])) as Record<BreakdownBucket, number>;
  let misses = 0;
  for (const a of attempts) {
    if (a.isCorrect) continue;
    misses++;
    const bucket: BreakdownBucket = a.ambiguous ? 'ambiguous' : a.errorType === 'none' ? 'other' : a.errorType;
    counts[bucket]++;
  }
  return { misses, counts };
}

export interface SideSummary {
  n: number;
  accuracy: number | null;
  medianMs: number | null;
}

export interface PerspectiveGap {
  white: SideSummary;
  black: SideSummary;
  /** black.medianMs - white.medianMs */
  gapMs: number | null;
}

/** White vs Black over the last `window` attempts of each side. */
export function perspectiveGap(attempts: readonly AttemptLog[], window = 50): PerspectiveGap {
  const side = (o: Orientation): SideSummary => {
    const xs = attempts.filter((a) => a.orientation === o).slice(-window);
    return {
      n: xs.length,
      accuracy: ratio(xs.filter((a) => a.isCorrect).length, xs.length),
      medianMs: median(xs.filter((a) => a.latencyValid).map((a) => a.latencyMs)),
    };
  };
  const white = side('white');
  const black = side('black');
  const gapMs = white.medianMs !== null && black.medianMs !== null ? black.medianMs - white.medianMs : null;
  return { white, black, gapMs };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Heat colour for accuracy: 70% or worse = red, 100% = green. */
export function accuracyColor(accuracy: number | null): string | undefined {
  if (accuracy === null) return undefined;
  const hue = clamp01((accuracy - 0.7) / 0.3) * 120;
  return `hsl(${Math.round(hue)} 60% 36%)`;
}

/** Heat colour for latency relative to a target: <= 0.6x target green, >= 1.5x red. */
export function latencyColor(medianMs: number | null, targetMs: number): string | undefined {
  if (medianMs === null) return undefined;
  const hue = (1 - clamp01((medianMs / targetMs - 0.6) / 0.9)) * 120;
  return `hsl(${Math.round(hue)} 60% 36%)`;
}
