// R32: rebuild a missed drill prompt from its log, and a review session that asks those prompts.

import type { Square } from '../db/schema';
import type { DrillDefinition, DrillPromptBase } from '../engine/drill';
import type { ReviewSource } from '../engine/drillReview';
import { classifyKnightPair, knightDistance } from '../engine/knightRoute';
import type { RelativeKind } from '../engine/relativeSquare';
import { classifySlider, sliderDistance, type SliderPiece } from '../engine/sliderRoute';
import type { CoordinatePrompt } from './coordinateLock';
import type { KnightRoutePrompt } from './knightRoute';
import type { NamePrompt } from './nameSquare';
import { buildRelativePrompt, type RelativePrompt } from './relativeSquare';
import type { SliderRoutePrompt } from './sliderRoute';

const SQUARE_RE = /^[a-h][1-8]$/;
const isSquare = (s: unknown): s is Square => typeof s === 'string' && SQUARE_RE.test(s);

export function coordinateLockPromptFrom(s: ReviewSource): CoordinatePrompt | null {
  if (s.drill !== 'coordinate_lock' || (s.orientation !== 'white' && s.orientation !== 'black') || !isSquare(s.targetSquare)) {
    return null;
  }
  return { key: `${s.orientation}:${s.targetSquare}`, square: s.targetSquare, orientation: s.orientation };
}

export function nameSquarePromptFrom(s: ReviewSource): NamePrompt | null {
  if (s.drill !== 'name_square' || (s.orientation !== 'white' && s.orientation !== 'black') || !isSquare(s.targetSquare)) {
    return null;
  }
  return { key: `${s.orientation}:${s.targetSquare}`, square: s.targetSquare, orientation: s.orientation };
}

export function knightPromptFrom(s: ReviewSource): KnightRoutePrompt | null {
  if (s.drill !== 'knight_route' || !isSquare(s.targetSquare) || !isSquare(s.secondarySquare)) return null;
  if (s.targetSquare === s.secondarySquare) return null;
  const a = s.targetSquare;
  const b = s.secondarySquare;
  return { key: `${a}-${b}`, a, b, distance: knightDistance(a, b), trap: classifyKnightPair(a, b) };
}

const SLIDERS: readonly SliderPiece[] = ['rook', 'bishop', 'queen'];

export function sliderPromptFrom(s: ReviewSource): SliderRoutePrompt | null {
  const m = s.meta ?? {};
  const piece = m.piece as SliderPiece;
  if (s.drill !== 'slider_route' || !SLIDERS.includes(piece) || !isSquare(s.targetSquare) || !isSquare(s.secondarySquare)) return null;
  if (s.targetSquare === s.secondarySquare) return null;
  if (!Array.isArray(m.blockers) || !m.blockers.every(isSquare)) return null;
  const blockers = [...(m.blockers as Square[])].sort();
  const from = s.targetSquare;
  const to = s.secondarySquare;
  // Recomputed rather than read from the log, so a fixed engine bug can't come back via review.
  return {
    key: `${piece}:${from}-${to}:${blockers.join(',')}`,
    piece,
    from,
    to,
    blockers,
    distance: sliderDistance(piece, from, to, blockers),
    kind: classifySlider(piece, from, to, blockers),
  };
}

export function relativePromptFrom(s: ReviewSource): RelativePrompt | null {
  const m = s.meta ?? {};
  const kind = m.kind as RelativeKind;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 8;
  if (s.drill !== 'relative_square' || (kind !== 'rank' && kind !== 'grid') || !ok(m.relRank) || !ok(m.relFile) || !isSquare(s.targetSquare)) {
    return null;
  }
  const prompt = buildRelativePrompt({ side: s.orientation, kind, relRank: m.relRank, relFile: m.relFile });
  return prompt.square === s.targetSquare ? prompt : null;
}

/**
 * The drill, but asking `prompts` in order first (then its usual prompts, should the session
 * run longer). Pure: the position in the list comes from `previous`. Review answers are
 * logged with `meta.review = true`.
 */
export function withReview<P extends DrillPromptBase, A>(def: DrillDefinition<P, A>, prompts: readonly P[]): DrillDefinition<P, A> {
  const fallbacks = new WeakSet<object>();
  return {
    ...def,
    nextPrompt(ctx) {
      if (prompts.length === 0 || (ctx.previous != null && fallbacks.has(ctx.previous))) {
        const next = def.nextPrompt(ctx);
        fallbacks.add(next);
        return next;
      }
      const i = ctx.previous == null ? 0 : prompts.findIndex((p) => p.key === ctx.previous!.key) + 1;
      // findIndex = -1 (previous was not a review prompt) means the list is done.
      if ((ctx.previous != null && i === 0) || i >= prompts.length) {
        const next = def.nextPrompt(ctx);
        fallbacks.add(next);
        return next;
      }
      return prompts[i]!;
    },
    toLog(prompt, answer) {
      const base = def.toLog(prompt, answer);
      const isReview = !fallbacks.has(prompt) && prompts.some((p) => p.key === prompt.key);
      return isReview ? { ...base, meta: { ...base.meta, review: true } } : base;
    },
  };
}
