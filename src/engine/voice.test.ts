import { describe, expect, it } from 'vitest';
import { playLine } from './chess';
import {
  LIGHT_DARK,
  YES_NO,
  parseSpokenChoice,
  parseSpokenMove,
  parseSpokenPiece,
  parseSpokenSquare,
  tokenize,
} from './voice';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const after = (ucis: string[]) => playLine(START, ucis).at(-1)!.fenAfter;

const ok = (fen: string, said: string | string[]) => {
  const r = parseSpokenMove(fen, said);
  return r.status === 'ok' ? r.move.uci : r.status;
};

describe('tokenize', () => {
  it('normalises words, homophones and SAN-like words', () => {
    expect(tokenize('Knight to F three')).toEqual(['N', 'to', 'f', '3']);
    expect(tokenize('night f3')).toEqual(['N', 'f', '3']);
    expect(tokenize('Nf3+')).toEqual(['N', 'f', '3']);
    expect(tokenize('exd5')).toEqual(['e', 'x', 'd', '5']);
    expect(tokenize('e takes d five, check')).toEqual(['e', 'x', 'd', '5']);
    expect(tokenize('echo four')).toEqual(['e', '4']);
    expect(tokenize('castles kingside')).toEqual(['OO']);
    expect(tokenize('O-O-O')).toEqual(['OOO']);
    expect(tokenize('long castle')).toEqual(['OOO']);
    expect(tokenize('um pawn to e4 please')).toEqual(['P', 'to', 'e', '4']);
    expect(tokenize('banana')).toEqual(['?']);
  });
});

describe('parseSpokenMove', () => {
  it('opening moves said many ways', () => {
    for (const said of ['e4', 'e four', 'E4', 'pawn to e4', 'pawn e four', 'echo 4', 'e2 e4', 'e two e four']) {
      expect(ok(START, said), said).toBe('e2e4');
    }
    for (const said of ['knight f3', 'night to f three', 'Nf3', 'horse to f3', 'g1 f3', 'knight g1 f3']) {
      expect(ok(START, said), said).toBe('g1f3');
    }
  });

  it('captures, with or without "takes"', () => {
    const fen = after(['e2e4', 'd7d5']);
    expect(ok(fen, 'e takes d5')).toBe('e4d5');
    expect(ok(fen, 'exd5')).toBe('e4d5');
    expect(ok(fen, 'pawn takes d five')).toBe('e4d5');
    expect(ok(fen, 'e4 d5')).toBe('e4d5');
  });

  it('castling', () => {
    const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
    expect(ok(fen, 'castles kingside')).toBe('e1g1');
    expect(ok(fen, 'short castle')).toBe('e1g1');
    expect(ok(fen, 'O-O')).toBe('e1g1');
    expect(ok(fen, 'castle queenside')).toBe('e1c1');
    expect(ok(fen, 'long castles')).toBe('e1c1');
  });

  it('promotion', () => {
    const fen = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    expect(ok(fen, 'e8 queen')).toBe('e7e8q');
    expect(ok(fen, 'e eight promotes to queen')).toBe('e7e8q');
    expect(ok(fen, 'e8 equals knight')).toBe('e7e8n');
  });

  it('reports ambiguity instead of guessing', () => {
    // Knights on b1 and f3 can both go to d2.
    const fen = 'rnbqkbnr/pppppppp/8/8/8/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 1';
    const r = parseSpokenMove(fen, 'knight d2');
    expect(r.status).toBe('ambiguous');
    expect(r.alternatives.slice(0, 2).map((m) => m.san).sort()).toEqual(['Nbd2', 'Nfd2']);
    expect(ok(fen, 'knight b d2')).toBe('b1d2');
    expect(ok(fen, 'knight f d2')).toBe('f3d2');
  });

  it('rejects nonsense and illegal moves', () => {
    expect(parseSpokenMove(START, 'banana split').status).toBe('none');
    expect(parseSpokenMove(START, 'queen h5').status).toBe('none'); // illegal at move 1
    expect(parseSpokenMove(START, '').status).toBe('none');
  });

  it('uses recogniser alternatives, preferring earlier ones', () => {
    expect(ok(START, ['banana', 'knight f3'])).toBe('g1f3');
    expect(ok(START, ['d4', 'e4'])).toBe('d2d4');
  });

  it('works from Black and for pieces', () => {
    const fen = after(['e2e4']);
    expect(ok(fen, 'c5')).toBe('c7c5');
    expect(ok(fen, 'knight c six')).toBe('b8c6');
    expect(ok(after(['e2e4', 'e7e5', 'g1f3', 'b8c6']), 'bishop b5')).toBe('f1b5');
    expect(ok(after(['e2e4', 'e7e5', 'g1f3', 'b8c6']), 'bishop c four')).toBe('f1c4');
  });
});

describe('squares, pieces and choices', () => {
  it('squares', () => {
    expect(parseSpokenSquare('e four')).toBe('e4');
    expect(parseSpokenSquare('Echo 4')).toBe('e4');
    expect(parseSpokenSquare('G7')).toBe('g7');
    expect(parseSpokenSquare('h one')).toBe('h1');
    expect(parseSpokenSquare('b to')).toBe('b2');
    expect(parseSpokenSquare('hello')).toBeNull();
  });

  it('pieces', () => {
    expect(parseSpokenPiece('white knight')).toBe('wN');
    expect(parseSpokenPiece('a black night')).toBe('bN');
    expect(parseSpokenPiece('black pawn')).toBe('bP');
    expect(parseSpokenPiece('White Queen.')).toBe('wQ');
    expect(parseSpokenPiece("it's empty")).toBe('empty');
    expect(parseSpokenPiece('nothing')).toBe('empty');
    expect(parseSpokenPiece('knight')).toBeNull(); // colour missing
    expect(parseSpokenPiece('white black rook')).toBeNull();
  });

  it('choices', () => {
    expect(parseSpokenChoice('yeah', YES_NO)).toBe('yes');
    expect(parseSpokenChoice('Nope.', YES_NO)).toBe('no');
    expect(parseSpokenChoice('maybe', YES_NO)).toBeNull();
    expect(parseSpokenChoice('yes no', YES_NO)).toBeNull();
    expect(parseSpokenChoice('dark', LIGHT_DARK)).toBe('dark');
    expect(parseSpokenChoice('it is light', LIGHT_DARK)).toBe('light');
  });
});

describe('round trip with the narrator', () => {
  it('every legal move, spoken the way the app speaks it, parses back to itself', async () => {
    const { readFileSync } = await import('node:fs');
    const { decodePuzzles } = await import('./ghostPly');
    const { spokenSan } = await import('./speech');
    const { Chess } = await import('chess.js');
    const puzzles = decodePuzzles(JSON.parse(readFileSync('public/puzzles/ghost.json', 'utf8')));
    let checked = 0;
    const failures: string[] = [];
    for (const p of puzzles.slice(0, 120)) {
      const fen = playLine(p.fen, [p.moves[0]!]).at(-1)!.fenAfter;
      for (const m of new Chess(fen).moves({ verbose: true })) {
        const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
        const r = parseSpokenMove(fen, spokenSan(m.san));
        checked++;
        if (r.status !== 'ok' || r.move.uci !== uci) failures.push(`${fen} | ${m.san} -> "${spokenSan(m.san)}" -> ${r.status}`);
      }
    }
    expect(checked).toBeGreaterThan(2000);
    expect(failures.slice(0, 5)).toEqual([]);
  }, 60_000);
});
