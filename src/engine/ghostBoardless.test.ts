import { describe, expect, it } from 'vitest';
import { isValidGhostAttempt } from '../db/backup';
import type { GhostAttempt } from '../db/schema';
import { currentLevel, ghostHistoryFor, pickPuzzle } from './ghostLadder';
import { BOARDLESS_MAX_PIECES, buildGhostTask, describeGhostStart, pieceCount, type Puzzle } from './ghostPly';
import { seededRng } from './rng';

// Black plays Kh8??, then Ra8 is mate.
const backRank: Puzzle = {
  id: 'br',
  fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
  moves: ['g8h8', 'a1a8'],
  rating: 1600,
  themes: ['backRankMate'],
};
const crowded: Puzzle = {
  id: 'full',
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  moves: ['e2e4', 'e7e5'],
  rating: 1600,
  themes: [],
};

function attempt(partial: Partial<GhostAttempt>): GhostAttempt {
  return {
    sessionId: 's',
    timestamp: 1,
    puzzleId: 'p',
    puzzleRating: 1800,
    themes: [],
    plies: 1,
    orientation: 'white',
    checkSquare: 'e4',
    checkExpected: 'empty',
    checkAnswer: 'empty',
    checkCorrect: true,
    checkLatencyMs: 1000,
    expectedUci: 'e2e4',
    userUci: 'e2e4',
    userInput: 'e4',
    moveCorrect: true,
    moveReason: 'match',
    moveLatencyMs: 2000,
    inputMethod: 'keyboard',
    ...partial,
  };
}

describe('boardless Ghost-Ply', () => {
  it('counts pieces in a FEN', () => {
    expect(pieceCount(backRank.fen)).toBe(9);
    expect(pieceCount(crowded.fen)).toBe(32);
  });

  it('describes the start position as a piece list with the side to play', () => {
    const task = buildGhostTask(backRank, 1, seededRng(1));
    const d = describeGhostStart(task);
    expect(d.text).toBe('White: Kg1, Ra1, f2, g2, h2. Black: Kg8, f7, g7, h7.');
    expect(d.toPlay).toBe('Black to play.');
    expect(d.spoken).toBe('White: king g1, rook a1, pawn f2, pawn g2, pawn h2. Black: king g8, pawn f7, pawn g7, pawn h7. Black to play.');
  });

  it('pickPuzzle honours maxPieces, and ignores it when not given', () => {
    const rng = seededRng(2);
    for (let i = 0; i < 20; i++) {
      expect(pickPuzzle([backRank, crowded], 1, { recentIds: new Set(), rng, ratingCenter: 1600, maxPieces: BOARDLESS_MAX_PIECES })!.id).toBe('br');
    }
    const ids = new Set(Array.from({ length: 40 }, () => pickPuzzle([backRank, crowded], 1, { recentIds: new Set(), rng, ratingCenter: 1600 })!.id));
    expect(ids).toEqual(new Set(['br', 'full']));
    expect(pickPuzzle([crowded], 1, { recentIds: new Set(), rng, ratingCenter: 1600, maxPieces: 16 })).toBeNull();
  });

  it('board and boardless attempts climb separate ladders', () => {
    const board = Array.from({ length: 6 }, () => attempt({ plies: 3 }));
    const blind = Array.from({ length: 2 }, () => attempt({ plies: 1, boardless: true }));
    const history = [...board, ...blind];
    expect(ghostHistoryFor(history, false)).toHaveLength(6);
    expect(ghostHistoryFor(history, true)).toHaveLength(2);
    expect(currentLevel(ghostHistoryFor(history, false))).toBe(5);
    expect(currentLevel(ghostHistoryFor(history, true))).toBe(1);
    // An explicit false counts as board mode too.
    expect(ghostHistoryFor([attempt({ boardless: false })], false)).toHaveLength(1);
  });

  it('M5: missed-puzzle reviews stay off both ladders', () => {
    const run = Array.from({ length: 6 }, () => attempt({ plies: 3 }));
    // Without the filter the 1-ply review would end the 3-ply run and the level would stay 1.
    const history = [...run, attempt({ plies: 1, review: true }), attempt({ plies: 1, boardless: true, review: true })];
    expect(ghostHistoryFor(history, false)).toHaveLength(6);
    expect(ghostHistoryFor(history, true)).toHaveLength(0);
    expect(currentLevel(ghostHistoryFor(history, false))).toBe(5);
  });

  it('backups accept the flag and reject a non-boolean one', () => {
    expect(isValidGhostAttempt(attempt({}))).toBe(true);
    expect(isValidGhostAttempt(attempt({ boardless: true }))).toBe(true);
    expect(isValidGhostAttempt({ ...attempt({}), boardless: 'yes' })).toBe(false);
  });
});
