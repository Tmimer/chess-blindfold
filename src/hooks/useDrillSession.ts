// Runs one drill session: loads history, makes prompts, times answers, grades,
// persists, shows feedback, advances. Pages only render state and call answer().

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  finishSessionRecord,
  getSettings,
  logAttempt,
  recentAttempts,
  startSessionRecord,
} from '../db/db';
import type { AttemptLog, SessionKind, UserSettings } from '../db/schema';
import {
  HISTORY_WINDOW,
  buildAttempt,
  measureLatency,
  type AnswerEvent,
  type DrillDefinition,
  type DrillPromptBase,
  type GradeResult,
} from '../engine/drill';
import { defaultRng, type Rng } from '../engine/rng';

export type SessionPhase = 'loading' | 'prompt' | 'feedback' | 'complete';

export interface AnsweredRep<P, A> {
  prompt: P;
  answer: A;
  grade: GradeResult;
  attempt: AttemptLog;
}

export interface DrillSessionState<P, A> {
  phase: SessionPhase;
  prompt: P | null;
  /** Reps answered so far in this session. */
  answered: number;
  total: number;
  correct: number;
  /** The rep just answered (drives feedback UI). */
  last: AnsweredRep<P, A> | null;
  /** Changes on every answer; key a CSS flash animation on `flash.id`. */
  flash: { id: number; correct: boolean } | null;
  /** This session's attempts, oldest first. */
  attempts: readonly AttemptLog[];
}

export interface DrillSession<P, A> extends DrillSessionState<P, A> {
  /**
   * Grades and records an answer. Returns false when it was not taken: outside the
   * prompt phase, or before the prompt has painted (input is locked until then, so
   * an answer can never be to a prompt that was not on screen).
   */
  answer(value: A, event: AnswerEvent): boolean;
  /** Skip the rest of the feedback pause (e.g. Space). No-op outside feedback. */
  advance(): void;
  restart(): void;
}

export interface DrillSessionOptions {
  /** Reps in this session. Omit to use settings.sessionLengthReps (read when the session starts). */
  reps?: number;
  /** Session record kind; defaults to the drill id. The warmup passes 'warmup'. */
  kind?: SessionKind;
  /** Reuse a session id across chained stages (warmup). */
  sessionId?: string;
  onComplete?: (attempts: readonly AttemptLog[]) => void;
  /** R31: called once per answer (commute mode keeps a stage's progress across a pause). */
  onAnswered?: (attempt: AttemptLog) => void;
  /** R34: optional hook for wrappers (e.g. review mode) to handle restart cleanly. */
  onRestart?: () => void;
  rng?: Rng;
  /** Set false in demos/tests to skip IndexedDB writes. */
  persist?: boolean;
}

