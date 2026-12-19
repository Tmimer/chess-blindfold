// White-box audit (2026-12-19): rules the blindfold user can't see on screen. Ghost-Ply state
// after captures, castling, en passant and promotion; typed-move parsing; the Pillar 3 score.

import { describe, expect, it } from 'vitest';
import type { Square } from '../db/schema';
import { createGhostSession, ghostReducer } from '../drills/ghostSession';
import { parseMoveInput, pieceAt, isPromotionMove } from './chess';
import { buildGhostTask, gradeGhostMove, type Puzzle } from './ghostPly';
import { gradeReconstruction, placementFromFen, type Placement } from './reconstruct';
import { gradeQuadrant, parsePgnGames } from './repertoire';
import { seededRng } from './rng';

const puzzle = (fen: string, moves: string): Puzzle => ({ id: 'x', fen, moves: moves.split(' '), rating: 1500, themes: [] });
const task = (fen: string, moves: string, plies = 1) => buildGhostTask(puzzle(fen, moves), plies, seededRng(1));
const on = (fen: string, squares: string) => squares.split(' ').map((s) => pieceAt(fen, s as Square) ?? '-').join(' ');

describe('Ghost-Ply tracks what the frozen board hides', () => {
  it('castling moves the rook too, and spends the rights', () => {
    const t = task('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', 'e1g1 e8c8 a1b1', 1);
    expect(on(t.futureFen, 'e1 f1 g1 h1')).toBe('- wR wK -');
    expect(t.futureFen.split(' ')[2]).toBe('kq');
    const t2 = buildGhostTask(puzzle('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', 'e1g1 e8c8 a1b1 c8b8'), 3, seededRng(1));
    expect(on(t2.futureFen, 'a8 c8 d8 e8')).toBe('- bK bR -');
    expect(t2.futureFen.split(' ')[2]).toBe('-');
  });

  it('castling is refused once the rook has moved and come back', () => {
    const t = task('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'h1g1 h8g8 g1h1 g8h8 a1b1 e8c8', 5);
    expect(gradeGhostMove(t, 'O-O').reason).toBe('unparsed'); // h-rook moved: kingside gone
    expect(gradeGhostMove(t, 'O-O-O')).toMatchObject({ correct: true, uci: 'e8c8' });
  });

  it('en passant removes the pawn that was passed, and only right away', () => {
    const t = task('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', 'e2e4 d4e3');
    expect(gradeGhostMove(t, 'dxe3')).toMatchObject({ correct: true, uci: 'd4e3' });
    expect(gradeGhostMove(t, 'dxe3 e.p.')).toMatchObject({ correct: true, uci: 'd4e3' });
    const after = task('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', 'e2e4 d4e3 e1f1 e8e7', 3);
    expect(on(after.futureFen, 'd4 e3 e4')).toBe('- bP -');
    const late = task('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', 'e2e4 e8e7 e1f1 e7e6', 3);
    expect(gradeGhostMove(late, 'dxe3').reason).toBe('unparsed');
  });

  it('promotion leaves the new piece, not a pawn; captures empty the right square', () => {
    const t = task('3r2k1/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7d8n g8f8');
    expect(on(t.futureFen, 'd8 e7')).toBe('wN -');
  });

  it('a pinned piece cannot move and a check must be answered', () => {
    // After ...Bb4 the d2-knight is pinned to e1.
    const pinned = task('4kb2/8/8/8/8/8/3N4/4K2R b - - 0 1', 'f8b4 h1h8');
    expect(gradeGhostMove(pinned, 'Nf3').reason).toBe('unparsed');
    expect(gradeGhostMove(pinned, 'Rh8+').correct).toBe(true);
    // After ...Re8+ only king moves and blocks are legal.
    const check = task('3rk3/8/8/8/8/8/P2N4/4K3 b - - 0 1', 'd8d7 a2a3');
    expect(gradeGhostMove(check, 'a3').correct).toBe(true);
    const inCheck = task('r3k3/8/8/8/8/8/P7/4K2N b - - 0 1', 'a8a5 a2a3');
    expect(gradeGhostMove(inCheck, 'Ng3').reason).toBe('wrong');
    const real = task('4k2r/8/8/8/8/8/P7/4K3 b - - 0 1', 'h8h1 e1e2');
    expect(gradeGhostMove(real, 'a3').reason).toBe('unparsed');
    expect(gradeGhostMove(real, 'Ke2').correct).toBe(true);
  });
});

describe('promotion by tapping squares', () => {
  const under = puzzle('8/4P3/8/8/8/8/k7/4K3 b - - 0 1', 'a2a3 e7e8n');
  const atMove = () => {
    let s = createGhostSession(buildGhostTask(under, 1, seededRng(3)));
    s = ghostReducer(s, { type: 'start_narration' });
    s = ghostReducer(s, { type: 'finish_narration' });
    return ghostReducer(s, { type: 'answer_check', answer: 'empty', latencyMs: 1 });
  };
  const tap = (s: ReturnType<typeof atMove>, square: Square) =>
    ghostReducer(s, { type: 'select_square', square, latencyMs: 1000, inputMethod: 'pointer' });

  it('asks which piece instead of always queening, so an underpromotion can be solved', () => {
    let s = tap(tap(atMove(), 'e7'), 'e8');
    expect(s.phase).toBe('move');
    expect(s.pendingPromotion).toEqual({ from: 'e7', to: 'e8' });
    s = ghostReducer(s, { type: 'choose_promotion', piece: 'n', latencyMs: 1500, inputMethod: 'pointer' });
    expect(s.phase).toBe('feedback');
    expect(s.pendingPromotion).toBeNull();
    expect(s.moveResult).toMatchObject({ correct: true, uci: 'e7e8n' });
  });

  it('can be cancelled, and is not offered for an illegal pawn move', () => {
    const pending = tap(tap(atMove(), 'e7'), 'e8');
    const cancelled = ghostReducer(pending, { type: 'choose_promotion', piece: null, latencyMs: 1, inputMethod: 'pointer' });
    expect(cancelled).toMatchObject({ phase: 'move', pendingPromotion: null, selectedSquare: null });
    const illegal = tap(tap(atMove(), 'e7'), 'h8');
    expect(illegal.pendingPromotion).toBeNull();
    expect(illegal.moveError).not.toBeNull();
  });

  it('isPromotionMove: only for a legal pawn move to the last rank, either side', () => {
    expect(isPromotionMove('8/4P3/8/8/8/8/k7/4K3 w - - 0 1', 'e7', 'e8')).toBe(true);
    expect(isPromotionMove('8/4P3/8/8/8/8/k7/4K3 w - - 0 1', 'e7', 'd8')).toBe(false);
    expect(isPromotionMove('4k3/8/8/8/8/K7/4p3/8 b - - 0 1', 'e2', 'e1')).toBe(true);
    expect(isPromotionMove('8/4R3/8/8/8/8/k7/4K3 w - - 0 1', 'e7', 'e8')).toBe(false);
  });
});

describe('typed moves', () => {
  const PROMO = '3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1';
  it.each([
    ['e8=q', 'e7e8q'],
    ['e8=n', 'e7e8n'],
    ['e8=N+', 'e7e8n'],
    ['exd8=q', 'e7d8q'],
    ['exd8=R#', 'e7d8r'],
    ['E8=Q', 'e7e8q'],
    ['EXD8=N', 'e7d8n'],
    ['e8(Q)', 'e7e8q'],
    ['e8/r', 'e7e8r'],
  ])('%s', (typed, uci) => {
    expect(parseMoveInput(PROMO, typed)?.uci).toBe(uci);
  });

  it('a phone keyboard that capitalises the first letter', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(parseMoveInput(start, 'E4')?.uci).toBe('e2e4');
    expect(parseMoveInput(start, 'NF3')?.uci).toBe('g1f3');
    expect(parseMoveInput(start, 'A3')?.uci).toBe('a2a3');
  });

  it('"Bxc4" stays the bishop and "bxc4" the pawn when both are legal', () => {
    const both = '4k3/8/8/8/2p5/1P1B4/8/4K3 w - - 0 1';
    expect(parseMoveInput(both, 'Bxc4')?.uci).toBe('d3c4');
    expect(parseMoveInput(both, 'bxc4')?.uci).toBe('b3c4');
  });

  it('never turns an ambiguous or illegal entry into some other move', () => {
    const twoKnights = 'rnbqkbnr/pppppppp/8/8/8/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 1';
    expect(parseMoveInput(twoKnights, 'Nd2')).toBeNull();
    expect(parseMoveInput(twoKnights, 'Nbd2')?.uci).toBe('b1d2');
    expect(parseMoveInput(PROMO, 'e8=K')).toBeNull();
    expect(parseMoveInput(PROMO, 'e7e8k')).toBeNull();
  });
});

