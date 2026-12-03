import { DrillShell } from '../components/drill/DrillShell';
import { PerspectiveFrame } from '../components/drill/PerspectiveCue';
import { SquareGrid, type SquareMark } from '../components/SquareGrid';
import { getSettings, recentAttempts, saveSettings } from '../db/db';
import { coordinateLockDrill } from '../drills/coordinateLock';
import { orientationStatus } from '../engine/adaptive';
import { HISTORY_WINDOW, pointerInputMethod } from '../engine/drill';
import { useDrillSession } from '../hooks/useDrillSession';
import { useHotkeys } from '../hooks/useHotkeys';

async function syncParityGate(): Promise<void> {
  try {
    const [settings, history] = await Promise.all([
      getSettings(),
      recentAttempts('coordinate_lock', HISTORY_WINDOW),
    ]);
    const s = orientationStatus(history, settings.forceBlackRatio, settings.coordinateParityUnlocked);
    if (s.parityMet !== settings.coordinateParityUnlocked) {
      await saveSettings({ coordinateParityUnlocked: s.parityMet });
    }
  } catch (e) {
    console.error('syncParityGate failed', e);
  }
}

export function CoordinateLockDrill() {
  const session = useDrillSession(coordinateLockDrill, {
    onComplete: () => {
      void syncParityGate();
    },
  });
  const { phase, prompt, last } = session;

  useHotkeys({ ' ': () => session.advance() }, phase === 'prompt' || phase === 'feedback');

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  const marks: Partial<Record<string, SquareMark>> | undefined = showMiss
    ? { [last.answer]: 'wrong', [last.prompt.square]: 'correct' }
    : undefined;

  return (
    <DrillShell title="Coordinate Lock" subtitle="Click the named square. No labels." session={session}>
      <div className="flex flex-col items-center gap-3 py-2">
        <div
          className={`font-mono text-5xl font-bold tracking-tight md:text-6xl ${showMiss ? 'text-red-400' : ''}`}
          data-testid="coord-prompt"
        >
          {shown?.square ?? ''}
        </div>
        {shown && (
          <PerspectiveFrame orientation={shown.orientation}>
            <div className="w-full" style={{ maxWidth: 'min(92vw, 58vh)' }}>
              <SquareGrid
                orientation={shown.orientation}
                testId="coord-board"
                marks={marks}
                onSquarePointerDown={(sq, e) =>
                  session.answer(sq, { timeStamp: e.timeStamp, inputMethod: pointerInputMethod(e.pointerType) })
                }
              />
            </div>
          </PerspectiveFrame>
        )}
        <p className="min-h-6 text-center text-sm text-zinc-300" data-testid="drill-feedback">
          {showMiss
            ? `${last.grade.feedback ?? ''}${last.grade.ambiguous ? ' (also an adjacent slip)' : ''}`
            : ''}
        </p>
      </div>
    </DrillShell>
  );
}
