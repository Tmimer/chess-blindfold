// Slider Route drill (M5): a rook, bishop or queen, 2-4 of your own pawns, a target square ->
// the fewest moves (1-4) or "never". No board. Mix: blocked direct lines (the trap) and, for
// bishops, other-colour targets come up more often after you miss them.

import type { AttemptLog, Square } from '../db/schema';
import type { DrillDefinition } from '../engine/drill';
import { pickWeighted, type Rng } from '../engine/rng';
import {
  SLIDER_NEVER,
  generateSlider,
  pickOpenDistance,
  sliderExplanation,
  sliderSpeech,
  type SliderKind,
  type SliderPiece,
  type SliderPuzzle,
} from '../engine/sliderRoute';

export interface SliderRoutePrompt extends SliderPuzzle {
  key: string;
}

/** 1..4 moves, or SLIDER_NEVER (0). */
export type SliderRouteAnswer = number;

export const SLIDER_PIECE_WEIGHTS: Record<SliderPiece, number> = { rook: 0.4, bishop: 0.35, queen: 0.25 };
/** Share of blocked-line prompts: `base`, plus `missStep` per blocked-line miss in the last 50, capped. */
export const BLOCKED_SHARE = { base: 0.35, missStep: 0.05, max: 0.6 } as const;
/** Of the bishop prompts, the share sent to the other colour (answer: never). */
export const NEVER_SHARE = { base: 0.15, missStep: 0.1, max: 0.4 } as const;

type Hist = readonly Pick<AttemptLog, 'isCorrect' | 'meta'>[];

function shareFor(history: Hist, kind: SliderKind, s: { base: number; missStep: number; max: number }): number {
  const misses = history.slice(-50).filter((a) => !a.isCorrect && a.meta?.kind === kind).length;
  return Math.min(s.max, s.base + s.missStep * misses);
}

export const sliderBlockedShare = (h: Hist) => shareFor(h, 'blocked_line', BLOCKED_SHARE);
export const sliderNeverShare = (h: Hist) => shareFor(h, 'never', NEVER_SHARE);

export const sliderAnswerText = (n: number) => (n === SLIDER_NEVER ? 'never' : String(n));

function pickPuzzle(history: Hist, rng: Rng): SliderPuzzle {
  const pieces = Object.keys(SLIDER_PIECE_WEIGHTS) as SliderPiece[];
  const piece = pickWeighted(rng, pieces, pieces.map((p) => SLIDER_PIECE_WEIGHTS[p]));
  let kind: SliderKind = 'open';
  if (piece === 'bishop' && rng() < sliderNeverShare(history)) kind = 'never';
  else if (rng() < sliderBlockedShare(history)) kind = 'blocked_line';
  const puzzle =
    generateSlider(rng, { piece, kind, distance: kind === 'open' ? pickOpenDistance(rng, piece) : undefined }) ??
    generateSlider(rng, { piece, kind: 'open', distance: 2 });
  if (!puzzle) throw new Error(`Slider Route: no ${piece} puzzle found`);
  return puzzle;
}

export function createSliderRouteDrill(): DrillDefinition<SliderRoutePrompt, SliderRouteAnswer> {
  return {
    id: 'slider_route',
    version: 1,
    title: 'Slider Route',

    nextPrompt({ history, previous, rng }) {
      let prompt: SliderRoutePrompt | null = null;
      for (let i = 0; i < 10; i++) {
        const p = pickPuzzle(history, rng);
        prompt = { ...p, key: `${p.piece}:${p.from}-${p.to}:${p.blockers.join(',')}` };
        const repeat = previous != null && previous.piece === p.piece && previous.from === p.from && previous.to === p.to;
        if (!repeat) break;
      }
      return prompt!;
    },

    grade(prompt, answer) {
      const isCorrect = answer === prompt.distance;
      return {
        isCorrect,
        expected: sliderAnswerText(prompt.distance),
        errorType: isCorrect ? 'none' : 'other',
        ambiguous: false,
        feedback: isCorrect ? null : sliderExplanation(prompt),
      };
    },

    toLog(prompt, answer) {
      return {
        orientation: 'white',
        targetSquare: prompt.from,
        secondarySquare: prompt.to as Square,
        userAnswer: sliderAnswerText(answer),
        meta: { piece: prompt.piece, distance: prompt.distance, kind: prompt.kind, blockers: prompt.blockers },
      };
    },

    speak(prompt) {
      return sliderSpeech(prompt);
    },

    feedbackMs: { correct: 0, miss: 2600 },
  };
}
