// Spoken answers for the Ray-Casting drill: yes/no, a count (0-5), or a square / "none".

import type { RayAnswer, RayAnswerKind } from './rayCast';
import { YES_NO, parseSpokenChoice, parseSpokenSquare } from './voice';

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, none: 0, nothing: 0, no: 0, nil: 0,
  one: 1, won: 1,
  two: 2, to: 2, too: 2,
  three: 3, tree: 3, free: 3,
  four: 4, for: 4, fore: 4,
  five: 5,
  six: 6, sicks: 6,
};

/** A single spoken count in [min, max], or null. "none"/"zero" are 0. */
export function parseSpokenCount(transcript: string, min = 0, max = 5): number | null {
  const words = transcript.toLowerCase().replace(/[.,!?]/g, ' ').split(/\s+/).filter(Boolean);
  const hits = new Set<number>();
  for (const w of words) {
    if (/^\d+$/.test(w)) hits.add(Number(w));
    else if (w in NUMBER_WORDS) hits.add(NUMBER_WORDS[w]!);
  }
  if (hits.size !== 1) return null;
  const n = [...hits][0]!;
  return n >= min && n <= max ? n : null;
}

/** A single spoken knight move count 1-6, or null. */
export function parseSpokenKnightDistance(transcript: string): number | null {
  return parseSpokenCount(transcript, 1, 6);
}

const NEVER_RE = /\b(never|can'?t|cannot|impossible|unreachable)\b/i;

/** Slider Route (M5): "never" / "can't" -> 0, else a single count 1-4, or null. */
export function parseSpokenSliderAnswer(transcript: string): number | null {
  if (NEVER_RE.test(transcript)) return 0;
  return parseSpokenCount(transcript, 1, 4);
}

const NONE_RE = /\b(none|nothing|no piece|no one|nobody|zero)\b/i;

export function parseSpokenRayAnswer(transcript: string, kind: RayAnswerKind): RayAnswer | null {
  if (kind === 'yesno') return parseSpokenChoice(transcript, YES_NO);
  if (kind === 'count') return parseSpokenCount(transcript);
  const sq = parseSpokenSquare(transcript);
  if (sq) return sq;
  return NONE_RE.test(transcript) ? 'none' : null;
}
