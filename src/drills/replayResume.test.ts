import { describe, expect, it } from 'vitest';
import type { ReplaySession } from '../db/schema';
import { pendingStop } from './replay';
import { RESUME_MAX_AGE_MS, parseCheckpoint, resumeState, type ReplayCheckpoint } from './replayResume';

const NOW = 1_800_000_000_000;
const GAME = { totalPlies: 33, title: 'Morphy – Duke Karl / Count Isouard' };

const cp = (over: Partial<ReplayCheckpoint> = {}): ReplayCheckpoint => ({
  sessionId: 's1',
  startedAt: NOW - 60_000,
  libraryId: 'builtin-classics',
  gameIndex: 0,
  follow: 'w',
  revealed: 12,
  peeks: 1,
  savedAt: NOW - 5_000,
  ...over,
});

const audit = (ply: number) => ({
  ply,
  quadrant: 'kingside_white',
  accuracy: 0.5,
  correct: 1,
  missing: 1,
  displaced: 0,
  wrong: 0,
  phantom: 0,
  skipped: false,
});

const stored = (over: Partial<ReplaySession> = {}): ReplaySession => ({
  id: 's1',
  startedAt: NOW - 60_000,
  libraryId: 'builtin-classics',
  gameIndex: 0,
  title: GAME.title,
  pliesPlayed: 10,
  peeks: 0,
  audits: [audit(9)],
  candidates: [{ ply: 10, played: 'f1c4', best: 'f1c4', gameMove: 'f1c4', loss: 0, grade: 'best' }],
  ...over,
});

describe('replay resume', () => {
  it('parses a valid checkpoint and rejects malformed ones', () => {
    const good = cp();
    expect(parseCheckpoint(JSON.stringify(good))).toEqual(good);
    expect(parseCheckpoint(null)).toBeNull();
    expect(parseCheckpoint('not json')).toBeNull();
    expect(parseCheckpoint('[]')).toBeNull();
    expect(parseCheckpoint(JSON.stringify({ ...good, follow: 'white' }))).toBeNull();
    expect(parseCheckpoint(JSON.stringify({ ...good, revealed: -1 }))).toBeNull();
    expect(parseCheckpoint(JSON.stringify({ ...good, revealed: 2.5 }))).toBeNull();
    expect(parseCheckpoint(JSON.stringify({ ...good, sessionId: '' }))).toBeNull();
  });

  it('restores the stored audits and candidates as done, at the checkpoint ply', () => {
    const r = resumeState(cp(), stored(), GAME, NOW)!;
    expect(r.revealed).toBe(12);
    expect([...r.done.audits]).toEqual([9]);
    expect([...r.done.candidates]).toEqual([10]);
    expect(r.record).toMatchObject({ id: 's1', pliesPlayed: 12, peeks: 1, audits: [audit(9)] });
    // Nothing is pending at ply 12 with audits at 9/19/29 and candidates at 10/30.
    expect(pendingStop({ audits: [9, 19, 29], candidates: [10, 30] }, r.revealed, r.done)).toBeNull();
  });

  it('reopens a stop that was open when the page went away', () => {
    // Reloaded while the audit after ply 19 was on screen: revealed = 20, audit 19 not done.
    const r = resumeState(cp({ revealed: 20 }), stored(), GAME, NOW)!;
    expect(pendingStop({ audits: [9, 19, 29], candidates: [10, 30] }, r.revealed, r.done)).toEqual({ kind: 'audit', ply: 19 });
  });

  it('rebuilds a fresh record when the page went away before the first stop', () => {
    const r = resumeState(cp({ revealed: 4 }), undefined, GAME, NOW)!;
    expect(r.record).toEqual({
      id: 's1',
      startedAt: NOW - 60_000,
      libraryId: 'builtin-classics',
      gameIndex: 0,
      title: GAME.title,
      pliesPlayed: 4,
      peeks: 1,
      audits: [],
      candidates: [],
    });
    expect(r.done.audits.size + r.done.candidates.size).toBe(0);
  });

  it('offers nothing for an ended, mismatched, stale, empty or finished replay', () => {
    expect(resumeState(cp(), stored({ endedAt: NOW - 1000 }), GAME, NOW)).toBeNull();
    expect(resumeState(cp(), stored({ gameIndex: 3 }), GAME, NOW)).toBeNull();
    expect(resumeState(cp(), stored({ id: 'other' }), GAME, NOW)).toBeNull();
    expect(resumeState(cp({ savedAt: NOW - RESUME_MAX_AGE_MS - 1 }), stored(), GAME, NOW)).toBeNull();
    expect(resumeState(cp({ revealed: 0 }), undefined, GAME, NOW)).toBeNull();
    expect(resumeState(cp({ revealed: 33 }), stored(), GAME, NOW)).toBeNull();
  });
});
