import { describe, expect, it } from 'vitest';
import { createGhostSession, ghostFeedbackLine, ghostReducer } from '../drills/ghostSession';
import {
  COMMUTE_STAGES,
  commuteResult,
  commuteSummaryLine,
  commuteTotals,
  handsFreePromptText,
  missedLine,
  parseStudyCommand,
} from './commute';
import { buildGhostTask, type Puzzle } from './ghostPly';
import { seededRng } from './rng';

describe('commute plan', () => {
  it('chains four voice drills, no-board Ghost-Ply, then a listening stretch', () => {
    expect(COMMUTE_STAGES.map((s) => (s.kind === 'drill' ? s.drill : s.kind))).toEqual([
      'color_parity',
      'relative_square',
      'knight_route',
      'slider_route',
      'ghost',
      'listen',
    ]);
    for (const s of COMMUTE_STAGES) expect(s.intro.length).toBeGreaterThan(10);
  });
});

describe('hands-free prompt text', () => {
  it('puts the intro first, then the miss read-back, then the prompt', () => {
    expect(handsFreePromptText('e4', {})).toBe('e4');
    expect(handsFreePromptText('e4', { intro: 'Color parity.' })).toBe('Color parity. e4');
    expect(handsFreePromptText('Knight, a1 to b2', { missedExpected: '4' })).toBe('Missed, it was 4. Knight, a1 to b2');
    expect(handsFreePromptText('f6', { intro: 'Hi.', missedExpected: 'dark' })).toBe('Hi. Missed, it was dark. f6');
    expect(missedLine('never')).toBe('Missed, it was never.');
  });
});

describe('study commands', () => {
  it('hears start and repeat, repeat winning', () => {
    expect(parseStudyCommand('start')).toBe('start');
    expect(parseStudyCommand("okay I'm ready")).toBe('start');
    expect(parseStudyCommand('repeat please')).toBe('repeat');
    expect(parseStudyCommand('again, then start')).toBe('repeat');
    expect(parseStudyCommand('knight f3')).toBeNull();
  });
});

describe('commute summary', () => {
  it('counts drill answers and solved puzzles', () => {
    const r = commuteResult([{ isCorrect: true }, { isCorrect: false }, { isCorrect: true }], [true, false, true]);
    expect(r).toEqual({ reps: 3, correct: 2, puzzles: 3, puzzlesSolved: 2, squares: 0, squaresRight: 0 });
    expect(commuteSummaryLine(r)).toBe('Commute done. 2 of 3 drill answers right, and 2 of 3 puzzles solved.');
    const full = commuteResult([{ isCorrect: true }], [true, false], [true, false]);
    expect(commuteSummaryLine(full)).toBe(
      'Commute done. 1 of 1 drill answers right, 1 of 2 puzzles solved, and 1 of 2 squares named.',
    );
    expect(commuteTotals(full)).toEqual({ reps: 5, correct: 3 });
    expect(commuteSummaryLine(commuteResult([{ isCorrect: true }], [true]))).toBe(
      'Commute done. 1 of 1 drill answers right, and 1 of 1 puzzle solved.',
    );
    expect(commuteSummaryLine(commuteResult([], []))).toBe('Commute done. 0 of 0 drill answers right.');
  });
});

describe('ghostFeedbackLine', () => {
  const puzzle: Puzzle = { id: 'br', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', moves: ['g8h8', 'a1a8'], rating: 1600, themes: [] };
  const run = (checkRight: boolean, move: string) => {
    const task = buildGhostTask(puzzle, 1, seededRng(1));
    let s = createGhostSession(task);
    s = ghostReducer(s, { type: 'start_narration' });
    s = ghostReducer(s, { type: 'finish_narration' });
    const wrong = task.check.answer === 'empty' ? 'wQ' : 'empty';
    s = ghostReducer(s, { type: 'answer_check', answer: checkRight ? task.check.answer : wrong, latencyMs: 1 });
    s = ghostReducer(s, { type: 'submit_move', input: move, latencyMs: 1, inputMethod: 'voice' });
    return { s, task };
  };

  it('is short when both parts are right', () => {
    expect(ghostFeedbackLine(run(true, 'Ra8#').s)).toBe('Square right. Correct move. Say next.');
  });

  it('reads back the square and the solution on a miss', () => {
    const { s, task } = run(false, 'Rb1');
    const had = task.check.answer === 'empty' ? 'nothing' : 'a ';
    const line = ghostFeedbackLine(s);
    expect(line.startsWith(`${task.check.square} had ${had}`)).toBe(true);
    expect(line).toContain('The move was Rook a8, checkmate.');
  });
});
