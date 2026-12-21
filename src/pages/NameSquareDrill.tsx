import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DrillWithReview } from '../components/DrillReview';
import { SquareKeypad } from '../components/drill/SquareKeypad';
import { DrillShell } from '../components/drill/DrillShell';
import { PerspectiveFrame } from '../components/drill/PerspectiveCue';
import { SquareGrid, type SquareMark } from '../components/SquareGrid';
import type { InputMethod, Square } from '../db/schema';
import { nameSquareDrill, type NamePrompt } from '../drills/nameSquare';
import { nameSquarePromptFrom, withReview } from '../drills/review';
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
  /** M7: a review session asks these missed squares first. */
  review?: readonly NamePrompt[];
}

export function NameSquareView({
  options = {},
  title = 'Name the Square',
  subtitle = 'Type or tap file + rank. No labels.',
  toolbar,
  showSummary = true,
  review,
}: NameSquareViewProps) {
  const def = useMemo(() => (review ? withReview(nameSquareDrill, review) : nameSquareDrill), [review]);
  const session = useDrillSession(def, options);
  const { phase, prompt, last } = session;
  const voiceBar = useDrillVoice({
    def,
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
        <SquareKeypad idPrefix="name" entry={entry} disabled={phase !== 'prompt'} onKey={press} />
      </div>
    </DrillShell>
  );
}

export function NameSquareDrill() {
  return (
    <DrillWithReview
      drill="name_square"
      fromSource={nameSquarePromptFrom}
      render={(review, onRestart) => (
        <NameSquareView review={review ?? undefined} options={review ? { reps: review.length, onRestart } : undefined} />
      )}
    />
  );
}
