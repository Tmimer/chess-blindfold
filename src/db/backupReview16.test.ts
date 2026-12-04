import { describe, expect, it } from 'vitest';
import { exportBackup, parseBackup } from './backup';
import { TrainerDB, saveSettings } from './db';

describe('backup validation: Replay settings (R16 review)', () => {
  it('rejects non-numeric replaySecondsPerMove or replayAuditEvery and preserves valid ones', async () => {
    const db = new TrainerDB('backup-review16-settings');
    try {
      await saveSettings({ replaySecondsPerMove: 4, replayAuditEvery: 8 }, db);
      const validRaw = JSON.parse(JSON.stringify(await exportBackup(db, 100)));
      const valid = parseBackup(validRaw);
      expect(valid.ok).toBe(true);
      if (valid.ok) {
        expect(valid.data.settings?.replaySecondsPerMove).toBe(4);
        expect(valid.data.settings?.replayAuditEvery).toBe(8);
      }

      const badPace = structuredClone(validRaw);
      badPace.settings.replaySecondsPerMove = 'fast';
      const r1 = parseBackup(badPace);
      expect(r1.ok).toBe(true);
      if (r1.ok) expect(r1.data.settings).toBeNull();

      const badAudit = structuredClone(validRaw);
      badAudit.settings.replayAuditEvery = null;
      const r2 = parseBackup(badAudit);
      expect(r2.ok).toBe(true);
      if (r2.ok) expect(r2.data.settings).toBeNull();
    } finally {
      await db.delete();
    }
  });
});
