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

let shared: Promise<UciEngine> | null = null;

/** One engine per app, started on first use. */
export function getEngine(): Promise<UciEngine> {
  if (!shared) {
    shared = (async () => {
      const engine = new UciEngine(workerTransport());
      await engine.init();
      return engine;
    })().catch((e) => {
      shared = null;
      throw e;
    });
  }
  return shared;
}
