import { describe, expect, it } from 'vitest';
import {
  applyEngineMove,
  applyUserMove,
  currentFen,
  dueCheckpoint,
  isEngineTurn,
  isUserTurn,
  markCheckpointDone,
  moveText,
  newBlindGame,
  resign,
  toPgn,
  type BlindGame,
} from './blindGame';

const game = (userColor: 'white' | 'black' = 'white', startFen?: string) =>
  newBlindGame({ id: 'g', userColor, engineElo: 1500, visibility: 'empty', now: Date.UTC(2026, 11, 3), startFen });

/** Play alternating moves; the side whose turn it is decides user vs engine. */
function play(g: BlindGame, ucis: string[]): BlindGame {
  for (const u of ucis) {
    if (isUserTurn(g)) {
      const r = applyUserMove(g, u);
      if (r.error) throw new Error(`${u}: ${r.error}`);
      g = r.game;
    } else g = applyEngineMove(g, u);
  }
  return g;
}

// 12 full moves of a quiet Italian (24 plies), all legal.
const ITALIAN = [
  'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6', 'e1g1', 'e8g8',
  'h2h3', 'h7h6', 'f1e1', 'a7a6', 'a2a4', 'c8e6', 'b1d2', 'f8e8', 'c4b3', 'c5b6', 'd2f1', 'd6d5',
];

describe('turns and moves', () => {
  it('user plays White, engine Black', () => {
    let g = game('white');
    expect(isUserTurn(g)).toBe(true);
    expect(applyUserMove(g, 'Ke2').error).toBe('illegal');
    const r = applyUserMove(g, 'e4');
    expect(r.error).toBeUndefined();
    g = r.game;
    expect(g.moves).toEqual([{ uci: 'e2e4', san: 'e4', by: 'user' }]);
    expect(isEngineTurn(g)).toBe(true);
    expect(applyUserMove(g, 'd4').error).toBe('not_your_turn');
    g = applyEngineMove(g, 'c7c5');
    expect(g.moves[1]).toEqual({ uci: 'c7c5', san: 'c5', by: 'engine' });
    expect(() => applyEngineMove(g, 'e7e5')).toThrow();
  });

  it('user plays Black: engine moves first', () => {
    const g = game('black');
    expect(isUserTurn(g)).toBe(false);
    expect(isEngineTurn(g)).toBe(true);
  });

  it('detects checkmate and the result', () => {
    const g = play(game('white'), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(g.status).toBe('over');
    expect(g.termination).toBe('checkmate');
    expect(g.result).toBe('0-1');
    expect(applyUserMove(g, 'a3').error).toBe('game_over');
  });

  it('detects stalemate', () => {
    // Black king a8, White queen to b6 stalemates.
    const g = newBlindGame({ id: 's', userColor: 'white', engineElo: 1500, visibility: 'normal', startFen: 'k7/8/2Q5/8/8/8/8/K7 w - - 0 1' });
    const r = applyUserMove(g, 'Qb6');
    expect(r.game.status).toBe('over');
    expect(r.game.termination).toBe('stalemate');
    expect(r.game.result).toBe('1/2-1/2');
  });

  it('detects threefold repetition', () => {
    const g = play(game('white'), ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
    expect(g.termination).toBe('repetition');
  });

  it('resign gives the point to the engine', () => {
    expect(resign(game('white')).result).toBe('0-1');
    expect(resign(game('black')).result).toBe('1-0');
  });
});

describe('checkpoints', () => {
  it('pauses after both sides have played 12 moves, until marked done', () => {
    let g = play(game('white'), ITALIAN.slice(0, 23));
    expect(dueCheckpoint(g)).toBeNull();
    g = play(g, [ITALIAN[23]!]);
    expect(g.moves).toHaveLength(24);
    expect(dueCheckpoint(g)).toBe(12);
    expect(isUserTurn(g)).toBe(false);
    expect(isEngineTurn(g)).toBe(false);
    expect(applyUserMove(g, 'Bxe6').error).toBe('checkpoint_pending');
    g = markCheckpointDone(g, 12);
    expect(dueCheckpoint(g)).toBeNull();
    expect(isUserTurn(g)).toBe(true);
    expect(markCheckpointDone(g, 12)).toBe(g);
  });

  it('a game starting with Black to move counts plies from there', () => {
    const blackFirst = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    let g = game('black', blackFirst);
    // 23 plies from here = Black has played 12 moves, White 11 more after its first.
    const line = ITALIAN.slice(1, 24);
    g = play(g, line);
    expect(dueCheckpoint(g)).toBe(12);
  });
});

describe('records', () => {
  it('writes move text and PGN', () => {
    const g = play(game('white'), ['e2e4', 'e7e5', 'g1f3']);
    expect(moveText(g)).toBe('1. e4 e5 2. Nf3');
    expect(currentFen(g)).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
    const pgn = toPgn(resign(g), new Date(2026, 11, 3));
    expect(pgn).toContain('[White "You"]');
    expect(pgn).toContain('[Black "Stockfish (1500)"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toContain('[Date "2026.12.03"]');
    expect(pgn.trim().endsWith('1. e4 e5 2. Nf3 0-1')).toBe(true);
    const blackFirst = newBlindGame({
      id: 'b',
      userColor: 'black',
      engineElo: 1500,
      visibility: 'normal',
      startFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    });
    const r = applyUserMove(blackFirst, 'c5');
    expect(moveText(r.game)).toBe('1... c5');
    expect(toPgn(r.game)).toContain('[SetUp "1"]');
  });
});