const INITIAL = {
  phase: 'loading' as const,
  prompt: null,
  answered: 0,
  correct: 0,
  last: null,
  flash: null,
  attempts: [] as AttemptLog[],
};

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useDrillSession<P extends DrillPromptBase, A>(
  def: DrillDefinition<P, A>,
  options: DrillSessionOptions,
): DrillSession<P, A> {
  const [state, setState] = useState<DrillSessionState<P, A>>({ ...INITIAL, total: options.reps ?? 0 });
  const [runId, setRunId] = useState(0);

  // Mutable session internals (not rendered).
  const defRef = useRef(def);
  defRef.current = def;
  const optsRef = useRef(options);
  optsRef.current = options;
  const historyRef = useRef<AttemptLog[]>([]);
  const settingsRef = useRef<UserSettings | null>(null);
  const sessionIdRef = useRef('');
  const shownAtRef = useRef<number | null>(null);
  const hiddenRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashIdRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const clearTimer = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const makePrompt = useCallback((previous: P | null): P => {
    return defRef.current.nextPrompt({
      history: historyRef.current,
      previous,
      rng: optsRef.current.rng ?? defaultRng,
      settings: settingsRef.current!,
    });
  }, []);

  // Start (and restart) a session.
  useEffect(() => {
    let cancelled = false;
    clearTimer();
    const loading: DrillSessionState<P, A> = { ...INITIAL, total: optsRef.current.reps ?? 0 };
    stateRef.current = loading;
    setState(loading);
    (async () => {
      const d = defRef.current;
      const [settings, history] = await Promise.all([getSettings(), recentAttempts(d.id, HISTORY_WINDOW)]);
      if (cancelled) return;
      settingsRef.current = settings;
      historyRef.current = history;
      sessionIdRef.current = optsRef.current.sessionId ?? newId();
      if (optsRef.current.persist !== false && optsRef.current.sessionId === undefined) {
        void startSessionRecord({
          id: sessionIdRef.current,
          kind: optsRef.current.kind ?? d.id,
          startedAt: Date.now(),
          reps: 0,
          correct: 0,
        }).catch((e) => console.error('session record failed', e));
      }
      const first: DrillSessionState<P, A> = {
        ...INITIAL,
        total: optsRef.current.reps ?? settings.sessionLengthReps,
        phase: 'prompt',
        prompt: makePrompt(null),
      };
      stateRef.current = first;
      setState(first);
    })().catch((e) => console.error('drill session failed to start', e));
    return () => {
      cancelled = true;
      clearTimer();
    };
  }, [runId, makePrompt]);

  // Timestamp the frame in which a new prompt is painted.
  useLayoutEffect(() => {
    if (state.phase !== 'prompt' || state.prompt === null) return;
    shownAtRef.current = null;
    hiddenRef.current = document.hidden;
    const raf = requestAnimationFrame(() => {
      shownAtRef.current = performance.now();
    });
    return () => cancelAnimationFrame(raf);
  }, [state.phase, state.prompt]);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) hiddenRef.current = true;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const goNext = useCallback(() => {
    clearTimer();
    // Read from the ref, not a setState updater: updaters may run twice (StrictMode)
    // and this has side effects.
    const s = stateRef.current;
    if (s.phase !== 'feedback') return;
    let next: DrillSessionState<P, A>;
    if (s.answered >= s.total) {
      const o = optsRef.current;
      if (o.persist !== false && o.sessionId === undefined) {
        void finishSessionRecord(sessionIdRef.current, { reps: s.answered, correct: s.correct }).catch((e) =>
          console.error('session finish failed', e),
        );
      }
      next = { ...s, phase: 'complete', prompt: null };
      o.onComplete?.(s.attempts);
    } else {
      next = { ...s, phase: 'prompt', prompt: makePrompt(s.last?.prompt ?? null) };
    }
    stateRef.current = next;
    setState(next);
  }, [makePrompt]);

  const answer = useCallback(
    (value: A, event: AnswerEvent): boolean => {
      const s = stateRef.current;
      if (s.phase !== 'prompt' || s.prompt === null || shownAtRef.current === null) return false;
      const d = defRef.current;
      const prompt = s.prompt;
      const grade = d.grade(prompt, value);
      const timing = measureLatency(shownAtRef.current, event.timeStamp, hiddenRef.current);
      shownAtRef.current = null; // lock input until the next prompt paints
      const attempt = buildAttempt(d, prompt, value, grade, timing, event.inputMethod, sessionIdRef.current);
      historyRef.current = [...historyRef.current, attempt].slice(-HISTORY_WINDOW);
      if (optsRef.current.persist !== false) {
        void logAttempt(attempt).catch((e) => console.error('logAttempt failed', e));
      }
      const pause = grade.isCorrect ? d.feedbackMs.correct : d.feedbackMs.miss;
      const next: DrillSessionState<P, A> = {
        ...s,
        phase: 'feedback',
        answered: s.answered + 1,
        correct: s.correct + (grade.isCorrect ? 1 : 0),
        last: { prompt, answer: value, grade, attempt },
        flash: { id: ++flashIdRef.current, correct: grade.isCorrect },
        attempts: [...s.attempts, attempt],
      };
      stateRef.current = next;
      setState(next);
      optsRef.current.onAnswered?.(attempt);
      if (pause <= 0) goNext();
      else timerRef.current = setTimeout(goNext, pause);
      return true;
    },
    [goNext],
  );

  const advance = useCallback(() => {
    if (stateRef.current.phase === 'feedback') goNext();
  }, [goNext]);

  const restart = useCallback(() => {
    if (optsRef.current.onRestart) {
      optsRef.current.onRestart();
      return;
    }
    setRunId((n) => n + 1);
  }, []);

  return { ...state, answer, advance, restart };
}
