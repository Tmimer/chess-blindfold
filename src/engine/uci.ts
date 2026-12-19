// A small UCI client. Transport-agnostic: the app talks to a Web Worker
// (stockfishWorker.ts); tests talk to a fake or to a Node child process.
// Requests are serialized, so callers can fire bestMove() without coordinating.

export interface EngineTransport {
  send(command: string): void;
  /** Subscribe to output lines. Returns an unsubscribe function. */
  onLine(listener: (line: string) => void): () => void;
  terminate(): void;
}

export interface SearchInfo {
  depth: number;
  /** Centipawns from the side to move's point of view. */
  scoreCp?: number;
  /** Moves to mate (negative = being mated), side-to-move point of view. */
  mate?: number;
  pv: string[];
}

export interface BestMove {
  /** null when there is no legal move (mate or stalemate). */
  uci: string | null;
  ponder?: string;
  info: SearchInfo | null;
}

/** Stockfish's UCI_Elo range. Below the floor we cap at the floor. */
export const ENGINE_ELO_MIN = 1320;
export const ENGINE_ELO_MAX = 3190;

export function parseInfo(line: string): SearchInfo | null {
  if (!line.startsWith('info ') || !line.includes(' depth ')) return null;
  const tok = line.split(/\s+/);
  const at = (k: string) => tok.indexOf(k);
  const depth = Number(tok[at('depth') + 1]);
  if (!Number.isFinite(depth)) return null;
  const info: SearchInfo = { depth, pv: [] };
  const s = at('score');
  if (s >= 0) {
    const kind = tok[s + 1];
    const val = Number(tok[s + 2]);
    if (kind === 'cp') info.scoreCp = val;
    else if (kind === 'mate') info.mate = val;
  }
  const pv = at('pv');
  if (pv >= 0) info.pv = tok.slice(pv + 1);
  return info;
}

export function parseBestMove(line: string): { uci: string | null; ponder?: string } | null {
  const m = /^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/.exec(line.trim());
  if (!m) return null;
  const uci = m[1] === '(none)' || m[1] === '0000' ? null : m[1]!;
  return m[2] ? { uci, ponder: m[2] } : { uci };
}

export class UciEngine {
  private queue: Promise<unknown> = Promise.resolve();
  private ready = false;
  private timedOut = false;

  /** True once a request has timed out: don't reuse this engine. */
  get failed(): boolean {
    return this.timedOut;
  }

  constructor(private readonly transport: EngineTransport) {}

  /** Wait for a line matching `pred`, after sending `commands`. */
  private request<T>(commands: readonly string[], pred: (line: string) => T | undefined, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        // Its answer may still arrive and would be taken for the next request's, so this engine
        // is done for: getEngine() starts a new one (a phone waking from sleep gets here).
        this.timedOut = true;
        reject(new Error(`UCI timeout after ${timeoutMs} ms waiting on: ${commands.join(' | ')}`));
      }, timeoutMs);
      const off = this.transport.onLine((line) => {
        const r = pred(line);
        if (r !== undefined) {
          clearTimeout(timer);
          off();
          resolve(r);
        }
      });
      for (const c of commands) this.transport.send(c);
    });
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** `uci` -> `uciok`, `isready` -> `readyok`. Safe to call more than once. */
  init(timeoutMs = 15_000): Promise<void> {
    return this.enqueue(async () => {
      if (this.ready) return;
      await this.request(['uci'], (l) => (l.trim() === 'uciok' ? true : undefined), timeoutMs);
      await this.isReady(timeoutMs);
      this.ready = true;
    });
  }

  private isReady(timeoutMs = 15_000): Promise<true> {
    return this.request(['isready'], (l) => (l.trim() === 'readyok' ? true : undefined), timeoutMs);
  }

  /** Limit strength to `elo` (clamped to Stockfish's range), or full strength when null. */
  setStrength(elo: number | null): Promise<void> {
    return this.enqueue(async () => {
      if (elo === null) {
        this.transport.send('setoption name UCI_LimitStrength value false');
      } else {
        const e = Math.round(Math.min(ENGINE_ELO_MAX, Math.max(ENGINE_ELO_MIN, elo)));
        this.transport.send('setoption name UCI_LimitStrength value true');
        this.transport.send(`setoption name UCI_Elo value ${e}`);
      }
      await this.isReady();
    });
  }

  newGame(): Promise<void> {
    return this.enqueue(async () => {
      this.transport.send('ucinewgame');
      await this.isReady();
    });
  }

  /** Search `fen` and return the best move. */
  bestMove(fen: string, opts: { movetimeMs?: number; depth?: number } = {}): Promise<BestMove> {
    return this.enqueue(async () => {
      let last: SearchInfo | null = null;
      const go = opts.depth !== undefined ? `go depth ${opts.depth}` : `go movetime ${opts.movetimeMs ?? 500}`;
      const budget = (opts.movetimeMs ?? 2000) + 30_000;
      const r = await this.request([`position fen ${fen}`, go], (line) => {
        const info = parseInfo(line);
        if (info) last = info;
        return parseBestMove(line) ?? undefined;
      }, budget);
      return { ...r, info: last };
    });
  }

  quit(): void {
    try {
      this.transport.send('quit');
    } finally {
      this.transport.terminate();
    }
  }
}
