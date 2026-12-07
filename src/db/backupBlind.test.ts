import { afterEach, describe, expect, it } from 'vitest';
import {
  exportBackup,
  importBackup,
  isValidBlindGame,
  isValidReconstruction,
  parseBackup,
  resetAll,
} from './backup';
import { TrainerDB, saveBlindGame, saveSettings } from './db';
import type { BlindGameRecord, ReconstructionRecord } from './schema';

let n = 0;
const dbs: TrainerDB[] = [];
function freshDb(): TrainerDB {
  const d = new TrainerDB(`backup-blind-${n++}`);
  dbs.push(d);
  return d;
}

afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete();
});

function makeReconstruction(partial: Partial<ReconstructionRecord> = {}): ReconstructionRecord {
  return {
    move: 12,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    placed: { e4: 'wP', e1: 'wK', e8: 'bK' },
    accuracy: 0.9,
    correct: 27,
    displaced: 1,
    wrong: 0,
    missing: 2,
    phantom: 1,
    latencyMs: 14_200,
    skipped: false,
    ...partial,
  };
}

function makeBlindGame(partial: Partial<BlindGameRecord> = {}): BlindGameRecord {
  return {
    id: 'bg-1',
    startedAt: 1_700_000_001_000,
    endedAt: 1_700_000_050_000,
    userColor: 'white',
    engineElo: 1500,
    visibility: 'empty',
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
    result: '1-0',
    termination: 'checkmate',
    reconstructions: [makeReconstruction()],
    illegalAttempts: 1,
    ...partial,
  };
}

describe('backup blindGames', () => {
  it('round-trips blindGames and blind settings, merges, and dedupes on id', async () => {
    const src = freshDb();
    await saveBlindGame(makeBlindGame({ id: 'g1', startedAt: 1000 }), src);
    await saveBlindGame(
      makeBlindGame({
        id: 'g2',
        startedAt: 2000,
        endedAt: undefined,
        userColor: 'black',
        visibility: 'disks',
        result: undefined,
        termination: undefined,
        reconstructions: [],
      }),
      src,
    );
    await saveSettings({ blindElo: 1740, blindColor: 'black' }, src);

    const exported = await exportBackup(src, 777);
    expect(exported.blindGames?.map((g) => g.id)).toEqual(['g1', 'g2']);

    const json = JSON.parse(JSON.stringify(exported));
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.droppedBlindGames).toBe(0);
    expect(parsed.data.blindGames).toHaveLength(2);
    expect(parsed.data.settings?.blindElo).toBe(1740);
    expect(parsed.data.settings?.blindColor).toBe('black');

    const dst = freshDb();
    await saveBlindGame(makeBlindGame({ id: 'g1', startedAt: 999 }), dst);

    // Also test in-batch dedupe by duplicating g2
    const batch = {
      ...parsed.data,
      blindGames: [...(parsed.data.blindGames ?? []), makeBlindGame({ id: 'g2', startedAt: 2500 })],
    };

    const res = await importBackup(batch, dst);
    expect(res).toEqual({
      added: 0,
      skipped: 0,
      sessionsAdded: 0,
      settingsRestored: true,
      blindGamesAdded: 1,
      blindGamesSkipped: 2,
    });

    const stored = await dst.blindGames.orderBy('startedAt').toArray();
    expect(stored.map((g) => `${g.id}@${g.startedAt}`)).toEqual(['g1@999', 'g2@2000']);
    const dstSettings = await dst.settings.get('default');
    expect(dstSettings?.blindElo).toBe(1740);
    expect(dstSettings?.blindColor).toBe('black');

    const res2 = await importBackup(parsed.data, dst);
    expect(res2).toEqual({
      added: 0,
      skipped: 0,
      sessionsAdded: 0,
      settingsRestored: false,
      blindGamesAdded: 0,
      blindGamesSkipped: 2,
    });
  });

  it('parseBackup accepts legacy backups without blindGames and drops invalid blindGames', () => {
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
    expect(legacy.data.blindGames).toEqual([]);
    expect(legacy.droppedBlindGames).toBe(0);

    const badType = parseBackup({
      app: 'blindfold-trainer',
      schema: 1,
      exportedAt: 10,
      attempts: [],
      sessions: [],
      settings: null,
      blindGames: { not: 'an array' },
    });
    expect(badType).toEqual({ ok: false, error: 'Backup blindGames must be an array.' });

    const valid = makeBlindGame({ id: 'ok' });
    const badColor = { ...makeBlindGame({ id: 'b1' }), userColor: 'green' };
    const badVis = { ...makeBlindGame({ id: 'b2' }), visibility: 'blind' };
    const badResult = { ...makeBlindGame({ id: 'b3' }), result: '2-0' };
    const badReconPlaced = {
      ...makeBlindGame({ id: 'b4' }),
      reconstructions: [{ ...makeReconstruction(), placed: { e4: 123 } }],
    };
    const badReconSkipped = {
      ...makeBlindGame({ id: 'b5' }),
      reconstructions: [{ ...makeReconstruction(), skipped: 'no' }],
    };

    const mixed = parseBackup({
      app: 'blindfold-trainer',
      schema: 1,
      exportedAt: 20,
      attempts: [],
      sessions: [],
      settings: {
        id: 'default',
        forceBlackRatio: 'auto',
        coordinateParityUnlocked: false,
        soundEnabled: false,
        sessionLengthReps: 40,
        blindElo: 1600,
        blindColor: 'purple',
      },
      blindGames: [valid, badColor, badVis, badResult, badReconPlaced, badReconSkipped, { junk: true }],
    });
    expect(mixed.ok).toBe(true);
    if (!mixed.ok) return;
    expect(mixed.data.blindGames).toHaveLength(1);
    expect(mixed.data.blindGames?.[0]?.id).toBe('ok');
    expect(mixed.droppedBlindGames).toBe(6);
    expect(mixed.data.settings).toBeNull();
    expect(isValidReconstruction(makeReconstruction())).toBe(true);
    expect(isValidBlindGame(valid)).toBe(true);
  });

  it('R33: accepts spoken checks on a reconstruction and rejects malformed ones', () => {
    const voice = [
      { square: 'e5', expected: 'bP', answer: 'bP' },
      { square: 'f3', expected: 'empty', answer: null },
    ];
    expect(isValidReconstruction({ ...makeReconstruction(), skipped: true, voice })).toBe(true);
    expect(isValidReconstruction({ ...makeReconstruction(), voice: [{ square: 'e5', expected: 'bP', answer: 3 }] })).toBe(false);
    expect(isValidReconstruction({ ...makeReconstruction(), voice: 'e5' })).toBe(false);
    expect(isValidReconstruction({ ...makeReconstruction(), skipped: true, voice: [{ square: 'z9', expected: 'bP', answer: null }] })).toBe(false);
  });

  it('resetAll clears blindGames', async () => {
    const d = freshDb();
    await saveBlindGame(makeBlindGame({ id: 'g1', startedAt: 100 }), d);
    await saveBlindGame(makeBlindGame({ id: 'g2', startedAt: 200 }), d);
    await saveSettings({ blindElo: 1800 }, d);
    expect(await d.blindGames.count()).toBe(2);

    await resetAll(d);
    expect(await d.blindGames.count()).toBe(0);
    expect(await d.settings.count()).toBe(1);

    await saveBlindGame(makeBlindGame({ id: 'g3', startedAt: 300 }), d);
    await resetAll(d, true);
    expect(await d.blindGames.count()).toBe(0);
    expect(await d.settings.count()).toBe(0);
  });
});
