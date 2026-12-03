import { getSettings, recentAttempts, saveSettings } from './db';
import { orientationStatus } from '../engine/adaptive';
import { HISTORY_WINDOW } from '../engine/drill';

/** Re-evaluate and persist the Coordinate Lock parity gate flag from recent attempts. */
export async function syncParityGate(): Promise<void> {
  try {
    const [settings, history] = await Promise.all([
      getSettings(),
      recentAttempts('coordinate_lock', HISTORY_WINDOW),
    ]);
    const s = orientationStatus(history, settings.forceBlackRatio, settings.coordinateParityUnlocked);
    if (s.parityMet !== settings.coordinateParityUnlocked) {
      await saveSettings({ coordinateParityUnlocked: s.parityMet });
    }
  } catch (e) {
    console.error('syncParityGate failed', e);
  }
}
