import { describe, expect, it } from 'vitest';
import { START_FEN } from './blindGame';
import { busiestQuadrant, negateScore, parsePgnGames, stripMovetext } from './repertoire';

describe('stripMovetext', () => {
  it('removes comments containing parentheses and unbalanced variations', () => {
    expect(stripMovetext('1. e4 {a (note} e5').replace(/\s+/g, ' ').trim()).toBe('1. e4 e5');
    expect(stripMovetext('1. e4 (1. d4 (1. c4)').replace(/\s+/g, ' ').trim()).toBe('1. e4 1. d4');
  });
});

describe('parsePgnGames extras', () => {
  it('accepts 0-0 castling, annotations and CRLF line endings', () => {
    const g = parsePgnGames('[White "x"]\r\n\r\n1. e4 e5 2. Nf3 Nc6 3. Bc4!? Bc5 4. 0-0 *\r\n');
    expect(g[0]!.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']);
  });
  it('skips games with a bad FEN tag', () => {
    expect(parsePgnGames('[FEN "garbage"]\n\n1. e4 *')).toEqual([]);
  });
});

describe('busiestQuadrant', () => {
  it('ties go to the followed side', () => {
    expect(busiestQuadrant(START_FEN, 'w')).toBe('white_queenside');
    expect(busiestQuadrant(START_FEN, 'b')).toBe('black_queenside');
    // White kingside emptied a bit; black kingside now busiest overall for a white follower
    expect(busiestQuadrant('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQK3 w Qkq - 0 1', 'w')).toBe('white_queenside');
    expect(busiestQuadrant('4k3/8/8/8/8/8/8/R3K2R w - - 0 1', 'b')).toBe('white_kingside');
  });
});

describe('negateScore', () => {
  it('flips cp and mate', () => {
    expect(negateScore({ cp: 40 })).toEqual({ cp: -40 });
    expect(negateScore({ mate: 2 })).toEqual({ mate: -2 });
    expect(negateScore({})).toEqual({ cp: -0 });
  });
});
