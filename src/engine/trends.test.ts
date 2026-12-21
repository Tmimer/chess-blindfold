import { describe, expect, it } from 'vitest';
import type { GhostAttempt } from '../db/schema';
import { makeAttempt } from '../test/factories';
import { bucketByDay, dailyTrend, dayKey, ghostDailyTrend, lastDays, nextDayKey, trainingStreak, weekOverWeek } from './trends';

// Local-time timestamps, so the tests pass in any time zone.
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 12, 6, 18);

describe('days', () => {
  it('uses local calendar days', () => {
    expect(dayKey(at(2026, 12, 6, 0))).toBe('2026-12-06');
    expect(dayKey(at(2026, 12, 6, 23))).toBe('2026-12-06');
    expect(nextDayKey('2026-12-31')).toBe('2027-01-01');
    expect(nextDayKey('2026-03-28')).toBe('2026-03-29'); // around EU/IL DST changes
  });

  it('lists the last N days oldest first, ending today', () => {
    expect(lastDays(NOW, 3)).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
    expect(lastDays(at(2027, 1, 1), 2)).toEqual(['2026-12-31', '2027-01-01']);
  });

  it('buckets only the window, with every day present', () => {
    const b = bucketByDay([at(2026, 12, 6), at(2026, 12, 6, 9), at(2026, 11, 1)], (t) => t, 2, NOW);
    expect([...b.keys()]).toEqual(['2026-12-05', '2026-12-06']);
    expect(b.get('2026-12-05')).toEqual([]);
    expect(b.get('2026-12-06')).toHaveLength(2);
  });
});

describe('dailyTrend', () => {
  const attempts = [
    makeAttempt({ timestamp: at(2026, 12, 5, 10), isCorrect: true, latencyMs: 1000 }),
    makeAttempt({ timestamp: at(2026, 12, 5, 11), isCorrect: false, latencyMs: 3000 }),
    makeAttempt({ timestamp: at(2026, 12, 5, 12), isCorrect: true, latencyMs: 20000, latencyValid: false }),
    makeAttempt({ timestamp: at(2026, 12, 5, 13), isCorrect: false, inputMethod: 'voice', latencyMs: 9000 }),
    makeAttempt({ timestamp: at(2026, 12, 6, 10), drill: 'knight_route', isCorrect: true, latencyMs: 4000 }),
  ];

  it('gives reps, accuracy and the median of valid latencies per day; voice is left out', () => {
    const t = dailyTrend(attempts, { days: 3, now: NOW });
    expect(t.map((d) => d.day)).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
    expect(t[0]).toEqual({ day: '2026-12-04', reps: 0, correct: 0, accuracy: null, medianMs: null });
    expect(t[1]).toMatchObject({ reps: 3, correct: 2, medianMs: 2000 });
    expect(t[1]!.accuracy).toBeCloseTo(2 / 3);
    expect(t[2]).toMatchObject({ reps: 1, correct: 1, accuracy: 1, medianMs: 4000 });
  });

  it('filters by drill and can include voice', () => {
    expect(dailyTrend(attempts, { days: 3, now: NOW, drill: 'knight_route' }).map((d) => d.reps)).toEqual([0, 0, 1]);
    expect(dailyTrend(attempts, { days: 3, now: NOW, inputMethods: ['keyboard', 'voice'] })[1]!.reps).toBe(4);
  });
});

describe('weekOverWeek', () => {
  it('splits the last 14 days into this week (incl. today) and last week', () => {
    const xs = [
      makeAttempt({ timestamp: at(2026, 11, 22), isCorrect: false, latencyMs: 2000 }), // 15th day back: outside
      makeAttempt({ timestamp: at(2026, 11, 23), isCorrect: false, latencyMs: 2000 }), // last week (Nov 23-29)
      makeAttempt({ timestamp: at(2026, 11, 29), isCorrect: true, latencyMs: 1800 }), // last week
      makeAttempt({ timestamp: at(2026, 11, 30), isCorrect: true, latencyMs: 1000 }), // this week (Nov 30-Dec 6)
      makeAttempt({ timestamp: at(2026, 12, 6), isCorrect: true, latencyMs: 1200 }), // today
    ];
    const w = weekOverWeek(xs, { now: NOW });
    expect(w.lastWeek).toEqual({ n: 2, accuracy: 0.5, medianMs: 1900 });
    expect(w.thisWeek).toEqual({ n: 2, accuracy: 1, medianMs: 1100 });
  });
});

describe('ghostDailyTrend', () => {
  const g = (ts: number, plies: number, ok: boolean, boardless?: boolean): GhostAttempt => ({
    sessionId: 's',
    timestamp: ts,
    puzzleId: 'p',
    puzzleRating: 1800,
    themes: [],
    plies,
    orientation: 'white',
    checkSquare: 'e4',
    checkExpected: 'empty',
    checkAnswer: 'empty',
    checkCorrect: true,
    checkLatencyMs: 1000,
    expectedUci: 'e2e4',
    userUci: ok ? 'e2e4' : 'd2d4',
    userInput: 'x',
    moveCorrect: ok,
    moveReason: ok ? 'match' : 'wrong',
    moveLatencyMs: 1000,
    inputMethod: 'keyboard',
    ...(boardless === undefined ? {} : { boardless }),
  });

  it('gives the success rate and deepest level per day, per mode', () => {
    const h = [g(at(2026, 12, 6, 9), 3, true), g(at(2026, 12, 6, 10), 5, false), g(at(2026, 12, 6, 11), 1, true, true)];
    expect(ghostDailyTrend(h, { days: 2, now: NOW })).toEqual([
      { day: '2026-12-05', n: 0, successRate: null, maxPlies: null },
      { day: '2026-12-06', n: 3, successRate: 2 / 3, maxPlies: 5 },
    ]);
    expect(ghostDailyTrend(h, { days: 1, now: NOW, boardless: false })[0]).toMatchObject({ n: 2, successRate: 0.5 });
    expect(ghostDailyTrend(h, { days: 1, now: NOW, boardless: true })[0]).toMatchObject({ n: 1, successRate: 1, maxPlies: 1 });
  });
});

describe('trainingStreak', () => {
  it('is 0 with no training, or when the last session was before yesterday', () => {
    expect(trainingStreak([], NOW)).toEqual({ current: 0, best: 0, activeToday: false });
    expect(trainingStreak([at(2026, 12, 3)], NOW)).toEqual({ current: 0, best: 1, activeToday: false });
  });

  it('counts back from today, or from yesterday while today is still open', () => {
    const days = [at(2026, 12, 4), at(2026, 12, 5), at(2026, 12, 5, 20)];
    expect(trainingStreak(days, NOW)).toEqual({ current: 2, best: 2, activeToday: false });
    expect(trainingStreak([...days, at(2026, 12, 6, 7)], NOW)).toEqual({ current: 3, best: 3, activeToday: true });
  });

  it('remembers the best run, across month ends', () => {
    const old = [at(2026, 10, 30), at(2026, 10, 31), at(2026, 11, 1), at(2026, 11, 2)];
    expect(trainingStreak([...old, at(2026, 12, 6)], NOW)).toEqual({ current: 1, best: 4, activeToday: true });
  });
});

describe('ALL_INPUT_METHODS (Progress "Incl. voice")', () => {
  it('is the gate methods plus voice', async () => {
    const { ALL_INPUT_METHODS, GATE_INPUT_METHODS } = await import('./adaptive');
    expect(ALL_INPUT_METHODS).toEqual([...GATE_INPUT_METHODS, 'voice']);
    expect(GATE_INPUT_METHODS).not.toContain('voice');
  });
});
