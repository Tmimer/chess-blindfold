// Daily warmup plan. TODO(R4, Antigravity): implement planWarmup. Spec: warmup.test.ts.

import type { DrillType } from '../db/schema';

/** Stage order and base reps. 50 reps is about 3 minutes. */
export const WARMUP_BASE: readonly { drill: DrillType; reps: number }[] = [
  { drill: 'color_parity', reps: 12 },
  { drill: 'coordinate_lock', reps: 16 },
  { drill: 'name_square', reps: 10 },
  { drill: 'geometry_link', reps: 12 },
];

/** A graduated drill keeps this many reps so the skill doesn't decay. */
export const MAINTENANCE_REPS = 5;

/** Who gets leftover reps after proportional rounding, first to last. */
export const WARMUP_PRIORITY: readonly DrillType[] = ['coordinate_lock', 'name_square', 'color_parity', 'geometry_link'];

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
  void graduated;
  throw new Error('TODO(R4): planWarmup');
}
