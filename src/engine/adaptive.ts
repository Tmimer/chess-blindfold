// Adaptive engine: what to ask next, and when a drill is "graduated".
//
// STATUS (Round 2): implemented and verified against `adaptive.test.ts`.
//
// Conventions: `history` is always OLDEST FIRST. Medians use only attempts with
// latencyValid === true. Accuracy uses all attempts.

import type { AttemptLog, DrillType, InputMethod, Orientation, PieceKind, Square } from '../db/schema';
import { ALL_SQUARES, getSquareColor, isBishopLinked, isKnightLinked, squareToCoords } from './geometry';
import { median, ratio } from './math';
import { pickOne, pickWeighted, type Rng } from './rng';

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
  ray_cast: 6000,
  knight_route: 5000,
  slider_route: 6000,
  relative_square: 3000,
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
  const candidates = options.candidates ?? ALL_SQUARES;
  const win = history.slice(-SAMPLER.window);
  const lastIdx = win.length - 1;
  const seen = new Set<Square>();
  const missSums = new Map<Square, number>();
  const latencies = new Map<Square, number[]>();

  for (let i = 0; i < win.length; i++) {
    const a = win[i]!;
    seen.add(a.targetSquare);
    if (!a.isCorrect) {
      const age = lastIdx - i;
      const add = SAMPLER.missWeight * 0.5 ** (age / SAMPLER.missHalfLifeReps);
      missSums.set(a.targetSquare, (missSums.get(a.targetSquare) ?? 0) + add);
    }
    if (a.latencyValid) {
      let arr = latencies.get(a.targetSquare);
      if (!arr) {
        arr = [];
        latencies.set(a.targetSquare, arr);
      }
      arr.push(a.latencyMs);
    }
  }

  const out = new Map<Square, number>();
  for (const sq of candidates) {
    let w = SAMPLER.baseWeight + (missSums.get(sq) ?? 0);
    const lats = latencies.get(sq);
    if (lats && lats.length >= SAMPLER.minSamplesForLatency) {
      const med = median(lats);
      if (med !== null && med > options.targetMs) {
        w += SAMPLER.slowWeight;
      }
    }
    if (!seen.has(sq)) {
      w += SAMPLER.unseenBonus;
    }
    out.set(sq, w);
  }
  return out;
}

export interface SampleSquareOptions extends SamplerOptions {
  history: readonly AttemptLog[];
  rng: Rng;
  /** Never return this square (the previous prompt). */
  exclude?: Square;
}

