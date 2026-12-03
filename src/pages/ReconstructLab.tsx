import { useState } from 'react';
import { ReconstructionPanel } from '../components/ReconstructionPanel';
import type { ReconstructionRecord } from '../db/schema';

const LAB_FEN = 'r3k2r/pp3ppp/2n1bn2/8/3p4/2N2N2/PP3PPP/R3K2R w KQkq - 0 12';

export function ReconstructLab() {
  const [done, setDone] = useState<ReconstructionRecord | null>(null);
  const [runKey, setRunKey] = useState(0);

  return (
    <section className="flex flex-col gap-4" data-testid="reconstruct-lab">
      {done ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4" data-testid="lab-reconstruct-done">
          <h1 className="text-lg font-bold">Reconstruction Complete</h1>
          <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-300">{JSON.stringify(done, null, 2)}</pre>
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setRunKey((k) => k + 1);
            }}
            className="min-h-12 self-start rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            Reset lab
          </button>
        </div>
      ) : (
        <ReconstructionPanel key={runKey} fen={LAB_FEN} move={12} onDone={setDone} />
      )}
    </section>
  );
}
