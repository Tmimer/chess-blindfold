// JSON export / import / reset. Import merges and never overwrites existing attempts.

import { db as defaultDb, type TrainerDB } from './db';
import type {
  AttemptLog,
  BlindGameRecord,
  DrillType,
  GhostAttempt,
  InputMethod,
  InversionErrorType,
  PgnLibraryEntry,
  ReconstructionRecord,
  ReplaySession,
  SessionRecord,
  UserSettings,
} from './schema';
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
  ghostAttempts?: GhostAttempt[];
  blindGames?: BlindGameRecord[];
  /** User-added PGN entries (built-in classics are not exported). */
  pgnLibrary?: PgnLibraryEntry[];
  replaySessions?: ReplaySession[];
}

export async function exportBackup(database: TrainerDB = defaultDb, now = Date.now()): Promise<BackupFile> {
  const [attempts, sessions, settings, ghostAttempts, blindGames, pgnLibrary, replaySessions] = await Promise.all([
    database.attempts.orderBy('timestamp').toArray(),
    database.sessions.toArray(),
    database.settings.get('default'),
    database.ghostAttempts.orderBy('timestamp').toArray(),
    database.blindGames.orderBy('startedAt').toArray(),
    database.pgnLibrary.orderBy('addedAt').toArray(),
    database.replaySessions.orderBy('startedAt').toArray(),
  ]);
  return {
    app: BACKUP_APP,
    schema: BACKUP_SCHEMA,
    exportedAt: now,
    attempts: attempts.map(({ id: _id, ...rest }) => rest),
    sessions,
    settings: settings ?? null,
    ghostAttempts: ghostAttempts.map(({ id: _id, ...rest }) => rest),
    blindGames,
    pgnLibrary: pgnLibrary.filter((e) => !e.builtIn),
    replaySessions,
  };
}

const DRILLS: readonly DrillType[] = ['color_parity', 'coordinate_lock', 'geometry_link', 'name_square', 'ray_cast', 'knight_route', 'slider_route', 'relative_square'];
const METHODS: readonly InputMethod[] = ['keyboard', 'pointer', 'touch', 'voice'];
const ERRORS: readonly InversionErrorType[] = ['none', 'rank_flip', 'file_mirror', 'full_180_flip', 'adjacent_slip', 'other'];
const VISIBILITIES: readonly BlindGameRecord['visibility'][] = ['normal', 'disks', 'pawns', 'empty'];
const GAME_RESULTS: readonly NonNullable<BlindGameRecord['result']>[] = ['1-0', '0-1', '1/2-1/2'];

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

export function isValidGhostAttempt(x: unknown): x is GhostAttempt {
  if (!isObj(x)) return false;
  return (
    isStr(x.sessionId) &&
    isNum(x.timestamp) &&
    isStr(x.puzzleId) &&
    isNum(x.puzzleRating) &&
    Array.isArray(x.themes) &&
    x.themes.every(isStr) &&
    isNum(x.plies) &&
    (x.orientation === 'white' || x.orientation === 'black') &&
    isStr(x.checkSquare) &&
    isSquare(x.checkSquare) &&
    isStr(x.checkExpected) &&
    isStr(x.checkAnswer) &&
    typeof x.checkCorrect === 'boolean' &&
    isNum(x.checkLatencyMs) &&
    isStr(x.expectedUci) &&
    (x.userUci === null || isStr(x.userUci)) &&
    isStr(x.userInput) &&
    typeof x.moveCorrect === 'boolean' &&
    isStr(x.moveReason) &&
    isNum(x.moveLatencyMs) &&
    METHODS.includes(x.inputMethod as InputMethod) &&
    (x.boardless === undefined || typeof x.boardless === 'boolean') &&
    (x.review === undefined || typeof x.review === 'boolean')
  );
}

