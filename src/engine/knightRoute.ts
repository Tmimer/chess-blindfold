// Knight Route (M4): how many knight moves from one square to another? Pure.
// A knight changes square colour on every move, so the answer's parity is the colour
// check: same colour -> even, different colours -> odd. The feedback uses that link.

import type { Square } from '../db/schema';
import { ALL_SQUARES, chebyshev, coordsToSquare, getSquareColor, inBounds, squareToCoords } from './geometry';
import { pickOne, type Rng } from './rng';

const JUMPS: readonly [number, number][] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

/** Knight moves from `sq`, in a fixed order (clockwise from "one right, two up"). */
export function knightNeighbors(sq: Square): Square[] {
  const { file, rank } = squareToCoords(sq);
  const out: Square[] = [];
  for (const [df, dr] of JUMPS) {
    if (inBounds(file + df, rank + dr)) out.push(coordsToSquare(file + df, rank + dr));
  }
  return out;
}

/** BFS distances from `target` to every square. */
function distancesTo(target: Square): Map<Square, number> {
  const dist = new Map<Square, number>([[target, 0]]);
  const queue: Square[] = [target];
  for (let i = 0; i < queue.length; i++) {
    const sq = queue[i]!;
    for (const n of knightNeighbors(sq)) {
      if (!dist.has(n)) {
        dist.set(n, dist.get(sq)! + 1);
        queue.push(n);
      }
    }
  }
  return dist;
}

const TABLE = new Map<Square, Map<Square, number>>(ALL_SQUARES.map((s) => [s, distancesTo(s)]));

/** Fewest knight moves from a to b (0 when a === b; never more than 6 on an 8x8 board). */
export function knightDistance(a: Square, b: Square): number {
  return TABLE.get(b)!.get(a)!;
}

/**
 * One shortest route, both ends included (a1 -> b2: [a1, c2, ..., b2]). Deterministic:
 * at each step it takes the first neighbour, in knightNeighbors order, that is one move closer.
 */
export function knightRoute(a: Square, b: Square): Square[] {
  const dist = TABLE.get(b)!;
  const route: Square[] = [a];
  let cur = a;
  while (cur !== b) {
    const d = dist.get(cur)!;
    cur = knightNeighbors(cur).find((n) => dist.get(n) === d - 1)!;
    route.push(cur);
  }
  return route;
}

export type KnightTrap = 'corner_diagonal' | 'adjacent' | 'none';

const CORNERS = new Set<Square>(['a1', 'h1', 'a8', 'h8']);

/**
 * - corner_diagonal: a corner and its diagonal neighbour (a1-b2): 4 moves, the famous trap.
 * - adjacent: any other pair of touching squares (2 or 3 moves, but they "feel" like 1).
 * - none: everything else.
 */
export function classifyKnightPair(a: Square, b: Square): KnightTrap {
  if (chebyshev(a, b) !== 1) return 'none';
  const pa = squareToCoords(a);
  const pb = squareToCoords(b);
  const diagonal = pa.file !== pb.file && pa.rank !== pb.rank;
  if (diagonal && (CORNERS.has(a) || CORNERS.has(b))) return 'corner_diagonal';
  return 'adjacent';
}

export const KNIGHT_MAX_DISTANCE = 6;

/** Ordered pairs (a !== b) by knight distance 1..6. */
const BY_DISTANCE: Map<number, [Square, Square][]> = (() => {
  const m = new Map<number, [Square, Square][]>();
  for (const a of ALL_SQUARES) {
    for (const b of ALL_SQUARES) {
      if (a === b) continue;
      const d = knightDistance(a, b);
      if (!m.has(d)) m.set(d, []);
      m.get(d)!.push([a, b]);
    }
  }
  return m;
})();

/** How many ordered pairs have this distance (for tests and the sampler). */
export function pairsAtDistance(d: number): number {
  return BY_DISTANCE.get(d)?.length ?? 0;
}

const TRAP_PAIRS: Record<Exclude<KnightTrap, 'none'>, [Square, Square][]> = (() => {
  const out: Record<Exclude<KnightTrap, 'none'>, [Square, Square][]> = { corner_diagonal: [], adjacent: [] };
  for (const pairs of BY_DISTANCE.values()) {
    for (const [a, b] of pairs) {
      const t = classifyKnightPair(a, b);
      if (t !== 'none') out[t].push([a, b]);
    }
  }
  return out;
})();

/** A random ordered pair at knight distance `d` (1..6). */
export function pairAtDistance(rng: Rng, d: number): [Square, Square] {
  const pairs = BY_DISTANCE.get(d);
  if (!pairs) throw new Error(`No knight pairs at distance ${d}`);
  return pickOne(rng, pairs);
}

/** A random ordered pair of the given trap kind. */
export function trapPair(rng: Rng, trap: Exclude<KnightTrap, 'none'>): [Square, Square] {
  return pickOne(rng, TRAP_PAIRS[trap]);
}

/** "same colour, so the answer is even" / "different colours, so the answer is odd". */
export function knightParityHint(a: Square, b: Square): string {
  return getSquareColor(a) === getSquareColor(b)
    ? 'same colour, so the answer is even'
    : 'different colours, so the answer is odd';
}

/** "<a> to <b> is <d> moves: <route> (<parity hint>)." */
export function knightRouteExplanation(a: Square, b: Square): string {
  const d = knightDistance(a, b);
  return `${a} to ${b} is ${d} move${d === 1 ? '' : 's'}: ${knightRoute(a, b).join('–')} (${knightParityHint(a, b)}).`;
}
