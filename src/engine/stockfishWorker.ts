// Browser transport: Stockfish 19 lite (single-threaded WASM) in a Web Worker.
// The worker script and its .wasm are copied to public/engine by `npm run engine:copy`.

import { UciEngine, type EngineTransport } from './uci';

export function workerTransport(url = `${import.meta.env.BASE_URL}engine/stockfish.js`): EngineTransport {
  const worker = new Worker(url);
  const listeners = new Set<(line: string) => void>();
  worker.onmessage = (e: MessageEvent) => {
    if (typeof e.data !== 'string') return; // download-progress objects etc.
    for (const l of [...listeners]) l(e.data);
  };
  return {
    send: (c) => worker.postMessage(c),
    onLine: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    terminate: () => worker.terminate(),
  };
}

/**
 * One engine at a time, started on first use. An engine that failed to start, or timed out
 * later, is shut down and the next call starts a fresh one, so "Retry" can actually work.
 */
export function engineSource(create: () => UciEngine): () => Promise<UciEngine> {
  let shared: Promise<UciEngine> | null = null;
  return async function get(): Promise<UciEngine> {
    const existing = shared;
    if (existing) {
      const engine = await existing;
      if (!engine.failed) return engine;
      // Several callers may land here together; only the first retires it.
      if (shared === existing) {
        shared = null;
        engine.quit();
      }
      return get();
    }
    const engine = create();
    const mine = engine.init().then(() => engine);
    shared = mine;
    try {
      return await mine;
    } catch (e) {
      if (shared === mine) {
        shared = null;
        engine.quit();
      }
      throw e;
    }
  };
}

export const getEngine = engineSource(() => new UciEngine(workerTransport()));
