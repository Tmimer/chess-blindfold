import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { finishSessionRecord, recentAttempts, startSessionRecord } from '../db/db';
import { syncParityGate } from '../db/paritySync';
import type { AttemptLog, DrillType } from '../db/schema';
import { evaluateGate } from '../engine/adaptive';
import { HISTORY_WINDOW } from '../engine/drill';
import { median } from '../engine/math';
import { WARMUP_BASE, planWarmup, type WarmupStage } from '../engine/warmup';
import { useHotkeys } from '../hooks/useHotkeys';
import { ColorParityView } from './ColorParityDrill';
import { CoordinateLockView } from './CoordinateLockDrill';
import { GeometryLinkView } from './GeometryLinkDrill';
import { KnightRouteView } from './KnightRouteDrill';
import { NameSquareView } from './NameSquareDrill';
import { RelativeSquareView } from './RelativeSquareDrill';

const DRILL_TITLES: Record<DrillType, string> = {
  color_parity: 'Color Parity',
  coordinate_lock: 'Coordinate Lock',
  name_square: 'Name the Square',
  geometry_link: 'Diagonal & Knight',
  ray_cast: 'Ray-Casting',
  knight_route: 'Knight Route',
  slider_route: 'Slider Route',
  relative_square: 'Relative Square',
};

type WarmupPhase = 'loading' | 'ready' | 'running' | 'complete';

