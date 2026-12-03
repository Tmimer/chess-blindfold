import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isCheckmateAfter, playUci } from './chess';
import { UciEngine, parseBestMove, parseInfo, type EngineTransport } from './uci';

/** Scripted fake: replies to commands with canned lines. */
function fakeTransport(reply: (cmd: string) => string[]): EngineTransport & { sent: string[] } {
  const listeners = new Set<(l: string) => void>();
  const sent: string[] = [];
  return {
    sent,
    send(cmd) {
      sent.push(cmd);
      queueMicrotask(() => {
        for (const line of reply(cmd)) for (const l of [...listeners]) l(line);
      });
    },
    onLine(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    terminate() {},
  };
}

describe('UCI parsing', () => {
  it('parses info and bestmove lines', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 1 score cp -35 nodes 1 pv e7e5 g1f3')).toEqual({
      depth: 12,
      scoreCp: -35,
      pv: ['e7e5', 'g1f3'],
    });
    expect(parseInfo('info depth 5 score mate -2 pv a1a2')).toMatchObject({ mate: -2 });
    expect(parseInfo('info string NNUE evaluation enabled')).toBeNull();
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toEqual({ uci: 'e2e4', ponder: 'e7e5' });
    expect(parseBestMove('bestmove e7e8q')).toEqual({ uci: 'e7e8q' });
    expect(parseBestMove('bestmove (none)')).toEqual({ uci: null });
    expect(parseBestMove('readyok')).toBeNull();
  });
});

describe('UciEngine (fake transport)', () => {
  const engineReplies = (cmd: string): string[] => {
    if (cmd === 'uci') return ['id name Fake', 'uciok'];
    if (cmd === 'isready') return ['readyok'];
    if (cmd.startsWith('go')) return ['info depth 1 score cp 20 pv g1f3', 'info depth 2 score cp 25 pv e2e4 e7e5', 'bestmove e2e4 ponder e7e5'];
    return [];
  };

  it('initialises, limits strength and searches', async () => {
    const t = fakeTransport(engineReplies);
    const e = new UciEngine(t);
    await e.init();
    await e.init(); // idempotent
    await e.setStrength(900); // clamped up to 1320
    const r = await e.bestMove('fen-here', { movetimeMs: 100 });
    expect(r).toEqual({ uci: 'e2e4', ponder: 'e7e5', info: { depth: 2, scoreCp: 25, pv: ['e2e4', 'e7e5'] } });
    expect(t.sent.filter((c) => c === 'uci')).toHaveLength(1);
    expect(t.sent).toContain('setoption name UCI_Elo value 1320');
    expect(t.sent).toContain('position fen fen-here');
    expect(t.sent).toContain('go movetime 100');
  });

  it('serializes concurrent searches', async () => {
    const t = fakeTransport(engineReplies);
    const e = new UciEngine(t);
    await Promise.all([e.bestMove('A', { depth: 3 }), e.bestMove('B', { depth: 3 })]);
    const order = t.sent.filter((c) => c.startsWith('position') || c.startsWith('go'));
    expect(order).toEqual(['position fen A', 'go depth 3', 'position fen B', 'go depth 3']);
  });

  it('times out instead of hanging', async () => {
    const e = new UciEngine(fakeTransport(() => []));
    await expect(e.init(50)).rejects.toThrow(/timeout/);
  });
});

const ENGINE = 'node_modules/stockfish/bin/stockfish-19-lite-single.js';

describe.skipIf(!existsSync(ENGINE))('real Stockfish (Node child process)', () => {
  it('finds a mate in one at limited strength', async () => {
    const child = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'ignore'] });
    const listeners = new Set<(l: string) => void>();
    let buf = '';
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        for (const l of [...listeners]) l(line);
      }
    });
    const engine = new UciEngine({
      send: (c) => child.stdin.write(`${c}\n`),
      onLine: (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      terminate: () => child.kill(),
    });
    try {
      await engine.init();
      await engine.setStrength(1500);
      await engine.newGame();
      // After 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6??, White mates with Qxf7#.
      const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
      const r = await engine.bestMove(fen, { depth: 6 });
      expect(r.uci).toBe('h5f7');
      expect(isCheckmateAfter(playUci(fen, r.uci!).fenAfter)).toBe(true);
      const none = await engine.bestMove(playUci(fen, 'h5f7').fenAfter, { depth: 1 });
      expect(none.uci).toBeNull();
    } finally {
      engine.quit();
    }
  }, 30_000);
});
