// ROUND 14 ACCEPTANCE SPEC (written by Claude). Do not edit.
import { describe, expect, it } from 'vitest';
import { START_FEN } from './blindGame';
import { placementFromFen } from './reconstruct';
import { auditSchedule, gradeCandidate, gradeQuadrant, parsePgnGames, quadrantSquares, scoreToCp } from './repertoire';

const TWO_GAMES = `[Event "Training"]
[White "Me"]
[Black "Rival"]
[Result "1-0"]

1. e4 {best by test} e5 2. Nf3 (2. f4 exf4 3. Nf3) Nc6 $1 3. Bb5 a6 ; Ruy Lopez
4. Ba4 1-0

[Event "Second"]
[White "A"]
[Black "B"]
[SetUp "1"]
[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]
[Result "*"]

1. e4 Kd7 2. e5 *

[Event "Broken"]

1. e4 e5 2. Qxh9 *
`;

describe('parsePgnGames', () => {
  it('parses several games, main line only, skipping broken ones', () => {
    const games = parsePgnGames(TWO_GAMES);
    expect(games).toHaveLength(2);
    const [g1, g2] = games;
    expect(g1!.headers).toMatchObject({ White: 'Me', Black: 'Rival', Result: '1-0' });
    expect(g1!.startFen).toBe(START_FEN);
    expect(g1!.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4']);
    expect(g1!.moves[2]).toEqual({ uci: 'g1f3', san: 'Nf3' });
    expect(g2!.startFen).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(g2!.moves.map((m) => m.uci)).toEqual(['e2e4', 'e8d7', 'e4e5']);
  });

  it('handles nested variations and empty input', () => {
    const g = parsePgnGames('1. d4 (1. e4 e5 (1... c5 2. Nf3)) d5 2. c4 *');
    expect(g[0]!.moves.map((m) => m.san)).toEqual(['d4', 'd5', 'c4']);
    expect(parsePgnGames('')).toEqual([]);
  });
});

describe('auditSchedule', () => {
  it('audits every N full moves, never after the last move', () => {
    expect(auditSchedule(40, 5)).toEqual([9, 19, 29]); // after 5., 10., 15. ... (39 is the last ply)
    expect(auditSchedule(41, 5)).toEqual([9, 19, 29, 39]);
    expect(auditSchedule(10, 5)).toEqual([]);
    expect(auditSchedule(30, 0)).toEqual([]);
  });
});

describe('quadrants', () => {
  it('has 16 squares each, disjoint, covering the board', () => {
    const all = (['white_queenside', 'white_kingside', 'black_queenside', 'black_kingside'] as const).flatMap(quadrantSquares);
    expect(all).toHaveLength(64);
    expect(new Set(all).size).toBe(64);
    expect(quadrantSquares('white_kingside').slice(0, 4)).toEqual(['e1', 'f1', 'g1', 'h1']);
    expect(quadrantSquares('black_queenside')).toContain('d8');
  });

  it('grades only inside the quadrant', () => {
    const placed = placementFromFen(START_FEN);
    delete placed.g1; // forgot the knight
    placed.a8 = 'wQ'; // nonsense outside the quadrant: ignored
    const g = gradeQuadrant(START_FEN, placed, 'white_kingside');
    expect(g.correct).toHaveLength(7); // e1 f1 h1 e2 f2 g2 h2
    expect(g.missing).toEqual([{ square: 'g1', piece: 'wN' }]);
    expect(g.phantom).toEqual([]);
    expect(g.accuracy).toBeCloseTo(7 / 8);
  });
});

describe('candidate grading', () => {
  it('converts mates and grades by centipawn loss', () => {
    expect(scoreToCp({ cp: 35 })).toBe(35);
    expect(scoreToCp({ mate: 3 })).toBe(99700);
    expect(scoreToCp({ mate: -2 })).toBe(-99800);
    expect(scoreToCp({})).toBe(0);
    expect(gradeCandidate({ cp: 50 }, { cp: 30 })).toEqual({ loss: 20, grade: 'best' });
    expect(gradeCandidate({ cp: 50 }, { cp: -20 })).toEqual({ loss: 70, grade: 'good' });
    expect(gradeCandidate({ cp: 50 }, { cp: -100 })).toEqual({ loss: 150, grade: 'inaccuracy' });
    expect(gradeCandidate({ mate: 2 }, { cp: 300 })).toMatchObject({ grade: 'mistake' });
    expect(gradeCandidate({ cp: 10 }, { cp: 40 })).toEqual({ loss: 0, grade: 'best' });
  });
});
