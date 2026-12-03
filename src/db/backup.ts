// JSON export / import / reset. Import merges and never overwrites existing attempts.

import { db as defaultDb, type TrainerDB } from './db';
import type { AttemptLog, DrillType, InputMethod, InversionErrorType, SessionRecord, UserSettings } from './schema';
import { isSquare } from '../engine/geometry';

export const BACKUP_APP = 'blindfold-trainer';
export const BACKUP_SCHEMA = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  schema: typeof BACKUP_SCHEMA;
  exportedAt: number;
  attempts: AttemptLog[];
  sessions: SessionRecord[];
  settings: UserSettings | null;
}

export async function exportBackup(database: TrainerDB = defaultDb, now = Date.now()): Promise<BackupFile> {
  const [attempts, sessions, settings] = await Promise.all([
    database.attempts.orderBy('timestamp').toArray(),
    database.sessions.toArray(),
    database.settings.get('default'),
  ]);
  return {
    app: BACKUP_APP,
    schema: BACKUP_SCHEMA,
    exportedAt: now,
    attempts: attempts.map(({ id: _id, ...rest }) => rest),
    sessions,
    settings: settings ?? null,
  };
}

const DRILLS: readonly DrillType[] = ['color_parity', 'coordinate_lock', 'geometry_link', 'name_square'];
const METHODS: readonly InputMethod[] = ['keyboard', 'pointer', 'touch', 'voice'];
const ERRORS: readonly InversionErrorType[] = ['none', 'rank_flip', 'file_mirror', 'full_180_flip', 'adjacent_slip', 'other'];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === 'string';

export function isValidAttempt(x: unknown): x is AttemptLog {
  if (!isObj(x)) return false;
  return (
    isStr(x.sessionId) &&
    isNum(x.timestamp) &&
    DRILLS.includes(x.drill as DrillType) &&
    isNum(x.drillVersion) &&
    (x.orientation === 'white' || x.orientation === 'black') &&
    METHODS.includes(x.inputMethod as InputMethod) &&
    isStr(x.targetSquare) &&
    isSquare(x.targetSquare) &&
    (x.secondarySquare === undefined || (isStr(x.secondarySquare) && isSquare(x.secondarySquare))) &&
    (x.pieceType === undefined || x.pieceType === 'bishop' || x.pieceType === 'knight') &&
    isStr(x.expected) &&
    isStr(x.userAnswer) &&
    typeof x.isCorrect === 'boolean' &&
    ERRORS.includes(x.errorType as InversionErrorType) &&
    typeof x.ambiguous === 'boolean' &&
    isNum(x.latencyMs) &&
    typeof x.latencyValid === 'boolean' &&
    (x.meta === undefined || isObj(x.meta))
  );
}

function isValidSession(x: unknown): x is SessionRecord {
  return (
    isObj(x) &&
    isStr(x.id) &&
    isStr(x.kind) &&
    isNum(x.startedAt) &&
    (x.endedAt === undefined || isNum(x.endedAt)) &&
    isNum(x.reps) &&
    isNum(x.correct)
  );
}

function isValidSettings(x: unknown): x is UserSettings {
  return (
    isObj(x) &&
    x.id === 'default' &&
    (x.forceBlackRatio === 'auto' || isNum(x.forceBlackRatio)) &&
    typeof x.coordinateParityUnlocked === 'boolean' &&
    typeof x.soundEnabled === 'boolean' &&
    isNum(x.sessionLengthReps)
  );
}

export type ParseResult =
  | { ok: true; data: BackupFile; droppedAttempts: number; droppedSessions: number }
  | { ok: false; error: string };

/** Validate a parsed JSON value. Bad entries are dropped and counted; a wrong file is rejected. */
export function parseBackup(json: unknown): ParseResult {
  if (!isObj(json)) return { ok: false, error: 'Not a backup file (expected a JSON object).' };
  if (json.app !== BACKUP_APP) return { ok: false, error: 'Not a Blindfold Trainer backup.' };
  if (json.schema !== BACKUP_SCHEMA) return { ok: false, error: `Unsupported backup schema ${String(json.schema)}.` };
  if (!Array.isArray(json.attempts) || !Array.isArray(json.sessions)) {
    return { ok: false, error: 'Backup is missing attempts or sessions.' };
  }
  const attempts = json.attempts.filter(isValidAttempt).map(({ id: _id, ...rest }) => rest as AttemptLog);
  const sessions = json.sessions.filter(isValidSession);
  return {
    ok: true,
    data: {
      app: BACKUP_APP,
      schema: BACKUP_SCHEMA,
      exportedAt: isNum(json.exportedAt) ? json.exportedAt : 0,
      attempts,
      sessions,
      settings: isValidSettings(json.settings) ? json.settings : null,
    },
    droppedAttempts: json.attempts.length - attempts.length,
    droppedSessions: json.sessions.length - sessions.length,
  };
}

const attemptKey = (a: AttemptLog) => `${a.sessionId}|${a.timestamp}|${a.drill}|${a.targetSquare}`;

export interface ImportResult {
  added: number;
  skipped: number;
  sessionsAdded: number;
  settingsRestored: boolean;
}

/**
 * Merge a backup. Attempts already present (same session, timestamp, drill, square) are skipped.
 * Sessions are added only if their id is new. Settings are restored only when none are stored.
 */
export async function importBackup(data: BackupFile, database: TrainerDB = defaultDb): Promise<ImportResult> {
  return database.transaction('rw', database.attempts, database.sessions, database.settings, async () => {
    const existing = new Set((await database.attempts.toArray()).map(attemptKey));
    const fresh: AttemptLog[] = [];
    for (const a of data.attempts) {
      const k = attemptKey(a);
      if (existing.has(k)) continue;
      existing.add(k);
      fresh.push(a);
    }
    await database.attempts.bulkAdd(fresh);
    const knownSessions = new Set(await database.sessions.toCollection().primaryKeys());
    const newSessions = data.sessions.filter((s) => !knownSessions.has(s.id));
    await database.sessions.bulkAdd(newSessions);
    let settingsRestored = false;
    if (data.settings && !(await database.settings.get('default'))) {
      await database.settings.put(data.settings);
      settingsRestored = true;
    }
    return {
      added: fresh.length,
      skipped: data.attempts.length - fresh.length,
      sessionsAdded: newSessions.length,
      settingsRestored,
    };
  });
}

/** Delete every attempt and session. Settings are kept unless `includeSettings`. */
export async function resetAll(database: TrainerDB = defaultDb, includeSettings = false): Promise<void> {
  await database.transaction('rw', database.attempts, database.sessions, database.settings, async () => {
    await database.attempts.clear();
    await database.sessions.clear();
    if (includeSettings) await database.settings.clear();
  });
}
