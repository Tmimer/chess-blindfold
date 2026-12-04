import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings, recentAttempts, recentBlindGames, recentGhostAttempts, recentReplaySessions } from '../db/db';
import {
  DEFAULT_SETTINGS,
  type AttemptLog,
  type BlindGameRecord,
  type DrillType,
  type GhostAttempt,
  type ReplaySession,
  type UserSettings,
} from '../db/schema';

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

/** Recent Ghost-Ply attempts (oldest first), live. `undefined` while loading. */
export function useGhostAttempts(limit: number): GhostAttempt[] | undefined {
  return useLiveQuery(() => recentGhostAttempts(limit), [limit]);
}

/** Every Ghost-Ply attempt (oldest first), live. For Diagnostics. */
export function useAllGhostAttempts(): GhostAttempt[] | undefined {
  return useLiveQuery(() => db.ghostAttempts.orderBy('timestamp').toArray(), []);
}

/** Recent blindfold games (oldest first), live. `undefined` while loading. */
export function useBlindGames(limit: number): BlindGameRecord[] | undefined {
  return useLiveQuery(() => recentBlindGames(limit), [limit]);
}

/** Every blindfold game (oldest first), live. For Diagnostics. */
export function useAllBlindGames(): BlindGameRecord[] | undefined {
  return useLiveQuery(() => db.blindGames.orderBy('startedAt').toArray(), []);
}

export function useReplaySessions(limit: number): ReplaySession[] | undefined {
  return useLiveQuery(() => recentReplaySessions(limit), [limit]);
}

export function useSettings(): UserSettings {
  return useLiveQuery(() => getSettings(), [], DEFAULT_SETTINGS);
}
