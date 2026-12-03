import type { AttemptLog, UserSettings } from '../db/schema';
import { DEFAULT_SETTINGS } from '../db/schema';
import type { DrillContext } from '../engine/drill';
import { seededRng, type Rng } from '../engine/rng';

export function makeCtx<P>(
  partial: { history?: AttemptLog[]; previous?: P | null; rng?: Rng; settings?: Partial<UserSettings> } = {},
): DrillContext<P> {
  return {
    history: partial.history ?? [],
    previous: partial.previous ?? null,
    rng: partial.rng ?? seededRng(42),
    settings: { ...DEFAULT_SETTINGS, ...partial.settings },
  };
}
