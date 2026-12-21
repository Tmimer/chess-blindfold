import { useLiveQuery } from 'dexie-react-hooks';
import { Headphones, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { VoiceBar } from '../components/VoiceBar';
import { VoiceNotice } from '../components/VoiceNotice';
import { finishSessionRecord, listPgns, startSessionRecord } from '../db/db';
import type { AttemptLog } from '../db/schema';
import { libraryStretchEntries, selectStretchPool } from '../drills/listenStretch';
import { START_FEN } from '../engine/blindGame';
import {
  COMMUTE_OPTIONS_KEY,
  COMMUTE_STAGES,
  commuteResult,
  commuteSummaryLine,
  commuteTotals,
  effectiveListenSource,
  parseCommuteOptions,
  parseRunCommand,
  PAUSED_LINE,
  planCommute,
  remainingAfterPause,
  type CommuteLength,
  type CommuteOptions,
  type CommuteResult,
  type CommuteStage,
  type CommuteStageId,
  type ListenSource,
} from '../engine/commute';
import { cancelAllSpeech, speak, speakThen } from '../engine/speech';
import { useSettings } from '../hooks/useAttempts';
import { useHotkeys } from '../hooks/useHotkeys';
import { useMediaKeys } from '../hooks/useMediaKeys';
import { useVoice, type VoiceResultEvent } from '../hooks/useVoice';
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

function stageSize(s: CommuteStage): string {
  return s.kind === 'drill' ? `${s.reps} reps` : s.kind === 'ghost' ? `${s.tasks} puzzles` : `${s.plies / 2} moves`;
}

function readOptions(): CommuteOptions {
  try {
    return parseCommuteOptions(localStorage.getItem(COMMUTE_OPTIONS_KEY));
  } catch {
    return parseCommuteOptions(null);
  }
}

function writeOptions(o: CommuteOptions): void {
  try {
    localStorage.setItem(COMMUTE_OPTIONS_KEY, JSON.stringify(o));
  } catch {
    // Ignore storage errors: the options still apply to this visit.
  }
}

const LENGTHS: { id: CommuteLength; label: string }[] = [
  { id: 'short', label: 'Short' },
  { id: 'standard', label: 'Standard' },
  { id: 'long', label: 'Long' },
];

const LISTEN_SOURCES: { id: ListenSource; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'library', label: 'Your games' },
  { id: 'classics', label: 'Classics' },
];

/** R31: the paused screen. Says so, then listens for "resume". */
function PausedPanel({ onResume, lang }: { onResume: () => void; lang: string }) {
  const onResumeRef = useRef(onResume);
  onResumeRef.current = onResume;
  const onResult = useCallback((e: VoiceResultEvent) => {
    if (e.alternatives.some((a) => parseRunCommand(a) === 'resume')) onResumeRef.current();
  }, []);
  const voice = useVoice({ enabled: true, handsFree: true, lang, onResult });
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  useEffect(() => speakThen(PAUSED_LINE, () => voiceRef.current.start(), lang), [lang]);
  useHotkeys({ Enter: () => onResumeRef.current(), ' ': () => onResumeRef.current() });

  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center" data-testid="commute-paused">
      <Pause className="h-10 w-10 text-sky-400" />
      <p className="text-lg font-semibold">Paused</p>
      <p className="text-sm text-zinc-400">Say "resume", or tap below. The stage picks up where it stopped (a puzzle in progress starts fresh).</p>
      <button
        type="button"
        data-testid="commute-resume"
        onClick={onResume}
        className="flex min-h-12 items-center gap-2 rounded-xl bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-500"
      >
        <Play className="h-5 w-5" /> Resume
      </button>
      <div className="w-full max-w-md">
        <VoiceBar
          supported={voice.supported}
          listening={voice.listening}
          error={voice.error}
          heard={voice.lastHeard}
          hint='Say "resume"'
          enabled
          onStart={voice.start}
          onStop={voice.stop}
        />
      </div>
    </div>
  );
}

