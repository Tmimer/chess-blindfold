import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pieceAt } from './chess';
import {
  buildGhostTask,
  decodePuzzles,
  formatLine,
  gradeGhostMove,
  maxPlies,
  type Puzzle,
  type PuzzleFile,
} from './ghostPly';
import { seededRng } from './rng';

// Lichess puzzle 0I01N (CC0): 21.Rc1 Qxb2+ 22.Kxb2 Rab8+ 23.Qb4 Rxb4#
const EPAULETTE: Puzzle = {
  id: '0I01N',
  fen: 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1K1R3R w - - 0 21',
  moves: ['d1c1', 'b6b2', 'b1b2', 'a8b8', 'e4b4', 'b8b4'],
  rating: 2048,
  themes: ['mateIn3'],
};

describe('maxPlies', () => {
  it('is the largest odd count that leaves a solver move', () => {
    expect(maxPlies(EPAULETTE)).toBe(5);
    expect(maxPlies({ ...EPAULETTE, moves: ['a', 'b'] })).toBe(1);
    expect(maxPlies({ ...EPAULETTE, moves: ['a', 'b', 'c'] })).toBe(1);
    expect(maxPlies({ ...EPAULETTE, moves: ['a'] })).toBe(-1);
  });
});

describe('buildGhostTask', () => {
  it('narrates the opponent move only at level 1', () => {
    const t = buildGhostTask(EPAULETTE, 1, seededRng(1));
    expect(t.orientation).toBe('black');
    expect(t.startFen).toBe(EPAULETTE.fen);
    expect(formatLine(t.narration)).toBe('21.Rc1');
    expect(t.expected).toEqual({ uci: 'b6b2', san: 'Qxb2+' });
  });

  it('narrates 3 and 5 plies with correct numbering', () => {
    const t3 = buildGhostTask(EPAULETTE, 3, seededRng(1));
    expect(formatLine(t3.narration)).toBe('21.Rc1 Qxb2+ 22.Kxb2');
    expect(t3.futureFen).toBe('r1r3k1/3p1p1p/p3p1p1/4P1N1/4Q2P/8/PKn2PP1/2R4R b - - 0 22');
    expect(t3.expected).toEqual({ uci: 'a8b8', san: 'Rab8+' });
    const t5 = buildGhostTask(EPAULETTE, 5, seededRng(1));
    expect(formatLine(t5.narration)).toBe('21.Rc1 Qxb2+ 22.Kxb2 Rab8+ 23.Qb4');
    expect(t5.expected.san).toBe('Rxb4#');
    expect(t5.narration.map((m) => m.label)).toEqual(['21.', '21...', '22.', '22...', '23.']);
  });

  it('a Black first move gets the "..." label', () => {
    const scholar: Puzzle = {
      id: 'x',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
      moves: ['g8f6', 'h5f7'],
      rating: 600,
      themes: [],
    };
    const t = buildGhostTask(scholar, 1, seededRng(2));
    expect(formatLine(t.narration)).toBe('3...Nf6');
    expect(t.orientation).toBe('white');
  });

  it('rejects impossible levels', () => {
    expect(() => buildGhostTask(EPAULETTE, 2, seededRng(1))).toThrow();
    expect(() => buildGhostTask(EPAULETTE, 7, seededRng(1))).toThrow();
    expect(() => buildGhostTask(EPAULETTE, 0, seededRng(1))).toThrow();
  });

  it('square checks are about the future position and mostly about touched squares', () => {
    const rng = seededRng(3);
    let touchedCount = 0;
    const N = 400;
    for (let i = 0; i < N; i++) {
      const t = buildGhostTask(EPAULETTE, 5, rng);
      expect(t.check.answer).toBe(pieceAt(t.futureFen, t.check.square) ?? 'empty');
      const touched = t.narration.some((m) => m.uci.includes(t.check.square));
      if (touched) touchedCount++;
    }
    expect(touchedCount / N).toBeGreaterThan(0.68);
    expect(touchedCount / N).toBeLessThan(0.82);
  });
});

describe('gradeGhostMove', () => {
  const t3 = buildGhostTask(EPAULETTE, 3, seededRng(1));

  it('accepts the move in any reasonable spelling', () => {
    for (const input of ['Rab8+', 'rab8', 'a8b8', 'Rab8']) {
      expect(gradeGhostMove(t3, input)).toEqual({ correct: true, reason: 'match', uci: 'a8b8', san: 'Rab8+' });
    }
  });

  it('flags wrong, illegal and unparsable input', () => {
    expect(gradeGhostMove(t3, 'Rcb8+')).toMatchObject({ correct: false, reason: 'wrong', uci: 'c8b8' });
    expect(gradeGhostMove(t3, 'Qxb2')).toEqual({ correct: false, reason: 'unparsed', uci: null, san: null });
    expect(gradeGhostMove(t3, '')).toMatchObject({ correct: false, reason: 'unparsed' });
  });

  it('accepts an alternative mate', () => {
    // Back rank: after ...a6 both Re8# and Qd8# mate.
    const p: Puzzle = {
      id: 'alt',
      fen: '6k1/p4ppp/8/8/8/8/8/3QR1K1 b - - 0 1',
      moves: ['a7a6', 'e1e8'],
      rating: 1000,
      themes: [],
    };
    const t = buildGhostTask(p, 1, seededRng(1));
    expect(gradeGhostMove(t, 'Re8#')).toMatchObject({ correct: true, reason: 'match' });
    expect(gradeGhostMove(t, 'Qd8#')).toMatchObject({ correct: true, reason: 'alt_mate' });
    expect(gradeGhostMove(t, 'Qd5')).toMatchObject({ correct: false, reason: 'wrong' });
  });
});

describe('bundled puzzle file', () => {
  const file = JSON.parse(readFileSync('public/puzzles/ghost.json', 'utf8')) as PuzzleFile;
  const puzzles = decodePuzzles(file);

  it('has every narration level and only valid lines', () => {
    expect(puzzles.length).toBeGreaterThanOrEqual(5000);
    const rng = seededRng(4);
    const levels = new Map<number, number>();
    for (const p of puzzles) {
      const m = maxPlies(p);
      expect(m).toBeGreaterThanOrEqual(1);
      levels.set(Math.min(9, m), (levels.get(Math.min(9, m)) ?? 0) + 1);
      // Every puzzle replays legally at its deepest level and its answer grades as correct.
      const t = buildGhostTask(p, m, rng);
      expect(gradeGhostMove(t, t.expected.uci).correct).toBe(true);
    }
    for (const l of [1, 3, 5, 7, 9]) expect(levels.get(l) ?? 0).toBeGreaterThan(100);
  }, 60_000);
});
