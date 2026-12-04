import { describe, expect, it } from 'vitest';
import type { ReplaySession } from '../db/schema';
import { makeAttempt } from '../test/factories';
import { auditAccuracy, candidateDistribution, rayAccuracyByType } from './replayStats';

const audit = (accuracy: number, skipped = false) => ({
  ply: 9, quadrant: 'white_kingside', accuracy, correct: 0, missing: 0, displaced: 0, wrong: 0, phantom: 0, skipped,
});
const session = (over: Partial<ReplaySession>): ReplaySession => ({
  id: 's', startedAt: 0, libraryId: 'l', gameIndex: 0, title: 't', pliesPlayed: 0, audits: [], candidates: [], ...over,
});

describe('replayStats', () => {
  it('groups ray-casting accuracy by question type from meta.type', () => {
    const r = rayAccuracyByType([
      makeAttempt({ drill: 'ray_cast', isCorrect: true, meta: { type: 'pinned' } }),
      makeAttempt({ drill: 'ray_cast', isCorrect: false, meta: { type: 'pinned' } }),
      makeAttempt({ drill: 'ray_cast', isCorrect: true, meta: { type: 'hanging' } }),
      makeAttempt({ drill: 'ray_cast', isCorrect: true }),
    ]);
    expect(r.pinned).toEqual({ n: 2, correct: 1 });
    expect(r.hanging).toEqual({ n: 1, correct: 1 });
    expect(r.defended).toEqual({ n: 0, correct: 0 });
  });

  it('averages audits without skipped ones and counts candidate grades', () => {
    expect(auditAccuracy(session({ audits: [audit(1), audit(0.5), audit(0, true)] }))).toBe(0.75);
    expect(auditAccuracy(session({ audits: [audit(0, true)] }))).toBeNull();
    const c = (grade: string | null) => ({ ply: 1, played: null, best: null, gameMove: 'e2e4', loss: null, grade });
    expect(candidateDistribution([session({ candidates: [c('best'), c(null)] }), session({ candidates: [c('best'), c('mistake')] })])).toEqual({
      best: 2, good: 0, inaccuracy: 0, mistake: 1, skipped: 1,
    });
  });
});