export function isValidReconstruction(x: unknown): x is ReconstructionRecord {
  if (!isObj(x)) return false;
  return (
    isNum(x.move) &&
    isStr(x.fen) &&
    isObj(x.placed) &&
    Object.values(x.placed).every(isStr) &&
    isNum(x.accuracy) &&
    isNum(x.correct) &&
    isNum(x.displaced) &&
    isNum(x.wrong) &&
    isNum(x.missing) &&
    isNum(x.phantom) &&
    isNum(x.latencyMs) &&
    typeof x.skipped === 'boolean' &&
    // R33: optional spoken checks of a voice-only game.
    (x.voice === undefined ||
      (Array.isArray(x.voice) &&
        x.voice.every((v) => isObj(v) && isStr(v.square) && isSquare(v.square) && isStr(v.expected) && (v.answer === null || isStr(v.answer)))))
  );
}

export function isValidBlindGame(x: unknown): x is BlindGameRecord {
  if (!isObj(x)) return false;
  return (
    isStr(x.id) &&
    isNum(x.startedAt) &&
    (x.endedAt === undefined || isNum(x.endedAt)) &&
    (x.userColor === 'white' || x.userColor === 'black') &&
    isNum(x.engineElo) &&
    VISIBILITIES.includes(x.visibility as BlindGameRecord['visibility']) &&
    isStr(x.startFen) &&
    Array.isArray(x.moves) &&
    x.moves.every(isStr) &&
    (x.result === undefined || GAME_RESULTS.includes(x.result as NonNullable<BlindGameRecord['result']>)) &&
    (x.termination === undefined || isStr(x.termination)) &&
    Array.isArray(x.reconstructions) &&
    x.reconstructions.every(isValidReconstruction) &&
    isNum(x.illegalAttempts)
  );
}

export function isValidPgnEntry(x: unknown): x is PgnLibraryEntry {
  return isObj(x) && isStr(x.id) && isStr(x.name) && isStr(x.pgn) && isNum(x.addedAt) && x.builtIn !== true;
}

const isAudit = (x: unknown) =>
  isObj(x) &&
  isNum(x.ply) &&
  isStr(x.quadrant) &&
  isNum(x.accuracy) &&
  isNum(x.correct) &&
  isNum(x.missing) &&
  isNum(x.displaced) &&
  isNum(x.wrong) &&
  isNum(x.phantom) &&
  typeof x.skipped === 'boolean';

const isCandidate = (x: unknown) =>
  isObj(x) &&
  isNum(x.ply) &&
  (x.played === null || isStr(x.played)) &&
  (x.best === null || isStr(x.best)) &&
  isStr(x.gameMove) &&
  (x.loss === null || isNum(x.loss)) &&
  (x.grade === null || isStr(x.grade));

export function isValidReplaySession(x: unknown): x is ReplaySession {
  return (
    isObj(x) &&
    isStr(x.id) &&
    isNum(x.startedAt) &&
    (x.endedAt === undefined || isNum(x.endedAt)) &&
    isStr(x.libraryId) &&
    isNum(x.gameIndex) &&
    isStr(x.title) &&
    isNum(x.pliesPlayed) &&
    (x.peeks === undefined || isNum(x.peeks)) &&
    Array.isArray(x.audits) &&
    x.audits.every(isAudit) &&
    Array.isArray(x.candidates) &&
    x.candidates.every(isCandidate)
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
    isNum(x.sessionLengthReps) &&
    (x.ghostMsPerPly === undefined || isNum(x.ghostMsPerPly)) &&
    (x.ghostSpeak === undefined || typeof x.ghostSpeak === 'boolean') &&
    (x.blindElo === undefined || isNum(x.blindElo)) &&
    (x.blindColor === undefined || x.blindColor === 'white' || x.blindColor === 'black' || x.blindColor === 'random') &&
    (x.voiceHandsFree === undefined || typeof x.voiceHandsFree === 'boolean') &&
    (x.voiceLang === undefined || isStr(x.voiceLang)) &&
    (x.keepAwake === undefined || typeof x.keepAwake === 'boolean') &&
    (x.replaySecondsPerMove === undefined || isNum(x.replaySecondsPerMove)) &&
    (x.replayAuditEvery === undefined || isNum(x.replayAuditEvery)) &&
    (x.replayAuditMode === undefined || x.replayAuditMode === 'weakest' || x.replayAuditMode === 'busiest')
  );
}

