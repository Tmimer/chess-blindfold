import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAttempt } from '../engine/drill';
import { decodePuzzles } from '../engine/ghostPly';
import { RAY_TYPE_WEIGHTS } from '../engine/rayCast';
import { seededRng } from '../engine/rng';
import { makeCtx } from '../test/drillContext';
import { makeAttempt } from '../test/factories';
import { createRayCastDrill, rayPromptFrom, rayTypeWeights, type RayPrompt } from './rayCast';
import { withReview } from './review';
import { reviewKeyOf } from '../engine/drillReview';

const puzzles = decodePuzzles(JSON.parse(readFileSync('public/puzzles/ghost.json', 'utf8'))).slice(0, 300);

describe('ray-cast drill', () => {
  const d = createRayCastDrill(puzzles);

  it('makes prompts with a description and a gradable question, never the same puzzle twice in a row', () => {
    const rng = seededRng(1);
    let prev: RayPrompt | null = null;
    for (let i = 0; i < 60; i++) {
      const p: RayPrompt = d.nextPrompt(makeCtx<RayPrompt>({ rng, previous: prev }));
      expect(p.description).toMatch(/^White: K[a-h][1-8].*\. Black: K[a-h][1-8]/);
      if (prev) expect(p.puzzleId).not.toBe(prev.puzzleId);
      expect(d.grade(p, p.question.answer)).toMatchObject({ isCorrect: true, errorType: 'none' });
      expect(d.speak(p)).toContain(p.question.text);
      prev = p;
    }
  });

  it('grades misses with the explanation and logs the question type', () => {
    const p = d.nextPrompt(makeCtx<RayPrompt>({ rng: seededRng(2) }));
    const wrong = p.question.kind === 'count' ? (p.question.answer as number) + 1 : p.question.answer === 'yes' ? 'no' : 'yes';
    const g = d.grade(p, wrong);
    expect(g.isCorrect).toBe(false);
    expect(g.feedback).toBe(p.question.explanation);
    const a = buildAttempt(d, p, wrong, g, { latencyMs: 4000, latencyValid: true }, 'keyboard', 's');
    expect(a.drill).toBe('ray_cast');
    expect(a.meta).toMatchObject({ type: p.question.type, fen: p.fen });
  });

  it('boosts question types that were missed', () => {
    const history = Array.from({ length: 4 }, () => makeAttempt({ drill: 'ray_cast', isCorrect: false, meta: { type: 'pinned' } }));
    const w = rayTypeWeights(history);
    expect(w.pinned).toBeCloseTo(RAY_TYPE_WEIGHTS.pinned * 3);
    expect(w.defended).toBe(RAY_TYPE_WEIGHTS.defended);
  });

  it('M7: logs reproducible review metadata and rebuilds every question type cleanly', () => {
    const rng = seededRng(11);
    const seenTypes = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const p = d.nextPrompt(makeCtx<RayPrompt>({ rng }));
      seenTypes.add(p.question.type);
      const g = d.grade(p, p.question.answer);
      const a = buildAttempt(d, p, p.question.answer, g, { latencyMs: 2500, latencyValid: true }, 'keyboard', 's');
      expect(reviewKeyOf(a)).not.toBeNull();
      const rebuilt = rayPromptFrom(a);
      expect(rebuilt).not.toBeNull();
      expect(rebuilt!.fen).toBe(p.fen);
      expect(rebuilt!.first).toBe(p.first);
      expect(rebuilt!.question).toEqual(p.question);
      // Re-logging the rebuilt prompt must yield the exact same review key so passing advances the queue.
      const again = buildAttempt(d, rebuilt!, rebuilt!.question.answer, g, { latencyMs: 1200, latencyValid: true }, 'keyboard', 's2');
      expect(reviewKeyOf(again)).toBe(reviewKeyOf(a));
    }
    expect(seenTypes.size).toBe(6);
  });

  it('M7: withReview steps through two attacks prompts on the same piece without key collision', () => {
    const fen = '3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w - - 0 1';
    const p1 = rayPromptFrom({
      drill: 'ray_cast',
      orientation: 'white',
      targetSquare: 'c2',
      secondarySquare: 'e4',
      meta: { type: 'attacks', fen, target: 'e4', puzzleId: 'same', first: 'black' },
    })!;
    const p2 = rayPromptFrom({
      drill: 'ray_cast',
      orientation: 'white',
      targetSquare: 'c2',
      secondarySquare: 'f5',
      meta: { type: 'attacks', fen, target: 'f5', puzzleId: 'same', first: 'white' },
    })!;
    expect(p1.key).not.toBe(p2.key);
    expect(p1.first).toBe('black');
    expect(p1.question.answer).toBe('yes');
    expect(p2.question.answer).toBe('no'); // blocked by pawn on e4

    const rev = withReview(d, [p1, p2]);
    const first = rev.nextPrompt(makeCtx<RayPrompt>({ rng: seededRng(1), previous: null }));
    const second = rev.nextPrompt(makeCtx<RayPrompt>({ rng: seededRng(1), previous: first }));
    const third = rev.nextPrompt(makeCtx<RayPrompt>({ rng: seededRng(1), previous: second }));
    expect(first).toEqual(p1);
    expect(second).toEqual(p2);
    expect(rev.toLog(first, 'yes').meta?.review).toBe(true);
    expect(rev.toLog(second, 'no').meta?.review).toBe(true);
    expect(rev.toLog(third, third.question.answer).meta?.review).toBeUndefined();
  });
});
