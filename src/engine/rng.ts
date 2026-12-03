/** A random source in [0, 1). Drills take one so tests can be deterministic. */
export type Rng = () => number;

/** Small seedable PRNG (mulberry32). Use in tests; the app uses Math.random. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const defaultRng: Rng = Math.random;

export function randomInt(rng: Rng, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

export function pickOne<T>(rng: Rng, items: readonly T[]): T {
  if (items.length === 0) throw new Error('pickOne: empty list');
  return items[randomInt(rng, items.length)] as T;
}

/** Weighted pick. Weights must be >= 0 with a positive sum. */
export function pickWeighted<T>(rng: Rng, items: readonly T[], weights: readonly number[]): T {
  if (items.length === 0 || items.length !== weights.length) {
    throw new Error('pickWeighted: items and weights must be non-empty and the same length');
  }
  const total = weights.reduce((s, w) => s + w, 0);
  if (!(total > 0)) throw new Error('pickWeighted: weights must sum to > 0');
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] as number;
    if (r < 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}
