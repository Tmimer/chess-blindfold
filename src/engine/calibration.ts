// Gate calibration report (M6, R36 spec by Claude; R37 implementation by Antigravity).
//
// The gates in adaptive.ts were set by design, four of them as outright guesses. Once the user
// has about two weeks of reps, this report shows each gate next to the user's real numbers, so a
// later round can retune them from data (M6 proposal 1). It reports; it never changes a gate.
//
// Pure and chess.js-free (Diagnostics may load it with the Dashboard's shared chunks).
// Acceptance spec: calibration.test.ts (frozen).

import type { AttemptLog, DrillType, InputMethod } from '../db/schema';
import { GATES, GATE_INPUT_METHODS, evaluateGate, type GateMetric, type GateSpec } from './adaptive';
import { median, ratio } from './math';
import { dayKey } from './trends';

/** A side has enough data to judge its gate when it has at least this many reps... */
export const CALIBRATION_MIN_REPS = 200;
/** ...spread over at least this many distinct local calendar days. */
export const CALIBRATION_MIN_DAYS = 10;

/** Gates that were design guesses when written (see the comments in adaptive.ts GATES). */
export const DESIGN_GUESS_GATES: readonly DrillType[] = ['ray_cast', 'knight_route', 'slider_route', 'relative_square'];

/** 'all' for a gate that is not per orientation; 'white' / 'black' for each side of one that is. */
export type CalibrationSide = 'all' | 'white' | 'black';

export type CalibrationVerdict = 'not_enough_data' | 'met' | 'accuracy_short' | 'too_slow' | 'both_short';

export interface CalibrationRow {
  drill: DrillType;
  side: CalibrationSide;
  designGuess: boolean;
  gate: GateSpec;
  /** Matching attempts: this drill, an input method in `inputMethods`, and this side ('all': both). */
  reps: number;
  /** Distinct local calendar days (`dayKey` in trends.ts) among those attempts. */
  days: number;
  /** Correct / reps over ALL matching attempts, or null when there are none. */
  accuracy: number | null;
  /** Median (math.ts `median`) of the latencyMs of matching attempts with latencyValid, or null. */
  p50Ms: number | null;
  /** 75th percentile of the same latencies, nearest rank: sorted ascending, element ceil(0.75 * n) - 1. */
  p75Ms: number | null;
  /** The last-`gate.window` metric, exactly as evaluateGate reports it for this side (overall for 'all'). */
  window: GateMetric;
  /** reps >= CALIBRATION_MIN_REPS and days >= CALIBRATION_MIN_DAYS. */
  enoughData: boolean;
  /**
   * 'not_enough_data' unless enoughData. Then from `window`: 'met' when window.met; otherwise
   * accuracy short = window.accuracy is null or < gate.minAccuracy, slow = window.medianMs is null
   * or >= gate.maxMedianMs → 'both_short' / 'accuracy_short' / 'too_slow'.
   */
  verdict: CalibrationVerdict;
}

function percentile75(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.75 * sorted.length) - 1]!;
}

/**
 * One row per gate side, in the key order of adaptive.ts GATES; a per-orientation gate gives a
 * 'white' row then a 'black' row. Every gate gets its rows even with no attempts.
 * `history` is oldest first (as the db returns it) and may mix drills and input methods.
 * Review attempts (`meta.review`) count like any other answer (R34 decision).
 */
export function calibrationRows(
  history: readonly AttemptLog[],
  inputMethods: readonly InputMethod[] = GATE_INPUT_METHODS,
): CalibrationRow[] {
  const rows: CalibrationRow[] = [];
  for (const drill of Object.keys(GATES) as DrillType[]) {
    const gate = GATES[drill];
    const designGuess = DESIGN_GUESS_GATES.includes(drill);
    const drillAttempts = history.filter((a) => a.drill === drill && inputMethods.includes(a.inputMethod));
    const evaluated = evaluateGate(drill, drillAttempts, inputMethods);
    const sides: readonly CalibrationSide[] = gate.perOrientation ? ['white', 'black'] : ['all'];

    for (const side of sides) {
      const matching = side === 'all' ? drillAttempts : drillAttempts.filter((a) => a.orientation === side);
      const reps = matching.length;
      const days = new Set(matching.map((a) => dayKey(a.timestamp))).size;
      const accuracy = ratio(matching.filter((a) => a.isCorrect).length, reps);
      const validMs = matching.filter((a) => a.latencyValid).map((a) => a.latencyMs);
      const p50Ms = median(validMs);
      const p75Ms = percentile75(validMs);
      const window: GateMetric = side === 'all' ? evaluated.overall : side === 'white' ? evaluated.white! : evaluated.black!;
      const enoughData = reps >= CALIBRATION_MIN_REPS && days >= CALIBRATION_MIN_DAYS;

      let verdict: CalibrationVerdict;
      if (!enoughData) {
        verdict = 'not_enough_data';
      } else if (window.met) {
        verdict = 'met';
      } else {
        const accShort = window.accuracy === null || window.accuracy < gate.minAccuracy;
        const slow = window.medianMs === null || window.medianMs >= gate.maxMedianMs;
        verdict = accShort && slow ? 'both_short' : accShort ? 'accuracy_short' : 'too_slow';
      }

      rows.push({
        drill,
        side,
        designGuess,
        gate,
        reps,
        days,
        accuracy,
        p50Ms,
        p75Ms,
        window,
        enoughData,
        verdict,
      });
    }
  }
  return rows;
}

const roundFrac = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 1000);
const roundMs = (x: number | null) => (x === null ? null : Math.round(x));

/**
 * Text the user can paste to Claude for the tuning round: JSON.stringify(report, null, 2) of
 *   { kind: 'gate-calibration', version: 1, generatedAt: new Date(now).toISOString(),
 *     minReps: CALIBRATION_MIN_REPS, minDays: CALIBRATION_MIN_DAYS,
 *     rows: [{ drill, side, designGuess, minAccuracy, maxMedianMs, window (gate.window), reps, days,
 *              accuracy, p50Ms, p75Ms, windowAccuracy, windowMedianMs, verdict }] }
 * Fractions rounded to 3 decimals (Math.round(x * 1000) / 1000), milliseconds to whole numbers
 * (Math.round); null stays null.
 */
export function calibrationSummary(rows: readonly CalibrationRow[], now: number): string {
  const report = {
    kind: 'gate-calibration',
    version: 1,
    generatedAt: new Date(now).toISOString(),
    minReps: CALIBRATION_MIN_REPS,
    minDays: CALIBRATION_MIN_DAYS,
    rows: rows.map((r) => ({
      drill: r.drill,
      side: r.side,
      designGuess: r.designGuess,
      minAccuracy: roundFrac(r.gate.minAccuracy),
      maxMedianMs: roundMs(r.gate.maxMedianMs),
      window: r.gate.window,
      reps: r.reps,
      days: r.days,
      accuracy: roundFrac(r.accuracy),
      p50Ms: roundMs(r.p50Ms),
      p75Ms: roundMs(r.p75Ms),
      windowAccuracy: roundFrac(r.window.accuracy),
      windowMedianMs: roundMs(r.window.medianMs),
      verdict: r.verdict,
    })),
  };
  return JSON.stringify(report, null, 2);
}
