import { afterEach, describe, expect, it } from 'vitest';
import { makeAttempt } from '../test/factories';
import { TrainerDB, getSettings, logAttempt, recentAttempts, saveSettings } from './db';

let n = 0;
const dbs: TrainerDB[] = [];
function freshDb(): TrainerDB {
  const d = new TrainerDB(`test-${n++}`);
  dbs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete();
});

describe('db', () => {
  it('recentAttempts returns the newest N for a drill, oldest first', async () => {
    const d = freshDb();
    for (let i = 0; i < 5; i++) await logAttempt(makeAttempt({ drill: 'color_parity', latencyMs: i }), d);
    await logAttempt(makeAttempt({ drill: 'coordinate_lock' }), d);
    const got = await recentAttempts('color_parity', 3, {}, d);
    expect(got.map((a) => a.latencyMs)).toEqual([2, 3, 4]);
  });

  it('filters by orientation and input method', async () => {
    const d = freshDb();
    await logAttempt(makeAttempt({ drill: 'coordinate_lock', orientation: 'black', latencyMs: 1 }), d);
    await logAttempt(makeAttempt({ drill: 'coordinate_lock', orientation: 'white', latencyMs: 2 }), d);
    await logAttempt(makeAttempt({ drill: 'coordinate_lock', orientation: 'black', inputMethod: 'voice', latencyMs: 3 }), d);
    const black = await recentAttempts('coordinate_lock', 10, { orientation: 'black' }, d);
    expect(black.map((a) => a.latencyMs)).toEqual([1, 3]);
    const blackNoVoice = await recentAttempts(
      'coordinate_lock',
      10,
      { orientation: 'black', inputMethods: ['keyboard', 'pointer', 'touch'] },
      d,
    );
    expect(blackNoVoice.map((a) => a.latencyMs)).toEqual([1]);
  });

  it('settings default and merge', async () => {
    const d = freshDb();
    expect((await getSettings(d)).forceBlackRatio).toBe('auto');
    await saveSettings({ soundEnabled: true }, d);
    const s = await getSettings(d);
    expect(s.soundEnabled).toBe(true);
    expect(s.sessionLengthReps).toBe(40);
  });
});
