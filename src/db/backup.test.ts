import { afterEach, describe, expect, it } from 'vitest';
import { makeAttempt } from '../test/factories';
import { exportBackup, importBackup, parseBackup, resetAll } from './backup';
import { TrainerDB, logAttempt, saveSettings } from './db';

let n = 0;
const dbs: TrainerDB[] = [];
function freshDb(): TrainerDB {
  const d = new TrainerDB(`backup-${n++}`);
  dbs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete();
});

describe('backup', () => {
  it('round-trips through JSON into an empty database', async () => {
    const src = freshDb();
    await logAttempt(makeAttempt({ targetSquare: 'a1' }), src);
    await logAttempt(makeAttempt({ targetSquare: 'b2', meta: { trap: 'linked' } }), src);
    await src.sessions.put({ id: 's1', kind: 'color_parity', startedAt: 1, reps: 2, correct: 2 });
    await saveSettings({ soundEnabled: true }, src);

    const file = JSON.parse(JSON.stringify(await exportBackup(src, 99)));
    expect(file.attempts[0].id).toBeUndefined();
    const parsed = parseBackup(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const dst = freshDb();
    const r = await importBackup(parsed.data, dst);
    expect(r).toEqual({ added: 2, skipped: 0, sessionsAdded: 1, settingsRestored: true });
    expect((await dst.attempts.toArray()).map((a) => a.targetSquare)).toEqual(['a1', 'b2']);
    expect((await dst.settings.get('default'))?.soundEnabled).toBe(true);

    // Importing again adds nothing.
    expect(await importBackup(parsed.data, dst)).toEqual({ added: 0, skipped: 2, sessionsAdded: 0, settingsRestored: false });
  });

  it('rejects foreign files and drops bad entries', () => {
    expect(parseBackup(null).ok).toBe(false);
    expect(parseBackup({ app: 'other', schema: 1, attempts: [], sessions: [] }).ok).toBe(false);
    expect(parseBackup({ app: 'blindfold-trainer', schema: 2, attempts: [], sessions: [] }).ok).toBe(false);
    const r = parseBackup({
      app: 'blindfold-trainer',
      schema: 1,
      exportedAt: 5,
      attempts: [makeAttempt(), { ...makeAttempt(), targetSquare: 'z9' }, { junk: true }],
      sessions: [{ id: 'x', kind: 'warmup', startedAt: 1, reps: 0, correct: 0 }, { id: 3 }],
      settings: { id: 'default', forceBlackRatio: 'bad' },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.attempts).toHaveLength(1);
    expect(r.droppedAttempts).toBe(2);
    expect(r.droppedSessions).toBe(1);
    expect(r.data.settings).toBeNull();
  });

  it('resetAll clears attempts and sessions but keeps settings by default', async () => {
    const d = freshDb();
    await logAttempt(makeAttempt(), d);
    await saveSettings({ soundEnabled: true }, d);
    await resetAll(d);
    expect(await d.attempts.count()).toBe(0);
    expect(await d.settings.count()).toBe(1);
    await resetAll(d, true);
    expect(await d.settings.count()).toBe(0);
  });
});
