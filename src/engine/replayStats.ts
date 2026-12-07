// Summaries for the Ray-Casting and Replay diagnostics.

import type { AttemptLog, ReplaySession } from '../db/schema';
import type { CandidateGrade } from './repertoire';
import type { RayQuestionType } from './rayCast';

export const RAY_TYPE_LABELS: Record<RayQuestionType, string> = {
  defended: 'Defended?',
  attacks: 'Attacks?',
  attack_count: 'Attacker count',
  hanging: 'Hanging piece',
  can_check: 'Can check?',
  pinned: 'Pinned?',
};

export function rayAccuracyByType(attempts: readonly AttemptLog[]): Record<RayQuestionType, { n: number; correct: number }> {
  const out = Object.fromEntries(Object.keys(RAY_TYPE_LABELS).map((k) => [k, { n: 0, correct: 0 }])) as Record<
    RayQuestionType,
    { n: number; correct: number }
  >;
  for (const a of attempts) {
    const t = a.meta?.type as RayQuestionType | undefined;
    if (!t || !(t in out)) continue;
    out[t].n++;
    if (a.isCorrect) out[t].correct++;
  }
  return out;
}

/** Mean accuracy of the non-skipped audits in a session, or null. */
export function auditAccuracy(s: ReplaySession): number | null {
  const graded = s.audits.filter((a) => !a.skipped);
  return graded.length ? graded.reduce((sum, a) => sum + a.accuracy, 0) / graded.length : null;
}

export const CANDIDATE_GRADES: readonly (CandidateGrade | 'skipped')[] = ['best', 'good', 'inaccuracy', 'mistake', 'skipped'];

export function candidateDistribution(sessions: readonly ReplaySession[]): Record<CandidateGrade | 'skipped', number> {
  const out = { best: 0, good: 0, inaccuracy: 0, mistake: 0, skipped: 0 };
  for (const s of sessions) for (const c of s.candidates) out[(c.grade as CandidateGrade | null) ?? 'skipped']++;
  return out;
}

/**
 * M5: accuracy grouped by a string `meta` field (e.g. Slider Route `kind` or `piece`), one entry
 * per listed value, in that order. Attempts with another or no value are skipped.
 */
export function accuracyByMeta(
  attempts: readonly Pick<AttemptLog, 'isCorrect' | 'meta'>[],
  key: string,
  values: readonly string[],
): { value: string; n: number; correct: number }[] {
  const out = values.map((value) => ({ value, n: 0, correct: 0 }));
  for (const a of attempts) {
    const row = out.find((r) => r.value === a.meta?.[key]);
    if (!row) continue;
    row.n++;
    if (a.isCorrect) row.correct++;
  }
  return out;
}

export function knightAccuracyByDistance(attempts: readonly AttemptLog[]): Record<number, { n: number; correct: number }> {
  const out: Record<number, { n: number; correct: number }> = {
    1: { n: 0, correct: 0 },
    2: { n: 0, correct: 0 },
    3: { n: 0, correct: 0 },
    4: { n: 0, correct: 0 },
    5: { n: 0, correct: 0 },
    6: { n: 0, correct: 0 },
  };
  for (const a of attempts) {
    const d = a.meta?.distance;
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > 6) continue;
    out[d]!.n++;
    if (a.isCorrect) out[d]!.correct++;
  }
  return out;
}
