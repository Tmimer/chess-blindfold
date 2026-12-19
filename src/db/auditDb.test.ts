// White-box audit (2026-12-19): migrations, concurrent writes and imports.

import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { makeAttempt } from '../test/factories';
import { exportBackup, importBackup, parseBackup } from './backup';
import { TrainerDB, getSettings, logAttempt, recentAttempts, saveSettings } from './db';
import type { SessionRecord } from './schema';

const open: Dexie[] = [];
let n = 0;
function freshDb(name = `audit-${n++}`): TrainerDB {
  const d = new TrainerDB(name);
  open.push(d);
  return d;
}
afterEach(async () => {
  for (const d of open.splice(0)) await d.delete();
});

const V1 = {
  attempts: '++id, timestamp, drill, sessionId, [drill+timestamp], [drill+orientation+timestamp]',
  sessions: 'id, startedAt, kind',
  settings: 'id',
};

describe('migrations', () => {
  it.each([1, 2, 3, 4])('a version %i database opens in the current app with its data intact', async (version) => {
    const name = `audit-migrate-${version}`;
    const old = new Dexie(name);
    old.version(1).stores(V1);
    if (version >= 2) old.version(2).stores({ ghostAttempts: '++id, timestamp, puzzleId, plies' });
    if (version >= 3) old.version(3).stores({ blindGames: 'id, startedAt' });
    if (version >= 4) old.version(4).stores({ pgnLibrary: 'id, addedAt', replaySessions: 'id, startedAt, libraryId' });
    for (let i = 0; i < 3; i++) await old.table('attempts').add(makeAttempt({ drill: 'color_parity', timestamp: 100 + i, latencyMs: i }));
    await old.table('sessions').add({ id: 's1', kind: 'color_parity', startedAt: 1, reps: 3, correct: 3 });
    await old.table('settings').put({ id: 'default', forceBlackRatio: 0.6, coordinateParityUnlocked: true, soundEnabled: true, sessionLengthReps: 20 });
    old.close();

    const db = freshDb(name);
    expect((await recentAttempts('color_parity', 10, {}, db)).map((a) => a.latencyMs)).toEqual([0, 1, 2]);
    expect(await db.sessions.get('s1')).toMatchObject({ reps: 3 });
    // An old settings row keeps its values and gains the defaults added since.
    expect(await getSettings(db)).toMatchObject({ forceBlackRatio: 0.6, soundEnabled: true, sessionLengthReps: 20, voiceLang: 'en-US' });
    expect(db.verno).toBe(4);
    for (const t of [db.ghostAttempts, db.blindGames, db.pgnLibrary, db.replaySessions]) expect(await t.count()).toBe(0);
  });
});

describe('concurrent writes', () => {
  it('settings saved at the same moment all survive', async () => {
    const d = freshDb();
    await Promise.all([
      saveSettings({ soundEnabled: true }, d),
      saveSettings({ coordinateParityUnlocked: true }, d),
      saveSettings({ blindElo: 1800 }, d),
      saveSettings({ voiceHandsFree: true }, d),
    ]);
    expect(await getSettings(d)).toMatchObject({
      soundEnabled: true,
      coordinateParityUnlocked: true,
      blindElo: 1800,
      voiceHandsFree: true,
    });
  });
});

describe('import', () => {
  const session = (id: string): SessionRecord => ({ id, kind: 'color_parity', startedAt: 1, reps: 1, correct: 1 });

  it('a session listed twice does not abort the whole import', async () => {
    const src = freshDb();
    await logAttempt(makeAttempt({ drill: 'color_parity' }), src);
    const file = await exportBackup(src);
    const parsed = parseBackup(JSON.parse(JSON.stringify({ ...file, sessions: [session('a'), session('a'), session('b')] })));
    if (!parsed.ok) throw new Error(parsed.error);
    const dst = freshDb();
    const r = await importBackup(parsed.data, dst);
    expect(r).toMatchObject({ added: 1, sessionsAdded: 2 });
    expect(await dst.attempts.count()).toBe(1);
    // And importing the same file again adds nothing.
    expect(await importBackup(parsed.data, dst)).toMatchObject({ added: 0, skipped: 1, sessionsAdded: 0 });
  });

  it('a failed import leaves nothing behind', async () => {
    const src = freshDb();
    await logAttempt(makeAttempt({ drill: 'color_parity' }), src);
    const file = await exportBackup(src);
    const dst = freshDb();
    // `structuredClone` can't store a function, so the last table's write fails.
    const poison = { id: 'r', startedAt: 1, libraryId: 'x', gameIndex: 0, title: 't', pliesPlayed: 0, audits: [], candidates: [], bad: () => 1 };
    await expect(importBackup({ ...file, sessions: [session('a')], replaySessions: [poison as never] }, dst)).rejects.toThrow();
    expect(await dst.attempts.count()).toBe(0);
    expect(await dst.sessions.count()).toBe(0);
  });
});
