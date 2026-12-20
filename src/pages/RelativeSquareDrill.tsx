import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnswerButton } from '../components/drill/AnswerButton';
import { DrillShell } from '../components/drill/DrillShell';
import { PerspectiveFrame } from '../components/drill/PerspectiveCue';
import { SquareGrid } from '../components/SquareGrid';
import type { InputMethod } from '../db/schema';
import { DrillWithReview } from '../components/DrillReview';
import { createRelativeSquareDrill, type RelativePrompt } from '../drills/relativeSquare';
import { relativePromptFrom, withReview } from '../drills/review';
import { EMPTY_ENTRY, enterSquareKey, formatEntry, type EntryState } from '../drills/squareEntry';
import { FILES, RANKS } from '../engine/geometry';
import { parseSpokenSquare } from '../engine/voice';
import { useDrillSession, type DrillSessionOptions } from '../hooks/useDrillSession';
import { useDrillVoice } from '../hooks/useDrillVoice';
import { useHotkeys } from '../hooks/useHotkeys';

export interface RelativeSquareViewProps {
  options?: DrillSessionOptions;
  title?: string;
  subtitle?: ReactNode;
  toolbar?: ReactNode;
  showSummary?: boolean;
  /** R32: a review session asks these first. */
  review?: readonly RelativePrompt[];
}

export function RelativeSquareView({
  options = {},
  title = 'Relative Square',
  subtitle = "A square named from one side's point of view. Type or say its real name. No board.",
  toolbar,
  showSummary = true,
  review,
}: RelativeSquareViewProps) {
  const def = useMemo(() => (review ? withReview(createRelativeSquareDrill(), review) : createRelativeSquareDrill()), [review]);
  const session = useDrillSession(def, options);
  const { phase, prompt, last } = session;
  const voiceBar = useDrillVoice({ def, session, parse: parseSpokenSquare });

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

  const kb = (e: KeyboardEvent) => ({ timeStamp: e.timeStamp, inputMethod: 'keyboard' as const });
  const hotkeys: Record<string, (e: KeyboardEvent) => void> = {
    ' ': () => session.advance(),
    Backspace: (e) => press('Backspace', kb(e)),
    Escape: (e) => press('Escape', kb(e)),
  };
  for (const k of [...FILES, ...RANKS]) hotkeys[k] = (e) => press(k, kb(e));
  useHotkeys(hotkeys, phase === 'prompt' || phase === 'feedback');

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  return (
    <DrillShell title={title} subtitle={subtitle} session={session} toolbar={toolbar} voiceBar={voiceBar} showSummary={showSummary}>
      <div className="flex flex-col items-center gap-3 py-2">
        {shown && (
          <div className="flex flex-col items-center gap-2 text-center">
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold tracking-wider ${
                shown.side === 'white' ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-950 text-zinc-100 ring-1 ring-zinc-400'
              }`}
            >
              {shown.side.toUpperCase()}&apos;S VIEW
            </span>
            <div
              className={`text-2xl font-bold leading-snug md:text-4xl ${showMiss ? 'text-red-400' : ''}`}
              data-testid="relative-prompt"
              data-side={shown.side}
              data-kind={shown.kind}
              data-square={shown.square}
            >
              {shown.text}
            </div>
          </div>
        )}

        <div className={`font-mono text-4xl font-bold tracking-widest ${showMiss ? 'text-red-400' : ''}`} data-testid="relative-entry">
          {showMiss ? last.answer : formatEntry(entry)}
        </div>

        {showMiss ? (
          <div className="flex w-full flex-col items-center gap-2">
            <p className="text-center text-sm text-zinc-300" data-testid="drill-feedback">
              {last.grade.feedback}
            </p>
            <p className="text-xs text-zinc-500">Space to continue</p>
            {/* The reveal is drawn from the prompt's side, so the answer sits where that player sees it. */}
            <PerspectiveFrame orientation={last.prompt.side} boardMaxWidth="min(60vw, 224px)">
              <SquareGrid
                orientation={last.prompt.side}
                showCoordinates
                marks={{ [last.answer]: 'wrong', [last.prompt.square]: 'correct' }}
                testId="relative-reveal"
              />
            </PerspectiveFrame>
          </div>
        ) : (
          <div className="flex w-full max-w-md flex-col gap-1.5">
            <div className="flex gap-1">
              {FILES.map((f) => (
                <AnswerButton
                  key={f}
                  size="sm"
                  testId={`relative-file-${f}`}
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
                  testId={`relative-rank-${r}`}
                  disabled={phase !== 'prompt' || entry.file === null}
                  className="bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
                  onAnswer={(e) => press(r, e)}
                >
                  {r}
                </AnswerButton>
              ))}
            </div>
          </div>
        )}
      </div>
    </DrillShell>
  );
}

export function RelativeSquareDrill() {
  return (
    <DrillWithReview
      drill="relative_square"
      fromSource={relativePromptFrom}
      render={(review, onRestart) => (
        <RelativeSquareView review={review ?? undefined} options={review ? { reps: review.length, onRestart } : undefined} />
      )}
    />
  );
}
