import { describe, expect, it } from 'vitest';
import { START_FEN } from '../engine/blindGame';
import { parsePgnGames } from '../engine/repertoire';
import { seededRng } from '../engine/rng';
import {
  answerAt,
  buildListenStretch,
  checkFeedbackLine,
  classicsStretchEntries,
  libraryStretchEntries,
  pickStretch,
  pickStretchFromPool,
  selectStretchPool,
  spokenPiece,
  stretchCandidates,
  stretchTitle,
} from './listenStretch';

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

  it('M7: selects from Replay library entries, ignores builtIn/short/custom-FEN/invalid games, and falls back gracefully', () => {
    const userLongPgn = `[White "Alice"]
[Black "Bob"]
[Result "*"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 *

[White "CustomStart"]
[Black "Fragment"]
[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]

1... c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O *

[White "TooShort"]
[Black "Game"]

1. c4 e5 2. Nc3 Nf6 *`;

    const headerlessPgn = `1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O *`;

    const lib = libraryStretchEntries([
      { name: 'Classic games', pgn: PGN, builtIn: true }, // excluded from user library
      { name: 'My QGD.pgn', pgn: userLongPgn },
      { name: 'Sicilian Najdorf', pgn: headerlessPgn },
      { name: 'Broken.pgn', pgn: 'not a valid pgn at all 99. Zz9' },
    ]);
    const classics = classicsStretchEntries(PGN);

    // 4 parsed user games total (QGD, CustomStart, TooShort, Najdorf); only 2 fit 16 plies from START_FEN.
    expect(lib).toHaveLength(4);
    const libSel = selectStretchPool({ source: 'library', library: lib, classics, plies: 16, startFen: START_FEN });
    expect(libSel.libraryEligible).toBe(2);
    expect(libSel.fellBackToClassics).toBe(false);
    expect(libSel.pool.every((e) => e.source === 'library')).toBe(true);

    // Headerless game uses its entry name instead of "? – ?".
    const headerlessGame = lib.find((e) => e.entryName === 'Sicilian Najdorf')!;
    expect(stretchTitle(headerlessGame.game, headerlessGame.entryName)).toBe('Sicilian Najdorf');
    const built = buildListenStretch(headerlessGame.game, 16, seededRng(2), 2, {
      source: 'library',
      entryName: 'Sicilian Najdorf',
    });
    expect(built.title).toBe('Sicilian Najdorf');
    expect(built.source).toBe('library');

    // 'all' combines qualifying user games + classics (Morphy has 16 plies so fails > 16; fits > 12).
    const allSel = selectStretchPool({ source: 'all', library: lib, classics, plies: 12, startFen: START_FEN });
    expect(allSel.libraryEligible).toBe(2);
    expect(allSel.classicsEligible).toBe(1);
    expect(allSel.pool).toHaveLength(3);

    // 'classics' excludes user games.
    const clsSel = selectStretchPool({ source: 'classics', library: lib, classics, plies: 12, startFen: START_FEN });
    expect(clsSel.pool).toHaveLength(1);
    expect(clsSel.pool[0]!.source).toBe('classics');

    // 'library' with no qualifying user games falls back to classics cleanly.
    const fallback = pickStretchFromPool({ source: 'library', library: [], classics, plies: 12, startFen: START_FEN, rng: seededRng(1) });
    expect(fallback).not.toBeNull();
    expect(fallback!.source).toBe('classics');
    expect(fallback!.fellBackToClassics).toBe(true);
    expect(fallback!.title).toBe('Morphy – Allies');
  });
});
