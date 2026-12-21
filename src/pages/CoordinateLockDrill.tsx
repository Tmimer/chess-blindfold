import { useEffect, useMemo, type ReactNode } from 'react';
import { DrillWithReview } from '../components/DrillReview';
import { DrillShell } from '../components/drill/DrillShell';
import { PerspectiveFrame } from '../components/drill/PerspectiveCue';
import { SquareGrid, type SquareMark } from '../components/SquareGrid';
import { syncParityGate } from '../db/paritySync';
import { coordinateLockDrill, type CoordinatePrompt } from '../drills/coordinateLock';
import { coordinateLockPromptFrom, withReview } from '../drills/review';
import { pointerInputMethod } from '../engine/drill';
import { speakThen } from '../engine/speech';
import { useSettings } from '../hooks/useAttempts';
import { useDrillSession, type DrillSessionOptions } from '../hooks/useDrillSession';
import { useHotkeys } from '../hooks/useHotkeys';

export interface CoordinateLockViewProps {
  options?: DrillSessionOptions;
  title?: string;
  subtitle?: ReactNode;
  toolbar?: ReactNode;
  showSummary?: boolean;
  /** M7: a review session asks these missed squares first. */
  review?: readonly CoordinatePrompt[];
}

export function CoordinateLockView({
  options = {},
  title = 'Coordinate Lock',
  subtitle = 'Click the named square. No labels.',
  toolbar,
  showSummary = true,
  review,
}: CoordinateLockViewProps) {
  const def = useMemo(() => (review ? withReview(coordinateLockDrill, review) : coordinateLockDrill), [review]);
  const session = useDrillSession(def, options);
  const { phase, prompt, last } = session;
  const settings = useSettings();
  const handsFree = settings.voiceHandsFree ?? false;
  const voiceLang = settings.voiceLang ?? 'en-US';

  useEffect(() => {
    if (handsFree && phase === 'prompt' && prompt) {
      return speakThen(def.speak(prompt), () => undefined, voiceLang);
    }
  }, [def, handsFree, phase, prompt, voiceLang]);

  useHotkeys({ ' ': () => session.advance() }, phase === 'prompt' || phase === 'feedback');

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  const marks: Partial<Record<string, SquareMark>> | undefined = showMiss
    ? { [last.answer]: 'wrong', [last.prompt.square]: 'correct' }
    : undefined;

  return (
    <DrillShell title={title} subtitle={subtitle} session={session} toolbar={toolbar} showSummary={showSummary}>
      <div className="flex flex-col items-center gap-3 py-2">
        <div
          className={`font-mono text-5xl font-bold tracking-tight md:text-6xl ${showMiss ? 'text-red-400' : ''}`}
          data-testid="coord-prompt"
          data-square={shown?.square}
          data-orientation={shown?.orientation}
        >
          {shown?.square ?? ''}
        </div>
        {shown && (
          <PerspectiveFrame orientation={shown.orientation}>
            <SquareGrid
              orientation={shown.orientation}
              testId="coord-board"
              marks={marks}
              onSquarePointerDown={(sq, e) =>
                session.answer(sq, { timeStamp: e.timeStamp, inputMethod: pointerInputMethod(e.pointerType) })
              }
            />
          </PerspectiveFrame>
        )}
        <p className="min-h-6 text-center text-sm text-zinc-300" data-testid="drill-feedback">
          {showMiss
            ? `${last.grade.feedback ?? ''}${last.grade.ambiguous ? ' (also an adjacent slip)' : ''}`
            : ''}
        </p>
        <p className="text-xs text-zinc-500" data-testid="coord-voice-hint">
          Voice input disabled (pointing drill — tap or click squares)
        </p>
      </div>
    </DrillShell>
  );
}

export function CoordinateLockDrill() {
  return (
    <DrillWithReview
      drill="coordinate_lock"
      fromSource={coordinateLockPromptFrom}
      render={(review, onRestart) => (
        <CoordinateLockView
          review={review ?? undefined}
          options={{
            ...(review ? { reps: review.length, onRestart } : {}),
            onComplete: () => {
              void syncParityGate();
            },
          }}
        />
      )}
    />
  );
}
