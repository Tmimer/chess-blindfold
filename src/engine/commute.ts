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
  | { kind: 'ghost'; tasks: number; title: string; intro: string }
  /** R30: the opening of a classic game read from move 1, then square checks by voice. */
  | { kind: 'listen'; plies: number; title: string; intro: string };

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
  {
    kind: 'listen',
    plies: 16,
    title: 'Listen: a classic opening',
    intro: 'Last stage. Follow a classic game from move one, then name two squares.',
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
  const parts = [`${r.correct} of ${r.reps} drill answers right`];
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
