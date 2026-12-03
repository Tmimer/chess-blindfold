import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAttempt } from '../engine/drill';
import { decodePuzzles } from '../engine/ghostPly';
import { RAY_TYPE_WEIGHTS } from '../engine/rayCast';
import { seededRng } from '../engine/rng';
import { makeCtx } from '../test/drillContext';
import { makeAttempt } from '../test/factories';
import { createRayCastDrill, rayTypeWeights, type RayPrompt } from './rayCast';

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
});
