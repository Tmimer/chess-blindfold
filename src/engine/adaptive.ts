// Adaptive engine: what to ask next, and when a drill is "graduated".
//
// STATUS (end of Round 1): the API and the rules below are final. Bodies marked
// TODO(R2) are Antigravity's Round 2 work; `adaptive.test.ts` is the acceptance spec.
// `sampleSquare` has a temporary uniform body so the app runs in the meantime.
//
// Conventions: `history` is always OLDEST FIRST. Medians use only attempts with
// latencyValid === true. Accuracy uses all attempts.

import type { AttemptLog, DrillType, InputMethod, Orientation, PieceKind, Square } from '../db/schema';
import { ALL_SQUARES } from './geometry';
import { pickOne, type Rng } from './rng';

// ---------------------------------------------------------------------------
// 1. Weighted square sampler
// ---------------------------------------------------------------------------

export const SAMPLER = {
  /** Only the last N attempts of the history count. */
  window: 200,
  baseWeight: 1.0,
  /** Added per miss on the square, decayed by age. */
  missWeight: 2.5,
  /** A miss `missHalfLifeReps` attempts ago (counting all attempts in the window) counts half. */
  missHalfLifeReps: 50,
  /** Added when the square's median valid latency exceeds the drill's target. */
  slowWeight: 1.0,
  /** ...but only once the square has at least this many valid-latency attempts. */
  minSamplesForLatency: 3,
  /** Added when the square has no attempts at all in the window (exploration). */
  unseenBonus: 1.0,
} as const;

/** Per-drill latency target used by the sampler's "slow square" bonus. */
export const SAMPLER_TARGET_MS: Record<DrillType, number> = {
  color_parity: 1200,
  coordinate_lock: 1500,
  geometry_link: 2000,
  name_square: 2500,
};

export interface SamplerOptions {
  targetMs: number;
  /** Squares to choose from. Default: all 64. */
  candidates?: readonly Square[];
}

/**
 * Weight of every candidate square. For square s, over the last SAMPLER.window attempts
 * (index i, last index L, age = L - i), counting attempts whose targetSquare === s:
 *
 *   weight(s) = baseWeight
 *             + sum over misses on s of missWeight * 0.5 ** (age / missHalfLifeReps)
 *             + slowWeight   if s has >= minSamplesForLatency valid-latency attempts
 *                            and their median latency > targetMs
 *             + unseenBonus  if s has no attempts in the window
 *
 * Returns a Map with exactly one entry per candidate.
 */
export function squareWeights(history: readonly AttemptLog[], options: SamplerOptions): Map<Square, number> {
  void history;
  void options;
  throw new Error('TODO(R2): squareWeights');
}

export interface SampleSquareOptions extends SamplerOptions {
  history: readonly AttemptLog[];
  rng: Rng;
  /** Never return this square (the previous prompt). */
  exclude?: Square;
}

/** Weighted pick using squareWeights, never returning `exclude`. */
export function sampleSquare(options: SampleSquareOptions): Square {
  // TEMPORARY (Round 1): uniform, no immediate repeat. Replace with a weighted pick in R2.
  const pool = (options.candidates ?? ALL_SQUARES).filter((s) => s !== options.exclude);
  return pickOne(options.rng, pool);
}

// ---------------------------------------------------------------------------
// 2. Orientation ratio (Coordinate Lock, Name the Square)
// ---------------------------------------------------------------------------

export const ORIENTATION = {
  autoBlackRatio: 0.7,
  balancedBlackRatio: 0.5,
  /** Last N attempts per side. */
  window: 50,
  /** Below this many attempts on either side, keep the previous unlocked state. */
  minPerSide: 20,
  /** Unlock when black accuracy >= this AND (blackMedian - whiteMedian) <= maxGapMs. */
  unlock: { blackAccuracy: 0.95, maxGapMs: 200 },
  /** Once unlocked, relock only when black accuracy < this OR gap > maxGapMs (hysteresis). */
  relock: { blackAccuracy: 0.9, maxGapMs: 350 },
} as const;

export interface SideMetric {
  n: number;
  accuracy: number | null;
  medianMs: number | null;
}

export interface OrientationStatus {
  /** Probability that the next prompt is from Black's side. */
  blackRatio: number;
  /** Parity gate state after this evaluation (persist it as settings.coordinateParityUnlocked). */
  parityMet: boolean;
  black: SideMetric;
  white: SideMetric;
  /** black.medianMs - white.medianMs, or null if either is null. */
  gapMs: number | null;
}

