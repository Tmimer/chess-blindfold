import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup, isValidGhostAttempt, parseBackup, resetAll } from './backup';
import { TrainerDB, logGhostAttempt, saveSettings } from './db';
import type { GhostAttempt } from './schema';

let n = 0;
const dbs: TrainerDB[] = [];
function freshDb(): TrainerDB {
  const d = new TrainerDB(`backup-ghost-${n++}`);
  dbs.push(d);
  return d;
}

afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete();
});

function makeGhostAttempt(partial: Partial<GhostAttempt> = {}): GhostAttempt {
  return {
    sessionId: 'ghost-s1',
    timestamp: 1_700_000_001_000,
    puzzleId: 'p001',
    puzzleRating: 1450,
    themes: ['fork', 'short'],
    plies: 3,
    orientation: 'white',
    checkSquare: 'e4',
    checkExpected: 'wN',
    checkAnswer: 'wN',
    checkCorrect: true,
    checkLatencyMs: 650,
    expectedUci: 'e4f6',
    userUci: 'e4f6',
    userInput: 'Nf6+',
    moveCorrect: true,
    moveReason: 'match',
    moveLatencyMs: 1200,
    inputMethod: 'keyboard',
    ...partial,
  };
}

describe('backup ghostAttempts', () => {
  it('round-trips ghostAttempts, strips id, merges, and dedupes on puzzleId + timestamp', async () => {
    const src = freshDb();
    await logGhostAttempt(makeGhostAttempt({ puzzleId: 'p1', timestamp: 1000, userUci: null, moveCorrect: false }), src);
    await logGhostAttempt(makeGhostAttempt({ puzzleId: 'p2', timestamp: 2000 }), src);
    await saveSettings({ ghostMsPerPly: 1800, ghostSpeak: true }, src);

    const exported = await exportBackup(src, 555);
    expect(exported.ghostAttempts).toHaveLength(2);
    expect(exported.ghostAttempts?.[0]?.id).toBeUndefined();
    expect(exported.ghostAttempts?.[1]?.id).toBeUndefined();

    const json = JSON.parse(JSON.stringify(exported));
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.droppedGhostAttempts).toBe(0);
    expect(parsed.data.ghostAttempts).toHaveLength(2);

    const dst = freshDb();
    // Pre-populate dst with p1@1000 and an entry with same puzzleId but different timestamp
    await logGhostAttempt(makeGhostAttempt({ puzzleId: 'p1', timestamp: 1000 }), dst);
    await logGhostAttempt(makeGhostAttempt({ puzzleId: 'p1', timestamp: 1500 }), dst);

    // Also test in-batch dedupe by appending duplicate p2@2000
    const batch = {
      ...parsed.data,
      ghostAttempts: [...(parsed.data.ghostAttempts ?? []), makeGhostAttempt({ puzzleId: 'p2', timestamp: 2000 })],
    };

    const res = await importBackup(batch, dst);
    expect(res).toEqual({
      added: 0,
      skipped: 0,
      sessionsAdded: 0,
      settingsRestored: true,
      ghostAdded: 1,
      ghostSkipped: 2,
    });

    const stored = await dst.ghostAttempts.orderBy('timestamp').toArray();
    expect(stored.map((g) => `${g.puzzleId}@${g.timestamp}`)).toEqual(['p1@1000', 'p1@1500', 'p2@2000']);
    const dstSettings = await dst.settings.get('default');
    expect(dstSettings?.ghostMsPerPly).toBe(1800);
    expect(dstSettings?.ghostSpeak).toBe(true);

    // Re-importing skips all
    const res2 = await importBackup(parsed.data, dst);
    expect(res2).toEqual({
      added: 0,
      skipped: 0,
      sessionsAdded: 0,
      settingsRestored: false,
      ghostAdded: 0,
      ghostSkipped: 2,
    });
  });

  it('parseBackup accepts legacy backups without ghostAttempts and drops invalid ghost entries', () => {
    const legacy = parseBackup({
      app: 'blindfold-trainer',
      schema: 1,
      exportedAt: 10,
      attempts: [],
      sessions: [],
      settings: null,
    });
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    expect(legacy.data.ghostAttempts).toEqual([]);
    expect(legacy.droppedGhostAttempts).toBe(0);

    const badType = parseBackup({
      app: 'blindfold-trainer',
      schema: 1,
      exportedAt: 10,
      attempts: [],
      sessions: [],
      settings: null,
      ghostAttempts: { not: 'an array' },
    });
    expect(badType).toEqual({ ok: false, error: 'Backup ghostAttempts must be an array.' });

    const validWithId = { ...makeGhostAttempt({ puzzleId: 'ok' }), id: 42 };
    const invalidSquare = { ...makeGhostAttempt(), checkSquare: 'z9' };
    const invalidThemes = { ...makeGhostAttempt(), themes: ['ok', 123] };
    const invalidMethod = { ...makeGhostAttempt(), inputMethod: 'telepathy' };
    const invalidUserUci = { ...makeGhostAttempt(), userUci: 123 };

    const mixed = parseBackup({
      app: 'blindfold-trainer',
      schema: 1,
      exportedAt: 20,
      attempts: [],
      sessions: [],
      settings: null,
      ghostAttempts: [validWithId, invalidSquare, invalidThemes, invalidMethod, invalidUserUci, { junk: true }],
    });
    expect(mixed.ok).toBe(true);
    if (!mixed.ok) return;
    expect(mixed.data.ghostAttempts).toHaveLength(1);
    expect(mixed.data.ghostAttempts?.[0]?.id).toBeUndefined();
    expect(mixed.data.ghostAttempts?.[0]?.puzzleId).toBe('ok');
    expect(mixed.droppedGhostAttempts).toBe(5);
    expect(isValidGhostAttempt(makeGhostAttempt())).toBe(true);
  });

  it('resetAll clears ghostAttempts', async () => {
    const d = freshDb();
    await logGhostAttempt(makeGhostAttempt({ puzzleId: 'p1', timestamp: 100 }), d);
    await logGhostAttempt(makeGhostAttempt({ puzzleId: 'p2', timestamp: 200 }), d);
    await saveSettings({ ghostSpeak: true }, d);
    expect(await d.ghostAttempts.count()).toBe(2);

    await resetAll(d);
    expect(await d.ghostAttempts.count()).toBe(0);
    expect(await d.settings.count()).toBe(1);

    await logGhostAttempt(makeGhostAttempt({ puzzleId: 'p3', timestamp: 300 }), d);
    await resetAll(d, true);
    expect(await d.ghostAttempts.count()).toBe(0);
    expect(await d.settings.count()).toBe(0);
  });
});
