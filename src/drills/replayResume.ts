// Resume a Replay after a reload or after leaving the page (M4, R19; proposed in R16).
// Pure: the page writes a small checkpoint to localStorage on every revealed move, and on the
// next visit the library offers to pick up where you stopped. No schema change: the audits
// and candidates already done come from the stored ReplaySession (saved after every stop).

import type { ReplaySession } from '../db/schema';
import type { Side } from './replay';

export const REPLAY_CHECKPOINT_KEY = 'blindfold.replayCheckpoint';
/** A checkpoint older than this is not offered any more. */
export const RESUME_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface ReplayCheckpoint {
  sessionId: string;
  startedAt: number;
  libraryId: string;
  gameIndex: number;
  follow: Side;
  /** Plies revealed so far. */
  revealed: number;
  peeks: number;
  savedAt: number;
}

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

/** Parse and validate a stored checkpoint; anything malformed is null. */
export function parseCheckpoint(raw: string | null | undefined): ReplayCheckpoint | null {
  if (!raw) return null;
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof x !== 'object' || x === null) return null;
  const c = x as Record<string, unknown>;
  if (
    typeof c.sessionId !== 'string' ||
    c.sessionId === '' ||
    !isInt(c.startedAt) ||
    typeof c.libraryId !== 'string' ||
    !isInt(c.gameIndex) ||
    c.gameIndex < 0 ||
    (c.follow !== 'w' && c.follow !== 'b') ||
    !isInt(c.revealed) ||
    c.revealed < 0 ||
    !isInt(c.peeks) ||
    c.peeks < 0 ||
    !isInt(c.savedAt)
  ) {
    return null;
  }
  return {
    sessionId: c.sessionId,
    startedAt: c.startedAt,
    libraryId: c.libraryId,
    gameIndex: c.gameIndex,
    follow: c.follow,
    revealed: c.revealed,
    peeks: c.peeks,
    savedAt: c.savedAt,
  };
}

export interface ResumeState {
  record: ReplaySession;
  revealed: number;
  done: { audits: Set<number>; candidates: Set<number> };
}

/**
 * What to restore, or null when there is nothing worth resuming:
 * - the checkpoint is older than RESUME_MAX_AGE_MS, or no move had been revealed yet;
 * - the stored session has ended, or belongs to a different game;
 * - the game is already fully revealed.
 * The stored session (if any) supplies the audits and candidates already done; without one
 * (a reload before the first stop) a fresh record with the checkpoint's id is rebuilt.
 */
export function resumeState(
  cp: ReplayCheckpoint,
  stored: ReplaySession | undefined,
  game: { totalPlies: number; title: string },
  now: number,
): ResumeState | null {
  if (now - cp.savedAt > RESUME_MAX_AGE_MS || cp.revealed === 0) return null;
  if (cp.revealed >= game.totalPlies) return null;
  if (stored) {
    if (stored.endedAt !== undefined) return null;
    if (stored.id !== cp.sessionId || stored.libraryId !== cp.libraryId || stored.gameIndex !== cp.gameIndex) return null;
  }
  const record: ReplaySession = stored
    ? { ...stored, pliesPlayed: cp.revealed, peeks: Math.max(stored.peeks ?? 0, cp.peeks) }
    : {
        id: cp.sessionId,
        startedAt: cp.startedAt,
        libraryId: cp.libraryId,
        gameIndex: cp.gameIndex,
        title: game.title,
        pliesPlayed: cp.revealed,
        peeks: cp.peeks,
        audits: [],
        candidates: [],
      };
  return {
    record,
    revealed: cp.revealed,
    done: {
      audits: new Set(record.audits.map((a) => a.ply)),
      candidates: new Set(record.candidates.map((c) => c.ply)),
    },
  };
}

export function readCheckpoint(): ReplayCheckpoint | null {
  try {
    return parseCheckpoint(localStorage.getItem(REPLAY_CHECKPOINT_KEY));
  } catch {
    return null;
  }
}

export function writeCheckpoint(cp: ReplayCheckpoint): void {
  try {
    localStorage.setItem(REPLAY_CHECKPOINT_KEY, JSON.stringify(cp));
  } catch {
    // Storage blocked or full: resuming is a convenience, so carry on without it.
  }
}

export function clearCheckpoint(): void {
  try {
    localStorage.removeItem(REPLAY_CHECKPOINT_KEY);
  } catch {
    // Ignore storage errors.
  }
}
