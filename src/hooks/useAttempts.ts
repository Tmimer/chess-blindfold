import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings, recentAttempts } from '../db/db';
import { DEFAULT_SETTINGS, type AttemptLog, type DrillType, type UserSettings } from '../db/schema';

/** Recent attempts for a drill (oldest first), live. `undefined` while loading. */
export function useRecentAttempts(drill: DrillType, limit: number): AttemptLog[] | undefined {
  return useLiveQuery(() => recentAttempts(drill, limit), [drill, limit]);
}

/** Every attempt for a drill (oldest first), live. For Diagnostics. */
export function useAllAttempts(drill: DrillType): AttemptLog[] | undefined {
  return useLiveQuery(
    () => db.attempts.where('[drill+timestamp]').between([drill, Dexie.minKey], [drill, Dexie.maxKey]).toArray(),
    [drill],
  );
}

export function useSettings(): UserSettings {
  return useLiveQuery(() => getSettings(), [], DEFAULT_SETTINGS);
}