export type ParseResult =
  | {
      ok: true;
      data: BackupFile;
      droppedAttempts: number;
      droppedSessions: number;
      droppedGhostAttempts: number;
      droppedBlindGames: number;
      droppedPgns?: number;
      droppedReplaySessions?: number;
    }
  | { ok: false; error: string };

/** Validate a parsed JSON value. Bad entries are dropped and counted; a wrong file is rejected. */
export function parseBackup(json: unknown): ParseResult {
  if (!isObj(json)) return { ok: false, error: 'Not a backup file (expected a JSON object).' };
  if (json.app !== BACKUP_APP) return { ok: false, error: 'Not a Blindfold Trainer backup.' };
  if (json.schema !== BACKUP_SCHEMA) return { ok: false, error: `Unsupported backup schema ${String(json.schema)}.` };
  if (!Array.isArray(json.attempts) || !Array.isArray(json.sessions)) {
    return { ok: false, error: 'Backup is missing attempts or sessions.' };
  }
  if (json.ghostAttempts !== undefined && !Array.isArray(json.ghostAttempts)) {
    return { ok: false, error: 'Backup ghostAttempts must be an array.' };
  }
  if (json.blindGames !== undefined && !Array.isArray(json.blindGames)) {
    return { ok: false, error: 'Backup blindGames must be an array.' };
  }
  for (const key of ['pgnLibrary', 'replaySessions'] as const) {
    if (json[key] !== undefined && !Array.isArray(json[key])) return { ok: false, error: `Backup ${key} must be an array.` };
  }
  const rawPgns: unknown[] = (json.pgnLibrary as unknown[] | undefined) ?? [];
  const rawReplays: unknown[] = (json.replaySessions as unknown[] | undefined) ?? [];
  const pgnLibrary = rawPgns.filter(isValidPgnEntry);
  const replaySessions = rawReplays.filter(isValidReplaySession);
  const rawGhostAttempts: unknown[] = json.ghostAttempts ?? [];
  const rawBlindGames: unknown[] = json.blindGames ?? [];
  const attempts = json.attempts.filter(isValidAttempt).map(({ id: _id, ...rest }) => rest as AttemptLog);
  const sessions = json.sessions.filter(isValidSession);
  const ghostAttempts = rawGhostAttempts
    .filter(isValidGhostAttempt)
    .map(({ id: _id, ...rest }) => rest as GhostAttempt);
  const blindGames = rawBlindGames.filter(isValidBlindGame);
  return {
    ok: true,
    data: {
      app: BACKUP_APP,
      schema: BACKUP_SCHEMA,
      exportedAt: isNum(json.exportedAt) ? json.exportedAt : 0,
      attempts,
      sessions,
      settings: isValidSettings(json.settings) ? json.settings : null,
      ghostAttempts,
      blindGames,
      pgnLibrary,
      replaySessions,
    },
    droppedPgns: rawPgns.length - pgnLibrary.length,
    droppedReplaySessions: rawReplays.length - replaySessions.length,
    droppedAttempts: json.attempts.length - attempts.length,
    droppedSessions: json.sessions.length - sessions.length,
    droppedGhostAttempts: rawGhostAttempts.length - ghostAttempts.length,
    droppedBlindGames: rawBlindGames.length - blindGames.length,
  };
}

const attemptKey = (a: AttemptLog) => `${a.sessionId}|${a.timestamp}|${a.drill}|${a.targetSquare}`;
const ghostKey = (g: GhostAttempt) => `${g.puzzleId}|${g.timestamp}`;

export interface ImportResult {
  added: number;
  skipped: number;
  sessionsAdded: number;
  settingsRestored: boolean;
  ghostAdded?: number;
  ghostSkipped?: number;
  blindGamesAdded?: number;
  blindGamesSkipped?: number;
  pgnsAdded?: number;
  replaySessionsAdded?: number;
}