function newWarmupId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `w-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatDuration(ms: number): string {
  const secs = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function WarmupRunner() {
  const [phase, setPhase] = useState<WarmupPhase>('loading');
  const [stages, setStages] = useState<WarmupStage[]>([]);
  const [stageIndex, setStageIndex] = useState(0);
  const [runNumber, setRunNumber] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [allAttempts, setAllAttempts] = useState<AttemptLog[]>([]);

  const sessionIdRef = useRef('');
  const startedAtRef = useRef(0);
  const attemptsRef = useRef<AttemptLog[]>([]);
  const stagesRef = useRef<WarmupStage[]>([]);
  stagesRef.current = stages;
  const stageIndexRef = useRef(0);
  stageIndexRef.current = stageIndex;

  const loadPlan = useCallback(async () => {
    setPhase('loading');
    const histories = await Promise.all(
      WARMUP_BASE.map(async (b) => ({
        drill: b.drill,
        attempts: await recentAttempts(b.drill, HISTORY_WINDOW),
      })),
    );
    const graduated = new Set<DrillType>();
    for (const { drill, attempts } of histories) {
      if (evaluateGate(drill, attempts).met) {
        graduated.add(drill);
      }
    }
    setStages(planWarmup(graduated));
    setPhase('ready');
  }, []);

  useEffect(() => {
    void loadPlan();
  }, [loadPlan]);

  const startWarmup = useCallback(() => {
    const id = newWarmupId();
    const now = Date.now();
    sessionIdRef.current = id;
    startedAtRef.current = now;
    attemptsRef.current = [];
    setAllAttempts([]);
    setStageIndex(0);
    setRunNumber((n) => n + 1);
    setPhase('running');
    void startSessionRecord({
      id,
      kind: 'warmup',
      startedAt: now,
      reps: 0,
      correct: 0,
    }).catch((e) => console.error('warmup startSessionRecord failed', e));
  }, []);

  const handleAgain = useCallback(async () => {
    await loadPlan();
    startWarmup();
  }, [loadPlan, startWarmup]);

  useHotkeys(
    {
      Enter: () => {
        if (phase === 'ready') startWarmup();
        else if (phase === 'complete') void handleAgain();
      },
    },
    phase === 'ready' || phase === 'complete',
  );

  const handleStageComplete = useCallback((stageAttempts: readonly AttemptLog[]) => {
    const combined = [...attemptsRef.current, ...stageAttempts];
    attemptsRef.current = combined;
    const nextIdx = stageIndexRef.current + 1;
    if (nextIdx < stagesRef.current.length) {
      setStageIndex(nextIdx);
      return;
    }
    const correct = combined.filter((a) => a.isCorrect).length;
    setElapsedMs(Date.now() - startedAtRef.current);
    setAllAttempts(combined);
    setPhase('complete');
    void finishSessionRecord(sessionIdRef.current, {
      reps: combined.length,
      correct,
    }).catch((e) => console.error('warmup finishSessionRecord failed', e));
    void syncParityGate();
  }, []);

  if (phase === 'loading') {
    return <p className="py-16 text-center text-zinc-500">Building warmup plan…</p>;
  }

  if (phase === 'ready') {
    const totalReps = stages.reduce((s, x) => s + x.reps, 0);
    return (
      <section className="flex flex-col gap-6" data-testid="warmup-plan">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">3-Minute Daily Warmup</h1>
          <p className="text-sm text-zinc-400">
            {totalReps} reps across {stages.length} drills. Graduated drills drop to maintenance reps.
          </p>
        </header>
        <ul className="flex flex-col gap-2">
          {stages.map((s, idx) => (
            <li
              key={s.drill}
              data-testid={`warmup-plan-${s.drill}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold tabular-nums text-zinc-500">{idx + 1}</span>
                <span className="font-semibold">{DRILL_TITLES[s.drill]}</span>
                {s.maintenance && (
                  <span className="rounded-full bg-emerald-950 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-700/60">
                    maintenance
                  </span>
                )}
              </div>
              <span className="text-sm font-semibold tabular-nums text-zinc-300">{s.reps} reps</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-3">
          <button
            type="button"
            data-testid="warmup-start"
            onClick={startWarmup}
            className="min-h-12 rounded-xl bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-500"
          >
            Start Warmup <span className="text-sky-200">(Enter)</span>
          </button>
          <Link to="/" className="flex min-h-12 items-center rounded-xl bg-zinc-800 px-6 py-3 font-semibold hover:bg-zinc-700">
            Dashboard
          </Link>
        </div>
      </section>
    );
  }

  if (phase === 'running') {
    const stage = stages[stageIndex];
    if (!stage) return null;
    const nextStage = stages[stageIndex + 1];
    const title = `Stage ${stageIndex + 1}/${stages.length} · ${DRILL_TITLES[stage.drill]}`;
    const subtitle = nextStage ? `Next: ${DRILL_TITLES[nextStage.drill]} (${nextStage.reps} reps)` : 'Final stage';
    const toolbar = stage.maintenance ? (
      <span
        data-testid="stage-maintenance-badge"
        className="rounded-full bg-emerald-950 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-700/60"
      >
        maintenance
      </span>
    ) : undefined;
    const options = {
      reps: stage.reps,
      kind: 'warmup' as const,
      sessionId: sessionIdRef.current,
      onComplete: handleStageComplete,
    };
    const stageKey = `${runNumber}-${stageIndex}`;

    switch (stage.drill) {
      case 'color_parity':
        return <ColorParityView key={stageKey} options={options} title={title} subtitle={subtitle} toolbar={toolbar} showSummary={false} />;
      case 'coordinate_lock':
        return <CoordinateLockView key={stageKey} options={options} title={title} subtitle={subtitle} toolbar={toolbar} showSummary={false} />;
      case 'name_square':
        return <NameSquareView key={stageKey} options={options} title={title} subtitle={subtitle} toolbar={toolbar} showSummary={false} />;
      case 'geometry_link':
        return <GeometryLinkView key={stageKey} mode="mixed" options={options} title={title} subtitle={subtitle} toolbar={toolbar} showSummary={false} />;
      case 'relative_square':
        return <RelativeSquareView key={stageKey} options={options} title={title} subtitle={subtitle} toolbar={toolbar} showSummary={false} />;
      case 'knight_route':
        return <KnightRouteView key={stageKey} options={options} title={title} subtitle={subtitle} toolbar={toolbar} showSummary={false} />;
      case 'ray_cast':
      case 'slider_route':
        return null; // not warmup stages
    }
  }

  // Complete summary
  const total = allAttempts.length;
  const totalCorrect = allAttempts.filter((a) => a.isCorrect).length;
  const overallAcc = total > 0 ? Math.round((totalCorrect / total) * 100) : 0;

  return (
    <section className="flex flex-col gap-6" data-testid="warmup-summary">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Warmup Complete</h1>
        <p className="text-sm text-zinc-400">All {stages.length} stages finished and saved.</p>
      </header>

      <div className="grid grid-cols-3 gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center">
        <div>
          <div className="text-3xl font-bold tabular-nums">{overallAcc}%</div>
          <div className="text-xs text-zinc-400">
            accuracy ({totalCorrect}/{total})
          </div>
        </div>
        <div>
          <div className="text-3xl font-bold tabular-nums">{total}</div>
          <div className="text-xs text-zinc-400">total reps</div>
        </div>
        <div>
          <div className="text-3xl font-bold tabular-nums" data-testid="warmup-total-time">
            {formatDuration(elapsedMs)}
          </div>
          <div className="text-xs text-zinc-400">total time</div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900">
        <table className="w-full text-left text-sm" data-testid="warmup-summary-table">
          <thead className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-4 py-3">Drill</th>
              <th className="px-4 py-3 text-right">Reps</th>
              <th className="px-4 py-3 text-right">Accuracy</th>
              <th className="px-4 py-3 text-right">Median</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {stages.map((s) => {
              const xs = allAttempts.filter((a) => a.drill === s.drill);
              const hits = xs.filter((a) => a.isCorrect).length;
              const acc = xs.length > 0 ? `${Math.round((hits / xs.length) * 100)}%` : '–';
              const med = median(xs.filter((a) => a.latencyValid).map((a) => a.latencyMs));
              return (
                <tr key={s.drill} data-testid={`warmup-row-${s.drill}`}>
                  <td className="px-4 py-3 font-medium">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{DRILL_TITLES[s.drill]}</span>
                      {s.maintenance && (
                        <span className="rounded-full bg-emerald-950 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-700/60">
                          maintenance
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-zinc-300">{xs.length}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-zinc-300">{acc}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-zinc-300">
                    {med === null ? '–' : `${Math.round(med)} ms`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          data-testid="warmup-again"
          onClick={() => void handleAgain()}
          className="min-h-12 rounded-xl bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-500"
        >
          Again <span className="text-sky-200">(Enter)</span>
        </button>
        <Link to="/" className="flex min-h-12 items-center rounded-xl bg-zinc-800 px-6 py-3 font-semibold hover:bg-zinc-700">
          Dashboard
        </Link>
      </div>
    </section>
  );
}
