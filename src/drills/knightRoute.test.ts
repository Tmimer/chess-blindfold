import { describe, expect, it } from 'vitest';
import { isValidAttempt } from '../db/backup';
import { evaluateGate } from '../engine/adaptive';
import { buildAttempt } from '../engine/drill';
import { knightDistance } from '../engine/knightRoute';
import { seededRng } from '../engine/rng';
import { makeCtx } from '../test/drillContext';
import { makeAttempt, makeRun } from '../test/factories';
import {
  CORNER_SHARE,
  KNIGHT_DISTANCE_WEIGHTS,
  TRAP_SHARE,
  cornerTrapShare,
  createKnightRouteDrill,
  knightDistanceWeights,
  knightTrapShare,
  type KnightRoutePrompt,
} from './knightRoute';

describe('knight route drill', () => {
  const d = createKnightRouteDrill();

  it('makes gradable prompts and never repeats a pair twice in a row', () => {
    const rng = seededRng(1);
    let prev: KnightRoutePrompt | null = null;
    for (let i = 0; i < 200; i++) {
      const p: KnightRoutePrompt = d.nextPrompt(makeCtx<KnightRoutePrompt>({ rng, previous: prev }));
      expect(p.distance).toBe(knightDistance(p.a, p.b));
      expect(p.distance).toBeGreaterThanOrEqual(1);
      if (prev) expect(p.key).not.toBe(prev.key);
      expect(d.grade(p, p.distance)).toMatchObject({ isCorrect: true, expected: String(p.distance), feedback: null });
      expect(d.speak(p)).toBe(`Knight, ${p.a} to ${p.b}`);
      prev = p;
    }
  });

  it('mixes distances 2-5 mostly and asks some trap pairs', () => {
    const rng = seededRng(7);
    const counts: Record<number, number> = {};
    let traps = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) {
      const p = d.nextPrompt(makeCtx<KnightRoutePrompt>({ rng }));
      counts[p.distance] = (counts[p.distance] ?? 0) + 1;
      if (p.trap !== 'none') traps++;
    }
    for (let dist = 1; dist <= 6; dist++) expect(counts[dist] ?? 0).toBeGreaterThan(0);
    expect((counts[3] ?? 0) / N).toBeGreaterThan((counts[1] ?? 0) / N);
    expect(traps / N).toBeGreaterThan(0.1);
    expect(traps / N).toBeLessThan(0.3);
  });

  it('explains a miss with the route and the colour parity, and logs distance and trap', () => {
    const p: KnightRoutePrompt = { key: 'a1-b2', a: 'a1', b: 'b2', distance: 4, trap: 'corner_diagonal' };
    const g = d.grade(p, 2);
    expect(g).toMatchObject({ isCorrect: false, expected: '4', errorType: 'other' });
    expect(g.feedback).toMatch(/a1 to b2 is 4 moves: a1–.*–b2 \(same colour, so the answer is even\)/);
    const a = buildAttempt(d, p, 2, g, { latencyMs: 3000, latencyValid: true }, 'keyboard', 's');
    expect(a).toMatchObject({
      drill: 'knight_route',
      targetSquare: 'a1',
      secondarySquare: 'b2',
      pieceType: 'knight',
      userAnswer: '2',
      expected: '4',
      meta: { distance: 4, trap: 'corner_diagonal' },
    });
    expect(isValidAttempt(a)).toBe(true);
  });

  it('boosts distances and traps that were missed', () => {
    const misses = Array.from({ length: 4 }, () =>
      makeAttempt({ drill: 'knight_route', isCorrect: false, meta: { distance: 5, trap: 'none' } }),
    );
    const w = knightDistanceWeights(misses);
    expect(w[5]).toBeCloseTo(KNIGHT_DISTANCE_WEIGHTS[5]! * 3);
    expect(w[3]).toBe(KNIGHT_DISTANCE_WEIGHTS[3]);

    expect(knightTrapShare([])).toBe(TRAP_SHARE.base);
    const trapMisses = Array.from({ length: 3 }, () =>
      makeAttempt({ drill: 'knight_route', isCorrect: false, meta: { distance: 4, trap: 'corner_diagonal' } }),
    );
    expect(knightTrapShare(trapMisses)).toBeCloseTo(TRAP_SHARE.base + 3 * TRAP_SHARE.missStep);
    const many = Array.from({ length: 30 }, () => trapMisses[0]!);
    expect(knightTrapShare(many)).toBe(TRAP_SHARE.max);
  });

  // R19 (from Antigravity's R17 review): b-a right after a-b is the same question.
  it('never asks the reverse of the previous pair', () => {
    const rng = seededRng(11);
    const cornerMisses = Array.from({ length: 30 }, () =>
      makeAttempt({ drill: 'knight_route', isCorrect: false, meta: { distance: 4, trap: 'corner_diagonal' } }),
    );
    const previous: KnightRoutePrompt = { key: 'b2-a1', a: 'b2', b: 'a1', distance: 4, trap: 'corner_diagonal' };
    for (let i = 0; i < 2000; i++) {
      const p = d.nextPrompt(makeCtx<KnightRoutePrompt>({ rng, previous, history: cornerMisses }));
      expect(`${p.a}-${p.b}`).not.toBe('a1-b2');
      expect(p.key).not.toBe('b2-a1');
    }
  });

  // R19 (from Antigravity's R17 review): there are only 4 corner-diagonal pairs, so they
  // stay rare unless you actually miss one; adjacent-trap misses must not flood them.
  it('keeps corner-diagonal traps rare unless a corner pair was missed', () => {
    const share = (history: ReturnType<typeof makeAttempt>[], seed: number) => {
      const rng = seededRng(seed);
      let corner = 0;
      const N = 4000;
      for (let i = 0; i < N; i++) {
        if (d.nextPrompt(makeCtx<KnightRoutePrompt>({ rng, history })).trap === 'corner_diagonal') corner++;
      }
      return corner / N;
    };
    const miss = (trap: string) =>
      Array.from({ length: 30 }, () => makeAttempt({ drill: 'knight_route', isCorrect: false, meta: { distance: 2, trap } }));
    const fresh = share([], 3);
    expect(fresh).toBeGreaterThan(0.01);
    expect(fresh).toBeLessThan(0.04);
    expect(share(miss('adjacent'), 4)).toBeLessThan(0.09);
    expect(share(miss('corner_diagonal'), 5)).toBeGreaterThan(0.15);
    expect(cornerTrapShare([])).toBe(CORNER_SHARE.base);
    expect(cornerTrapShare(miss('adjacent'))).toBe(CORNER_SHARE.base);
    expect(cornerTrapShare(miss('corner_diagonal'))).toBe(CORNER_SHARE.max);
  });

  it('has a gate: 90% over 40 reps with a median under 5 s', () => {
    expect(evaluateGate('knight_route', makeRun(40, { drill: 'knight_route', correct: 36, latencyMs: 4900 })).met).toBe(true);
    expect(evaluateGate('knight_route', makeRun(40, { drill: 'knight_route', correct: 35, latencyMs: 3000 })).met).toBe(false);
    expect(evaluateGate('knight_route', makeRun(40, { drill: 'knight_route', latencyMs: 5000 })).met).toBe(false);
  });
});
