import { describe, expect, it } from 'vitest';
import { createRayCastDrill } from '../drills/rayCast';
import { makeCtx } from '../test/drillContext';
import { pickPuzzle } from './ghostLadder';
import { buildGhostTask, describeGhostStart, puzzleSolverSide, type Puzzle } from './ghostPly';
import { describePosition } from './rayCast';
import { seededRng } from './rng';

// R25 (M5): Black side, no board.

// Black to move in fen, so White solves (moves[0] is Black's).
const WHITE_SOLVES: Puzzle = { id: 'w', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', moves: ['g8h8', 'a1a8'], rating: 1600, themes: [] };
// The mirror: White to move, Black solves.
const BLACK_SOLVES: Puzzle = { id: 'b', fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', moves: ['g1h1', 'a8a1'], rating: 1600, themes: [] };

describe('puzzleSolverSide', () => {
  it('is the side not to move in the puzzle FEN', () => {
    expect(puzzleSolverSide(WHITE_SOLVES)).toBe('white');
    expect(puzzleSolverSide(BLACK_SOLVES)).toBe('black');
    // Consistent with the task: after the narrated (odd) plies, the solver is to move.
    expect(buildGhostTask(BLACK_SOLVES, 1, seededRng(1)).orientation).toBe('black');
  });
});

describe('your side first', () => {
  it('describePosition lists Black first on request, in text and speech', () => {
    const d = describePosition(BLACK_SOLVES.fen, 'black');
    expect(d.text).toBe('Black: Kg8, Ra8, f7, g7, h7. White: Kg1, f2, g2, h2.');
    expect(d.spoken.startsWith('Black: king g8, rook a8')).toBe(true);
    expect(describePosition(BLACK_SOLVES.fen).text.startsWith('White: Kg1')).toBe(true);
  });

  it('describeGhostStart keeps "to play" last and exposes both lists', () => {
    const d = describeGhostStart(buildGhostTask(BLACK_SOLVES, 1, seededRng(1)), 'black');
    expect(d.first).toBe('black');
    expect(d.black).toBe('Kg8, Ra8, f7, g7, h7');
    expect(d.spoken.endsWith('White to play.')).toBe(true);
  });
});

describe('Solve as filter', () => {
  it('pickPuzzle only returns puzzles the chosen side solves, null when none', () => {
    const rng = seededRng(3);
    const opts = { recentIds: new Set<string>(), rng, ratingCenter: 1600 };
    for (let i = 0; i < 20; i++) {
      expect(pickPuzzle([WHITE_SOLVES, BLACK_SOLVES], 1, { ...opts, side: 'black' })!.id).toBe('b');
      expect(pickPuzzle([WHITE_SOLVES, BLACK_SOLVES], 1, { ...opts, side: 'white' })!.id).toBe('w');
    }
    expect(pickPuzzle([WHITE_SOLVES], 1, { ...opts, side: 'black' })).toBeNull();
  });

  it('Ray-Casting "Your side" gives positions with that side to move, listed first', () => {
    const def = createRayCastDrill([WHITE_SOLVES, BLACK_SOLVES], 'black');
    const rng = seededRng(9);
    for (let i = 0; i < 10; i++) {
      const p = def.nextPrompt(makeCtx({ rng }));
      expect(p.fen.split(' ')[1]).toBe('b');
      expect(p.first).toBe('black');
      expect(p.description.startsWith('Black:')).toBe(true);
    }
    const either = createRayCastDrill([WHITE_SOLVES, BLACK_SOLVES]).nextPrompt(makeCtx({ rng }));
    expect(either.first).toBe('white');
  });
});