/**
 * `history`: the drill's attempts (oldest first); voice attempts are ignored.
 * `setting`: settings.forceBlackRatio. A number is used as-is (clamped to [0, 1]) and
 * parityMet is still computed. 'auto' gives 0.5 when parityMet, else 0.7.
 * `wasUnlocked`: settings.coordinateParityUnlocked.
 */
export function orientationStatus(
  history: readonly AttemptLog[],
  setting: number | 'auto',
  wasUnlocked: boolean,
): OrientationStatus {
  void history;
  void setting;
  void wasUnlocked;
  throw new Error('TODO(R2): orientationStatus');
}

export function pickOrientation(blackRatio: number, rng: Rng): Orientation {
  return rng() < blackRatio ? 'black' : 'white';
}

// ---------------------------------------------------------------------------
// 3. Geometry Link pairs (positives and hard distractors)
// ---------------------------------------------------------------------------

export type GeometryTrap =
  | 'linked'
  // bishop negatives
  | 'bishop_near_diagonal' // same colour, df >= 1, dr >= 1, |df - dr| === 2   (the hard ones)
  | 'bishop_off_by_one' // df >= 1, dr >= 1, |df - dr| === 1 (always opposite colour)
  | 'bishop_same_color' // same colour, not linked, not near_diagonal
  | 'bishop_opposite_color' // opposite colour, not off_by_one
  // knight negatives
  | 'knight_near' // not linked, a !== b, (df <= 2 && dr <= 2) or straight 3 ((3,0)/(0,3))
  | 'knight_random'; // not linked, a !== b, not knight_near

export const BISHOP_TRAP_WEIGHTS = {
  bishop_near_diagonal: 0.5,
  bishop_off_by_one: 0.2,
  bishop_same_color: 0.2,
  bishop_opposite_color: 0.1,
} as const;

export const KNIGHT_TRAP_WEIGHTS = {
  knight_near: 0.6,
  knight_random: 0.4,
} as const;

export interface GeometryPair {
  piece: PieceKind;
  a: Square;
  b: Square;
  linked: boolean;
  trap: GeometryTrap;
}

/**
 * wantLinked = true: a uniformly random ORDERED linked pair for the piece (trap 'linked').
 * wantLinked = false: pick a trap category by the weights above, then a uniformly random
 * ordered pair from that category. Never a === b. Tip: enumerate the 4032 ordered pairs
 * once into per-category lists.
 * The caller decides wantLinked (50/50) and, in Mixed mode, the piece (50/50).
 */
export function geometryPair(piece: PieceKind, wantLinked: boolean, rng: Rng): GeometryPair {
  void piece;
  void wantLinked;
  void rng;
  throw new Error('TODO(R2): geometryPair');
}

// ---------------------------------------------------------------------------
// 4. Graduation gates
// ---------------------------------------------------------------------------

export interface GateSpec {
  /** Last N attempts (per orientation when perOrientation). */
  window: number;
  minAccuracy: number;
  /** Median valid latency must be strictly below this. */
  maxMedianMs: number;
  perOrientation: boolean;
}

export const GATES: Record<DrillType, GateSpec> = {
  color_parity: { window: 40, minAccuracy: 0.95, maxMedianMs: 1200, perOrientation: false },
  coordinate_lock: { window: 40, minAccuracy: 0.98, maxMedianMs: 1500, perOrientation: true },
  geometry_link: { window: 40, minAccuracy: 0.95, maxMedianMs: 2000, perOrientation: false },
  name_square: { window: 40, minAccuracy: 0.95, maxMedianMs: 2500, perOrientation: true },
};

/** Gates compare like with like: voice (M3) is excluded by default. */
export const GATE_INPUT_METHODS: readonly InputMethod[] = ['keyboard', 'pointer', 'touch'];

export interface GateMetric {
  n: number;
  accuracy: number | null;
  medianMs: number | null;
  /** n >= window AND accuracy >= minAccuracy AND medianMs !== null AND medianMs < maxMedianMs. */
  met: boolean;
}

export interface GateResult {
  drill: DrillType;
  spec: GateSpec;
  /** perOrientation ? white.met && black.met : overall.met */
  met: boolean;
  /** Last `window` attempts regardless of orientation. */
  overall: GateMetric;
  /** Present only when spec.perOrientation. Each is the last `window` attempts of that side. */
  white?: GateMetric;
  black?: GateMetric;
}

/**
 * `history` may contain other drills and input methods; filter to `drill` and
 * `inputMethods` first.
 */
export function evaluateGate(
  drill: DrillType,
  history: readonly AttemptLog[],
  inputMethods: readonly InputMethod[] = GATE_INPUT_METHODS,
): GateResult {
  void drill;
  void history;
  void inputMethods;
  throw new Error('TODO(R2): evaluateGate');
}
