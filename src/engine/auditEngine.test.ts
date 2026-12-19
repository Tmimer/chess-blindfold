// White-box audit (2026-12-19): an engine that stopped answering (a phone asleep mid-search) must
// not poison the next request with its late reply, and "Retry" must get a working one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engineSource } from './stockfishWorker';
import { UciEngine, type EngineTransport } from './uci';

class Fake implements EngineTransport {
  static made: Fake[] = [];
  private listeners = new Set<(l: string) => void>();
  terminated = false;
  /** Silent engines swallow `go`; dead ones swallow everything. */
  constructor(private mode: 'ok' | 'silent' | 'dead') {
    Fake.made.push(this);
  }
  say(line: string) {
    for (const l of [...this.listeners]) l(line);
  }
  send(cmd: string) {
    if (this.mode === 'dead') return;
    queueMicrotask(() => {
      if (cmd === 'uci') this.say('uciok');
      else if (cmd === 'isready') this.say('readyok');
      else if (cmd.startsWith('go') && this.mode === 'ok') this.say('bestmove e2e4');
    });
  }
  onLine(l: (line: string) => void) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  terminate() {
    this.terminated = true;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  Fake.made = [];
});
afterEach(() => vi.useRealTimers());

const source = (...modes: ('ok' | 'silent' | 'dead')[]) => engineSource(() => new UciEngine(new Fake(modes.shift() ?? 'ok')));

describe('engineSource', () => {
  it('shares one engine between callers', async () => {
    const get = source('ok');
    const [a, b] = await Promise.all([get(), get()]);
    expect(a).toBe(b);
    expect(Fake.made).toHaveLength(1);
  });

  it('replaces an engine whose search timed out, for every waiting caller, and stops the old one', async () => {
    const get = source('silent', 'ok');
    const first = await get();
    const search = expect(first.bestMove('A', { movetimeMs: 10 })).rejects.toThrow(/timeout/);
    await vi.advanceTimersByTimeAsync(31_000);
    await search;
    expect(first.failed).toBe(true);
    const [x, y] = await Promise.all([get(), get()]);
    expect(x).toBe(y);
    expect(x).not.toBe(first);
    expect(Fake.made).toHaveLength(2);
    expect(Fake.made[0]!.terminated).toBe(true);
    // The old engine's late answer reaches nobody.
    const answer = x.bestMove('B', { movetimeMs: 10 });
    Fake.made[0]!.say('bestmove a1a1');
    expect((await answer).uci).toBe('e2e4');
  });

  it('a failed start can be retried', async () => {
    const get = source('dead', 'ok');
    const start = expect(get()).rejects.toThrow(/timeout/);
    await vi.advanceTimersByTimeAsync(16_000);
    await start;
    expect(Fake.made[0]!.terminated).toBe(true);
    expect((await get()).failed).toBe(false);
  });
});
