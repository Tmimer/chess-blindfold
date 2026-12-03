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

function tryMove(fen: string, text: string): PlayedMove | null {
  const chess = new Chess(fen);
  try {
    const mv = chess.move(text, { strict: false });
    return { uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`, san: mv.san, fenAfter: chess.fen() };
  } catch {
    return null;
  }
}

/**
 * Parse what a person typed: UCI ("g1f3", "e7e8q"), SAN ("Nf3", "exd5", "O-O", "e8=Q+"),
 * forgiving about case of the piece letter, "0-0", "x", "+", "#", "!", "?" and spaces.
 * Returns null when it is not a legal move in this position.
 */
export function parseMoveInput(fen: string, raw: string): PlayedMove | null {
  let s = raw.trim().replace(/\s+/g, '').replace(/[!?]+$/g, '');
  if (s === '') return null;
  const lower = s.toLowerCase();
  if (UCI_RE.test(lower)) {
    try {
      return playUci(fen, lower);
    } catch {
      return null;
    }
  }
  s = s.replace(/0/g, 'O').replace(/^o-o(-o)?/i, (x) => x.toUpperCase());
  const candidates = [s];
  // "nf3" -> "Nf3"; "bc4" is ambiguous (pawn on b-file vs bishop), so try both.
  if (/^[nbrqk]/.test(s)) candidates.push(s[0]!.toUpperCase() + s.slice(1));
  // "e8q" / "e8Q" -> "e8=Q"
  candidates.push(...candidates.map((c) => c.replace(/([a-h][18])([qrbnQRBN])([+#]?)$/, (_, sq, p, ck) => `${sq}=${String(p).toUpperCase()}${ck}`)));
  for (const c of candidates) {
    const r = tryMove(fen, c);
    if (r) return r;
  }
  return null;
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

/** Convert a board drag/click (from -> to) to UCI, auto-promoting pawns to queen. */
export function boardMoveToUci(fen: string, from: Square, to: Square): string {
  const piece = pieceAt(fen, from);
  const isPromo = (piece === 'wP' && to[1] === '8') || (piece === 'bP' && to[1] === '1');
  return isPromo ? `${from}${to}q` : `${from}${to}`;
}
