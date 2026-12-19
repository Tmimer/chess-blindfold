import { describe, expect, it } from 'vitest';
import { buildGhostTask, type Puzzle } from '../engine/ghostPly';
import { seededRng } from '../engine/rng';
import { createGhostSession, ghostReducer, toGhostAttempt } from './ghostSession';

// Lichess puzzle 0I01N: 21.Rc1 Qxb2+ 22.Kxb2 Rab8+
const EPAULETTE: Puzzle = {
  id: '0I01N',
  fen: 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1K1R3R w - - 0 21',
  moves: ['d1c1', 'b6b2', 'b1b2', 'a8b8', 'e4b4', 'b8b4'],
  rating: 2048,
  themes: ['mateIn3'],
};

const PROMO_PUZZLE: Puzzle = {
  id: 'promo',
  fen: '8/4P3/8/8/8/8/k7/4K3 b - - 0 1',
  moves: ['a2a3', 'e7e8q'],
  rating: 1600,
  themes: ['promotion'],
};

describe('ghostReducer', () => {
  it('runs study -> narrate -> check -> move -> feedback', () => {
    const task = buildGhostTask(EPAULETTE, 3, seededRng(1));
    let s = createGhostSession(task);
    expect(s.phase).toBe('study');

    s = ghostReducer(s, { type: 'start_narration' });
    expect(s.phase).toBe('narrate');
    expect(s.revealedPlies).toBe(1);

    s = ghostReducer(s, { type: 'advance_narration' });
    expect(s.revealedPlies).toBe(2);
    s = ghostReducer(s, { type: 'advance_narration' });
    expect(s.revealedPlies).toBe(3);
    s = ghostReducer(s, { type: 'advance_narration' });
    expect(s.phase).toBe('check');

    s = ghostReducer(s, { type: 'answer_check', answer: task.check.answer, latencyMs: 1200 });
    expect(s.phase).toBe('move');
    expect(s.checkCorrect).toBe(true);

    // Unparsed move keeps phase in 'move'
    s = ghostReducer(s, { type: 'submit_move', input: 'Qxe8', latencyMs: 2000, inputMethod: 'keyboard' });
    expect(s.phase).toBe('move');
    expect(s.moveError).toBe('Not a legal move in the future position');

    // Legal expected move transitions to 'feedback'
    s = ghostReducer(s, { type: 'submit_move', input: 'Rab8+', latencyMs: 3400, inputMethod: 'keyboard' });
    expect(s.phase).toBe('feedback');
    expect(s.moveError).toBeNull();
    expect(s.moveResult?.correct).toBe(true);
    expect(s.moveReason).toBe('match');

    const log = toGhostAttempt(s, 'sess-1', 999);
    expect(log).toMatchObject({
      sessionId: 'sess-1',
      timestamp: 999,
      puzzleId: '0I01N',
      plies: 3,
      checkCorrect: true,
      checkLatencyMs: 1200,
      expectedUci: 'a8b8',
      userUci: 'a8b8',
      moveCorrect: true,
      moveReason: 'match',
      moveLatencyMs: 3400,
      inputMethod: 'keyboard',
    });
  });

  it('show_all reveals remaining plies then advances to check on second call', () => {
    const task = buildGhostTask(EPAULETTE, 5, seededRng(2));
    let s = ghostReducer(createGhostSession(task), { type: 'start_narration' });
    s = ghostReducer(s, { type: 'show_all' });
    expect(s.phase).toBe('narrate');
    expect(s.revealedPlies).toBe(5);
    s = ghostReducer(s, { type: 'show_all' });
    expect(s.phase).toBe('check');
  });

  it('supports two-click square entry, deselection, and the promotion question', () => {
    const task = buildGhostTask(PROMO_PUZZLE, 1, seededRng(3));
    let s = ghostReducer(createGhostSession(task), { type: 'start_narration' });
    s = ghostReducer(s, { type: 'finish_narration' });
    s = ghostReducer(s, { type: 'answer_check', answer: 'empty', latencyMs: 500 });

    s = ghostReducer(s, { type: 'select_square', square: 'e7', latencyMs: 900, inputMethod: 'pointer' });
    expect(s.selectedSquare).toBe('e7');

    // Clicking the same square deselects
    s = ghostReducer(s, { type: 'select_square', square: 'e7', latencyMs: 950, inputMethod: 'pointer' });
    expect(s.selectedSquare).toBeNull();

    // Selecting e7 then e8 asks for the piece (it used to queen at once; see auditRules.test.ts)
    s = ghostReducer(s, { type: 'select_square', square: 'e7', latencyMs: 1000, inputMethod: 'pointer' });
    s = ghostReducer(s, { type: 'select_square', square: 'e8', latencyMs: 1400, inputMethod: 'pointer' });
    expect(s.phase).toBe('move');
    s = ghostReducer(s, { type: 'choose_promotion', piece: 'q', latencyMs: 1600, inputMethod: 'pointer' });
    expect(s.phase).toBe('feedback');
    expect(s.moveResult).toMatchObject({ correct: true, reason: 'match', uci: 'e7e8q' });
  });

  it('records gave_up on give_up action', () => {
    const task = buildGhostTask(EPAULETTE, 1, seededRng(4));
    let s = ghostReducer(createGhostSession(task), { type: 'start_narration' });
    s = ghostReducer(s, { type: 'finish_narration' });
    s = ghostReducer(s, { type: 'answer_check', answer: 'empty', latencyMs: 500 });
    s = ghostReducer(s, { type: 'give_up', latencyMs: 4100, inputMethod: 'pointer' });
    expect(s.phase).toBe('feedback');
    expect(s.moveReason).toBe('gave_up');
    expect(s.moveResult?.correct).toBe(false);
    expect(toGhostAttempt(s, 's1').moveReason).toBe('gave_up');
  });
});
