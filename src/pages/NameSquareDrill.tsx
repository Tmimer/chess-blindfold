import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AnswerButton } from '../components/drill/AnswerButton';
import { DrillShell } from '../components/drill/DrillShell';
import { PerspectiveFrame } from '../components/drill/PerspectiveCue';
import { SquareGrid, type SquareMark } from '../components/SquareGrid';
import type { InputMethod, Square } from '../db/schema';
import { nameSquareDrill } from '../drills/nameSquare';
import { EMPTY_ENTRY, enterSquareKey, formatEntry, type EntryState } from '../drills/squareEntry';
import { FILES, RANKS } from '../engine/geometry';
import { parseSpokenSquare } from '../engine/voice';
import { useDrillSession, type DrillSessionOptions } from '../hooks/useDrillSession';
import { useDrillVoice } from '../hooks/useDrillVoice';
import { useHotkeys } from '../hooks/useHotkeys';

export interface NameSquareViewProps {
  options?: DrillSessionOptions;
  title?: string;
  subtitle?: ReactNode;
  toolbar?: ReactNode;
  showSummary?: boolean;
}

export function NameSquareView({
  options = {},
  title = 'Name the Square',
  subtitle = 'Type or tap file + rank. No labels.',
  toolbar,
  showSummary = true,
}: NameSquareViewProps) {
  const session = useDrillSession(nameSquareDrill, options);
  const { phase, prompt, last } = session;
  const voiceBar = useDrillVoice({
    def: nameSquareDrill,
    session,
    parse: parseSpokenSquare,
  });

  const entryRef = useRef<EntryState>(EMPTY_ENTRY);
  const [entry, setEntry] = useState<EntryState>(EMPTY_ENTRY);

  // Layout effect: clears before the prompt can paint, so it never wipes a key typed after.
  useLayoutEffect(() => {
    entryRef.current = EMPTY_ENTRY;
    setEntry(EMPTY_ENTRY);
  }, [prompt]);

  const press = (key: string, e: { timeStamp: number; inputMethod: InputMethod }) => {
    if (phase !== 'prompt') return;
    const next = enterSquareKey(entryRef.current, key, (sq) => session.answer(sq, e));
    entryRef.current = next;
    setEntry(next);
  };

  const hotkeyMap: Record<string, (e: KeyboardEvent) => void> = {
    ' ': () => session.advance(),
    Backspace: (e) => press('Backspace', { timeStamp: e.timeStamp, inputMethod: 'keyboard' }),
    Escape: (e) => press('Escape', { timeStamp: e.timeStamp, inputMethod: 'keyboard' }),
  };
  for (const f of FILES) {
    hotkeyMap[f] = (e) => press(f, { timeStamp: e.timeStamp, inputMethod: 'keyboard' });
  }
  for (const r of RANKS) {
    hotkeyMap[r] = (e) => press(r, { timeStamp: e.timeStamp, inputMethod: 'keyboard' });
  }

  useHotkeys(hotkeyMap, phase === 'prompt' || phase === 'feedback');

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  const marks: Partial<Record<Square, SquareMark>> | undefined = showMiss
    ? { [last.prompt.square]: 'correct', [last.answer]: 'wrong' }
    : shown
      ? { [shown.square]: 'target' }
      : undefined;

  return (
    <DrillShell title={title} subtitle={subtitle} session={session} toolbar={toolbar} voiceBar={voiceBar} showSummary={showSummary}>
      <div className="flex flex-col items-center gap-2">
        {shown && (
          <PerspectiveFrame orientation={shown.orientation} boardMaxWidth="min(92vw, 50vh)">
            <SquareGrid orientation={shown.orientation} testId="name-board" marks={marks} />
          </PerspectiveFrame>
        )}
        <div
          className={`font-mono text-4xl font-bold tracking-widest md:text-5xl ${showMiss ? 'text-red-400' : ''}`}
          data-testid="name-entry"
        >
          {formatEntry(entry)}
        </div>
        <p className="min-h-6 text-center text-sm text-zinc-300" data-testid="drill-feedback">
          {showMiss ? last.grade.feedback : ''}
        </p>
        <div className="flex w-full max-w-md flex-col gap-1.5">
          <div className="flex gap-1">
            {FILES.map((f) => (
              <AnswerButton
                key={f}
                size="sm"
                testId={`name-file-${f}`}
                disabled={phase !== 'prompt'}
                className={`bg-zinc-800 text-zinc-100 hover:bg-zinc-700 ${entry.file === f ? 'ring-2 ring-sky-400' : ''}`}
                onAnswer={(e) => press(f, e)}
              >
                {f}
              </AnswerButton>
            ))}
          </div>
          <div className="flex gap-1">
            {RANKS.map((r) => (
              <AnswerButton
                key={r}
                size="sm"
                testId={`name-rank-${r}`}
                disabled={phase !== 'prompt' || entry.file === null}
                className="bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
                onAnswer={(e) => press(r, e)}
              >
                {r}
              </AnswerButton>
            ))}
          </div>
        </div>
      </div>
    </DrillShell>
  );
}

export function NameSquareDrill() {
  return <NameSquareView />;
}
