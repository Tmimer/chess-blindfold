// Commute mode (M5): one hands-free, screen-off session that chains the voice-capable drills
// and ends with no-board Ghost-Ply. Pure: the plan, the spoken lines, and the summary.

import type { AttemptLog, DrillType } from '../db/schema';

/** R31: a stable id per stage, for the saved options. */
export type CommuteStageId = 'color' | 'relative' | 'knight' | 'slider' | 'ghost' | 'listen';

export type CommuteStage =
  | {
      id: CommuteStageId;
      kind: 'drill';
      drill: Extract<DrillType, 'color_parity' | 'relative_square' | 'knight_route' | 'slider_route'>;
      reps: number;
      title: string;
      intro: string;
    }
  | { id: CommuteStageId; kind: 'ghost'; tasks: number; title: string; intro: string }
  /** R30: the opening of a classic game read from move 1, then square checks by voice. */
  | { id: CommuteStageId; kind: 'listen'; plies: number; title: string; intro: string };

/** The standard run: two checksum drills, two route drills, three no-board puzzles, a listening stretch. */
export const COMMUTE_STAGES: readonly CommuteStage[] = [
  { id: 'color', kind: 'drill', drill: 'color_parity', reps: 10, title: 'Color Parity', intro: 'Color parity. Say light or dark.' },
  // R28: the rank-inversion drill works by voice too ("c six").
  {
    id: 'relative',
    kind: 'drill',
    drill: 'relative_square',
    reps: 8,
    title: 'Relative Square',
    intro: 'Relative square. Say the real square.',
  },
  {
    id: 'knight',
    kind: 'drill',
    drill: 'knight_route',
    reps: 8,
    title: 'Knight Route',
    intro: 'Knight route. Say the number of knight moves.',
  },
  {
    id: 'slider',
    kind: 'drill',
    drill: 'slider_route',
    reps: 6,
    title: 'Slider Route',
    intro: 'Slider route. Your own pawns block the way. Say the number of moves, or never.',
  },
  {
    id: 'ghost',
    kind: 'ghost',
    tasks: 3,
    title: 'Ghost-Ply, no board',
    intro: 'Ghost-Ply, no board. Listen to the pieces, then the moves. If you are stuck, say give up.',
  },
  {
    id: 'listen',
    kind: 'listen',
    plies: 16,
    title: 'Listen: an opening',
    intro: 'Last stage. Follow a game from move one, then name two squares.',
  },
];

// ---------------------------------------------------------------------------------------------
// R31: commute options (length and which stages), saved per device.

export type CommuteLength = 'short' | 'standard' | 'long';
/** M7: which games the listening stretch draws from ('all' = Replay library + bundled classics). */
export type ListenSource = 'all' | 'library' | 'classics';

export interface CommuteOptions {
  length: CommuteLength;
  /** Stages left out of the run. */
  skip: CommuteStageId[];
  /** Experimental: a headset play/pause button pauses and resumes the run (Media Session). */
  headset: boolean;
  /** M7: omitted means 'all' (your Replay library + classics). */
  listenSource?: ListenSource;
}

export const DEFAULT_COMMUTE_OPTIONS: CommuteOptions = { length: 'standard', skip: [], headset: false };
export const COMMUTE_OPTIONS_KEY = 'blindfold.commute';

export function effectiveListenSource(opts: Pick<CommuteOptions, 'listenSource'>): ListenSource {
  return opts.listenSource ?? 'all';
}

const DRILL_SCALE: Record<CommuteLength, number> = { short: 0.5, standard: 1, long: 1.5 };
const GHOST_TASKS: Record<CommuteLength, number> = { short: 2, standard: 3, long: 5 };
const LISTEN_PLIES: Record<CommuteLength, number> = { short: 10, standard: 16, long: 24 };
/** A drill stage shorter than this is barely a warm-up. */
const MIN_DRILL_REPS = 4;

/** The run for these options, in the standard order. Empty when every stage is skipped. */
export function planCommute(opts: CommuteOptions): CommuteStage[] {
  return COMMUTE_STAGES.filter((s) => !opts.skip.includes(s.id)).map((s): CommuteStage => {
    if (s.kind === 'drill') return { ...s, reps: Math.max(MIN_DRILL_REPS, Math.round(s.reps * DRILL_SCALE[opts.length])) };
    if (s.kind === 'ghost') return { ...s, tasks: GHOST_TASKS[opts.length] };
    const plies = LISTEN_PLIES[opts.length];
    if (opts.listenSource === 'library') {
      return {
        ...s,
        plies,
        title: 'Listen: your games',
        intro: 'Last stage. Follow one of your games from move one, then name two squares.',
      };
    }
    if (opts.listenSource === 'classics') {
      return {
        ...s,
        plies,
        title: 'Listen: a classic opening',
        intro: 'Last stage. Follow a classic game from move one, then name two squares.',
      };
    }
    return { ...s, plies };
  });
}

