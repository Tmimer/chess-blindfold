import { describe, expect, it } from 'vitest';
import { applyUserMove, currentFen, newBlindGame, type BlindGame } from '../engine/blindGame';
import { pieceAt } from '../engine/chess';
import { seededRng } from '../engine/rng';
import {
  gameOverLine,
  pickVoiceChecks,
  voiceCheckpointDone,
  voiceCheckpointIntro,
  voiceCheckpointRecord,
  voiceChecksRight,
  voiceGameStartLine,
} from './voiceGame';
import { isValidReconstruction } from '../db/backup';

function played(moves: string[]): BlindGame {
  // Both sides typed as "user" moves is fine for building a position; flip userColor each ply.
  let g = newBlindGame({ id: 't', userColor: 'white', engineElo: 1500, visibility: 'empty', now: 0 });
  for (const m of moves) {
    const res = applyUserMove({ ...g, userColor: g.moves.length % 2 === 0 ? 'white' : 'black' }, m);
    if (res.error) throw new Error(`${m}: ${res.error}`);
    g = { ...res.game, userColor: 'white' };
  }
  return g;
}

describe('pickVoiceChecks', () => {
  const g = played(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6']);

  it('asks 3 distinct squares, each answered from the current position', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const checks = pickVoiceChecks(g, seededRng(seed));
      expect(checks).toHaveLength(3);
      expect(new Set(checks.map((c) => c.square)).size).toBe(3);
      for (const c of checks) expect(c.answer).toBe(pieceAt(currentFen(g), c.square) ?? 'empty');
    }
  });

  it('nothing to ask before any move', () => {
    expect(pickVoiceChecks(played([]), seededRng(1))).toEqual([]);
  });
});

describe('voiceCheckpointRecord', () => {
  it('is a skipped reconstruction carrying the spoken checks', () => {
    const rec = voiceCheckpointRecord(
      12,
      'fen',
      [
        { square: 'e5', answer: 'bP' },
        { square: 'f3', answer: 'wN' },
        { square: 'd4', answer: 'empty' },
      ],
      ['bP', 'empty', null],
      9000,
    );
    expect(rec).toMatchObject({ move: 12, skipped: true, accuracy: 0, latencyMs: 9000 });
    expect(rec.voice).toEqual([
      { square: 'e5', expected: 'bP', answer: 'bP' },
      { square: 'f3', expected: 'wN', answer: 'empty' },
      { square: 'd4', expected: 'empty', answer: null },
    ]);
    expect(voiceChecksRight(rec.voice!)).toBe(1);
    expect(voiceCheckpointDone(rec.voice!)).toBe('1 of 3 right. Back to the game.');
    expect(isValidReconstruction(rec)).toBe(true);
  });
});

describe('spoken lines', () => {
  it('start, checkpoint and game over', () => {
    expect(voiceGameStartLine('white')).toBe('You play White. Your move.');
    expect(voiceGameStartLine('black', 'e4')).toBe('You play Black. Stockfish plays e4.');
    expect(voiceCheckpointIntro(12, 3)).toBe('Checkpoint, move 12. 3 squares.');
    expect(gameOverLine({ userColor: 'black', result: '0-1', termination: 'checkmate' })).toBe('Checkmate. You win.');
    expect(gameOverLine({ userColor: 'white', result: '0-1', termination: 'checkmate' })).toBe('Checkmate. Stockfish wins.');
    expect(gameOverLine({ userColor: 'white', result: '0-1', termination: 'resign' })).toBe('You resigned. Stockfish wins.');
    expect(gameOverLine({ userColor: 'white', result: '1/2-1/2', termination: 'stalemate' })).toBe('Stalemate. Draw.');
  });
});
