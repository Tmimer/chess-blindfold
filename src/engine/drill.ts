// The drill contract. A drill is pure data + pure functions: it makes prompts and
// grades answers. Timing, storage, hotkeys and rendering live in useDrillSession and
// the page. Keyboard, touch and (M3) voice all end in the same `answer(value)`.

import type {
  AttemptLog,
  DrillType,
  InputMethod,
  InversionErrorType,
  Orientation,
  PieceKind,
  Square,
  UserSettings,
} from '../db/schema';
import type { Rng } from './rng';

export interface DrillPromptBase {
  /** Identity for "never ask the same prompt twice in a row". */
  key: string;
}

export interface DrillContext<P> {
  /** This drill's recent attempts, OLDEST FIRST (up to HISTORY_WINDOW), including this session's. */
  history: readonly AttemptLog[];
  /** The prompt just answered, or null at session start. */
  previous: P | null;
  rng: Rng;
  settings: UserSettings;
}

export interface GradeResult {
  isCorrect: boolean;
  /** Canonical correct answer, same vocabulary as userAnswer ('dark', 'e3', 'yes'). */
  expected: string;
  errorType: InversionErrorType;
  ambiguous: boolean;
  /** Short line shown on a miss, e.g. a parity hint or "Rank flip: e6 instead of e3". */
  feedback: string | null;
}

/** The drill-specific columns of an AttemptLog. */
export interface DrillLogFields {
  orientation: Orientation;
  targetSquare: Square;
  secondarySquare?: Square;
  pieceType?: PieceKind;
  userAnswer: string;
  meta?: Record<string, unknown>;
}

export interface DrillDefinition<P extends DrillPromptBase, A> {
  id: DrillType;
  /** Bump when grading or sampling rules change. */
  version: number;
  title: string;
  nextPrompt(ctx: DrillContext<P>): P;
  grade(prompt: P, answer: A): GradeResult;
  toLog(prompt: P, answer: A): DrillLogFields;
  /** Plain text for M3 text-to-speech, e.g. "f6" or "Bishop, b2 to g7". */
  speak(prompt: P): string;
  /** How long to hold feedback before the next prompt. 0 = advance immediately (flash only). */
  feedbackMs: { correct: number; miss: number };
}

/** How many past attempts a session loads for the adaptive engine. */
export const HISTORY_WINDOW = 200;

/** Reps slower than this are kept for accuracy but excluded from latency stats. */
export const MAX_VALID_LATENCY_MS = 10_000;
/** Faster than this is a key bounce or an anticipation, not a real answer. */
export const MIN_VALID_LATENCY_MS = 80;

export function measureLatency(
  shownAt: number,
  answeredAt: number,
  hiddenWhileShown: boolean,
): { latencyMs: number; latencyValid: boolean } {
  const latencyMs = Math.max(0, Math.round(answeredAt - shownAt));
  const latencyValid = !hiddenWhileShown && latencyMs >= MIN_VALID_LATENCY_MS && latencyMs <= MAX_VALID_LATENCY_MS;
  return { latencyMs, latencyValid };
}

export interface AnswerEvent {
  /** Event.timeStamp (same clock as performance.now()). */
  timeStamp: number;
  inputMethod: InputMethod;
}

export function buildAttempt<P extends DrillPromptBase, A>(
  def: DrillDefinition<P, A>,
  prompt: P,
  answer: A,
  grade: GradeResult,
  timing: { latencyMs: number; latencyValid: boolean },
  inputMethod: InputMethod,
  sessionId: string,
  now: number = Date.now(),
): AttemptLog {
  return {
    sessionId,
    timestamp: now,
    drill: def.id,
    drillVersion: def.version,
    inputMethod,
    expected: grade.expected,
    isCorrect: grade.isCorrect,
    errorType: grade.errorType,
    ambiguous: grade.ambiguous,
    latencyMs: timing.latencyMs,
    latencyValid: timing.latencyValid,
    ...def.toLog(prompt, answer),
  };
}

/** Map a React/DOM pointer event's pointerType to our InputMethod. */
export function pointerInputMethod(pointerType: string): InputMethod {
  return pointerType === 'touch' || pointerType === 'pen' ? 'touch' : 'pointer';
}
