// Pure board geometry. No DOM, no storage. Fully covered by geometry.test.ts.
// Coordinates are 0-based: a1 = { file: 0, rank: 0 }, h8 = { file: 7, rank: 7 }.

import type {
  FileChar,
  InversionErrorType,
  Orientation,
  PieceKind,
  RankChar,
  Square,
  SquareColor,
} from '../db/schema';

export const FILES: readonly FileChar[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS: readonly RankChar[] = ['1', '2', '3', '4', '5', '6', '7', '8'];

export interface Coords {
  file: number;
  rank: number;
}

/** All 64 squares, a1, b1, ... h1, a2, ... h8. */
export const ALL_SQUARES: readonly Square[] = RANKS.flatMap((r) => FILES.map((f) => `${f}${r}` as Square));

export function isSquare(value: string): value is Square {
  return /^[a-h][1-8]$/.test(value);
}

export function squareToCoords(sq: Square): Coords {
  if (!isSquare(sq)) throw new Error(`Not a square: ${String(sq)}`);
  return { file: sq.charCodeAt(0) - 97, rank: sq.charCodeAt(1) - 49 };
}

export function inBounds(file: number, rank: number): boolean {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 && Number.isInteger(file) && Number.isInteger(rank);
}

export function coordsToSquare(file: number, rank: number): Square {
  if (!inBounds(file, rank)) throw new Error(`Off board: file ${file}, rank ${rank}`);
  return `${FILES[file]}${RANKS[rank]}` as Square;
}

/** a1 is dark. */
export function getSquareColor(sq: Square): SquareColor {
  const { file, rank } = squareToCoords(sq);
  return (file + rank) % 2 === 0 ? 'dark' : 'light';
}

/** King-move distance. */
export function chebyshev(a: Square, b: Square): number {
  const p = squareToCoords(a);
  const q = squareToCoords(b);
  return Math.max(Math.abs(p.file - q.file), Math.abs(p.rank - q.rank));
}

export interface ErrorClassification {
  type: InversionErrorType;
  /** A flip/mirror that is also distance 1 (only possible on the d/e files or ranks 4/5). */
  ambiguous: boolean;
}

/**
 * Classify a wrong square against the target.
 * Precedence: none > full_180_flip > rank_flip > file_mirror > adjacent_slip > other.
 * The first three are perspective errors; on the central files/ranks they coincide with
 * an adjacent slip, so we flag `ambiguous` and let stats report those separately.
 */
export function classifyCoordinateError(target: Square, clicked: Square): ErrorClassification {
  const t = squareToCoords(target);
  const c = squareToCoords(clicked);
  if (t.file === c.file && t.rank === c.rank) return { type: 'none', ambiguous: false };

  const adjacent = Math.max(Math.abs(c.file - t.file), Math.abs(c.rank - t.rank)) === 1;
  let type: InversionErrorType;
  if (c.file === 7 - t.file && c.rank === 7 - t.rank) type = 'full_180_flip';
  else if (c.file === t.file && c.rank === 7 - t.rank) type = 'rank_flip';
  else if (c.rank === t.rank && c.file === 7 - t.file) type = 'file_mirror';
  else if (adjacent) return { type: 'adjacent_slip', ambiguous: false };
  else return { type: 'other', ambiguous: false };
  return { type, ambiguous: adjacent };
}

function deltas(a: Square, b: Square): { df: number; dr: number } {
  const p = squareToCoords(a);
  const q = squareToCoords(b);
  return { df: Math.abs(p.file - q.file), dr: Math.abs(p.rank - q.rank) };
}

/** Same diagonal on an empty board (and not the same square). */
export function isBishopLinked(a: Square, b: Square): boolean {
  const { df, dr } = deltas(a, b);
  return df !== 0 && df === dr;
}

export function isKnightLinked(a: Square, b: Square): boolean {
  const { df, dr } = deltas(a, b);
  return (df === 1 && dr === 2) || (df === 2 && dr === 1);
}

export function isLinked(piece: PieceKind, a: Square, b: Square): boolean {
  return piece === 'bishop' ? isBishopLinked(a, b) : isKnightLinked(a, b);
}

const BISHOP_DIRS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
const KNIGHT_JUMPS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;

/** Squares the piece reaches from `from` on an empty board. Excludes `from`. */
export function raysFrom(from: Square, piece: PieceKind): Square[] {
  const { file, rank } = squareToCoords(from);
  const out: Square[] = [];
  if (piece === 'knight') {
    for (const [df, dr] of KNIGHT_JUMPS) {
      if (inBounds(file + df, rank + dr)) out.push(coordsToSquare(file + df, rank + dr));
    }
    return out;
  }
  for (const [df, dr] of BISHOP_DIRS) {
    let f = file + df;
    let r = rank + dr;
    while (inBounds(f, r)) {
      out.push(coordsToSquare(f, r));
      f += df;
      r += dr;
    }
  }
  return out;
}

/** Squares strictly between a and b on a shared diagonal ([] if not bishop-linked). */
export function squaresBetween(a: Square, b: Square): Square[] {
  if (!isBishopLinked(a, b)) return [];
  const p = squareToCoords(a);
  const q = squareToCoords(b);
  const sf = Math.sign(q.file - p.file);
  const sr = Math.sign(q.rank - p.rank);
  const out: Square[] = [];
  for (let f = p.file + sf, r = p.rank + sr; f !== q.file; f += sf, r += sr) out.push(coordsToSquare(f, r));
  return out;
}

export interface ScreenPos {
  /** 0 = left column as displayed. */
  col: number;
  /** 0 = top row as displayed. */
  row: number;
}

/** Where a square is drawn. White: a1 bottom-left. Black: h8 bottom-left (a1 top-right). */
export function squareToScreen(sq: Square, orientation: Orientation): ScreenPos {
  const { file, rank } = squareToCoords(sq);
  return orientation === 'white' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

export function screenToSquare(pos: ScreenPos, orientation: Orientation): Square {
  return orientation === 'white'
    ? coordsToSquare(pos.col, 7 - pos.row)
    : coordsToSquare(7 - pos.col, pos.row);
}

/** Map client coordinates within a potentially letterboxed square SVG rect to 0-based screen pos. */
export function pointToScreenPos(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
): ScreenPos | null {
  const size = Math.min(rect.width, rect.height);
  if (size <= 0) return null;
  const left0 = rect.left + (rect.width - size) / 2;
  const top0 = rect.top + (rect.height - size) / 2;
  const col = Math.floor(((x - left0) / size) * 8);
  const row = Math.floor(((y - top0) / size) * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return { col, row };
}

/**
 * One-line anchor for a colour miss, e.g. "f-file: odd ranks are light, so f6 is dark".
 * a, c, e, g files: odd ranks dark. b, d, f, h files: odd ranks light.
 */
export function parityHint(sq: Square): string {
  const { file, rank } = squareToCoords(sq);
  const fileChar = FILES[file] as FileChar;
  const oddRanksColor: SquareColor = file % 2 === 0 ? 'dark' : 'light';
  const parity = (rank + 1) % 2 === 1 ? 'odd' : 'even';
  return `${fileChar}-file: odd ranks are ${oddRanksColor}, so ${sq} (${parity}) is ${getSquareColor(sq)}`;
}

export const ERROR_LABELS: Record<InversionErrorType, string> = {
  none: 'Correct',
  rank_flip: 'Rank flip',
  file_mirror: 'File mirror',
  full_180_flip: '180° flip',
  adjacent_slip: 'Adjacent slip',
  other: 'Miss',
};
