import { describe, expect, it } from 'vitest';
import { START_FEN } from '../engine/blindGame';
import { parsePgnGames } from '../engine/repertoire';
import { seededRng } from '../engine/rng';
import { answerAt, buildListenStretch, checkFeedbackLine, pickStretch, spokenPiece, stretchCandidates } from './listenStretch';

const PGN = `[White "Morphy"]
[Black "Allies"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 1-0

[White "Short"]
[Black "Game"]
[Result "*"]

1. e4 e5 *`;

describe('listening stretch', () => {
  const games = parsePgnGames(PGN);

  it('only uses standard-start games longer than the stretch', () => {
    expect(stretchCandidates(games, 12, START_FEN).map((g) => g.headers.White)).toEqual(['Morphy']);
    expect(pickStretch(games, 40, START_FEN, seededRng(1))).toBeNull();
  });

  it('speaks move numbers on White plies, and the checks match the final position', () => {
    const s = buildListenStretch(games[0]!, 12, seededRng(3));
    expect(s.title).toBe('Morphy – Allies');
    expect(s.spoken.slice(0, 4)).toEqual(['One. e4', 'e5', 'Two. Knight f3', 'd6']);
    expect(s.spoken[8]).toBe('Five. Queen takes f3');
    expect(s.moves).toHaveLength(12);
    expect(s.checks).toHaveLength(2);
    expect(s.checks[0]!.square).not.toBe(s.checks[1]!.square);
    for (const c of s.checks) expect(c.answer).toBe(answerAt(s.fen, c.square));
    // After 6...Nf6 the Black knight stands on f6.
    expect(answerAt(s.fen, 'f6')).toBe('bN');
  });

  it('reads feedback in words', () => {
    expect(spokenPiece('wQ')).toBe('a white queen');
    expect(spokenPiece('empty')).toBe('nothing');
    expect(checkFeedbackLine({ square: 'f3', answer: 'wQ' }, 'wQ')).toBe('Right.');
    expect(checkFeedbackLine({ square: 'f3', answer: 'wQ' }, 'empty')).toBe('No, f3 has a white queen.');
    expect(checkFeedbackLine({ square: 'g4', answer: 'empty' }, null)).toBe('No, g4 has nothing.');
  });
});
