// Daily warmup plan.

import type { DrillType } from '../db/schema';

/**
 * Stage order and base reps. 50 reps is about 3 minutes. Knight Route joined in R19 (M4):
 * its reps take ~4 s each, so it gets few, and it comes last as the hardest stage.
 * Relative Square joined in R36 (M6, the user's OK on 2026-12-07) as stage 4, right after
 * Name the Square: both name a square, and it aims at the rank-inversion bottleneck.
 */
export const WARMUP_BASE: readonly { drill: DrillType; reps: number }[] = [
  { drill: 'color_parity', reps: 9 },
  { drill: 'coordinate_lock', reps: 13 },
  { drill: 'name_square', reps: 9 },
  { drill: 'relative_square', reps: 6 },
  { drill: 'geometry_link', reps: 7 },
  { drill: 'knight_route', reps: 6 },
];

/** A graduated drill keeps this many reps so the skill doesn't decay. */
export const MAINTENANCE_REPS = 5;

/** Who gets leftover reps after proportional rounding, first to last. */
export const WARMUP_PRIORITY: readonly DrillType[] = [
  'coordinate_lock',
  'name_square',
  'relative_square',
  'color_parity',
  'geometry_link',
  'knight_route',
];

export interface WarmupStage {
  drill: DrillType;
  reps: number;
  /** True when the drill has graduated and is only being maintained. */
  maintenance: boolean;
}

/**
 * Rules:
 * - Stages always come in WARMUP_BASE order, one per drill, and always total 50 reps.
 * - No drill graduated: the base plan, maintenance false everywhere.
 * - Every drill graduated: the base plan, maintenance true everywhere.
 * - Otherwise each graduated drill gets MAINTENANCE_REPS (maintenance true). The freed reps
 *   (sum of base - MAINTENANCE_REPS over graduated drills) go to the others in proportion to
 *   their base: extra_i = floor(freed * base_i / sum of their bases). Any remainder is handed
 *   out one rep at a time to non-graduated drills in WARMUP_PRIORITY order, cycling if needed.
 */
export function planWarmup(graduated: ReadonlySet<DrillType>): WarmupStage[] {
  const graduatedCount = WARMUP_BASE.reduce((count, b) => count + (graduated.has(b.drill) ? 1 : 0), 0);

  if (graduatedCount === 0) {
    return WARMUP_BASE.map((b) => ({ ...b, maintenance: false }));
  }

  if (graduatedCount === WARMUP_BASE.length) {
    return WARMUP_BASE.map((b) => ({ ...b, maintenance: true }));
  }

  let freed = 0;
  let activeBaseSum = 0;
  for (const b of WARMUP_BASE) {
    if (graduated.has(b.drill)) {
      freed += b.reps - MAINTENANCE_REPS;
    } else {
      activeBaseSum += b.reps;
    }
  }

  const extra = new Map<DrillType, number>();
  let extraSum = 0;
  for (const b of WARMUP_BASE) {
    if (!graduated.has(b.drill)) {
      const share = Math.floor((freed * b.reps) / activeBaseSum);
      extra.set(b.drill, share);
      extraSum += share;
    }
  }

  const rem = freed - extraSum;
  const activePriority = WARMUP_PRIORITY.filter((d) => !graduated.has(d));
  for (let i = 0; i < rem; i++) {
    const drill = activePriority[i % activePriority.length];
    if (drill !== undefined) {
      extra.set(drill, (extra.get(drill) ?? 0) + 1);
    }
  }

  return WARMUP_BASE.map((b) =>
    graduated.has(b.drill)
      ? { drill: b.drill, reps: MAINTENANCE_REPS, maintenance: true }
      : { drill: b.drill, reps: b.reps + (extra.get(b.drill) ?? 0), maintenance: false },
  );
}
