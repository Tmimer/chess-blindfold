// Slider Route (M5): a rook, bishop or queen, a few of your own pawns in the way, and a target
// square -> the fewest moves, or "never". Pure. Trains long-range pieces after the position
// has changed (the SPEC's "state-diff corruption"): the direct line is often blocked.
//
// Rules: pawns never move and can't be passed or captured (they are your own). The answer is
// 1..4 moves, or NEVER (0) for a bishop sent to the other colour.

import type { Square } from '../db/schema';
import { ALL_SQUARES, coordsToSquare, getSquareColor, inBounds, squareToCoords } from './geometry';
import { pickOne, pickWeighted, randomInt, type Rng } from './rng';

export type SliderPiece = 'rook' | 'bishop' | 'queen';
export const SLIDER_PIECES: readonly SliderPiece[] = ['rook', 'bishop', 'queen'];
/** The answer for "it can never get there". */
export const SLIDER_NEVER = 0;
export const SLIDER_MAX_DISTANCE = 4;

export const SLIDER_GLYPH: Record<SliderPiece, string> = { rook: '♜', bishop: '♝', queen: '♛' };
export const PAWN_GLYPH = '♟︎';
export const SLIDER_LETTER: Record<SliderPiece, string> = { rook: 'R', bishop: 'B', queen: 'Q' };

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

function dirsFor(piece: SliderPiece): readonly (readonly [number, number])[] {
  return piece === 'rook' ? ORTHO : piece === 'bishop' ? DIAG : [...ORTHO, ...DIAG];
}

/** Squares the piece reaches in one move from `from`, in a fixed order (direction, then distance). */
export function sliderMoves(piece: SliderPiece, from: Square, blockers: ReadonlySet<Square>): Square[] {
  const { file, rank } = squareToCoords(from);
  const out: Square[] = [];
  for (const [df, dr] of dirsFor(piece)) {
    for (let f = file + df, r = rank + dr; inBounds(f, r); f += df, r += dr) {
      const sq = coordsToSquare(f, r);
      if (blockers.has(sq)) break;
      out.push(sq);
    }
  }
  return out;
}

/** BFS parents from `from`; the map holds every reachable square. */
function search(piece: SliderPiece, from: Square, blockers: ReadonlySet<Square>): Map<Square, Square | null> {
  const parent = new Map<Square, Square | null>([[from, null]]);
  const queue: Square[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const sq = queue[i]!;
    for (const n of sliderMoves(piece, sq, blockers)) {
      if (!parent.has(n)) {
        parent.set(n, sq);
        queue.push(n);
      }
    }
  }
  return parent;
}

/**
 * One shortest route, both ends included ([a1, h1, h8]), or null when `to` can't be reached.
 * Deterministic (BFS in sliderMoves order).
 */
export function sliderRoute(piece: SliderPiece, from: Square, to: Square, blockers: readonly Square[]): Square[] | null {
  const parent = search(piece, from, new Set(blockers));
  if (!parent.has(to)) return null;
  const route: Square[] = [];
  for (let sq: Square | null = to; sq !== null; sq = parent.get(sq) ?? null) route.unshift(sq);
  return route;
}

/** Fewest moves from `from` to `to` (from !== to), or SLIDER_NEVER when unreachable. */
export function sliderDistance(piece: SliderPiece, from: Square, to: Square, blockers: readonly Square[]): number {
  const route = sliderRoute(piece, from, to, blockers);
  return route ? route.length - 1 : SLIDER_NEVER;
}

/**
 * When `to` lies on one of the piece's lines from `from` but a pawn stands between them, the
 * nearest such pawn (the trap: it "looks like" one move). Otherwise null.
 */
export function blockingPawn(piece: SliderPiece, from: Square, to: Square, blockers: readonly Square[]): Square | null {
  const a = squareToCoords(from);
  const b = squareToCoords(to);
  const df = b.file - a.file;
  const dr = b.rank - a.rank;
  const straight = df === 0 || dr === 0;
  const diagonal = Math.abs(df) === Math.abs(dr);
  if ((df === 0 && dr === 0) || !(straight || diagonal)) return null;
  if ((piece === 'rook' && !straight) || (piece === 'bishop' && !diagonal)) return null;
  const sf = Math.sign(df);
  const sr = Math.sign(dr);
  const set = new Set(blockers);
  for (let f = a.file + sf, r = a.rank + sr; f !== b.file || r !== b.rank; f += sf, r += sr) {
    const sq = coordsToSquare(f, r);
    if (set.has(sq)) return sq;
  }
  return null;
}

export type SliderKind = 'open' | 'blocked_line' | 'never';

export interface SliderPuzzle {
  piece: SliderPiece;
  from: Square;
  to: Square;
  /** Sorted by file, then rank, for display. */
  blockers: Square[];
  /** 1..4, or SLIDER_NEVER. */
  distance: number;
  kind: SliderKind;
}

/** a1, a5, b2, ...: by file, then rank (plain string order does exactly that). */
const sortSquares = (s: readonly Square[]) => [...s].sort();

export function classifySlider(piece: SliderPiece, from: Square, to: Square, blockers: readonly Square[]): SliderKind {
  if (sliderDistance(piece, from, to, blockers) === SLIDER_NEVER) return 'never';
  return blockingPawn(piece, from, to, blockers) ? 'blocked_line' : 'open';
}

function build(piece: SliderPiece, from: Square, to: Square, blockers: Square[]): SliderPuzzle {
  return {
    piece,
    from,
    to,
    blockers: sortSquares(blockers),
    distance: sliderDistance(piece, from, to, blockers),
    kind: classifySlider(piece, from, to, blockers),
  };
}