describe('reconstruction score (Pillar 3)', () => {
  const FEN = 'r3k2r/pp3ppp/2n1bn2/8/3p4/2N2N2/PP3PPP/R3K2R w KQkq - 0 12';
  const exact = placementFromFen(FEN);

  it('extra pieces cost accuracy: 100% only for a perfect board', () => {
    const extra = gradeReconstruction(FEN, { ...exact, a4: 'wP', b4: 'wP', c4: 'wP' });
    expect(extra.phantom).toHaveLength(3);
    expect(extra.perfect).toBe(false);
    expect(extra.accuracy).toBeCloseTo(22 / 25);
  });

  it('accuracy is 1 exactly when the rebuild is perfect, for every single-square change', () => {
    expect(gradeReconstruction(FEN, exact)).toMatchObject({ accuracy: 1, perfect: true });
    for (const file of 'abcdefgh') {
      for (let rank = 1; rank <= 8; rank++) {
        const sq = `${file}${rank}` as Square;
        const { [sq]: had, ...without } = exact;
        for (const placed of [without as Placement, { ...exact, [sq]: 'wQ' as const }, { ...exact, [sq]: 'bB' as const }]) {
          const g = gradeReconstruction(FEN, placed);
          const same = placed[sq] === had;
          expect(g.perfect, `${sq} ${placed[sq]}`).toBe(same);
          expect(g.accuracy === 1, `${sq} ${placed[sq]}`).toBe(same);
        }
      }
    }
  });

  it('a displaced piece counts once, not as missing plus extra', () => {
    const { f3: knight, ...rest } = exact;
    const g = gradeReconstruction(FEN, { ...rest, f4: knight });
    expect(g.displaced).toHaveLength(1);
    expect(g.accuracy).toBeCloseTo(21 / 22);
  });

  it('an empty quadrant: nothing placed is right, anything placed is wrong', () => {
    const empty = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    expect(gradeQuadrant(empty, {}, 'white_queenside')).toMatchObject({ accuracy: 1, perfect: true });
    expect(gradeQuadrant(empty, { b2: 'wP' }, 'white_queenside')).toMatchObject({ accuracy: 0, perfect: false });
    // Outside the quadrant is ignored.
    expect(gradeQuadrant(empty, { g7: 'bP' }, 'white_queenside')).toMatchObject({ accuracy: 1, perfect: true });
  });
});

describe('PGN movetext oddities', () => {
  it('"1. ... e5", en passant suffixes and double-dot numbers still parse', () => {
    const [g] = parsePgnGames('[White "A"]\n[Black "B"]\n\n1. e4 {best} 1. ... a6 2. e5 d5 3. exd6 e.p. cxd6 4.Nf3 ... 1-0');
    expect(g?.moves.map((m) => m.san)).toEqual(['e4', 'a6', 'e5', 'd5', 'exd6', 'cxd6', 'Nf3']);
  });
});
