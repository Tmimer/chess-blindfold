// Grade a from-memory reconstruction of a position, square by square, and pair up
// "displaced" pieces (right piece, wrong square) so decay patterns are visible.

import { Chess } from 'chess.js';
import type { Square } from '../db/schema';
import type { PieceCode } from './chess';
import { chebyshev } from './geometry';

export type Placement = Partial<Record<Square, PieceCode>>;

export function placementFromFen(fen: string): Placement {
  const out: Placement = {};
  const board = new Chess(fen, { skipValidation: true }).board(); // partial positions (quadrants) have no kings
  for (const row of board) {
    for (const cell of row) {
      if (cell) out[cell.square as Square] = `${cell.color}${cell.type.toUpperCase()}` as PieceCode;
    }
  }
  return out;
}

export interface ReconstructionGrade {
  /** Squares where the right piece was placed. */
  correct: Square[];
  /** Right piece type, wrong square: a missing actual piece paired with a phantom of the same code. */
  displaced: { piece: PieceCode; actual: Square; placed: Square; distance: number }[];
  /** A piece on the square, but the wrong one. */
  wrong: { square: Square; expected: PieceCode; got: PieceCode }[];
  /** An actual piece nobody placed (and not explained as displaced). */
  missing: { square: Square; piece: PieceCode }[];
  /** A placed piece on an empty square (and not explained as displaced). */
  phantom: { square: Square; piece: PieceCode }[];
  /**
   * correct / (actual pieces + phantom pieces), so 1 means exactly `perfect`. Extra pieces used to
   * cost nothing: 22 right plus 3 invented pawns scored 100%. (1 for an empty board left empty.)
   */
  accuracy: number;
  /** True when every square matches. */
  perfect: boolean;
}

/**
 * Pairing rule for "displaced": for each piece code, repeatedly pair the missing/phantom
 * pair with the smallest Chebyshev distance (ties: earlier actual square, then earlier
 * placed square, in a1..h8 order) until one side runs out.
 */
export function gradeReconstruction(actualFen: string, placed: Placement): ReconstructionGrade {
  const actual = placementFromFen(actualFen);
  const squares = new Set<Square>([...(Object.keys(actual) as Square[]), ...(Object.keys(placed) as Square[])]);
  const correct: Square[] = [];
  const wrong: ReconstructionGrade['wrong'] = [];
  let missing: ReconstructionGrade['missing'] = [];
  let phantom: ReconstructionGrade['phantom'] = [];
  for (const sq of [...squares].sort(squareOrder)) {
    const a = actual[sq];
    const p = placed[sq];
    if (a && p) {
      if (a === p) correct.push(sq);
      else wrong.push({ square: sq, expected: a, got: p });
    } else if (a) missing.push({ square: sq, piece: a });
    else if (p) phantom.push({ square: sq, piece: p });
  }

  const displaced: ReconstructionGrade['displaced'] = [];
  for (;;) {
    let best: { mi: number; pi: number; d: number } | null = null;
    missing.forEach((m, mi) =>
      phantom.forEach((p, pi) => {
        if (m.piece !== p.piece) return;
        const d = chebyshev(m.square, p.square);
        if (!best || d < best.d) best = { mi, pi, d };
      }),
    );
    if (!best) break;
    const { mi, pi, d } = best;
    const m = missing[mi]!;
    displaced.push({ piece: m.piece, actual: m.square, placed: phantom[pi]!.square, distance: d });
    missing = missing.filter((_, i) => i !== mi);
    phantom = phantom.filter((_, i) => i !== pi);
  }

  const total = Object.keys(actual).length + phantom.length;
  return {
    correct,
    displaced,
    wrong,
    missing,
    phantom,
    accuracy: total === 0 ? 1 : correct.length / total,
    perfect: wrong.length === 0 && missing.length === 0 && phantom.length === 0 && displaced.length === 0,
  };
}

function squareOrder(a: Square, b: Square): number {
  const ra = a.charCodeAt(1) - b.charCodeAt(1);
  return ra !== 0 ? ra : a.charCodeAt(0) - b.charCodeAt(0);
}

/** FEN for a placement (board part only matters; side to move etc. are placeholders). */
export function placementToFen(placed: Placement): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let empty = 0;
    for (const file of 'abcdefgh') {
      const p = placed[`${file}${rank}` as Square];
      if (!p) {
        empty++;
        continue;
      }
      if (empty) row += String(empty);
      empty = 0;
      row += p[0] === 'w' ? p[1] : p[1]!.toLowerCase();
    }
    if (empty) row += String(empty);
    rows.push(row);
  }
  return `${rows.join('/')} w - - 0 1`;
}
