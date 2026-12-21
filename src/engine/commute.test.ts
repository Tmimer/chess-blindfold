import { describe, expect, it } from 'vitest';
import { createGhostSession, ghostFeedbackLine, ghostReducer } from '../drills/ghostSession';
import {
  COMMUTE_STAGES,
  type CommuteOptions,
  commuteResult,
  commuteSummaryLine,
  commuteTotals,
  DEFAULT_COMMUTE_OPTIONS,
  effectiveListenSource,
  handsFreePromptText,
  isGiveUp,
  missedLine,
  parseCommuteOptions,
  parseRunCommand,
  parseStudyCommand,
  planCommute,
  remainingAfterPause,
} from './commute';
import { silentWav, silentWavDataUri } from './silentWav';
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

describe('R31 commute options', () => {
  const sizes = (o: CommuteOptions) =>
    planCommute(o).map((s) => `${s.id}:${s.kind === 'drill' ? s.reps : s.kind === 'ghost' ? s.tasks : s.plies}`);

  it('standard is the R30 run unchanged', () => {
    expect(planCommute(DEFAULT_COMMUTE_OPTIONS)).toEqual(COMMUTE_STAGES);
  });

  it('short halves the drills (at least 4), long adds half; puzzles and plies follow', () => {
    expect(sizes({ length: 'short', skip: [], headset: false })).toEqual([
      'color:5',
      'relative:4',
      'knight:4',
      'slider:4',
      'ghost:2',
      'listen:10',
    ]);
    expect(sizes({ length: 'long', skip: [], headset: false })).toEqual([
      'color:15',
      'relative:12',
      'knight:12',
      'slider:9',
      'ghost:5',
      'listen:24',
    ]);
  });

  it('leaves out skipped stages and keeps the order', () => {
    expect(sizes({ length: 'standard', skip: ['knight', 'listen'], headset: false })).toEqual([
      'color:10',
      'relative:8',
      'slider:6',
      'ghost:3',
    ]);
    expect(planCommute({ length: 'standard', skip: COMMUTE_STAGES.map((s) => s.id), headset: false })).toEqual([]);
  });

  it('reads saved options and falls back on anything malformed', () => {
    expect(parseCommuteOptions(null)).toEqual(DEFAULT_COMMUTE_OPTIONS);
    expect(parseCommuteOptions('not json')).toEqual(DEFAULT_COMMUTE_OPTIONS);
    expect(parseCommuteOptions('{"length":"long","skip":["ghost","bogus","ghost",3],"headset":true}')).toEqual({
      length: 'long',
      skip: ['ghost'],
      headset: true,
    });
    expect(parseCommuteOptions('{"length":"huge","skip":"ghost","headset":"yes","listenSource":"bogus"}')).toEqual(DEFAULT_COMMUTE_OPTIONS);
    expect(parseCommuteOptions('{"length":"short","skip":[],"headset":false,"listenSource":"library"}')).toEqual({
      length: 'short',
      skip: [],
      headset: false,
      listenSource: 'library',
    });
    expect(effectiveListenSource(DEFAULT_COMMUTE_OPTIONS)).toBe('all');
    expect(effectiveListenSource({ ...DEFAULT_COMMUTE_OPTIONS, listenSource: 'library' })).toBe('library');
  });

  it('M7: adapts the listening stage title and intro when listening source is library or classics', () => {
    const lib = planCommute({ ...DEFAULT_COMMUTE_OPTIONS, listenSource: 'library' }).find((s) => s.kind === 'listen')!;
    const cls = planCommute({ ...DEFAULT_COMMUTE_OPTIONS, listenSource: 'classics' }).find((s) => s.kind === 'listen')!;
    expect(lib.title).toBe('Listen: your games');
    expect(lib.intro).toContain('your games');
    expect(cls.title).toBe('Listen: a classic opening');
    expect(cls.intro).toContain('classic game');
  });

  it('a paused stage resumes with what is left; the listening stretch restarts', () => {
    const [color, , , , ghost, listen] = COMMUTE_STAGES;
    expect(remainingAfterPause(color!, 3)).toBe(7);
    expect(remainingAfterPause(color!, 12)).toBe(0);
    expect(remainingAfterPause(ghost!, 1)).toBe(2);
    expect(remainingAfterPause(listen!, 5)).toBe(16);
  });
});

describe('R31 run commands', () => {
  it('hears pause, resume and repeat', () => {
    expect(parseRunCommand('pause')).toBe('pause');
    expect(parseRunCommand('hold on a second')).toBe('pause');
    expect(parseRunCommand('resume')).toBe('resume');
    expect(parseRunCommand('unpause')).toBe('resume');
    expect(parseRunCommand('okay go on')).toBe('resume');
    expect(parseRunCommand('say again')).toBe('repeat');
    expect(parseRunCommand('repeat')).toBe('repeat');
  });

  it('ignores drill answers', () => {
    for (const t of ['dark', 'light', 'c six', '3', 'never', 'white knight', 'empty', 'knight f3', 'next']) {
      expect(parseRunCommand(t)).toBeNull();
    }
  });
});

describe('isGiveUp (testing pass)', () => {
  it('hears "don\'t know", "give up" and "pass"', () => {
    for (const t of ["I don't know", 'dont know', 'do not know', 'no idea', 'I give up', 'pass', 'dunno']) expect(isGiveUp(t)).toBe(true);
  });
  it('ignores moves, pieces and other commands', () => {
    for (const t of ['knight f3', 'pawn takes e5', 'empty', 'white knight', 'next', 'repeat', 'e4', 'passed pawn on e5'])
      expect(isGiveUp(t)).toBe(false);
  });
});

describe('silentWav', () => {
  it('is a valid 8-bit mono PCM WAV of silence', () => {
    const w = silentWav(0.5, 8000);
    const text = (a: number, n: number) => String.fromCharCode(...w.slice(a, a + n));
    const view = new DataView(w.buffer);
    expect(text(0, 4)).toBe('RIFF');
    expect(text(8, 4)).toBe('WAVE');
    expect(view.getUint32(4, true)).toBe(w.length - 8);
    expect(view.getUint32(24, true)).toBe(8000);
    expect(view.getUint32(40, true)).toBe(4000);
    expect(w.length).toBe(44 + 4000);
    expect(w.slice(44).every((b) => b === 128)).toBe(true);
    expect(silentWavDataUri(0.1).startsWith('data:audio/wav;base64,UklGR')).toBe(true);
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
    // R31: drill stages skipped.
    expect(commuteSummaryLine(commuteResult([], [true, true]))).toBe('Commute done. 2 of 2 puzzles solved.');
    expect(commuteSummaryLine(commuteResult([], [true], [false, true]))).toBe(
      'Commute done. 1 of 1 puzzle solved, and 1 of 2 squares named.',
    );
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
