// Dev page (not in the nav): #/lab/board. Exercises ChessBoard visibility, orientation,
// marks and square selection. Handy when building Ghost-Ply and Pillar 3.
import { useState } from 'react';
import { ChessBoard, type Visibility } from '../components/ChessBoard';
import type { Orientation, Square } from '../db/schema';
import { getEngine } from '../engine/stockfishWorker';

const FEN = 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1K1R3R w - - 0 21';
const VIS: Visibility[] = ['normal', 'disks', 'pawns', 'empty'];

export function BoardLab() {
  const [vis, setVis] = useState<Visibility>('normal');
  const [orientation, setOrientation] = useState<Orientation>('white');
  const [picked, setPicked] = useState<Square[]>([]);
  const [engineOut, setEngineOut] = useState('');
  const askEngine = async () => {
    setEngineOut('thinking…');
    try {
      const engine = await getEngine();
      await engine.setStrength(1500);
      const t0 = performance.now();
      const r = await engine.bestMove(FEN, { movetimeMs: 400 });
      setEngineOut(`${r.uci} (depth ${r.info?.depth ?? '?'}, ${Math.round(performance.now() - t0)} ms)`);
    } catch (e) {
      setEngineOut(`error: ${String(e)}`);
    }
  };
  return (
    <section className="flex flex-col gap-3" data-testid="board-lab">
      <h1 className="text-xl font-bold">Board lab</h1>
      <div className="flex flex-wrap gap-2 text-sm">
        {VIS.map((v) => (
          <button key={v} type="button" onClick={() => setVis(v)} className={`rounded px-2 py-1 ${v === vis ? 'bg-sky-600' : 'bg-zinc-800'}`}>
            {v}
          </button>
        ))}
        <button type="button" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} className="rounded bg-zinc-800 px-2 py-1">
          flip ({orientation})
        </button>
        <button type="button" onClick={() => void askEngine()} className="rounded bg-zinc-800 px-2 py-1" data-testid="lab-engine">
          engine move
        </button>
        <span data-testid="lab-engine-out" className="self-center text-zinc-400">
          {engineOut}
        </span>
      </div>
      <div className="w-full max-w-[min(92vw,60vh)]">
        <ChessBoard
          fen={FEN}
          orientation={orientation}
          visibility={vis}
          lastMove={['d1', 'c1']}
          marks={Object.fromEntries(picked.map((s) => [s, 'selected']))}
          onSquareSelect={(sq) => setPicked((p) => [...p.slice(-1), sq])}
          testId="lab-board"
        />
      </div>
      <p className="text-sm text-zinc-400" data-testid="lab-picked">
        picked: {picked.join(', ') || '–'}
      </p>
    </section>
  );
}
