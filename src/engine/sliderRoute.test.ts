import { describe, expect, it } from 'vitest';
import type { Square } from '../db/schema';
import { createSliderRouteDrill, sliderAnswerText, sliderBlockedShare, sliderNeverShare, type SliderRoutePrompt } from '../drills/sliderRoute';
import { makeAttempt } from '../test/factories';
import { makeCtx } from '../test/drillContext';
import { parseSpokenSliderAnswer } from './rayVoice';
import { seededRng } from './rng';
import {
  SLIDER_NEVER,
  blockingPawn,
  classifySlider,
  generateSlider,
  sliderDistance,
  sliderExplanation,
  sliderMoves,
  sliderRoute,
  sliderSpeech,
  type SliderPiece,
} from './sliderRoute';

describe('slider geometry', () => {
  it('moves stop before a pawn', () => {
    expect(sliderMoves('rook', 'a1', new Set<Square>(['a3', 'c1']))).toEqual(['b1', 'a2']);
    expect(sliderMoves('bishop', 'c1', new Set<Square>(['e3']))).toEqual(['d2', 'b2', 'a3']);
  });

  it('empty-board distances: rook <= 2, queen <= 2, bishop 1-2 or never', () => {
    expect(sliderDistance('rook', 'a1', 'a8', [])).toBe(1);
    expect(sliderDistance('rook', 'a1', 'h8', [])).toBe(2);
    expect(sliderDistance('queen', 'a1', 'b3', [])).toBe(2);
    expect(sliderDistance('bishop', 'c1', 'h6', [])).toBe(1);
    expect(sliderDistance('bishop', 'c1', 'e1', [])).toBe(2);
    expect(sliderDistance('bishop', 'c1', 'c2', [])).toBe(SLIDER_NEVER);
  });

  it('a pawn on the line forces a detour (the trap)', () => {
    // Rook a1 -> a8 with a pawn on a5: a1-b1-b8-a8 (b1-b8 then across) = 3.
    expect(sliderDistance('rook', 'a1', 'a8', ['a5'])).toBe(3);
    expect(blockingPawn('rook', 'a1', 'a8', ['a5', 'h2'])).toBe('a5');
    expect(classifySlider('rook', 'a1', 'a8', ['a5'])).toBe('blocked_line');
    expect(classifySlider('rook', 'a1', 'a8', ['b5'])).toBe('open');
    // A pawn behind the target, or off the line, is not a block.
    expect(blockingPawn('bishop', 'c1', 'e3', ['f4'])).toBeNull();
    // Rook never "sees" a diagonal target, so no blocking pawn there.
    expect(blockingPawn('rook', 'a1', 'c3', ['b2'])).toBeNull();
  });

  it('routes are shortest, start and end included, and avoid pawns', () => {
    const route = sliderRoute('rook', 'a1', 'a8', ['a5'])!;
    expect(route[0]).toBe('a1');
    expect(route[route.length - 1]).toBe('a8');
    expect(route).toHaveLength(4);
    expect(route).not.toContain('a5');
    expect(sliderRoute('bishop', 'c1', 'c2', [])).toBeNull();
  });

  it('a walled-in target is never', () => {
    // Rook on a1 boxed in by pawns on a2 and b1.
    expect(sliderDistance('rook', 'a1', 'h8', ['a2', 'b1'])).toBe(SLIDER_NEVER);
    expect(sliderExplanation({ piece: 'rook', from: 'a1', to: 'h8', blockers: ['a2', 'b1'] })).toMatch(/wall/);
  });
});

describe('generateSlider', () => {
  const pieces: SliderPiece[] = ['rook', 'bishop', 'queen'];

  it('blocked_line puzzles have a pawn on the direct line and a real distance of 2-4', () => {
    const rng = seededRng(7);
    for (const piece of pieces) {
      for (let i = 0; i < 40; i++) {
        const p = generateSlider(rng, { piece, kind: 'blocked_line' })!;
        expect(p.kind).toBe('blocked_line');
        expect(blockingPawn(p.piece, p.from, p.to, p.blockers)).not.toBeNull();
        expect(p.distance).toBeGreaterThanOrEqual(2);
        expect(p.distance).toBeLessThanOrEqual(4);
        expect(p.blockers.length).toBeGreaterThanOrEqual(2);
        expect(p.blockers.length).toBeLessThanOrEqual(4);
        expect(p.blockers).not.toContain(p.from);
        expect(p.blockers).not.toContain(p.to);
      }
    }
  });

  it('open puzzles hit the asked distance with no pawn on a direct line', () => {
    const rng = seededRng(11);
    for (const [piece, d] of [['rook', 1], ['rook', 2], ['queen', 2], ['bishop', 1], ['bishop', 2], ['bishop', 3]] as const) {
      const p = generateSlider(rng, { piece, kind: 'open', distance: d })!;
      expect(p).not.toBeNull();
      expect(p.distance).toBe(d);
      expect(p.kind).toBe('open');
    }
  });

  it('never is bishop-only and sends it to the other colour', () => {
    const rng = seededRng(3);
    const p = generateSlider(rng, { piece: 'bishop', kind: 'never' })!;
    expect(p.distance).toBe(SLIDER_NEVER);
    expect(sliderExplanation(p)).toMatch(/keeps its colour/);
    expect(generateSlider(rng, { piece: 'rook', kind: 'never' })).toBeNull();
  });

  it('blockers are listed sorted by file, then rank', () => {
    const p = generateSlider(seededRng(5), { piece: 'queen', kind: 'blocked_line' })!;
    expect(p.blockers).toEqual([...p.blockers].sort());
  });
});