/** bulkAdd the rows whose `id` is new; returns how many were added. */
async function addNewById<T extends { id: string }>(table: { toCollection(): { primaryKeys(): Promise<string[]> }; bulkAdd(rows: T[]): Promise<unknown> }, rows: readonly T[]): Promise<number> {
  const known = new Set(await table.toCollection().primaryKeys());
  const fresh: T[] = [];
  for (const r of rows) {
    if (known.has(r.id)) continue;
    known.add(r.id);
    fresh.push(r);
  }
  await table.bulkAdd(fresh);
  return fresh.length;
}

/**
 * Merge a backup. Attempts already present (same session, timestamp, drill, square) are skipped.
 * Sessions are added only if their id is new. Settings are restored only when none are stored.
 */
export async function importBackup(data: BackupFile, database: TrainerDB = defaultDb): Promise<ImportResult> {
  return database.transaction(
    'rw',
    [
      database.attempts,
      database.sessions,
      database.settings,
      database.ghostAttempts,
      database.blindGames,
      database.pgnLibrary,
      database.replaySessions,
    ],
    async () => {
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

      const incomingGhost = data.ghostAttempts ?? [];
      let ghostAdded = 0;
      let ghostSkipped = 0;
      if (incomingGhost.length > 0) {
        const existingGhost = new Set((await database.ghostAttempts.toArray()).map(ghostKey));
        const freshGhost: GhostAttempt[] = [];
        for (const g of incomingGhost) {
          const k = ghostKey(g);
          if (existingGhost.has(k)) continue;
          existingGhost.add(k);
          freshGhost.push(g);
        }
        await database.ghostAttempts.bulkAdd(freshGhost);
        ghostAdded = freshGhost.length;
        ghostSkipped = incomingGhost.length - freshGhost.length;
      }

      const incomingBlind = data.blindGames ?? [];
      let blindGamesAdded = 0;
      let blindGamesSkipped = 0;
      if (incomingBlind.length > 0) {
        const knownBlind = new Set(await database.blindGames.toCollection().primaryKeys());
        const freshBlind: BlindGameRecord[] = [];
        for (const g of incomingBlind) {
          if (knownBlind.has(g.id)) continue;
          knownBlind.add(g.id);
          freshBlind.push(g);
        }
        await database.blindGames.bulkAdd(freshBlind);
        blindGamesAdded = freshBlind.length;
        blindGamesSkipped = incomingBlind.length - freshBlind.length;
      }

      const result: ImportResult = {
        added: fresh.length,
        skipped: data.attempts.length - fresh.length,
        sessionsAdded: newSessions.length,
        settingsRestored,
      };
      if (incomingGhost.length > 0) {
        result.ghostAdded = ghostAdded;
        result.ghostSkipped = ghostSkipped;
      }
      if (incomingBlind.length > 0) {
        result.blindGamesAdded = blindGamesAdded;
        result.blindGamesSkipped = blindGamesSkipped;
      }
      const pgns = (data.pgnLibrary ?? []).filter((e) => !e.builtIn);
      if (pgns.length > 0) result.pgnsAdded = await addNewById(database.pgnLibrary, pgns);
      const replays = data.replaySessions ?? [];
      if (replays.length > 0) result.replaySessionsAdded = await addNewById(database.replaySessions, replays);
      return result;
    },
  );
}

/** Delete every attempt, session, game and replay. The PGN library is kept; settings too unless `includeSettings`. */
export async function resetAll(database: TrainerDB = defaultDb, includeSettings = false): Promise<void> {
  await database.transaction(
    'rw',
    [database.attempts, database.sessions, database.settings, database.ghostAttempts, database.blindGames, database.replaySessions],
    async () => {
      await database.replaySessions.clear();
      await database.attempts.clear();
      await database.sessions.clear();
      await database.ghostAttempts.clear();
      await database.blindGames.clear();
      if (includeSettings) await database.settings.clear();
    },
  );
}
