// Formatting helpers for week-over-week progress deltas.
// Pure and chess.js-free: imports only types from ./trends.

import type { WindowStat } from './trends';

export type DeltaTone = 'good' | 'bad' | 'neutral';

export interface FormattedDelta {
  text: string;
  tone: DeltaTone;
}

/** Formats the accuracy delta between this week and last week, or null if either side has no accuracy. */
export function formatAccuracyDelta(thisWeek: WindowStat, lastWeek: WindowStat): FormattedDelta | null {
  if (thisWeek.accuracy === null || lastWeek.accuracy === null) return null;
  const diffPct = Math.round((thisWeek.accuracy - lastWeek.accuracy) * 100);
  if (diffPct > 0) return { text: `▲ +${diffPct}%`, tone: 'good' };
  if (diffPct < 0) return { text: `▼ ${diffPct}%`, tone: 'bad' };
  return { text: '0%', tone: 'neutral' };
}

/** Formats the median latency delta (lower is better, so faster is 'good'), or null if either side lacks a median. */
export function formatMedianDelta(thisWeek: WindowStat, lastWeek: WindowStat): FormattedDelta | null {
  if (thisWeek.medianMs === null || lastWeek.medianMs === null) return null;
  const diffMs = Math.round(thisWeek.medianMs - lastWeek.medianMs);
  if (diffMs < 0) return { text: `▼ ${Math.abs(diffMs)} ms`, tone: 'good' };
  if (diffMs > 0) return { text: `▲ +${diffMs} ms`, tone: 'bad' };
  return { text: '0 ms', tone: 'neutral' };
}