describe('Slider Route drill', () => {
  const def = createSliderRouteDrill();

  it('grades distance and never, with the route explanation on a miss', () => {
    const prompt = { key: 'k', piece: 'rook' as const, from: 'a1' as Square, to: 'a8' as Square, blockers: ['a5'] as Square[], distance: 3, kind: 'blocked_line' as const };
    expect(def.grade(prompt, 3)).toMatchObject({ isCorrect: true, expected: '3', feedback: null });
    const miss = def.grade(prompt, 1);
    expect(miss.isCorrect).toBe(false);
    expect(miss.feedback).toBe('Rook a1 to a8 is 3 moves: a1–b1–b8–a8. The pawn on a5 blocks the direct line.');
    expect(def.toLog(prompt, SLIDER_NEVER)).toMatchObject({
      targetSquare: 'a1',
      secondarySquare: 'a8',
      userAnswer: 'never',
      meta: { piece: 'rook', distance: 3, kind: 'blocked_line', blockers: ['a5'] },
    });
    expect(sliderAnswerText(SLIDER_NEVER)).toBe('never');
  });

  it('blocked-line and never shares grow with misses of that kind only', () => {
    const blockedMiss = makeAttempt({ drill: 'slider_route', isCorrect: false, meta: { kind: 'blocked_line' } });
    const openMiss = makeAttempt({ drill: 'slider_route', isCorrect: false, meta: { kind: 'open' } });
    expect(sliderBlockedShare([])).toBe(0.35);
    expect(sliderBlockedShare([blockedMiss, blockedMiss, openMiss])).toBeCloseTo(0.45);
    expect(sliderBlockedShare(Array(20).fill(blockedMiss))).toBe(0.6);
    expect(sliderNeverShare([openMiss])).toBe(0.15);
  });

  it('prompts are valid, never repeat the previous one, and mix the kinds', () => {
    const rng = seededRng(42);
    let previous: SliderRoutePrompt | null = null;
    const kinds = new Map<string, number>();
    for (let i = 0; i < 300; i++) {
      const p = def.nextPrompt(makeCtx<SliderRoutePrompt>({ history: [], previous, rng }));
      expect(p.distance).toBe(sliderDistance(p.piece, p.from, p.to, p.blockers));
      if (previous) expect(`${p.piece}${p.from}${p.to}`).not.toBe(`${previous.piece}${previous.from}${previous.to}`);
      kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1);
      previous = p;
    }
    // Expected: blocked ~ 0.65 * 0.35 + bishops' share; never ~ 0.35 * 0.15 = ~5%.
    expect(kinds.get('blocked_line')!).toBeGreaterThan(60);
    expect(kinds.get('never')!).toBeGreaterThan(5);
    expect(kinds.get('open')!).toBeGreaterThan(120);
  });

  it('speaks the piece, the squares and the pawns', () => {
    expect(sliderSpeech({ piece: 'queen', from: 'd1', to: 'h5', blockers: ['e2', 'f3', 'g4'] })).toBe(
      'Queen, d1 to h5. Pawns on e2, f3 and g4.',
    );
  });
});

describe('parseSpokenSliderAnswer', () => {
  it('reads never and 1-4', () => {
    expect(parseSpokenSliderAnswer('never')).toBe(0);
    expect(parseSpokenSliderAnswer("it can't")).toBe(0);
    expect(parseSpokenSliderAnswer('three')).toBe(3);
    expect(parseSpokenSliderAnswer('for')).toBe(4);
    expect(parseSpokenSliderAnswer('five')).toBeNull();
    expect(parseSpokenSliderAnswer('banana')).toBeNull();
  });
});
