import { describe, expect, it } from 'vitest';
import { GATES, type GateMetric, type GateResult } from './adaptive';
import type { DrillType } from '../db/schema';
import { TODAY_MIN_GATE_REPS, gateGap, nearestGate, todayPlan, warmupDoneToday, type TodayInput } from './today';

// Local noon on 2026-12-08, so "today" never straddles midnight in any time zone the test runs in.
const NOW = new Date(2026, 11, 8, 12, 0, 0).getTime();
const HOUR = 3_600_000;

const metric = (n: number, accuracy: number | null, medianMs: number | null, met = false): GateMetric => ({ n, accuracy, medianMs, met });

function gate(drill: DrillType, m: GateMetric, sides?: { white: GateMetric; black: GateMetric }): GateResult {
  const spec = GATES[drill];
  if (spec.perOrientation) {
    const w = sides!.white;
    const b = sides!.black;
    return { drill, spec, met: w.met && b.met, overall: m, white: w, black: b };
  }
  return { drill, spec, met: m.met, overall: m };
}

const met = metric(40, 1, 500, true);
const base: TodayInput = { now: NOW, sessions: [], ghostDue: 0, drillDue: {}, gates: [] };

describe('warmupDoneToday', () => {
  it('needs a finished warmup that ended today (local day)', () => {
    expect(warmupDoneToday([], NOW)).toBe(false);
    expect(warmupDoneToday([{ kind: 'warmup', startedAt: NOW - HOUR }], NOW)).toBe(false); // not finished
    expect(warmupDoneToday([{ kind: 'warmup', startedAt: NOW - 30 * HOUR, endedAt: NOW - 24 * HOUR }], NOW)).toBe(false); // yesterday
    expect(warmupDoneToday([{ kind: 'color_parity', startedAt: NOW - HOUR, endedAt: NOW - HOUR }], NOW)).toBe(false); // not a warmup
    expect(warmupDoneToday([{ kind: 'warmup', startedAt: NOW - 2 * HOUR, endedAt: NOW - HOUR }], NOW)).toBe(true);
  });
});

describe('gateGap', () => {
  it('reps limit: 30 of 40 reps, accuracy and speed fine', () => {
    // color_parity: window 40, >= 95%, < 1200 ms. reps 10/40 = 25%.
    expect(gateGap(gate('color_parity', metric(30, 1, 900)), 'all')).toEqual({
      drill: 'color_parity', side: 'all', limit: 'reps', repsShort: 10, accuracyShortPts: 0, slowByMs: 0, distance: 25,
    });
  });

  it('accuracy limit: full window at 85% against 95%', () => {
    const g = gateGap(gate('color_parity', metric(40, 0.85, 1000)), 'all')!;
    expect(g.limit).toBe('accuracy');
    expect(g.accuracyShortPts).toBeCloseTo(10, 9);
    expect(g.distance).toBeCloseTo(10, 9);
  });

  it('speed limit: 1500 ms against < 1200 ms is 25% slow; equal to the limit is unmet at distance 0', () => {
    expect(gateGap(gate('color_parity', metric(40, 1, 1500)), 'all')).toMatchObject({ limit: 'speed', slowByMs: 300, distance: 25 });
    expect(gateGap(gate('color_parity', metric(40, 1, 1200)), 'all')).toMatchObject({ limit: 'speed', slowByMs: 0, distance: 0 });
    // No valid latency in a full, accurate window: speed is what fails.
    expect(gateGap(gate('color_parity', metric(40, 1, null)), 'all')).toMatchObject({ limit: 'speed', distance: 0 });
  });

  it('the largest of the three wins: 36 reps (10%), 90% (5 pts), 1320 ms (10%) -> reps by tie order', () => {
    expect(gateGap(gate('color_parity', metric(36, 0.9, 1320)), 'all')).toMatchObject({ limit: 'reps', repsShort: 4, distance: 10 });
  });

  it('null when met, or below TODAY_MIN_GATE_REPS, or the side is missing', () => {
    expect(gateGap(gate('color_parity', met), 'all')).toBeNull();
    expect(gateGap(gate('color_parity', metric(TODAY_MIN_GATE_REPS - 1, 0.5, 5000)), 'all')).toBeNull();
    expect(gateGap(gate('color_parity', metric(TODAY_MIN_GATE_REPS, 0.5, 5000)), 'all')).not.toBeNull();
    expect(gateGap(gate('color_parity', metric(30, 1, 900)), 'white')).toBeNull();
  });
});

describe('nearestGate', () => {
  it('picks the smallest distance across gates and per-orientation sides', () => {
    const gates = [
      gate('color_parity', metric(40, 0.85, 1000)), // accuracy 10
      gate('coordinate_lock', metric(40, 0.9, 1400), {
        white: metric(40, 1, 1000, true), // met: skipped
        black: metric(40, 0.95, 1600), // accuracy 3 pts, speed 1600 vs 1500 = 6.67% -> 6.67
      }),
      gate('knight_route', metric(5, 0.2, 9000)), // not started: skipped
    ];
    const g = nearestGate(gates)!;
    expect(g).toMatchObject({ drill: 'coordinate_lock', side: 'black', limit: 'speed', slowByMs: 100 });
    expect(g.distance).toBeCloseTo(100 / 15, 9);
  });

  it('ties go to the earlier gate, then White before Black', () => {
    const sameGap = metric(30, 1, 100); // reps 25% on any 40-rep gate
    expect(nearestGate([gate('color_parity', sameGap), gate('geometry_link', sameGap)])).toMatchObject({ drill: 'color_parity' });
    expect(nearestGate([gate('name_square', sameGap, { white: sameGap, black: sameGap })])).toMatchObject({ side: 'white' });
  });

  it('null when every gate is met or not started', () => {
    expect(nearestGate([])).toBeNull();
    expect(nearestGate([gate('color_parity', met), gate('ray_cast', metric(3, 1, 100))])).toBeNull();
  });
});

describe('todayPlan', () => {
  it('a fresh install: just the warmup', () => {
    expect(todayPlan(base)).toEqual([{ kind: 'warmup' }]);
  });

  it('everything at once, in order: warmup, Ghost-Ply review, drill reviews (REVIEW_DRILLS order), nearest gate', () => {
    const plan = todayPlan({
      ...base,
      ghostDue: 3,
      drillDue: { relative_square: 2, knight_route: 1, slider_route: 0 },
      gates: [gate('color_parity', metric(30, 1, 900))],
    });
    expect(plan.map((i) => i.kind)).toEqual(['warmup', 'ghost_review', 'drill_review', 'drill_review', 'gate']);
    expect(plan[1]).toEqual({ kind: 'ghost_review', count: 3 });
    expect(plan[2]).toEqual({ kind: 'drill_review', drill: 'knight_route', count: 1 });
    expect(plan[3]).toEqual({ kind: 'drill_review', drill: 'relative_square', count: 2 });
    expect(plan[4]).toMatchObject({ kind: 'gate', drill: 'color_parity', limit: 'reps', repsShort: 10 });
  });

  it('warmup done today, nothing due, every gate met: all caught up (empty)', () => {
    expect(
      todayPlan({
        ...base,
        sessions: [{ kind: 'warmup', startedAt: NOW - HOUR, endedAt: NOW - HOUR + 180_000 }],
        gates: [gate('color_parity', met)],
      }),
    ).toEqual([]);
  });
});
