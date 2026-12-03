import { describe, expect, it } from 'vitest';
import { parseSpokenMove, parseSpokenSquare } from './voice';

const CASTLE_FEN = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
const PROMO_FEN = '8/4P3/8/8/8/8/8/4K2k w - - 0 1';
const BB4_FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq - 3 3';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('natural spoken chess phrases', () => {
  it('distinguishes castling queenside and castling long from kingside', () => {
    const qs = parseSpokenMove(CASTLE_FEN, ['castling queenside']);
    expect(qs.status).toBe('ok');
    if (qs.status === 'ok') expect(qs.move.san).toBe('O-O-O');

    const longC = parseSpokenMove(CASTLE_FEN, ['castling long']);
    expect(longC.status).toBe('ok');
    if (longC.status === 'ok') expect(longC.move.san).toBe('O-O-O');

    const ks = parseSpokenMove(CASTLE_FEN, ['castling short']);
    expect(ks.status).toBe('ok');
    if (ks.status === 'ok') expect(ks.move.san).toBe('O-O');
  });

  it('understands spoken 0-0 / 0-0-0 variants like zero zero and oh oh oh', () => {
    const ks1 = parseSpokenMove(CASTLE_FEN, ['zero zero']);
    expect(ks1.status).toBe('ok');
    if (ks1.status === 'ok') expect(ks1.move.san).toBe('O-O');

    const ks2 = parseSpokenMove(CASTLE_FEN, ['oh oh']);
    expect(ks2.status).toBe('ok');
    if (ks2.status === 'ok') expect(ks2.move.san).toBe('O-O');

    const qs1 = parseSpokenMove(CASTLE_FEN, ['zero zero zero']);
    expect(qs1.status).toBe('ok');
    if (qs1.status === 'ok') expect(qs1.move.san).toBe('O-O-O');

    const qs2 = parseSpokenMove(CASTLE_FEN, ['oh oh oh']);
    expect(qs2.status).toBe('ok');
    if (qs2.status === 'ok') expect(qs2.move.san).toBe('O-O-O');
  });

  it('handles speech-to-text homophone "before" as b4', () => {
    expect(parseSpokenSquare('before')).toBe('b4');
    const pawn = parseSpokenMove(START_FEN, ['before']);
    expect(pawn.status).toBe('ok');
    if (pawn.status === 'ok') expect(pawn.move.san).toBe('b4');

    const bishop = parseSpokenMove(BB4_FEN, ['bishop before']);
    expect(bishop.status).toBe('ok');
    if (bishop.status === 'ok') expect(bishop.move.san).toBe('Bb4');
  });

  it('ignores prepositions like "from" and "into" in natural sentences', () => {
    const knight = parseSpokenMove(START_FEN, ['knight from g1 to f3']);
    expect(knight.status).toBe('ok');
    if (knight.status === 'ok') {
      expect(knight.move.san).toBe('Nf3');
      expect(knight.move.distance).toBe(0);
    }

    const promo = parseSpokenMove(PROMO_FEN, ['e8 promotes into queen']);
    expect(promo.status).toBe('ok');
    if (promo.status === 'ok') {
      expect(promo.move.san).toBe('e8=Q');
      expect(promo.move.distance).toBe(0);
    }
  });
});
