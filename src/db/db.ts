import Dexie, { type Table } from 'dexie';
import {
  DEFAULT_SETTINGS,
  type AttemptLog,
  type BlindGameRecord,
  type DrillType,
  type GhostAttempt,
  type InputMethod,
  type PgnLibraryEntry,
  type ReplaySession,
  type Orientation,
  type SessionRecord,
  type UserSettings,
} from './schema';

export class TrainerDB extends Dexie {
  attempts!: Table<AttemptLog, number>;
  sessions!: Table<SessionRecord, string>;
  settings!: Table<UserSettings, 'default'>;
  ghostAttempts!: Table<GhostAttempt, number>;
  blindGames!: Table<BlindGameRecord, string>;
  pgnLibrary!: Table<PgnLibraryEntry, string>;
  replaySessions!: Table<ReplaySession, string>;

  constructor(name = 'blindfold-trainer') {
    super(name);
    // Version 1. To change indexes or shapes, add a new this.version(n).stores(...).upgrade(...);
    // never edit this block once real data exists.
    this.version(1).stores({
      attempts: '++id, timestamp, drill, sessionId, [drill+timestamp], [drill+orientation+timestamp]',
      sessions: 'id, startedAt, kind',
      settings: 'id',
    });
    // Version 2 (M2): Ghost-Ply attempts. Other tables carry over unchanged.
    this.version(2).stores({
      ghostAttempts: '++id, timestamp, puzzleId, plies',
    });
    // Version 3 (M2): blindfold games with their checkpoint reconstructions.
    this.version(3).stores({
      blindGames: 'id, startedAt',
    });
    // Version 4 (M3): repertoire library and replay sessions.
    this.version(4).stores({
      pgnLibrary: 'id, addedAt',
      replaySessions: 'id, startedAt, libraryId',
    });
  }
}

export const db = new TrainerDB();

export async function logAttempt(attempt: AttemptLog, database: TrainerDB = db): Promise<number> {
  return database.attempts.add(attempt);
}

export interface AttemptFilter {
  orientation?: Orientation;
  /** Only these input methods. Omit for all. */
  inputMethods?: readonly InputMethod[];
}

/**
 * The most recent `limit` attempts for a drill, returned OLDEST FIRST
 * (chronological), which is what the adaptive engine expects.
 */
export async function recentAttempts(
  drill: DrillType,
  limit: number,
  filter: AttemptFilter = {},
  database: TrainerDB = db,
): Promise<AttemptLog[]> {
  const collection =
    filter.orientation === undefined
      ? database.attempts.where('[drill+timestamp]').between([drill, Dexie.minKey], [drill, Dexie.maxKey])
      : database.attempts
          .where('[drill+orientation+timestamp]')
          .between([drill, filter.orientation, Dexie.minKey], [drill, filter.orientation, Dexie.maxKey]);
  const methods = filter.inputMethods;
  const newestFirst = await collection
    .reverse()
    .filter((a) => methods === undefined || methods.includes(a.inputMethod))
    .limit(limit)
    .toArray();
  return newestFirst.reverse();
}

/** R32: every attempt of these drills, oldest first per drill (the missed-item review walks them all). */
export async function allAttemptsFor(drills: readonly DrillType[], database: TrainerDB = db): Promise<AttemptLog[]> {
  const lists = await Promise.all(
    drills.map((d) => database.attempts.where('[drill+timestamp]').between([d, Dexie.minKey], [d, Dexie.maxKey]).toArray()),
  );
  return lists.flat();
}

export async function getSettings(database: TrainerDB = db): Promise<UserSettings> {
  const stored = await database.settings.get('default');
  return { ...DEFAULT_SETTINGS, ...stored, id: 'default' };
}

export async function saveSettings(patch: Partial<Omit<UserSettings, 'id'>>, database: TrainerDB = db): Promise<UserSettings> {
  // One transaction: two saves at once (a Settings change while a drill syncs its parity gate)
  // used to read the same old row, and the second write undid the first.
  return database.transaction('rw', database.settings, async () => {
    const next = { ...(await getSettings(database)), ...patch, id: 'default' as const };
    await database.settings.put(next);
    return next;
  });
}

/**
 * Ask the browser not to evict our data when the device runs low on space (IndexedDB is "best
 * effort" by default). Chrome decides silently, and grants it to installed apps.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

export async function startSessionRecord(record: SessionRecord, database: TrainerDB = db): Promise<void> {
  await database.sessions.put(record);
}

export async function finishSessionRecord(
  id: string,
  patch: Pick<SessionRecord, 'reps' | 'correct'>,
  database: TrainerDB = db,
): Promise<void> {
  await database.sessions.update(id, { ...patch, endedAt: Date.now() });
}

export async function logGhostAttempt(attempt: GhostAttempt, database: TrainerDB = db): Promise<number> {
  return database.ghostAttempts.add(attempt);
}

/** Every Ghost-Ply attempt, OLDEST FIRST (the M5 review queue needs the whole history). */
export async function allGhostAttempts(database: TrainerDB = db): Promise<GhostAttempt[]> {
  return database.ghostAttempts.orderBy('timestamp').toArray();
}

/** The most recent `limit` Ghost-Ply attempts, OLDEST FIRST. */
export async function recentGhostAttempts(limit: number, database: TrainerDB = db): Promise<GhostAttempt[]> {
  const newestFirst = await database.ghostAttempts.orderBy('timestamp').reverse().limit(limit).toArray();
  return newestFirst.reverse();
}

/** Insert or update a blindfold game (the page saves after every move and checkpoint). */
export async function saveBlindGame(game: BlindGameRecord, database: TrainerDB = db): Promise<void> {
  await database.blindGames.put(game);
}

/** The most recent `limit` blindfold games, OLDEST FIRST. */
export async function recentBlindGames(limit: number, database: TrainerDB = db): Promise<BlindGameRecord[]> {
  const newestFirst = await database.blindGames.orderBy('startedAt').reverse().limit(limit).toArray();
  return newestFirst.reverse();
}

export async function savePgn(entry: PgnLibraryEntry, database: TrainerDB = db): Promise<void> {
  await database.pgnLibrary.put(entry);
}

export async function listPgns(database: TrainerDB = db): Promise<PgnLibraryEntry[]> {
  return database.pgnLibrary.orderBy('addedAt').toArray();
}

export async function deletePgn(id: string, database: TrainerDB = db): Promise<void> {
  await database.pgnLibrary.delete(id);
}

export async function saveReplaySession(session: ReplaySession, database: TrainerDB = db): Promise<void> {
  await database.replaySessions.put(session);
}

/** The most recent `limit` replay sessions, OLDEST FIRST. */
export async function recentReplaySessions(limit: number, database: TrainerDB = db): Promise<ReplaySession[]> {
  const newestFirst = await database.replaySessions.orderBy('startedAt').reverse().limit(limit).toArray();
  return newestFirst.reverse();
}
