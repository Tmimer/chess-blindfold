import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup, parseBackup, resetAll } from './backup';
import { TrainerDB, savePgn, saveReplaySession } from './db';
import type { ReplaySession } from './schema';

let n = 0;
const dbs: TrainerDB[] = [];
function freshDb(): TrainerDB {
  const d = new TrainerDB(`backup-replay-${n++}`);
  dbs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete();
});

const replay = (id: string): ReplaySession => ({
  id,
  startedAt: 10,
  endedAt: 20,
  libraryId: 'mine',
  gameIndex: 0,
  title: 'A – B',
  pliesPlayed: 12,
  peeks: 1,
  audits: [{ ply: 9, quadrant: 'white_kingside', accuracy: 0.5, correct: 2, missing: 2, displaced: 0, wrong: 0, phantom: 0, skipped: false }],
  candidates: [{ ply: 10, played: 'e2e4', best: 'd2d4', gameMove: 'g1f3', loss: 40, grade: 'good' }],
});

describe('backup: PGN library and replay sessions', () => {
  it('exports user PGNs (not built-ins) and replays, and imports them deduped by id', async () => {
    const src = freshDb();
    await savePgn({ id: 'builtin-classics', name: 'Classics', pgn: '1. e4 *', addedAt: 0, builtIn: true }, src);
    await savePgn({ id: 'mine', name: 'Mine', pgn: '1. d4 *', addedAt: 5 }, src);
    await saveReplaySession(replay('r1'), src);

    const file = JSON.parse(JSON.stringify(await exportBackup(src, 1)));
    expect(file.pgnLibrary.map((e: { id: string }) => e.id)).toEqual(['mine']);
    const parsed = parseBackup(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.droppedReplaySessions).toBe(0);

    const dst = freshDb();
    const r = await importBackup(parsed.data, dst);
    expect(r).toMatchObject({ pgnsAdded: 1, replaySessionsAdded: 1 });
    expect(await dst.replaySessions.get('r1')).toEqual(replay('r1'));
    expect(await importBackup(parsed.data, dst)).toMatchObject({ pgnsAdded: 0, replaySessionsAdded: 0 });
  });

  it('treats both as optional and drops invalid rows', () => {
    const base = { app: 'blindfold-trainer', schema: 1, attempts: [], sessions: [], settings: null };
    const legacy = parseBackup(base);
    expect(legacy.ok && legacy.data.replaySessions).toEqual([]);
    const bad = parseBackup({ ...base, replaySessions: [{ id: 'x' }, replay('ok')], pgnLibrary: [{ id: 'b', name: 'x', pgn: '', addedAt: 0, builtIn: true }] });
    expect(bad.ok && [bad.droppedReplaySessions, bad.droppedPgns, bad.data.replaySessions?.length]).toEqual([1, 1, 1]);
    expect(parseBackup({ ...base, pgnLibrary: 'nope' })).toEqual({ ok: false, error: 'Backup pgnLibrary must be an array.' });
  });

  it('resetAll clears replay sessions but keeps the library', async () => {
    const d = freshDb();
    await savePgn({ id: 'mine', name: 'Mine', pgn: '1. d4 *', addedAt: 5 }, d);
    await saveReplaySession(replay('r1'), d);
    await resetAll(d);
    expect(await d.replaySessions.count()).toBe(0);
    expect(await d.pgnLibrary.count()).toBe(1);
  });
});
