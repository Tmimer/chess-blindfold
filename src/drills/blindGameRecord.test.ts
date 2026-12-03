import { describe, expect, it } from 'vitest';
import { applyEngineMove, applyUserMove, markCheckpointDone, newBlindGame, resign } from '../engine/blindGame';
import { blindGameFromRecord, canResumeBlindGame, recordFromBlindGame } from './blindGameRecord';

describe('blindGameRecord helpers', () => {
  it('round-trips an in-progress and finished blind game', () => {
    let g = newBlindGame({ id: 'bg1', userColor: 'white', engineElo: 1400, visibility: 'disks', now: 1000 });
    g = applyUserMove(g, 'e4').game;
    g = applyEngineMove(g, 'e7e5');
    g = markCheckpointDone(g, 12);
    const rec = recordFromBlindGame(
      g,
      [{ move: 12, fen: 'fen', placed: {}, accuracy: 1, correct: 3, displaced: 0, wrong: 0, missing: 0, phantom: 0, latencyMs: 500, skipped: false }],
      2,
    );
    expect(rec.endedAt).toBeUndefined();
    expect(canResumeBlindGame(rec, 2000)).toBe(true);
    expect(canResumeBlindGame(rec, 1000 + 25 * 3600 * 1000)).toBe(false);

    const restored = blindGameFromRecord(rec);
    expect(restored.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(restored.moves.map((m) => m.by)).toEqual(['user', 'engine']);
    expect(restored.checkpointsDone).toEqual([12]);
    expect(restored.status).toBe('playing');

    const ended = resign(restored);
    const endedRec = recordFromBlindGame(ended, rec.reconstructions, 2, 5000);
    expect(endedRec.result).toBe('0-1');
    expect(endedRec.termination).toBe('resign');
    expect(endedRec.endedAt).toBe(5000);
    expect(canResumeBlindGame(endedRec, 6000)).toBe(false);
  });
});
