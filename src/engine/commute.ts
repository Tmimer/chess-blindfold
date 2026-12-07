// Commute mode (M5): one hands-free, screen-off session that chains the voice-capable drills
// and ends with no-board Ghost-Ply. Pure: the plan, the spoken lines, and the summary.

import type { AttemptLog, DrillType } from '../db/schema';

export type CommuteStage =
  | {
      kind: 'drill';
      drill: Extract<DrillType, 'color_parity' | 'relative_square' | 'knight_route' | 'slider_route'>;
      reps: number;
      title: string;
      intro: string;
    }
  | { kind: 'ghost'; tasks: number; title: string; intro: string };

/** About 7-9 minutes: two checksum drills, two route drills, then three no-board puzzles. */
export const COMMUTE_STAGES: readonly CommuteStage[] = [
  { kind: 'drill', drill: 'color_parity', reps: 10, title: 'Color Parity', intro: 'Color parity. Say light or dark.' },
  // R28: the rank-inversion drill works by voice too ("c six").
  { kind: 'drill', drill: 'relative_square', reps: 8, title: 'Relative Square', intro: 'Relative square. Say the real square.' },
  { kind: 'drill', drill: 'knight_route', reps: 8, title: 'Knight Route', intro: 'Knight route. Say the number of knight moves.' },
  {
    kind: 'drill',
    drill: 'slider_route',
    reps: 6,
    title: 'Slider Route',
    intro: 'Slider route. Your own pawns block the way. Say the number of moves, or never.',
  },
  {
    kind: 'ghost',
    tasks: 3,
    title: 'Ghost-Ply, no board',
    intro: 'Ghost-Ply, no board. Listen to the pieces, then the moves.',
  },
];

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
}

export function commuteResult(attempts: readonly Pick<AttemptLog, 'isCorrect'>[], ghost: readonly boolean[]): CommuteResult {
  return {
    reps: attempts.length,
    correct: attempts.filter((a) => a.isCorrect).length,
    puzzles: ghost.length,
    puzzlesSolved: ghost.filter(Boolean).length,
  };
}

/** "Commute done. 21 of 24 drill answers right, and 2 of 3 puzzles solved." */
export function commuteSummaryLine(r: CommuteResult): string {
  const puzzles = r.puzzles > 0 ? `, and ${r.puzzlesSolved} of ${r.puzzles} ${r.puzzles === 1 ? 'puzzle' : 'puzzles'} solved` : '';
  return `Commute done. ${r.correct} of ${r.reps} drill answers right${puzzles}.`;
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