/** Saved options, or the defaults for anything missing or malformed. */
export function parseCommuteOptions(raw: string | null): CommuteOptions {
  if (!raw) return { ...DEFAULT_COMMUTE_OPTIONS, skip: [] };
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof CommuteOptions, unknown>>;
    const ids = new Set<string>(COMMUTE_STAGES.map((s) => s.id));
    const parsed: CommuteOptions = {
      length: v.length === 'short' || v.length === 'long' ? v.length : 'standard',
      skip: Array.isArray(v.skip) ? [...new Set(v.skip.filter((x): x is CommuteStageId => typeof x === 'string' && ids.has(x)))] : [],
      headset: v.headset === true,
    };
    if (v.listenSource === 'all' || v.listenSource === 'library' || v.listenSource === 'classics') {
      parsed.listenSource = v.listenSource;
    }
    return parsed;
  } catch {
    return { ...DEFAULT_COMMUTE_OPTIONS, skip: [] };
  }
}

/** What is left of a stage after a pause, given how much of it was done (answers or puzzles). */
export function remainingAfterPause(stage: CommuteStage, done: number): number {
  if (stage.kind === 'drill') return Math.max(0, stage.reps - done);
  if (stage.kind === 'ghost') return Math.max(0, stage.tasks - done);
  // The listening stretch restarts from move 1: half a game read back is no use.
  return stage.plies;
}

// ---------------------------------------------------------------------------------------------
// R31: run commands, heard in any hands-free stage.

export type RunCommand = 'pause' | 'resume' | 'repeat';

const PAUSE_RE = /\b(pause|hold on|wait)\b/i;
const RESUME_RE = /\b(resume|continue|go on|carry on|unpause)\b/i;
const RUN_REPEAT_RE = /\b(repeat|say again|again)\b/i;

/** "pause" / "resume" / "repeat", or null. "unpause" is resume. */
export function parseRunCommand(transcript: string): RunCommand | null {
  if (RESUME_RE.test(transcript)) return 'resume';
  if (PAUSE_RE.test(transcript)) return 'pause';
  if (RUN_REPEAT_RE.test(transcript)) return 'repeat';
  return null;
}

export const PAUSED_LINE = 'Paused. Say resume when you are ready.';

const GIVE_UP_RE = /\b(don'?t know|do not know|dunno|no idea|give up|pass)\b/i;

/**
 * Testing pass: "don't know" / "give up" / "pass" by voice. Without it a hands-free Ghost-Ply
 * move could only end with some legal move, and a square check only with a piece name.
 */
export function isGiveUp(transcript: string): boolean {
  return GIVE_UP_RE.test(transcript);
}

/** What a hands-free drill says before the next prompt after a miss. */
export function missedLine(expected: string): string {
  return `Missed, it was ${expected}.`;
}

/** The text spoken for a drill prompt in hands-free mode. */
export function handsFreePromptText(promptText: string, opts: { intro?: string | null; missedExpected?: string | null }): string {
  return [opts.intro, opts.missedExpected != null ? missedLine(opts.missedExpected) : null, promptText]
    .filter((x): x is string => Boolean(x))
    .join(' ');
}

export interface CommuteResult {
  reps: number;
  correct: number;
  puzzles: number;
  puzzlesSolved: number;
  /** R30 listening stretch: square checks asked and answered right. */
  squares: number;
  squaresRight: number;
}

export function commuteResult(
  attempts: readonly Pick<AttemptLog, 'isCorrect'>[],
  ghost: readonly boolean[],
  listen: readonly boolean[] = [],
): CommuteResult {
  return {
    reps: attempts.length,
    correct: attempts.filter((a) => a.isCorrect).length,
    puzzles: ghost.length,
    puzzlesSolved: ghost.filter(Boolean).length,
    squares: listen.length,
    squaresRight: listen.filter(Boolean).length,
  };
}

/** "Commute done. 21 of 24 drill answers right, 2 of 3 puzzles solved, and 1 of 2 squares named." */
export function commuteSummaryLine(r: CommuteResult): string {
  const parts: string[] = [];
  // R31: a run without drill stages doesn't say "0 of 0 drill answers right".
  if (r.reps > 0 || (r.puzzles === 0 && r.squares === 0)) parts.push(`${r.correct} of ${r.reps} drill answers right`);
  if (r.puzzles > 0) parts.push(`${r.puzzlesSolved} of ${r.puzzles} ${r.puzzles === 1 ? 'puzzle' : 'puzzles'} solved`);
  if (r.squares > 0) parts.push(`${r.squaresRight} of ${r.squares} ${r.squares === 1 ? 'square' : 'squares'} named`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}` : parts[0];
  return `Commute done. ${list}.`;
}

/** Session-record totals: every answer of every stage. */
export function commuteTotals(r: CommuteResult): { reps: number; correct: number } {
  return { reps: r.reps + r.puzzles + r.squares, correct: r.correct + r.puzzlesSolved + r.squaresRight };
}

/** Spoken study-phase cue for hands-free no-board Ghost-Ply. */
export const GHOST_STUDY_CUE = 'Say start when ready, or repeat.';
const START_RE = /\b(start|go|ready|begin|okay|ok)\b/i;
const REPEAT_RE = /\b(repeat|again|pieces)\b/i;

/** "start" / "repeat" during the study phase, or null. "repeat" wins when both are heard. */
export function parseStudyCommand(transcript: string): 'start' | 'repeat' | null {
  if (REPEAT_RE.test(transcript)) return 'repeat';
  if (START_RE.test(transcript)) return 'start';
  return null;
}