/** Weighted pick using squareWeights, never returning `exclude`. */
export function sampleSquare(options: SampleSquareOptions): Square {
  const cands = options.candidates ?? ALL_SQUARES;
  const filtered = options.exclude !== undefined ? cands.filter((s) => s !== options.exclude) : cands;
  const pool = filtered.length > 0 ? filtered : cands;
  const w = squareWeights(options.history, { targetMs: options.targetMs, candidates: pool });
  return pickWeighted(
    options.rng,
    pool,
    pool.map((s) => w.get(s) ?? SAMPLER.baseWeight),
  );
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
function computeSideMetric(usable: readonly AttemptLog[], orientation: Orientation): SideMetric {
  const xs = usable.filter((a) => a.orientation === orientation).slice(-ORIENTATION.window);
  const n = xs.length;
  const correct = xs.filter((a) => a.isCorrect).length;
  const validLat = xs.filter((a) => a.latencyValid).map((a) => a.latencyMs);
  return {
    n,
    accuracy: ratio(correct, n),
    medianMs: median(validLat),
  };
}

export function orientationStatus(
  history: readonly AttemptLog[],
  setting: number | 'auto',
  wasUnlocked: boolean,
): OrientationStatus {
  const usable = history.filter((a) => a.inputMethod !== 'voice');
  const black = computeSideMetric(usable, 'black');
  const white = computeSideMetric(usable, 'white');
  const gapMs = black.medianMs !== null && white.medianMs !== null ? black.medianMs - white.medianMs : null;

  let parityMet = wasUnlocked;
  if (
    black.n >= ORIENTATION.minPerSide &&
    white.n >= ORIENTATION.minPerSide &&
    gapMs !== null &&
    black.accuracy !== null
  ) {
    if (wasUnlocked) {
      parityMet = !(black.accuracy < ORIENTATION.relock.blackAccuracy || gapMs > ORIENTATION.relock.maxGapMs);
    } else {
      parityMet = black.accuracy >= ORIENTATION.unlock.blackAccuracy && gapMs <= ORIENTATION.unlock.maxGapMs;
    }
  }

  const blackRatio =
    typeof setting === 'number'
      ? Math.min(1, Math.max(0, setting))
      : parityMet
        ? ORIENTATION.balancedBlackRatio
        : ORIENTATION.autoBlackRatio;

  return { blackRatio, parityMet, black, white, gapMs };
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

export function classifyGeometryPair(piece: PieceKind, a: Square, b: Square): GeometryTrap {
  const p = squareToCoords(a);
  const q = squareToCoords(b);
  const df = Math.abs(p.file - q.file);
  const dr = Math.abs(p.rank - q.rank);
  if (piece === 'bishop') {
    if (isBishopLinked(a, b)) return 'linked';
    const same = getSquareColor(a) === getSquareColor(b);
    if (same && df >= 1 && dr >= 1 && Math.abs(df - dr) === 2) return 'bishop_near_diagonal';
    if (df >= 1 && dr >= 1 && Math.abs(df - dr) === 1) return 'bishop_off_by_one';
    return same ? 'bishop_same_color' : 'bishop_opposite_color';
  }
  if (isKnightLinked(a, b)) return 'linked';
  if ((df <= 2 && dr <= 2) || (df === 3 && dr === 0) || (df === 0 && dr === 3)) return 'knight_near';
  return 'knight_random';
}

const pairBucketsCache = new Map<PieceKind, Map<GeometryTrap, [Square, Square][]>>();

function getPairBuckets(piece: PieceKind): Map<GeometryTrap, [Square, Square][]> {
  const cached = pairBucketsCache.get(piece);
  if (cached) return cached;
  const buckets = new Map<GeometryTrap, [Square, Square][]>();
  for (const a of ALL_SQUARES) {
    for (const b of ALL_SQUARES) {
      if (a === b) continue;
      const trap = classifyGeometryPair(piece, a, b);
      let list = buckets.get(trap);
      if (!list) {
        list = [];
        buckets.set(trap, list);
      }
      list.push([a, b]);
    }
  }
  pairBucketsCache.set(piece, buckets);
  return buckets;
}

/**
 * wantLinked = true: a uniformly random ORDERED linked pair for the piece (trap 'linked').
 * wantLinked = false: pick a trap category by the weights above, then a uniformly random
 * ordered pair from that category. Never a === b. Tip: enumerate the 4032 ordered pairs
 * once into per-category lists.
 * The caller decides wantLinked (50/50) and, in Mixed mode, the piece (50/50).
 */
export function geometryPair(piece: PieceKind, wantLinked: boolean, rng: Rng): GeometryPair {
  const buckets = getPairBuckets(piece);
  let trap: GeometryTrap;
  if (wantLinked) {
    trap = 'linked';
  } else {
    const weights: Record<string, number> = piece === 'bishop' ? BISHOP_TRAP_WEIGHTS : KNIGHT_TRAP_WEIGHTS;
    const keys = Object.keys(weights) as GeometryTrap[];
    trap = pickWeighted(
      rng,
      keys,
      keys.map((k) => weights[k] ?? 0),
    );
  }
  const bucket = buckets.get(trap);
  if (!bucket || bucket.length === 0) {
    throw new Error(`geometryPair: empty bucket for ${piece} / ${trap}`);
  }
  const [a, b] = pickOne(rng, bucket);
  return { piece, a, b, linked: wantLinked, trap };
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
  /** M3 Pillar 1. Questions need a full mental scan, so the time limit is generous. */
  ray_cast: { window: 40, minAccuracy: 0.9, maxMedianMs: 6000, perOrientation: false },
  /** M4. A design guess (3-4 move routes need a short mental search); revisit with real data. */
  knight_route: { window: 40, minAccuracy: 0.9, maxMedianMs: 5000, perOrientation: false },
  /** M5. A design guess, like Ray-Casting: 2-4 pawns to scan before counting moves. Revisit with real data. */
  slider_route: { window: 40, minAccuracy: 0.9, maxMedianMs: 6000, perOrientation: false },
  /** M5. A design guess: one mental subtraction (9 - n) on top of naming a square. Per side. */
  relative_square: { window: 40, minAccuracy: 0.95, maxMedianMs: 3000, perOrientation: true },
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
  const spec = GATES[drill];
  const xs = history.filter((a) => a.drill === drill && inputMethods.includes(a.inputMethod));

  const metric = (list: readonly AttemptLog[]): GateMetric => {
    const last = list.slice(-spec.window);
    const n = last.length;
    const accuracy = ratio(last.filter((a) => a.isCorrect).length, n);
    const medianMs = median(last.filter((a) => a.latencyValid).map((a) => a.latencyMs));
    const met =
      n >= spec.window &&
      accuracy !== null &&
      accuracy >= spec.minAccuracy &&
      medianMs !== null &&
      medianMs < spec.maxMedianMs;
    return { n, accuracy, medianMs, met };
  };

  const overall = metric(xs);
  if (spec.perOrientation) {
    const white = metric(xs.filter((a) => a.orientation === 'white'));
    const black = metric(xs.filter((a) => a.orientation === 'black'));
    return { drill, spec, met: white.met && black.met, overall, white, black };
  }
  return { drill, spec, met: overall.met, overall };
}
