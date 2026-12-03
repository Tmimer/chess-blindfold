// ROUND 9 ACCEPTANCE SPEC (written by Claude). Do not edit.
import { describe, expect, it } from 'vitest';
import type { BlindGameRecord, ReconstructionRecord } from '../db/schema';
import type { GameVisibility } from './blindGame';
import { blindSummary, suggestedStage } from './blindStats';

const KQK = '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1';
let n = 0;

function recon(move: number, placed: Record<string, string>, accuracy: number, skipped = false): ReconstructionRecord {
  return { move, fen: KQK, placed, accuracy, correct: 0, displaced: 0, wrong: 0, missing: 0, phantom: 0, latencyMs: 30_000, skipped };
}

function game(p: Partial<BlindGameRecord> & { visibility: GameVisibility }): BlindGameRecord {
  n++;
  return {
    id: `g${n}`,
    startedAt: n,
    userColor: 'white',
    engineElo: 1500,
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moves: [],
    reconstructions: [],
    illegalAttempts: 0,
    ...p,
  };
}

const PERFECT = { e8: 'bK', d2: 'wQ', e1: 'wK' };

describe('blindSummary', () => {
  const games = [
    game({ visibility: 'normal', result: '1-0', reconstructions: [recon(12, PERFECT, 1)] }),
    game({
      visibility: 'disks',
      userColor: 'black',
      result: '1-0',
      illegalAttempts: 2,
      reconstructions: [recon(12, { e8: 'bK', d3: 'wQ' }, 1 / 3), recon(22, {}, 0, true)],
    }),
    game({ visibility: 'disks', reconstructions: [recon(12, { e8: 'bK', d2: 'wQ' }, 2 / 3)] }),
  ];

  it('counts results from the user side', () => {
    const s = blindSummary(games);
    expect(s.games).toBe(3);
    expect(s.finished).toBe(2);
    expect([s.wins, s.draws, s.losses]).toEqual([1, 0, 1]);
    expect(s.illegalPerGame).toBe(1);
  });

  it('averages reconstructions by checkpoint and by stage, skipping skipped ones', () => {
    const s = blindSummary(games);
    expect(s.byCheckpoint[0]).toEqual({ move: 12, n: 3, accuracy: expect.closeTo(2 / 3, 6) });
    expect(s.byCheckpoint[1]).toEqual({ move: 22, n: 0, accuracy: null });
    expect(s.byCheckpoint[2]).toEqual({ move: 32, n: 0, accuracy: null });
    expect(s.byVisibility).toEqual([
      { visibility: 'normal', games: 1, avgAccuracy: 1 },
      { visibility: 'disks', games: 2, avgAccuracy: expect.closeTo(0.5, 6) },
    ]);
  });

  it('tracks which pieces get lost', () => {
    const d = blindSummary(games).decayByPiece;
    expect(d.K).toEqual({ seen: 6, lost: 2 });
    expect(d.Q).toEqual({ seen: 3, lost: 1 });
    expect(d.P).toEqual({ seen: 0, lost: 0 });
  });

  it('handles no games', () => {
    const s = blindSummary([]);
    expect(s.games).toBe(0);
    expect(s.illegalPerGame).toBeNull();
    expect(s.byVisibility).toEqual([]);
    expect(s.byCheckpoint.map((c) => c.accuracy)).toEqual([null, null, null]);
  });
});

describe('suggestedStage', () => {
  const at = (visibility: GameVisibility, scores: (number | null)[]) =>
    scores.map((s) => game({ visibility, reconstructions: s === null ? [] : [recon(12, {}, s)] }));

  it('starts at disks', () => {
    expect(suggestedStage([])).toBe('disks');
  });

  it('moves up after 3 strong games at the current stage', () => {
    expect(suggestedStage(at('disks', [0.9, 0.95, 1]))).toBe('pawns');
    expect(suggestedStage(at('disks', [0.95, 0.95]))).toBe('disks');
    expect(suggestedStage(at('disks', [0.95, null, 0.95, 0.95]))).toBe('pawns');
    expect(suggestedStage(at('empty', [1, 1, 1]))).toBe('empty');
  });

  it('moves down after 2 weak games', () => {
    expect(suggestedStage(at('pawns', [0.5, 0.6]))).toBe('disks');
    expect(suggestedStage(at('pawns', [0.6, 0.6]))).toBe('pawns');
    expect(suggestedStage(at('normal', [0.1, 0.1]))).toBe('normal');
  });

  it('only counts the trailing run at the latest stage', () => {
    expect(suggestedStage([...at('disks', [0.95, 0.95]), ...at('pawns', [0.95]), ...at('disks', [0.95])])).toBe('disks');
  });
});