function randomBlockers(rng: Rng, count: number, avoid: ReadonlySet<Square>, into: Square[] = []): Square[] {
  const out = [...into];
  while (out.length < count) {
    const sq = pickOne(rng, ALL_SQUARES);
    if (!avoid.has(sq) && !out.includes(sq)) out.push(sq);
  }
  return out;
}

/** Squares on the piece's lines from `from` at least 2 steps away (so a pawn fits between). */
function lineTargets(piece: SliderPiece, from: Square): Square[] {
  return sliderMoves(piece, from, new Set()).filter((sq) => {
    const a = squareToCoords(from);
    const b = squareToCoords(sq);
    return Math.max(Math.abs(a.file - b.file), Math.abs(a.rank - b.rank)) >= 2;
  });
}

function between(from: Square, to: Square): Square[] {
  const a = squareToCoords(from);
  const b = squareToCoords(to);
  const sf = Math.sign(b.file - a.file);
  const sr = Math.sign(b.rank - a.rank);
  const out: Square[] = [];
  for (let f = a.file + sf, r = a.rank + sr; f !== b.file || r !== b.rank; f += sf, r += sr) out.push(coordsToSquare(f, r));
  return out;
}

export interface SliderRequest {
  piece: SliderPiece;
  kind: SliderKind;
  /** For 'open' (1..4): the distance wanted. Ignored for the other kinds. */
  distance?: number;
}

/** Pawns per prompt: 2..4. */
export const SLIDER_BLOCKERS = { min: 2, max: 4 } as const;

/**
 * A puzzle of the requested kind, or null if 400 random tries found none (the caller re-picks).
 * - blocked_line: target on one of the piece's lines, a pawn between, 1..3 more pawns; any
 *   reachable distance (always >= 2).
 * - never: a bishop and a target of the other colour (only bishops are asked).
 * - open: the target is reached in exactly `distance` moves and no pawn sits on a direct line.
 */
export function generateSlider(rng: Rng, req: SliderRequest): SliderPuzzle | null {
  const count = () => SLIDER_BLOCKERS.min + randomInt(rng, SLIDER_BLOCKERS.max - SLIDER_BLOCKERS.min + 1);
  for (let i = 0; i < 400; i++) {
    const from = pickOne(rng, ALL_SQUARES);
    if (req.kind === 'blocked_line') {
      const targets = lineTargets(req.piece, from);
      if (targets.length === 0) continue;
      const to = pickOne(rng, targets);
      const pawn = pickOne(rng, between(from, to));
      const blockers = randomBlockers(rng, count(), new Set([from, to]), [pawn]);
      const p = build(req.piece, from, to, blockers);
      if (p.distance !== SLIDER_NEVER && p.distance <= SLIDER_MAX_DISTANCE) return p;
      continue;
    }
    if (req.kind === 'never') {
      if (req.piece !== 'bishop') return null;
      const to = pickOne(rng, ALL_SQUARES.filter((s) => getSquareColor(s) !== getSquareColor(from)));
      return build('bishop', from, to, randomBlockers(rng, count(), new Set([from, to])));
    }
    const to = pickOne(rng, ALL_SQUARES);
    if (to === from) continue;
    const blockers = randomBlockers(rng, count(), new Set([from, to]));
    const p = build(req.piece, from, to, blockers);
    if (p.kind === 'open' && p.distance === req.distance) return p;
  }
  return null;
}

/** Distances an open prompt may ask, per piece, with their base weights. */
export const OPEN_DISTANCE_WEIGHTS: Record<SliderPiece, Record<number, number>> = {
  rook: { 1: 1, 2: 2, 3: 0.6 },
  bishop: { 1: 1, 2: 2, 3: 0.8, 4: 0.2 },
  queen: { 1: 1, 2: 2, 3: 0.3 },
};

export function pickOpenDistance(rng: Rng, piece: SliderPiece): number {
  const w = OPEN_DISTANCE_WEIGHTS[piece];
  const ds = Object.keys(w).map(Number);
  return pickWeighted(rng, ds, ds.map((d) => w[d]!));
}

const NAME: Record<SliderPiece, string> = { rook: 'Rook', bishop: 'Bishop', queen: 'Queen' };

/** One line for the feedback after a miss. */
export function sliderExplanation(p: Pick<SliderPuzzle, 'piece' | 'from' | 'to' | 'blockers'>): string {
  const route = sliderRoute(p.piece, p.from, p.to, p.blockers);
  if (!route) {
    if (p.piece === 'bishop' && getSquareColor(p.from) !== getSquareColor(p.to)) {
      return `Never: a bishop keeps its colour, and ${p.from} is ${getSquareColor(p.from)} while ${p.to} is ${getSquareColor(p.to)}.`;
    }
    return `Never: the pawns wall ${p.to} off.`;
  }
  const d = route.length - 1;
  const pawn = blockingPawn(p.piece, p.from, p.to, p.blockers);
  const via = `${NAME[p.piece]} ${p.from} to ${p.to} is ${d} move${d === 1 ? '' : 's'}: ${route.join('–')}.`;
  return pawn ? `${via} The pawn on ${pawn} blocks the direct line.` : via;
}

/** "Rook, a1 to h8. Pawns on a5, d1 and f4." */
export function sliderSpeech(p: Pick<SliderPuzzle, 'piece' | 'from' | 'to' | 'blockers'>): string {
  const list = p.blockers.length > 1 ? `${p.blockers.slice(0, -1).join(', ')} and ${p.blockers[p.blockers.length - 1]}` : p.blockers[0] ?? '';
  return `${NAME[p.piece]}, ${p.from} to ${p.to}. Pawns on ${list}.`;
}
