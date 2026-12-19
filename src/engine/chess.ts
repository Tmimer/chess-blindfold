// Thin, pure helpers over chess.js. FEN in, FEN/moves out; no shared mutable state.

import { Chess } from 'chess.js';
import type { Orientation, Square } from '../db/schema';

/** 'wP' ... 'bK'. */
export type PieceCode = `${'w' | 'b'}${'P' | 'N' | 'B' | 'R' | 'Q' | 'K'}`;

export const PIECE_CODES: readonly PieceCode[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

export const PIECE_NAMES: Record<PieceCode, string> = {
  wK: 'White king',
  wQ: 'White queen',
  wR: 'White rook',
  wB: 'White bishop',
  wN: 'White knight',
  wP: 'White pawn',
  bK: 'Black king',
  bQ: 'Black queen',
  bR: 'Black rook',
  bB: 'Black bishop',
  bN: 'Black knight',
  bP: 'Black pawn',
};

export interface PlayedMove {
  uci: string;
  san: string;
  fenAfter: string;
}

const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

export function sideToMove(fen: string): Orientation {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** Full-move number from the FEN. */
export function moveNumber(fen: string): number {
  return Number(fen.split(' ')[5] ?? '1') || 1;
}

export function pieceAt(fen: string, square: Square): PieceCode | null {
  const p = new Chess(fen).get(square);
  return p ? (`${p.color}${p.type.toUpperCase()}` as PieceCode) : null;
}

/** Play a UCI move. Throws on an illegal move. */
export function playUci(fen: string, uci: string): PlayedMove {
  const m = UCI_RE.exec(uci);
  if (!m) throw new Error(`Bad UCI move: ${uci}`);
  const chess = new Chess(fen);
  const move = chess.move({ from: m[1]!, to: m[2]!, promotion: m[3] });
  return { uci, san: move.san, fenAfter: chess.fen() };
}

/** Play a sequence of UCI moves from a FEN. */
export function playLine(fen: string, ucis: readonly string[]): PlayedMove[] {
  const out: PlayedMove[] = [];
  let cur = fen;
  for (const u of ucis) {
    const p = playUci(cur, u);
    out.push(p);
    cur = p.fenAfter;
  }
  return out;
}

const PROMOTIONS = 'qrbn';
/** "e7e8q", "e7-e8=Q", "e7xd8(Q)": from, to, promotion letter. */
const LONG_RE = /^([a-h][1-8])[-x:]?([a-h][1-8])(?:[=/(]?([a-z])\)?)?$/;
/** "e4", "exd5", "ed5", "e8=Q": from-file, from-rank, to, promotion letter. */
const PAWN_RE = /^([a-h])?([1-8])?[-x:]?([a-h][1-8])(?:[=/(]?([a-z])\)?)?$/;
/** "Nf3", "Nbd2", "R1xe2", "Qh4xe1": piece, from-file, from-rank, to. */
const PIECE_RE = /^([kqrbn])([a-h])?([1-8])?[-x:]?([a-h][1-8])$/;

/**
 * Parse what a person typed: UCI ("g1f3", "e7e8q"), SAN ("Nf3", "exd5", "O-O", "e8=Q+"),
 * forgiving about letter case, "0-0", "x", "+", "#", "!", "?", "e.p." and spaces.
 *
 * Matched against the legal moves directly, and only a single match counts: null when the
 * entry is illegal, ambiguous ("Nd2" with two knights) or names an impossible promotion.
 * (chess.js's lenient mode returns the first match, so "exd8" became exd8=N.) A promotion
 * with no piece named is a queen. "bc4" is the b-pawn's capture if legal, else the bishop;
 * "Bc4" is always the bishop.
 */
export function parseMoveInput(fen: string, raw: string): PlayedMove | null {
  const s = raw
    .replace(/\s+/g, '')
    .replace(/([1-8])e\.?p\.?(?=[+#!?]*$)/i, '$1')
    .replace(/[+#!?]+$/, '');
  if (s === '') return null;
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  type Legal = (typeof legal)[number];
  const pick = (test: (m: Legal) => boolean, promo?: string): Legal[] => {
    if (promo !== undefined && !PROMOTIONS.includes(promo)) return [];
    return legal.filter((m) => (m.promotion ? m.promotion === (promo ?? 'q') : promo === undefined) && test(m));
  };

  let hits: Legal[] = [];
  const low = s.toLowerCase();
  const castle = /^[o0]-?[o0](-?[o0])?$/.exec(low);
  const long = LONG_RE.exec(low);
  if (castle) {
    hits = pick((m) => (castle[1] ? m.isQueensideCastle() : m.isKingsideCastle()));
  } else if (long) {
    hits = pick((m) => m.from === long[1] && m.to === long[2], long[3]);
  } else {
    const pawn = PAWN_RE.exec(low.replace(/^p(?=[a-h])/, ''));
    const piece = PIECE_RE.exec(low);
    const asPawn = () =>
      pawn
        ? pick(
            (m) => m.piece === 'p' && m.to === pawn[3] && (!pawn[1] || m.from[0] === pawn[1]) && (!pawn[2] || m.from[1] === pawn[2]),
            pawn[4],
          )
        : [];
    const asPiece = () =>
      piece
        ? pick(
            (m) =>
              m.piece === piece[1] && m.to === piece[4] && (!piece[2] || m.from[0] === piece[2]) && (!piece[3] || m.from[1] === piece[3]),
          )
        : [];
    // Only a "b" can be both: the b-file or a bishop.
    hits = piece && s[0] === 'B' ? asPiece() : asPawn();
    if (hits.length === 0 && piece && s[0] !== 'B') hits = asPiece();
  }
  if (hits.length !== 1) return null;
  const m = hits[0]!;
  return { uci: `${m.from}${m.to}${m.promotion ?? ''}`, san: m.san, fenAfter: m.after };
}
export function isCheckmateAfter(fen: string): boolean {
  return new Chess(fen).isCheckmate();
}

/** Map each square with legal moves to its legal destination squares (for chessground `movable.dests`). */
export function legalDests(fen: string): Map<Square, Square[]> {
  const dests = new Map<Square, Square[]>();
  const moves = new Chess(fen).moves({ verbose: true });
  for (const m of moves) {
    const from = m.from as Square;
    const to = m.to as Square;
    const list = dests.get(from);
    if (list) {
      if (!list.includes(to)) list.push(to);
    } else {
      dests.set(from, [to]);
    }
  }
  return dests;
}

/** True when from -> to is a legal pawn move to the last rank, so the board must ask for a piece. */
export function isPromotionMove(fen: string, from: Square, to: Square): boolean {
  return new Chess(fen).moves({ verbose: true }).some((m) => m.from === from && m.to === to && m.promotion !== undefined);
}

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

/** Convert a board drag/click (from -> to) to UCI. A promotion becomes `promotion`, a queen by default. */
export function boardMoveToUci(fen: string, from: Square, to: Square, promotion: PromotionPiece = 'q'): string {
  const piece = pieceAt(fen, from);
  const isPromo = (piece === 'wP' && to[1] === '8') || (piece === 'bP' && to[1] === '1');
  return isPromo ? `${from}${to}${promotion}` : `${from}${to}`;
}