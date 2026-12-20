// Frame shared by every drill page: header, progress, flash, loading and summary.
// A drill page renders its prompt and inputs as children while phase is prompt/feedback.

import { useEffect, useRef, type ReactNode } from 'react';
import { playFeedbackTone } from '../../engine/sound';
import { useSettings } from '../../hooks/useAttempts';
import type { DrillSession } from '../../hooks/useDrillSession';
import { useWakeLock } from '../../hooks/useWakeLock';
import { SessionSummary } from './SessionSummary';

export interface DrillShellProps {
  title: string;
  subtitle?: ReactNode;
  session: DrillSession<unknown, unknown>;
  /** Extra header controls (mode toggles). */
  toolbar?: ReactNode;
  /** Optional voice bar rendered below the drill content. */
  voiceBar?: ReactNode;
  /** Set false when embedded in a multi-stage runner (warmup) that renders its own summary. */
  showSummary?: boolean;
  children: ReactNode;
}

export function DrillShell({
  title,
  subtitle,
  session,
  toolbar,
  voiceBar,
  showSummary = true,
  children,
}: DrillShellProps) {
  const { phase, answered, total, correct, flash } = session;
  const settings = useSettings();
  const lastFlashIdRef = useRef<number | null>(null);
  useWakeLock(phase === 'prompt' || phase === 'feedback');

  useEffect(() => {
    if (!flash || flash.id === lastFlashIdRef.current) return;
    lastFlashIdRef.current = flash.id;
    if (settings.soundEnabled) {
      playFeedbackTone(flash.correct);
    }
  }, [flash, settings.soundEnabled]);

  const pct = total > 0 ? (answered / total) * 100 : 0;
  return (
    <section className="flex flex-col gap-4" data-testid="drill-shell" data-phase={phase}>
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-zinc-400">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-3">
          {toolbar}
          <span className="tabular-nums text-sm text-zinc-400" data-testid="drill-progress">
            {answered}/{total} · {correct} ✓
          </span>
        </div>
      </header>
      <div className="h-1 w-full overflow-hidden rounded bg-zinc-800">
        <div className="h-full bg-sky-500 transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>

      {phase === 'loading' && <p className="py-16 text-center text-zinc-500">Loading…</p>}
      {phase === 'complete' && showSummary && <SessionSummary attempts={session.attempts} onRestart={session.restart} />}
      {(phase === 'prompt' || phase === 'feedback') && (
        <div className="relative flex select-none flex-col gap-3 rounded-2xl" data-testid="drill-area">
          {children}
          {voiceBar}
          {flash && (
            <div
              key={flash.id}
              aria-hidden
              data-testid="drill-flash"
              data-correct={flash.correct}
              className={`pointer-events-none absolute inset-0 rounded-2xl ${flash.correct ? 'flash-ok' : 'flash-miss'}`}
            />
          )}
        </div>
      )}
    </section>
  );
}
