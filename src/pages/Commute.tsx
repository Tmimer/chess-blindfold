import { Headphones } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { finishSessionRecord, startSessionRecord } from '../db/db';
import type { AttemptLog } from '../db/schema';
import { COMMUTE_STAGES, commuteResult, commuteSummaryLine, commuteTotals, type CommuteResult } from '../engine/commute';
import { speak } from '../engine/speech';
import { useSettings } from '../hooks/useAttempts';
import { useHotkeys } from '../hooks/useHotkeys';
import { VoiceModeContext } from '../hooks/voiceMode';
import { useWakeLock } from '../hooks/useWakeLock';
import { ColorParityView } from './ColorParityDrill';
import { GhostPly } from './GhostPly';
import { KnightRouteView } from './KnightRouteDrill';
import { ListenStretchView } from './ListenStretch';
import { RelativeSquareView } from './RelativeSquareDrill';
import { SliderRouteView } from './SliderRouteDrill';

type Phase = 'ready' | 'running' | 'done';

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function stageSize(i: number): string {
  const s = COMMUTE_STAGES[i]!;
  return s.kind === 'drill' ? `${s.reps} reps` : s.kind === 'ghost' ? `${s.tasks} puzzles` : `${s.plies / 2} moves`;
}

export function Commute() {
  const settings = useSettings();
  const [phase, setPhase] = useState<Phase>('ready');
  const [stageIndex, setStageIndex] = useState(0);
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<CommuteResult | null>(null);
  const sessionIdRef = useRef('');
  const attemptsRef = useRef<AttemptLog[]>([]);
  const ghostRef = useRef<boolean[]>([]);
  const listenRef = useRef<boolean[]>([]);
  const stageIndexRef = useRef(0);
  stageIndexRef.current = stageIndex;
  useWakeLock(phase === 'running');

  const start = useCallback(() => {
    sessionIdRef.current = newId();
    attemptsRef.current = [];
    ghostRef.current = [];
    listenRef.current = [];
    setResult(null);
    setStageIndex(0);
    setRun((n) => n + 1);
    setPhase('running');
    void startSessionRecord({ id: sessionIdRef.current, kind: 'commute', startedAt: Date.now(), reps: 0, correct: 0 }).catch((e) =>
      console.error('commute startSessionRecord failed', e),
    );
  }, []);

  const finishStage = useCallback(() => {
    const next = stageIndexRef.current + 1;
    if (next < COMMUTE_STAGES.length) {
      setStageIndex(next);
      return;
    }
    const r = commuteResult(attemptsRef.current, ghostRef.current, listenRef.current);
    setResult(r);
    setPhase('done');
    void finishSessionRecord(sessionIdRef.current, commuteTotals(r)).catch((e) =>
      console.error('commute finishSessionRecord failed', e),
    );
  }, []);

  const onDrillDone = useCallback(
    (attempts: readonly AttemptLog[]) => {
      attemptsRef.current = [...attemptsRef.current, ...attempts];
      finishStage();
    },
    [finishStage],
  );

  const onListenDone = useCallback(
    (results: boolean[]) => {
      listenRef.current = results;
      finishStage();
    },
    [finishStage],
  );

  const onGhostDone = useCallback(
    (results: boolean[]) => {
      ghostRef.current = results;
      finishStage();
    },
    [finishStage],
  );

  // Speak the summary once (the screen may be off).
  useEffect(() => {
    if (phase === 'done' && result) speak(commuteSummaryLine(result), settings.voiceLang ?? 'en-US');
  }, [phase, result, settings.voiceLang]);

  useHotkeys({ Enter: () => (phase === 'ready' || phase === 'done') && start() }, phase !== 'running');

  if (phase === 'ready' || phase === 'done') {
    return (
      <section className="flex flex-col gap-6" data-testid="commute-page" data-phase={phase}>
        <header className="flex items-start gap-3">
          <Headphones className="mt-1 h-7 w-7 shrink-0 text-sky-400" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Commute Mode</h1>
            <p className="text-sm text-zinc-400">
              One hands-free run: every prompt is read aloud and you answer by voice. Misses are read back. No tapping once it starts.
            </p>
          </div>
        </header>

        {phase === 'done' && result && (
          <div className="rounded-2xl border border-emerald-800/60 bg-emerald-950/40 p-4" data-testid="commute-summary">
            <div className="text-lg font-semibold text-emerald-300">{commuteSummaryLine(result)}</div>
          </div>
        )}

        <ol className="flex flex-col gap-2">
          {COMMUTE_STAGES.map((s, i) => (
            <li
              key={s.title}
              className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3"
              data-testid={`commute-plan-${i}`}
            >
              <span className="flex items-center gap-3">
                <span className="text-xs font-semibold tabular-nums text-zinc-500">{i + 1}</span>
                <span className="font-semibold">{s.title}</span>
              </span>
              <span className="text-sm font-semibold tabular-nums text-zinc-300">{stageSize(i)}</span>
            </li>
          ))}
        </ol>

        <p className="text-xs text-zinc-500">
          Needs the microphone and an internet connection (speech recognition runs online in Chrome). The screen stays awake; put the phone
          in your pocket and use headphones.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            data-testid="commute-start"
            onClick={start}
            className="min-h-12 rounded-xl bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-500"
          >
            {phase === 'done' ? 'Again' : 'Start'} <span className="text-sky-200">(Enter)</span>
          </button>
          <Link to="/" className="flex min-h-12 items-center rounded-xl bg-zinc-800 px-6 py-3 font-semibold hover:bg-zinc-700">
            Dashboard
          </Link>
        </div>
      </section>
    );
  }

  const stage = COMMUTE_STAGES[stageIndex]!;
  const key = `${run}-${stageIndex}`;
  const title = `Commute ${stageIndex + 1}/${COMMUTE_STAGES.length} · ${stage.title}`;
  const next = COMMUTE_STAGES[stageIndex + 1];
  const subtitle = next ? `Next: ${next.title}` : 'Last stage';
  const stop = (
    <button
      type="button"
      data-testid="commute-stop"
      onClick={() => {
        // R26: close the session record with what was done so far (it stayed open before).
        // Answers of the stage in progress are already in `attempts`, but not in this count.
        const r = commuteResult(attemptsRef.current, ghostRef.current, listenRef.current);
        void finishSessionRecord(sessionIdRef.current, commuteTotals(r)).catch((e) =>
          console.error('commute finishSessionRecord failed', e),
        );
        setPhase('ready');
      }}
      className="min-h-12 rounded-xl px-3 text-sm font-semibold text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
    >
      Stop
    </button>
  );
  const options = { reps: stage.kind === 'drill' ? stage.reps : 0, kind: 'commute' as const, sessionId: sessionIdRef.current, onComplete: onDrillDone };

  return (
    <VoiceModeContext.Provider value={{ handsFree: true, intro: stage.intro }}>
      <div data-testid="commute-running" data-stage={stageIndex} className="flex flex-col gap-3">
        {stage.kind === 'ghost' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-lg font-bold">{title}</h1>
              {stop}
            </div>
            <GhostPly key={key} commute={{ tasks: stage.tasks, intro: stage.intro, onFinished: onGhostDone }} />
          </>
        ) : stage.kind === 'listen' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-lg font-bold">{title}</h1>
              {stop}
            </div>
            <ListenStretchView key={key} plies={stage.plies} intro={stage.intro} onFinished={onListenDone} />
          </>
        ) : stage.drill === 'color_parity' ? (
          <ColorParityView key={key} options={options} title={title} subtitle={subtitle} toolbar={stop} showSummary={false} />
        ) : stage.drill === 'relative_square' ? (
          <RelativeSquareView key={key} options={options} title={title} subtitle={subtitle} toolbar={stop} showSummary={false} />
        ) : stage.drill === 'knight_route' ? (
          <KnightRouteView key={key} options={options} title={title} subtitle={subtitle} toolbar={stop} showSummary={false} />
        ) : (
          <SliderRouteView key={key} options={options} title={title} subtitle={subtitle} toolbar={stop} showSummary={false} />
        )}
      </div>
    </VoiceModeContext.Provider>
  );
}
