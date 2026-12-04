import { describe, expect, it } from 'vitest';
import { START_FEN } from './blindGame';
import { gradeCandidateMove, type CandidateEngine } from './candidate';
import type { BestMove } from './uci';

function fakeEngine(answers: Record<string, BestMove>): CandidateEngine & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    bestMove: async (fen) => {
      calls.push(fen);
      const a = answers[fen.split(' ').slice(0, 2).join(' ')];
      if (!a) throw new Error(`unexpected ${fen}`);
      return a;
    },
  };
}

const info = (scoreCp?: number, mate?: number) => ({ depth: 12, scoreCp, mate, pv: [] });

describe('gradeCandidateMove', () => {
  it('reuses the best score when the user finds the best move', async () => {
    const e = fakeEngine({ [START_FEN.split(' ').slice(0, 2).join(' ')]: { uci: 'e2e4', info: info(30) } });
    const r = await gradeCandidateMove(e, START_FEN, 'e2e4');
    expect(r).toMatchObject({ grade: 'best', loss: 0, best: 'e2e4', bestSan: 'e4', playedSan: 'e4' });
    expect(e.calls).toHaveLength(1);
  });

  it('negates the score after a different move', async () => {
    const e = fakeEngine({
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w': { uci: 'e2e4', info: info(30) },
      'rnbqkbnr/pppppppp/8/8/8/7P/PPPPPPP1/RNBQKBNR b': { uci: 'e7e5', info: info(20) },
    });
    const r = await gradeCandidateMove(e, START_FEN, 'h2h3');
    expect(r).toMatchObject({ grade: 'good', loss: 50, playedSan: 'h3' });
  });

  it('scores a mating move without asking the engine again', async () => {
    const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    const e = fakeEngine({
      '6k1/5ppp/8/8/8/8/8/R5K1 w': { uci: 'a1a8', info: info(undefined, 1) },
      '6k1/5ppp/8/8/8/8/8/R4K2 b': { uci: 'g8f8', info: info(0) },
    });
    const r = await gradeCandidateMove(e, fen, 'a1a8');
    expect(r.grade).toBe('best');
    expect(e.calls).toHaveLength(1);
    const r2 = await gradeCandidateMove(e, fen, 'g1f1');
    expect(r2.grade).toBe('mistake');
  });
});
