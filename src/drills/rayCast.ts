// Pillar 1 drill: a sparse position read as a piece list, then one spatial question.
// Question types you miss come up more often.

import type { Orientation, Square } from '../db/schema';
import type { DrillDefinition } from '../engine/drill';
import { reviewKeyOf, type ReviewSource } from '../engine/drillReview';
import { isSquare } from '../engine/geometry';
import { puzzleSolverSide, type Puzzle } from '../engine/ghostPly';
import {
  RAY_TYPE_WEIGHTS,
  describePosition,
  generateRayQuestion,
  gradeRayAnswer,
  rebuildRayQuestion,
  sparseFromPuzzle,
  type RayAnswer,
  type RayQuestion,
  type RayQuestionType,
} from '../engine/rayCast';
import { pickOne, pickWeighted } from '../engine/rng';

export interface RayPrompt {
  key: string;
  fen: string;
  puzzleId: string;
  /** "White: Kg1, Rd1 ... Black: ..." */
  description: string;
  spokenDescription: string;
  /** The two piece lists ("Kg1, Rd1, a2") and which one is shown first (M5). */
  white: string;
  black: string;
  first: Orientation;
  question: RayQuestion;
}

/** Each miss of a type in the last 50 attempts adds this fraction to that type's weight. */
export const MISS_BOOST = 0.5;

export function rayTypeWeights(history: readonly { isCorrect: boolean; meta?: Record<string, unknown> }[]): Record<RayQuestionType, number> {
  const w = { ...RAY_TYPE_WEIGHTS };
  for (const a of history.slice(-50)) {
    const t = a.meta?.type as RayQuestionType | undefined;
    if (!a.isCorrect && t && t in w) w[t] += RAY_TYPE_WEIGHTS[t] * MISS_BOOST;
  }
  return w;
}

/**
 * M5 "Your side": with `side`, every position has that side to move (it is the puzzle solver's
 * position) and the piece list starts with it. Without it, either side, White listed first.
 */
export function createRayCastDrill(puzzles: readonly Puzzle[], side?: Orientation): DrillDefinition<RayPrompt, RayAnswer> {
  const pool = side ? puzzles.filter((p) => puzzleSolverSide(p) === side) : puzzles;
  const source = pool.length > 0 ? pool : puzzles;
  return {
    id: 'ray_cast',
    version: 1,
    title: 'Ray-Casting',

    nextPrompt({ history, previous, rng }) {
      const weights = rayTypeWeights(history);
      const types = Object.keys(weights) as RayQuestionType[];
      const type = pickWeighted(rng, types, types.map((t) => weights[t]));
      for (let attempt = 0; attempt < 20; attempt++) {
        const p = pickOne(rng, source);
        if (p.id === previous?.puzzleId && source.length > 1) continue;
        const sparse = sparseFromPuzzle(p, rng);
        if (!sparse) continue;
        const question = generateRayQuestion(sparse.fen, rng, type);
        const first: Orientation = side ?? 'white';
        const d = describePosition(sparse.fen, first);
        return {
          key: `${sparse.fen}:${question.type}:${question.subject}${question.target ? `-${question.target}` : question.color ? `:${question.color}` : ''}`,
          fen: sparse.fen,
          puzzleId: p.id,
          description: d.text,
          spokenDescription: d.spoken,
          white: d.white,
          black: d.black,
          first,
          question,
        };
      }
      throw new Error('ray_cast: could not build a sparse position');
    },

    grade(prompt, answer) {
      const isCorrect = gradeRayAnswer(prompt.question, answer);
      return {
        isCorrect,
        expected: String(prompt.question.answer),
        errorType: isCorrect ? 'none' : 'other',
        ambiguous: false,
        feedback: prompt.question.explanation,
      };
    },

    toLog(prompt, answer) {
      const orientation: Orientation = prompt.fen.split(' ')[1] === 'b' ? 'black' : 'white';
      const meta: Record<string, unknown> = {
        type: prompt.question.type,
        fen: prompt.fen,
        puzzleId: prompt.puzzleId,
        first: prompt.first,
      };
      if (prompt.question.target) meta.target = prompt.question.target;
      if (prompt.question.color) meta.color = prompt.question.color;
      return {
        orientation,
        targetSquare: prompt.question.subject as Square,
        ...(prompt.question.target ? { secondarySquare: prompt.question.target } : {}),
        userAnswer: String(answer),
        meta,
      };
    },

    speak(prompt) {
      return `${prompt.spokenDescription} ${prompt.question.text}`;
    },

    // Show the explanation on every answer: correct briefly, misses longer.
    feedbackMs: { correct: 900, miss: 2600 },
  };
}

const VALID_RAY_TYPES: readonly RayQuestionType[] = ['defended', 'attacks', 'attack_count', 'hanging', 'can_check', 'pinned'];

/**
 * M7: rebuild a missed Ray-Casting prompt from its AttemptLog. Lives here (not drills/review.ts)
 * so drills without chess.js do not pull chess.js into their route bundles.
 */
export function rayPromptFrom(s: ReviewSource): RayPrompt | null {
  if (s.drill !== 'ray_cast') return null;
  const key = reviewKeyOf(s);
  if (key === null) return null;
  const m = s.meta ?? {};
  const type = m.type as RayQuestionType;
  if (!VALID_RAY_TYPES.includes(type) || typeof m.fen !== 'string' || !isSquare(s.targetSquare)) return null;
  const rawTarget = s.secondarySquare ?? (typeof m.target === 'string' ? m.target : undefined);
  const target = typeof rawTarget === 'string' && isSquare(rawTarget) ? rawTarget : undefined;
  const color = m.color === 'white' || m.color === 'black' ? m.color : undefined;
  const question = rebuildRayQuestion(m.fen, { type, subject: s.targetSquare, target, color });
  if (!question || question.subject !== s.targetSquare) return null;
  if (type === 'attacks' && question.target !== target) return null;
  const first: Orientation = m.first === 'black' ? 'black' : 'white';
  const d = describePosition(m.fen, first);
  return {
    key,
    fen: m.fen,
    puzzleId: typeof m.puzzleId === 'string' ? m.puzzleId : 'review',
    description: d.text,
    spokenDescription: d.spoken,
    white: d.white,
    black: d.black,
    first,
    question,
  };
}