export function Commute() {
  const settings = useSettings();
  const lang = settings.voiceLang ?? 'en-US';
  const [phase, setPhase] = useState<Phase>('ready');
  const [options, setOptions] = useState<CommuteOptions>(readOptions);
  const plan = useMemo(() => planCommute(options), [options]);
  const pgnEntries = useLiveQuery(() => listPgns(), []);
  const libraryGames = useMemo(() => libraryStretchEntries(pgnEntries ?? []), [pgnEntries]);
  const listenSource = effectiveListenSource(options);
  const listenStage = plan.find((s) => s.kind === 'listen');
  const listenPlies = listenStage?.kind === 'listen' ? listenStage.plies : null;
  const libraryEligible = useMemo(
    () =>
      listenPlies === null
        ? 0
        : selectStretchPool({ source: 'library', library: libraryGames, classics: [], plies: listenPlies, startFen: START_FEN })
            .libraryEligible,
    [libraryGames, listenPlies],
  );
  /** The run in progress (options can't change it once started). */
  const [stages, setStages] = useState<CommuteStage[]>([]);
  const stagesRef = useRef(stages);
  stagesRef.current = stages;
  const [stageIndex, setStageIndex] = useState(0);
  const [run, setRun] = useState(0);
  /** R31: bumps on resume, so the stage remounts with what is left. */
  const [mount, setMount] = useState(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [result, setResult] = useState<CommuteResult | null>(null);
  const sessionIdRef = useRef('');
  const attemptsRef = useRef<AttemptLog[]>([]);
  const ghostRef = useRef<boolean[]>([]);
  const listenRef = useRef<boolean[]>([]);
  /** Answers (drill) or puzzles (Ghost-Ply) done in the current stage, across pauses. */
  const stageDoneRef = useRef(0);
  /** `stageDoneRef` when the stage (re)mounted: what the mounted stage view starts from. */
  const [mountDone, setMountDone] = useState(0);
  const stageIndexRef = useRef(0);
  stageIndexRef.current = stageIndex;
  useWakeLock(phase === 'running');

  const updateOptions = useCallback((next: CommuteOptions) => {
    setOptions(next);
    writeOptions(next);
  }, []);

  const start = useCallback(() => {
    if (plan.length === 0) return;
    sessionIdRef.current = newId();
    attemptsRef.current = [];
    ghostRef.current = [];
    listenRef.current = [];
    stageDoneRef.current = 0;
    setMountDone(0);
    setStages(plan);
    stagesRef.current = plan;
    setResult(null);
    setStageIndex(0);
    setPaused(false);
    setRun((n) => n + 1);
    setPhase('running');
    void startSessionRecord({ id: sessionIdRef.current, kind: 'commute', startedAt: Date.now(), reps: 0, correct: 0 }).catch((e) =>
      console.error('commute startSessionRecord failed', e),
    );
  }, [plan]);

  const finishStage = useCallback(() => {
    const next = stageIndexRef.current + 1;
    stageDoneRef.current = 0;
    setMountDone(0);
    if (next < stagesRef.current.length) {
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

  // R31: answers are collected one by one (not at stage end), so a pause keeps them.
  const onAnswered = useCallback((attempt: AttemptLog) => {
    attemptsRef.current = [...attemptsRef.current, attempt];
    stageDoneRef.current += 1;
  }, []);
  const onDrillDone = useCallback(() => finishStage(), [finishStage]);
  const onGhostTask = useCallback((solved: boolean) => {
    ghostRef.current = [...ghostRef.current, solved];
    stageDoneRef.current += 1;
  }, []);
  const onGhostDone = useCallback(() => finishStage(), [finishStage]);
  const onListenDone = useCallback(
    (results: boolean[]) => {
      listenRef.current = results;
      finishStage();
    },
    [finishStage],
  );

  const pause = useCallback(() => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    cancelAllSpeech();
    setPaused(true);
  }, []);

  const resume = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    cancelAllSpeech();
    setPaused(false);
    const stage = stagesRef.current[stageIndexRef.current];
    // Paused during the last answer's feedback: the stage is done.
    if (stage && stage.kind !== 'listen' && remainingAfterPause(stage, stageDoneRef.current) === 0) finishStage();
    else {
      setMountDone(stageDoneRef.current);
      setMount((m) => m + 1);
    }
  }, [finishStage]);

  useMediaKeys(phase === 'running' && options.headset, () => (pausedRef.current ? resume() : pause()), 'Commute Mode');

  // Speak the summary once (the screen may be off).
  useEffect(() => {
    if (phase === 'done' && result) speak(commuteSummaryLine(result), lang);
  }, [phase, result, lang]);

  useHotkeys({ Enter: () => (phase === 'ready' || phase === 'done') && start() }, phase !== 'running');

  const stage = phase === 'running' ? stages[stageIndex] : undefined;
  const voiceMode = useMemo(() => ({ handsFree: true, intro: stage?.intro, onPause: pause }), [stage?.intro, pause]);

  if (phase === 'ready' || phase === 'done' || !stage) {
    const toggleStage = (id: CommuteStageId) => {
      const skip = options.skip.includes(id) ? options.skip.filter((x) => x !== id) : [...options.skip, id];
      updateOptions({ ...options, skip });
    };
    return (
      <section className="flex flex-col gap-6" data-testid="commute-page" data-phase={phase}>
        <header className="flex items-start gap-3">
          <Headphones className="mt-1 h-7 w-7 shrink-0 text-sky-400" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Commute Mode</h1>
            <p className="text-sm text-zinc-400">
              One hands-free run: every prompt is read aloud and you answer by voice. Misses are read back. Say "repeat" to hear a prompt
              again, "pause" to stop for a while.
            </p>
          </div>
        </header>

        {phase === 'done' && result && (
          <div className="rounded-2xl border border-emerald-800/60 bg-emerald-950/40 p-4" data-testid="commute-summary">
            <div className="text-lg font-semibold text-emerald-300">{commuteSummaryLine(result)}</div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Length</span>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Length">
            {LENGTHS.map((l) => (
              <button
                key={l.id}
                type="button"
                data-testid={`commute-length-${l.id}`}
                aria-pressed={options.length === l.id}
                onClick={() => updateOptions({ ...options, length: l.id })}
                className={`min-h-12 rounded-xl px-3 font-semibold ${
                  options.length === l.id ? 'bg-sky-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <ol className="flex flex-col gap-2">
          {COMMUTE_STAGES.map((s, i) => {
            const planned = plan.find((p) => p.id === s.id);
            return (
              <li key={s.id} data-testid={`commute-plan-${i}`}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(planned)}
                  data-testid={`commute-include-${s.id}`}
                  onClick={() => toggleStage(s.id)}
                  className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left ${
                    planned ? 'border-zinc-700 bg-zinc-900' : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className={`flex h-5 w-5 items-center justify-center rounded border text-xs ${
                        planned ? 'border-sky-500 bg-sky-600 text-white' : 'border-zinc-600'
                      }`}
                    >
                      {planned ? '✓' : ''}
                    </span>
                    <span className="font-semibold">{planned ? planned.title : s.title}</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-zinc-300">{planned ? stageSize(planned) : 'skipped'}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {listenPlies !== null && (
          <div className="flex flex-col gap-2" data-testid="commute-listen-source">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Listening games</span>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Listening games">
              {LISTEN_SOURCES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`commute-listen-source-${s.id}`}
                  aria-pressed={listenSource === s.id}
                  onClick={() => updateOptions({ ...options, listenSource: s.id })}
                  className={`min-h-12 rounded-xl px-3 text-sm font-semibold ${
                    listenSource === s.id ? 'bg-sky-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {pgnEntries !== undefined && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span data-testid="commute-listen-info">
                  {libraryEligible > 0
                    ? `${libraryEligible} ${libraryEligible === 1 ? 'game' : 'games'} in your Replay library ${
                        libraryEligible === 1 ? 'fits' : 'fit'
                      } ${listenPlies / 2} moves.`
                    : libraryGames.length > 0
                      ? `None of your ${libraryGames.length} Replay library ${
                          libraryGames.length === 1 ? 'game fits' : 'games fit'
                        } ${listenPlies / 2} moves from move 1${listenSource === 'library' ? ' — will fall back to classics.' : '.'}`
                      : `No games in your Replay library yet${listenSource === 'library' ? ' — will fall back to classics.' : '.'}`}
                </span>
                <Link
                  to="/replay"
                  data-testid="commute-replay-link"
                  className="inline-flex min-h-12 min-w-12 items-center rounded-xl bg-zinc-800 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
                >
                  Replay library
                </Link>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={options.headset}
          data-testid="commute-headset"
          onClick={() => updateOptions({ ...options, headset: !options.headset })}
          className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-left"
        >
          <span>
            <span className="block font-semibold">Headset button pauses</span>
            <span className="block text-xs text-zinc-500">Experimental: play/pause on your headphones pauses and resumes the run.</span>
          </span>
          <span className="text-sm font-semibold text-zinc-300">{options.headset ? 'On' : 'Off'}</span>
        </button>

        <p className="text-xs text-zinc-500">
          Needs the microphone and an internet connection (speech recognition runs online in Chrome). The screen stays awake; put the phone
          in your pocket and use headphones.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            data-testid="commute-start"
            onClick={start}
            disabled={plan.length === 0}
            className="min-h-12 rounded-xl bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
          >
            {phase === 'done' ? 'Again' : 'Start'} <span className="text-sky-200">(Enter)</span>
          </button>
          <Link to="/" className="flex min-h-12 items-center rounded-xl bg-zinc-800 px-6 py-3 font-semibold hover:bg-zinc-700">
            Dashboard
          </Link>
        </div>
        {/* R33: the other commute option, a whole game by voice. */}
        <Link
          to="/play?voice=1"
          data-testid="commute-voice-game"
          className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 hover:border-zinc-600"
        >
          <span>
            <span className="block font-semibold">Or play a voice-only game</span>
            <span className="block text-xs text-zinc-500">Stockfish reads its moves; you say yours. Checkpoints ask what is on a square.</span>
          </span>
          <span aria-hidden className="text-zinc-500">›</span>
        </Link>
        <VoiceNotice />
        {plan.length === 0 && <p className="text-sm text-amber-400">Pick at least one stage.</p>}
      </section>
    );
  }

  const key = `${run}-${stageIndex}-${mount}`;
  const title = `Commute ${stageIndex + 1}/${stages.length} · ${stage.title}`;
  const next = stages[stageIndex + 1];
  const subtitle = next ? `Next: ${next.title}` : 'Last stage';
  const toolbar = (
    <span className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        data-testid="commute-pause"
        onClick={pause}
        className="min-h-12 min-w-12 rounded-xl px-3 text-sm font-semibold text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
      >
        Pause
      </button>
      <button
        type="button"
        data-testid="commute-stop"
        onClick={() => {
          // R26: close the session record with what was done so far. R31: that now includes the
          // answers of the stage in progress (collected one by one).
          const r = commuteResult(attemptsRef.current, ghostRef.current, listenRef.current);
          void finishSessionRecord(sessionIdRef.current, commuteTotals(r)).catch((e) =>
            console.error('commute finishSessionRecord failed', e),
          );
          pausedRef.current = false;
          setPaused(false);
          cancelAllSpeech();
          setPhase('ready');
        }}
        className="min-h-12 min-w-12 rounded-xl px-3 text-sm font-semibold text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
      >
        Stop
      </button>
    </span>
  );
  // Fixed for the life of a mount: the views read their totals from these props.
  const left = remainingAfterPause(stage, mountDone);
  const options_ = { reps: left, kind: 'commute' as const, sessionId: sessionIdRef.current, onComplete: onDrillDone, onAnswered };

  let body;
  if (paused) {
    body = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold">{title}</h1>
          {toolbar}
        </div>
        <PausedPanel onResume={resume} lang={lang} />
      </>
    );
  } else if (stage.kind === 'ghost') {
    body = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold">{title}</h1>
          {toolbar}
        </div>
        <GhostPly
          key={key}
          commute={{ tasks: left, done: mountDone, intro: stage.intro, onTaskDone: onGhostTask, onFinished: onGhostDone }}
        />
      </>
    );
  } else if (stage.kind === 'listen') {
    body = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold">{title}</h1>
          {toolbar}
        </div>
        <ListenStretchView key={key} plies={stage.plies} intro={stage.intro} source={listenSource} onFinished={onListenDone} />
      </>
    );
  } else {
    const View =
      stage.drill === 'color_parity'
        ? ColorParityView
        : stage.drill === 'relative_square'
          ? RelativeSquareView
          : stage.drill === 'knight_route'
            ? KnightRouteView
            : SliderRouteView;
    body = <View key={key} options={options_} title={title} subtitle={subtitle} toolbar={toolbar} showSummary={false} />;
  }

  return (
    <VoiceModeContext.Provider value={voiceMode}>
      <div data-testid="commute-running" data-stage={stageIndex} data-stage-id={stage.id} data-paused={paused} className="flex flex-col gap-3">
        {body}
      </div>
    </VoiceModeContext.Provider>
  );
}
