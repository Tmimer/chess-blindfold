import { describe, expect, it } from 'vitest';
import { isValidGhostAttempt } from '../db/backup';
import { buildGhostTask, type Puzzle } from '../engine/ghostPly';
import { seededRng } from '../engine/rng';
import { createGhostSession, ghostReducer, toGhostAttempt } from './ghostSession';

const SAMPLE_PUZZLE: Puzzle = {
  id: 'br',
  fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
  moves: ['g8h8', 'a1a8'],
  rating: 1600,
  themes: ['backRankMate'],
};

function completedSession() {
  const task = buildGhostTask(SAMPLE_PUZZLE, 1, seededRng(1));
  let s = createGhostSession(task);
  s = ghostReducer(s, { type: 'start_narration' });
  s = ghostReducer(s, { type: 'finish_narration' });
  s = ghostReducer(s, { type: 'answer_check', answer: task.check.answer, latencyMs: 500 });
  s = ghostReducer(s, { type: 'submit_move', input: 'Ra8#', latencyMs: 1200, inputMethod: 'keyboard' });
  return s;
}

describe('toGhostAttempt boardless flag', () => {
  it('sets boardless: true when boardless is true and produces a valid GhostAttempt', () => {
    const state = completedSession();
    const attempt = toGhostAttempt(state, 's1', 1000, true);
    expect(attempt.boardless).toBe(true);
    expect('boardless' in attempt).toBe(true);
    expect(isValidGhostAttempt(attempt)).toBe(true);
  });

  it('omits boardless when omitted or false', () => {
    const state = completedSession();
    const omitted = toGhostAttempt(state, 's1', 1000);
    expect(omitted.boardless).toBeUndefined();
    expect('boardless' in omitted).toBe(false);
    expect(isValidGhostAttempt(omitted)).toBe(true);

    const explicitFalse = toGhostAttempt(state, 's1', 1000, false);
    expect(explicitFalse.boardless).toBeUndefined();
    expect('boardless' in explicitFalse).toBe(false);
    expect(isValidGhostAttempt(explicitFalse)).toBe(true);
  });
});

describe('toGhostAttempt review flag (M5)', () => {
  it('sets review: true only for a review task, and backups validate it', () => {
    const state = completedSession();
    const review = toGhostAttempt(state, 's1', 1000, true, true);
    expect(review).toMatchObject({ boardless: true, review: true });
    expect(isValidGhostAttempt(review)).toBe(true);
    expect('review' in toGhostAttempt(state, 's1', 1000, true)).toBe(false);
    expect(isValidGhostAttempt({ ...review, review: 'yes' })).toBe(false);
  });
});
