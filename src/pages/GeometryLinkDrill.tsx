import { useMemo, useState } from 'react';
import { AnswerButton } from '../components/drill/AnswerButton';
import { DrillShell } from '../components/drill/DrillShell';
import { PIECE_GLYPH, SquareGrid, type SquareMark } from '../components/SquareGrid';
import type { Square } from '../db/schema';
import { createGeometryDrill, type GeometryAnswer, type GeometryMode } from '../drills/geometryLink';
import { raysFrom } from '../engine/geometry';
import { useDrillSession } from '../hooks/useDrillSession';
import { useHotkeys } from '../hooks/useHotkeys';

const MODES: readonly { id: GeometryMode; label: string }[] = [
  { id: 'mixed', label: 'Mixed' },
  { id: 'bishop', label: 'Bishop' },
  { id: 'knight', label: 'Knight' },
];

function GeometrySession({ mode, onMode }: { mode: GeometryMode; onMode: (m: GeometryMode) => void }) {
  const def = useMemo(() => createGeometryDrill(mode), [mode]);
  const session = useDrillSession(def, {});
  const { phase, prompt, last } = session;

  const answer = (val: GeometryAnswer) => (e: KeyboardEvent) =>
    session.answer(val, { timeStamp: e.timeStamp, inputMethod: 'keyboard' });

  useHotkeys(
    {
      y: answer('yes'),
      ArrowRight: answer('yes'),
      n: answer('no'),
      ArrowLeft: answer('no'),
      ' ': () => session.advance(),
    },
    phase === 'prompt' || phase === 'feedback',
  );

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  const revealMarks: Partial<Record<Square, SquareMark>> | undefined = showMiss
    ? (() => {
        const m: Partial<Record<Square, SquareMark>> = {};
        for (const sq of raysFrom(last.prompt.a, last.prompt.piece)) {
          m[sq] = 'ray';
        }
        m[last.prompt.a] = 'endpoint';
        m[last.prompt.b] = 'endpoint';
        return m;
      })()
    : undefined;

  const toolbar = (
    <div className="flex rounded-lg bg-zinc-900 p-0.5 ring-1 ring-zinc-800">
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          data-testid={`geo-mode-${m.id}`}
          onClick={() => onMode(m.id)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            mode === m.id ? 'bg-sky-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );

  return (
    <DrillShell title="Diagonal & Knight" subtitle="Are these squares linked in one move?" session={session} toolbar={toolbar}>
      <div className="flex flex-col items-center gap-6 py-4">
        {shown && (
          <div className="flex flex-col items-center gap-1 text-center">
            <div className="text-sm font-medium uppercase tracking-widest text-zinc-400">
              <span className="mr-1.5 text-lg">{PIECE_GLYPH[shown.piece]}</span>
              {shown.piece}
            </div>
            <div
              className={`font-mono text-6xl font-bold tracking-tight md:text-7xl ${showMiss ? 'text-red-400' : ''}`}
              data-testid="geo-prompt"
            >
              {shown.a} ↔ {shown.b}
            </div>
          </div>
        )}

        <div className="flex w-full max-w-md gap-3">
          <AnswerButton
            testId="answer-no"
            hint="N / ←"
            className="bg-zinc-800 text-zinc-100 ring-1 ring-zinc-600 hover:bg-zinc-700"
            disabled={phase !== 'prompt'}
            onAnswer={(e) => session.answer('no', e)}
          >
            No
          </AnswerButton>
          <AnswerButton
            testId="answer-yes"
            hint="Y / →"
            className="bg-sky-600 text-white hover:bg-sky-500"
            disabled={phase !== 'prompt'}
            onAnswer={(e) => session.answer('yes', e)}
          >
            Yes
          </AnswerButton>
        </div>

        {showMiss && (
          <div className="flex w-full flex-col items-center gap-2">
            <p className="text-center text-sm text-zinc-300" data-testid="drill-feedback">
              {last.grade.feedback}
            </p>
            <p className="text-xs text-zinc-500">Space to continue</p>
            <div className="w-full max-w-56">
              <SquareGrid
                orientation="white"
                showCoordinates
                marks={revealMarks}
                pieces={{ [last.prompt.a]: last.prompt.piece }}
                testId="geo-reveal"
              />
            </div>
          </div>
        )}
      </div>
    </DrillShell>
  );
}

export function GeometryLinkDrill() {
  const [mode, setMode] = useState<GeometryMode>('mixed');
  return <GeometrySession key={mode} mode={mode} onMode={setMode} />;
}
