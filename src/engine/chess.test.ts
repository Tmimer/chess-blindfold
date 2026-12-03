import { describe, expect, it } from 'vitest';
import { isCheckmateAfter, moveNumber, parseMoveInput, pieceAt, playLine, playUci, sideToMove } from './chess';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// After 1.e4 e5 2.Qh5 Nc6 3.Bc4, Black to move.
const SCHOLAR = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';

describe('chess helpers', () => {
  it('reads side to move, move number and pieces', () => {
    expect(sideToMove(START)).toBe('white');
    expect(sideToMove(SCHOLAR)).toBe('black');
    expect(moveNumber(SCHOLAR)).toBe(3);
    expect(pieceAt(START, 'e1')).toBe('wK');
    expect(pieceAt(START, 'd8')).toBe('bQ');
    expect(pieceAt(START, 'e4')).toBeNull();
  });

  it('plays UCI lines and rejects illegal moves', () => {
    const line = playLine(SCHOLAR, ['g8f6', 'h5f7']);
    expect(line.map((m) => m.san)).toEqual(['Nf6', 'Qxf7#']);
    expect(isCheckmateAfter(line[1]!.fenAfter)).toBe(true);
    expect(() => playUci(START, 'e2e5')).toThrow();
    expect(() => playUci(START, 'zz')).toThrow();
  });

  it('parses forgiving user input', () => {
    const fen = playUci(SCHOLAR, 'g8f6').fenAfter;
    for (const input of ['Qxf7#', 'qxf7', 'Qxf7', 'h5f7', ' Q x f7 + ', 'Qf7', 'Qxf7!!']) {
      expect(parseMoveInput(fen, input)?.uci, input).toBe('h5f7');
    }
    expect(parseMoveInput(fen, 'Qxf8')).toBeNull();
    expect(parseMoveInput(fen, '')).toBeNull();
    expect(parseMoveInput(fen, 'hello')).toBeNull();
    // lower-case "b" is a pawn move first, bishop second
    expect(parseMoveInput(START, 'b3')?.san).toBe('b3');
    expect(parseMoveInput(playLine(START, ['e2e4', 'e7e5'])[1]!.fenAfter, 'bc4')?.san).toBe('Bc4');
  });

  it('parses castling and promotion spellings', () => {
    const castle = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(parseMoveInput(castle, '0-0')?.san).toBe('O-O');
    expect(parseMoveInput(castle, 'o-o-o')?.san).toBe('O-O-O');
    expect(parseMoveInput(castle, 'e1g1')?.san).toBe('O-O');
    const promo = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    for (const input of ['e8=Q', 'e8Q', 'e8q', 'e7e8q', 'e8=Q+']) {
      expect(parseMoveInput(promo, input)?.uci, input).toBe('e7e8q');
    }
    expect(parseMoveInput(promo, 'e8=N')?.uci).toBe('e7e8n');
  });
});
