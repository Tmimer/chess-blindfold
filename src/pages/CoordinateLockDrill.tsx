import { useEffect, type ReactNode } from 'react';
import { DrillShell } from '../components/drill/DrillShell';
import { PerspectiveFrame } from '../components/drill/PerspectiveCue';
import { SquareGrid, type SquareMark } from '../components/SquareGrid';
import { syncParityGate } from '../db/paritySync';
import { coordinateLockDrill } from '../drills/coordinateLock';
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
}

export function CoordinateLockView({
  options = {},
  title = 'Coordinate Lock',
  subtitle = 'Click the named square. No labels.',
  toolbar,
  showSummary = true,
}: CoordinateLockViewProps) {
  const session = useDrillSession(coordinateLockDrill, options);
  const { phase, prompt, last } = session;
  const settings = useSettings();
  const handsFree = settings.voiceHandsFree ?? false;
  const voiceLang = settings.voiceLang ?? 'en-US';

  useEffect(() => {
    if (handsFree && phase === 'prompt' && prompt) {
      return speakThen(coordinateLockDrill.speak(prompt), () => undefined, voiceLang);
    }
  }, [handsFree, phase, prompt, voiceLang]);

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
    <CoordinateLockView
      options={{
        onComplete: () => {
          void syncParityGate();
        },
      }}
    />
  );
}
