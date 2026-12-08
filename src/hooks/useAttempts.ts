import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { allAttemptsFor, db, getSettings, recentAttempts, recentBlindGames, recentGhostAttempts, recentReplaySessions } from '../db/db';
import {
  DEFAULT_SETTINGS,
  type AttemptLog,
  type BlindGameRecord,
  type DrillType,
  type GhostAttempt,
  type ReplaySession,
  type SessionKind,
  type SessionRecord,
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

/** R32: every attempt of the given drills (oldest first per drill), live. Pass a constant array. */
export function useAttemptsFor(drills: readonly DrillType[]): AttemptLog[] | undefined {
  return useLiveQuery(() => allAttemptsFor(drills), [drills]);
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

/** R39: all sessions of one kind (e.g. 'warmup' for the Dashboard Today card). */
export function useSessionsByKind(kind: SessionKind): SessionRecord[] | undefined {
  return useLiveQuery(() => db.sessions.where('kind').equals(kind).toArray(), [kind]);
}

/**
 * Attempts across all drills from the last `days` days (plus one day of slack for the local
 * calendar), oldest first, live. For Diagnostics Progress, which only charts 14 days, so it
 * doesn't load a whole training history (R19).
 */
export function useRecentAttemptsAllDrills(days: number): AttemptLog[] | undefined {
  return useLiveQuery(
    () => db.attempts.where('timestamp').aboveOrEqual(Date.now() - (days + 1) * 86_400_000).sortBy('timestamp'),
    [days],
  );
}

/** Timestamps from all training tables for computing the daily training streak. */
export function useStreakTimestamps(): number[] | undefined {
  return useLiveQuery(async () => {
    const [a, g, b, r] = await Promise.all([
      db.attempts.orderBy('timestamp').keys(),
      db.ghostAttempts.orderBy('timestamp').keys(),
      db.blindGames.orderBy('startedAt').keys(),
      db.replaySessions.orderBy('startedAt').keys(),
    ]);
    return [...a, ...g, ...b, ...r].filter((x): x is number => typeof x === 'number');
  }, []);
}

export function useSettings(): UserSettings {
  return useLiveQuery(() => getSettings(), [], DEFAULT_SETTINGS);
}
