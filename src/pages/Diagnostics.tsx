import { Check, Copy, Download, RotateCcw, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SquareGrid, type SquareMark } from '../components/SquareGrid';
import { exportBackup, importBackup, parseBackup, resetAll } from '../db/backup';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveSettings } from '../db/db';
import { syncParityGate } from '../db/paritySync';
import type { DrillType, Orientation, Square } from '../db/schema';
import { ALL_INPUT_METHODS, GATES, GATE_INPUT_METHODS, SAMPLER_TARGET_MS } from '../engine/adaptive';
import {
  CALIBRATION_MIN_DAYS,
  CALIBRATION_MIN_REPS,
  calibrationRows,
  calibrationSummary,
  type CalibrationVerdict,
} from '../engine/calibration';
import { blindGameFromRecord } from '../drills/blindGameRecord';
import { toPgn } from '../engine/blindGame';
import { blindSummary } from '../engine/blindStats';
import { ERROR_LABELS } from '../engine/geometry';
import { ghostSummary, ghostSuccess } from '../engine/ghostLadder';
import { GHOST_LEVELS } from '../engine/ghostPly';
import {
  BREAKDOWN_BUCKETS,
  BUCKET_LABELS,
  accuracyColor,
  errorBreakdown,
  filterAttempts,
  latencyColor,
  perSquareStats,
  perspectiveGap,
} from '../engine/stats';
import {
  useAllAttempts,
  useAttemptsFor,
  useRecentAttemptsAllDrills,
  useAllBlindGames,
  useAllGhostAttempts,
  useReplaySessions,
} from '../hooks/useAttempts';
import { formatAccuracyDelta, formatMedianDelta, type DeltaTone } from '../engine/progressFormat';
import { CANDIDATE_GRADES, RAY_TYPE_LABELS, accuracyByMeta, auditAccuracy, candidateDistribution, knightAccuracyByDistance, rayAccuracyByType } from '../engine/replayStats';
import { reviewSummary } from '../engine/ghostReview';
import { dailyTrend, ghostDailyTrend, weekOverWeek } from '../engine/trends';
import type { RayQuestionType } from '../engine/rayCast';

type Metric = 'accuracy' | 'latency';
type Perspective = Orientation | 'all';

const HEATMAP_DRILLS: readonly { id: DrillType; label: string; oriented: boolean }[] = [
  { id: 'coordinate_lock', label: 'Coordinate Lock', oriented: true },
  { id: 'name_square', label: 'Name the Square', oriented: true },
  { id: 'color_parity', label: 'Color Parity', oriented: false },
];

function Segmented<T extends string>({
  value,
  options,
  onChange,
  testId,
}: {
  value: T;
  options: readonly { id: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  testId?: string;
}) {
  return (
    <div className="flex rounded-lg bg-zinc-900 p-0.5 ring-1 ring-zinc-800" data-testid={testId}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          data-testid={testId ? `${testId}-${o.id}` : undefined}
          className={`min-h-12 min-w-12 rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-30 ${
            value === o.id ? 'bg-sky-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Card({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4" data-testid={testId}>
      <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">{title}</h2>
      {children}
    </div>
  );
}

const fmtPct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);
const fmtMs = (x: number | null) => (x === null ? '–' : `${Math.round(x)} ms`);

export function Diagnostics() {
  const [drill, setDrill] = useState<DrillType>('coordinate_lock');
  const [metric, setMetric] = useState<Metric>('accuracy');
  const [perspective, setPerspective] = useState<Perspective>('all');
  const [inspected, setInspected] = useState<Square | null>(null);
  const [pinned, setPinned] = useState<Square | null>(null);

  const oriented = HEATMAP_DRILLS.find((d) => d.id === drill)?.oriented ?? false;
  const effectivePerspective: Perspective = oriented ? perspective : 'all';
  const all = useAllAttempts(drill);
  const attempts = useMemo(
    () => filterAttempts(all ?? [], { orientation: effectivePerspective }),
    [all, effectivePerspective],
  );
  const squares = useMemo(() => perSquareStats(attempts), [attempts]);
  const breakdown = useMemo(() => errorBreakdown(attempts), [attempts]);
  const gap = useMemo(
    () => perspectiveGap(filterAttempts(all ?? [], { inputMethods: GATE_INPUT_METHODS })),
    [all],
  );
  const target = SAMPLER_TARGET_MS[drill];

  const fills: Partial<Record<Square, string>> = {};
  const labels: Partial<Record<Square, string>> = {};
  for (const s of squares.values()) {
    if (s.n === 0) continue;
    const color = metric === 'accuracy' ? accuracyColor(s.accuracy) : latencyColor(s.medianMs, target);
    if (color) fills[s.square] = color;
    labels[s.square] =
      metric === 'accuracy'
        ? fmtPct(s.accuracy).replace('%', '')
        : s.medianMs === null
          ? ''
          : (s.medianMs / 1000).toFixed(1);
  }
  const focus = pinned ?? inspected;
  const marks: Partial<Record<Square, SquareMark>> | undefined = focus ? { [focus]: 'selected' } : undefined;
  const focusStat = focus ? squares.get(focus) : undefined;
  const maxBucket = Math.max(1, ...BREAKDOWN_BUCKETS.map((b) => breakdown.counts[b]));

  return (
    <section className="flex flex-col gap-5" data-testid="diagnostics">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Diagnostics</h1>
        <p className="text-sm text-zinc-400">Where the board is still blurry, and which way your errors lean.</p>
      </header>

      <div className="flex flex-wrap gap-2">
        <Segmented
          testId="diag-drill"
          value={drill}
          onChange={(d) => {
            setDrill(d);
            setPinned(null);
          }}
          options={HEATMAP_DRILLS.map((d) => ({ id: d.id, label: d.label }))}
        />
        <Segmented
          testId="diag-metric"
          value={metric}
          onChange={setMetric}
          options={[
            { id: 'accuracy', label: 'Accuracy' },
            { id: 'latency', label: 'Median time' },
          ]}
        />
        <Segmented
          testId="diag-perspective"
          value={effectivePerspective}
          onChange={setPerspective}
          options={[
            { id: 'all', label: 'All' },
            { id: 'white', label: 'White', disabled: !oriented },
            { id: 'black', label: 'Black', disabled: !oriented },
          ]}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="mx-auto w-full max-w-[min(92vw,30rem)]">
          <SquareGrid
            orientation={effectivePerspective === 'black' ? 'black' : 'white'}
            showCoordinates
            fills={fills}
            labels={labels}
            marks={marks}
            testId="diag-heatmap"
            ariaLabel={`${metric} heatmap`}
            onSquareHover={setInspected}
            onSquarePointerDown={(sq) => setPinned((p) => (p === sq ? null : sq))}
          />
          <p className="mt-1 text-center text-xs text-zinc-500">
            {all === undefined
              ? 'Loading…'
              : `${attempts.length} attempts · ${metric === 'accuracy' ? 'accuracy %' : `median seconds (target ${target / 1000}s)`} · grey = no data · tap to pin`}
          </p>
        </div>
        <div className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm" data-testid="square-inspector">
          {focusStat ? (
            <>
              <div className="font-mono text-3xl font-bold">{focusStat.square}</div>
              <div>
                Attempts: <span className="tabular-nums">{focusStat.n}</span>
              </div>
              <div>
                Accuracy: <span className="tabular-nums">{fmtPct(focusStat.accuracy)}</span>
              </div>
              <div>
                Median: <span className="tabular-nums">{fmtMs(focusStat.medianMs)}</span>
              </div>
              {Object.entries(focusStat.errors).map(([type, count]) => (
                <div key={type} className="text-zinc-400">
                  {ERROR_LABELS[type as keyof typeof ERROR_LABELS]} × {count}
                </div>
              ))}
            </>
          ) : (
            <p className="text-zinc-500">Hover or tap a square for its numbers.</p>
          )}
        </div>
      </div>

      {oriented && (
        <Card title="Error types" testId="error-breakdown">
          {breakdown.misses === 0 ? (
            <p className="text-sm text-zinc-500">No misses yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {BREAKDOWN_BUCKETS.map((b) => (
                <li key={b} className="grid grid-cols-[9.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                  <span className="text-zinc-300">{BUCKET_LABELS[b]}</span>
                  <span className="h-3 overflow-hidden rounded bg-zinc-800">
                    <span
                      className={`block h-full ${b === 'ambiguous' ? 'bg-zinc-500' : b === 'other' || b === 'adjacent_slip' ? 'bg-sky-600' : 'bg-amber-500'}`}
                      style={{ width: `${(breakdown.counts[b] / maxBucket) * 100}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-zinc-400" data-testid={`bucket-${b}`}>
                    {breakdown.counts[b]}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-zinc-500">
            Amber = perspective errors. Ambiguous = centre squares where a flip is also a one-square slip.
          </p>
        </Card>
      )}

      {oriented && (
        <Card title="White vs Black (last 50 each)" testId="perspective-gap">
          <div className="grid grid-cols-3 gap-2 text-sm tabular-nums">
            <div />
            <div className="text-zinc-500">Accuracy</div>
            <div className="text-zinc-500">Median</div>
            <div>White</div>
            <div>{fmtPct(gap.white.accuracy)}</div>
            <div>{fmtMs(gap.white.medianMs)}</div>
            <div>Black</div>
            <div>{fmtPct(gap.black.accuracy)}</div>
            <div>{fmtMs(gap.black.medianMs)}</div>
          </div>
          <p className="text-sm">
            Gap: <span className="font-semibold tabular-nums">{gap.gapMs === null ? '–' : `${Math.round(gap.gapMs)} ms`}</span>
            <span className="text-zinc-500"> (the parity gate wants ≤ 200 ms)</span>
          </p>
        </Card>
      )}

      <ProgressSection />

      <RayCastSection />

      <KnightRouteSection />
      <SliderRouteSection />
      <ReviewSection />
      <CommuteSection />

      <ReplaySection />

      <GhostSection />

      <BlindGamesSection />

      <CalibrationSection />

      <BackupCard />
    </section>
  );
}

const PIECE_LETTER_LABEL: Record<'K' | 'Q' | 'R' | 'B' | 'N' | 'P', string> = {
  K: 'King',
  Q: 'Queen',
  R: 'Rook',
  B: 'Bishop',
  N: 'Knight',
  P: 'Pawn',
};

function BlindGamesSection() {
  const games = useAllBlindGames();
  const summary = useMemo(() => blindSummary(games ?? []), [games]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const recent = [...(games ?? [])].slice(-10).reverse();

  return (
    <Card title="Blindfold Games" testId="blind-diagnostics">
      {games === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : summary.games === 0 ? (
        <p className="text-sm text-zinc-500">No blindfold games logged yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-4 text-sm tabular-nums">
            <div>
              Games: <strong className="text-zinc-200">{summary.games}</strong> ({summary.wins}W / {summary.draws}D /{' '}
              {summary.losses}L)
            </div>
            <div>
              Illegal / game:{' '}
              <strong className="text-zinc-200">
                {summary.illegalPerGame === null ? '–' : summary.illegalPerGame.toFixed(1)}
              </strong>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">By checkpoint</div>
              <ul className="flex flex-col gap-1.5 text-sm tabular-nums">
                {summary.byCheckpoint.map((c) => {
                  const pct = c.accuracy !== null ? Math.round(c.accuracy * 100) : 0;
                  return (
                    <li key={c.move} className="grid grid-cols-[5rem_1fr_4.5rem] items-center gap-2">
                      <span className="text-zinc-300">Move {c.move}</span>
                      <span className="h-2.5 overflow-hidden rounded bg-zinc-800">
                        <span className="block h-full bg-sky-500" style={{ width: `${c.accuracy !== null ? pct : 0}%` }} />
                      </span>
                      <span className="text-right text-zinc-400">
                        {c.accuracy !== null ? `${pct}% (${c.n})` : '–'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">By stage</div>
              {summary.byVisibility.length === 0 ? (
                <p className="text-xs text-zinc-500">–</p>
              ) : (
                <ul className="flex flex-col gap-1.5 text-sm tabular-nums">
                  {summary.byVisibility.map((v) => {
                    const pct = v.avgAccuracy !== null ? Math.round(v.avgAccuracy * 100) : 0;
                    return (
                      <li key={v.visibility} className="grid grid-cols-[5rem_1fr_4.5rem] items-center gap-2">
                        <span className="capitalize text-zinc-300">{v.visibility}</span>
                        <span className="h-2.5 overflow-hidden rounded bg-zinc-800">
                          <span
                            className="block h-full bg-emerald-500"
                            style={{ width: `${v.avgAccuracy !== null ? pct : 0}%` }}
                          />
                        </span>
                        <span className="text-right text-zinc-400">
                          {v.avgAccuracy !== null ? `${pct}% (${v.games})` : `– (${v.games})`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Piece decay (lost / seen)
            </div>
            <ul className="flex flex-col gap-1.5 text-sm tabular-nums">
              {(['K', 'Q', 'R', 'B', 'N', 'P'] as const).map((letter) => {
                const d = summary.decayByPiece[letter];
                const pct = d.seen > 0 ? Math.round((d.lost / d.seen) * 100) : 0;
                return (
                  <li key={letter} className="grid grid-cols-[5rem_1fr_5rem] items-center gap-2">
                    <span className="text-zinc-300">{PIECE_LETTER_LABEL[letter]}</span>
                    <span className="h-2.5 overflow-hidden rounded bg-zinc-800">
                      <span className="block h-full bg-amber-500" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-right text-zinc-400">
                      {d.seen > 0 ? `${d.lost}/${d.seen}` : '–'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Recent games</div>
            <ul className="divide-y divide-zinc-800 text-sm">
              {recent.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                    <span className="text-zinc-400">{new Date(g.startedAt).toISOString().slice(0, 10)}</span>
                    <span className="capitalize">{g.userColor}</span>
                    <span>Elo {g.engineElo}</span>
                    <span className="capitalize text-zinc-400">{g.visibility}</span>
                    <span className="font-semibold text-white">{g.result ?? 'in progress'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const pgn = toPgn(blindGameFromRecord(g));
                      void navigator.clipboard?.writeText(pgn);
                      setCopiedId(g.id);
                    }}
                    className="min-h-12 rounded bg-zinc-800 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-700"
                  >
                    {copiedId === g.id ? 'Copied' : 'Copy PGN'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}

function Bar({ label, n, of, testId }: { label: string; n: number; of: number; testId?: string }) {
  const pct = of > 0 ? Math.round((n / of) * 100) : 0;
  return (
    <li className="grid grid-cols-[9.5rem_1fr_4.75rem] items-center gap-2 text-sm tabular-nums sm:grid-cols-[11rem_1fr_5rem]" data-testid={testId}>
      <span className="leading-tight text-zinc-300">{label}</span>
      <span className="h-3 overflow-hidden rounded bg-zinc-800">
        <span className="block h-full bg-sky-500" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-right text-zinc-400">{of > 0 ? `${n}/${of} (${pct}%)` : '–'}</span>
    </li>
  );
}

const PROGRESS_DRILLS: readonly { id: DrillType; label: string }[] = [
  { id: 'color_parity', label: 'Color Parity' },
  { id: 'coordinate_lock', label: 'Coordinate Lock' },
  { id: 'name_square', label: 'Name the Square' },
  { id: 'geometry_link', label: 'Diagonal & Knight' },
  { id: 'knight_route', label: 'Knight Route' },
  { id: 'slider_route', label: 'Slider Route' },
  { id: 'relative_square', label: 'Relative Square' },
  { id: 'ray_cast', label: 'Ray-Casting' },
];

const TONE_CLASS: Record<DeltaTone, string> = {
  good: 'text-emerald-400',
  bad: 'text-red-400',
  neutral: 'text-zinc-400',
};

const CHART_W = 280;
const CHART_PAD_L = 30;
const CHART_PAD_R = 8;
const CHART_PLOT_W = CHART_W - CHART_PAD_L - CHART_PAD_R;
const dayCenterX = (i: number, total = 14) => CHART_PAD_L + ((i + 0.5) * CHART_PLOT_W) / total;

function PercentGuides({ padT, plotH }: { padT: number; plotH: number }) {
  const levels = [
    { label: '100%', y: padT, dashed: true },
    { label: '50%', y: padT + plotH / 2, dashed: true },
    { label: '0%', y: padT + plotH, dashed: false },
  ];
  return (
    <>
      {levels.map((g) => (
        <g key={g.label}>
          <line
            x1={CHART_PAD_L}
            x2={CHART_PAD_L + CHART_PLOT_W}
            y1={g.y}
            y2={g.y}
            stroke="#27272a"
            strokeWidth={1}
            strokeDasharray={g.dashed ? '2 2' : undefined}
          />
          <text x={CHART_PAD_L - 3} y={g.y} textAnchor="end" dominantBaseline="middle" fontSize={9.5} fill="#a1a1aa">
            {g.label}
          </text>
        </g>
      ))}
    </>
  );
}

function DateAxisLabels({ days, y }: { days: readonly string[]; y: number }) {
  if (days.length === 0) return null;
  const indices = [0, Math.floor((days.length - 1) / 2), days.length - 1];
  return (
    <>
      {indices.map((idx) => (
        <text key={idx} x={dayCenterX(idx, days.length)} y={y} textAnchor="middle" fontSize={9.5} fill="#a1a1aa">
          {days[idx]!.slice(5)}
        </text>
      ))}
    </>
  );
}

function ProgressSection() {
  const allAttempts = useRecentAttemptsAllDrills(14);
  const ghostAll = useAllGhostAttempts();
  const [pickedDrill, setPickedDrill] = useState<DrillType | null>(null);
  // Typed / tapped by default, like the gates (voice is much slower). Commute reps are spoken.
  const [inputs, setInputs] = useState<'typed' | 'all'>('typed');
  const inputMethods = inputs === 'all' ? ALL_INPUT_METHODS : GATE_INPUT_METHODS;
  const now = Date.now();

  const activeDrill: DrillType =
    pickedDrill ??
    (allAttempts
      ? (PROGRESS_DRILLS.find((d) =>
          dailyTrend(allAttempts, { days: 14, now, drill: d.id, inputMethods }).some((day) => day.reps > 0),
        )?.id ?? 'coordinate_lock')
      : 'coordinate_lock');

  const trend = dailyTrend(allAttempts ?? [], { days: 14, now, drill: activeDrill, inputMethods });
  const wow = weekOverWeek(allAttempts ?? [], { now, drill: activeDrill, inputMethods });
  const hasDrillReps = trend.some((d) => d.reps > 0);
  const hasVoiceOnly =
    !hasDrillReps &&
    inputs === 'typed' &&
    dailyTrend(allAttempts ?? [], { days: 14, now, drill: activeDrill, inputMethods: ALL_INPUT_METHODS }).some((d) => d.reps > 0);
  const accDelta = formatAccuracyDelta(wow.thisWeek, wow.lastWeek);
  const medDelta = formatMedianDelta(wow.thisWeek, wow.lastWeek);

  const slotW = CHART_PLOT_W / 14;
  const barW = Math.max(6, slotW - 4);
  const maxReps = Math.max(1, ...trend.map((d) => d.reps));
  const mainPadT = 8;
  const mainPlotH = 76;
  const accPoints = trend
    .map((d, i) =>
      d.accuracy === null
        ? null
        : { day: d.day, x: dayCenterX(i), y: mainPadT + mainPlotH * (1 - d.accuracy), accuracy: d.accuracy },
    )
    .filter((p): p is NonNullable<typeof p> => p !== null);

  const medPadT = 8;
  const medPlotH = 48;
  const targetMs = SAMPLER_TARGET_MS[activeDrill];
  const medianPoints = trend
    .map((d, i) => (d.medianMs === null ? null : { day: d.day, x: dayCenterX(i), ms: d.medianMs }))
    .filter((p): p is NonNullable<typeof p> => p !== null);
  const maxMs = Math.max(targetMs * 1.15, Math.max(0, ...medianPoints.map((p) => p.ms)) * 1.15, 100);
  const yForMs = (ms: number) => medPadT + medPlotH * (1 - Math.min(1, Math.max(0, ms / maxMs)));
  const targetY = yForMs(targetMs);

  const ghostBoard = ghostDailyTrend(ghostAll ?? [], { days: 14, now, boardless: false });
  const ghostBoardless = ghostDailyTrend(ghostAll ?? [], { days: 14, now, boardless: true });
  const hasGhost = ghostBoard.some((d) => d.n > 0) || ghostBoardless.some((d) => d.n > 0);
  const ghostPadT = 8;
  const ghostPlotH = 56;
  const ghostSeries = [
    {
      key: 'board',
      label: 'Board',
      color: '#38bdf8',
      dashed: false,
      testId: 'ghost-series-board',
      data: ghostBoard,
    },
    {
      key: 'boardless',
      label: 'No board',
      color: '#fbbf24',
      dashed: true,
      testId: 'ghost-series-boardless',
      data: ghostBoardless,
    },
  ] as const;

  return (
    <Card title="Progress" testId="progress-section">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" data-testid="progress-drill">
        {PROGRESS_DRILLS.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => setPickedDrill(d.id)}
            data-testid={`progress-drill-${d.id}`}
            className={`min-h-12 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              activeDrill === d.id
                ? 'bg-sky-600 text-white'
                : 'bg-zinc-950/60 text-zinc-400 ring-1 ring-zinc-800 hover:text-zinc-100'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      <div className="self-start">
        <Segmented
          testId="progress-input"
          value={inputs}
          onChange={setInputs}
          options={[
            { id: 'typed', label: 'Typed / tapped' },
            { id: 'all', label: 'Incl. voice' },
          ]}
        />
      </div>

      {allAttempts === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : !hasDrillReps ? (
        <p className="text-sm text-zinc-500" data-testid="progress-empty">
          {hasVoiceOnly
            ? 'Your recent reps here were by voice. Choose "Incl. voice" to see them.'
            : 'Train for a few days to see a trend.'}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-zinc-400">
              <span>Reps &amp; accuracy</span>
              <span className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-sm bg-[#0284c7]/60" />
                  Reps
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#34d399]" />
                  Accuracy
                </span>
              </span>
            </div>
            <svg viewBox="0 0 280 108" className="block h-auto w-full" data-testid="progress-chart">
              <PercentGuides padT={mainPadT} plotH={mainPlotH} />
              {trend.map((d, i) => {
                if (d.reps <= 0) return null;
                const barH = Math.max(2, (d.reps / maxReps) * mainPlotH);
                const barX = CHART_PAD_L + i * slotW + (slotW - barW) / 2;
                const barY = mainPadT + mainPlotH - barH;
                return (
                  <rect
                    key={d.day}
                    x={barX}
                    y={barY}
                    width={barW}
                    height={barH}
                    rx={2}
                    fill="#0284c7"
                    fillOpacity={0.35}
                    data-testid="progress-bar"
                    data-day={d.day}
                    data-reps={d.reps}
                  >
                    <title>{`${d.day}: ${d.reps} reps · ${fmtPct(d.accuracy)} · ${fmtMs(d.medianMs)}`}</title>
                  </rect>
                );
              })}
              {accPoints.length >= 2 && (
                <polyline
                  fill="none"
                  stroke="#34d399"
                  strokeWidth={1.75}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={accPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                  data-testid="progress-accuracy-line"
                />
              )}
              {accPoints.map((p) => (
                <circle key={p.day} cx={p.x} cy={p.y} r={2.5} fill="#34d399">
                  <title>{`${p.day}: ${fmtPct(p.accuracy)}`}</title>
                </circle>
              ))}
              <DateAxisLabels days={trend.map((d) => d.day)} y={103} />
            </svg>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-zinc-400">
              <span>Median latency</span>
              <span className="text-zinc-500">Target {fmtMs(targetMs)}</span>
            </div>
            <svg viewBox="0 0 280 68" className="block h-auto w-full" data-testid="progress-median-chart">
              <line
                x1={CHART_PAD_L}
                x2={CHART_PAD_L + CHART_PLOT_W}
                y1={medPadT + medPlotH}
                y2={medPadT + medPlotH}
                stroke="#27272a"
                strokeWidth={1}
              />
              <line
                x1={CHART_PAD_L}
                x2={CHART_PAD_L + CHART_PLOT_W}
                y1={targetY}
                y2={targetY}
                stroke="#52525b"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <text x={CHART_PAD_L - 3} y={targetY} textAnchor="end" dominantBaseline="middle" fontSize={9.5} fill="#a1a1aa">
                {`${(targetMs / 1000).toFixed(1)}s`}
              </text>
              {medianPoints.length >= 2 && (
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={1.75}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={medianPoints.map((p) => `${p.x.toFixed(1)},${yForMs(p.ms).toFixed(1)}`).join(' ')}
                />
              )}
              {medianPoints.map((p) => (
                <circle key={p.day} cx={p.x} cy={yForMs(p.ms)} r={2.5} fill="#38bdf8">
                  <title>{`${p.day}: ${fmtMs(p.ms)}`}</title>
                </circle>
              ))}
            </svg>
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl bg-zinc-950/60 p-3 ring-1 ring-zinc-800/80" data-testid="progress-wow">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums" data-testid="wow-accuracy">
              <span className="text-zinc-400">Accuracy (this wk vs last)</span>
              <span className="flex flex-wrap items-center gap-2">
                <span>
                  <strong className="text-zinc-100">{fmtPct(wow.thisWeek.accuracy)}</strong>{' '}
                  <span className="text-xs text-zinc-500">({wow.thisWeek.n} reps)</span>
                  <span className="mx-1.5 text-zinc-600">vs</span>
                  <span className="text-zinc-300">{fmtPct(wow.lastWeek.accuracy)}</span>{' '}
                  <span className="text-xs text-zinc-500">({wow.lastWeek.n} reps)</span>
                </span>
                {accDelta && <span className={`font-semibold ${TONE_CLASS[accDelta.tone]}`}>{accDelta.text}</span>}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums" data-testid="wow-median">
              <span className="text-zinc-400">Median (this wk vs last)</span>
              <span className="flex flex-wrap items-center gap-2">
                <span>
                  <strong className="text-zinc-100">{fmtMs(wow.thisWeek.medianMs)}</strong>
                  <span className="mx-1.5 text-zinc-600">vs</span>
                  <span className="text-zinc-300">{fmtMs(wow.lastWeek.medianMs)}</span>
                </span>
                {medDelta && <span className={`font-semibold ${TONE_CLASS[medDelta.tone]}`}>{medDelta.text}</span>}
              </span>
            </div>
          </div>

          <p className="text-xs text-zinc-500" data-testid="progress-caption">
            {inputs === 'all'
              ? 'Last 14 local days · voice included (voice is slower, so medians differ from the gates)'
              : 'Last 14 local days · keyboard / tap reps (same as graduation gates)'}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-zinc-800 pt-3" data-testid="progress-ghost">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Ghost-Ply daily success</span>
          <div className="flex items-center gap-3 text-xs text-zinc-400">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 bg-[#38bdf8]" />
              Board
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-[#fbbf24]" />
              No board
            </span>
          </div>
        </div>
        {ghostAll === undefined ? (
          <p className="text-sm text-zinc-500">Loading…</p>
        ) : !hasGhost ? (
          <p className="text-sm text-zinc-500">No Ghost-Ply tasks in the last 14 days.</p>
        ) : (
          <svg viewBox="0 0 280 88" className="block h-auto w-full" data-testid="progress-ghost-chart">
            <PercentGuides padT={ghostPadT} plotH={ghostPlotH} />
            {ghostSeries.map(({ key, label, color, dashed, testId, data }) => {
              const pts = data
                .map((d, i) =>
                  d.successRate === null
                    ? null
                    : { day: d.day, x: dayCenterX(i), y: ghostPadT + ghostPlotH * (1 - d.successRate), rate: d.successRate, n: d.n },
                )
                .filter((p): p is NonNullable<typeof p> => p !== null);
              if (pts.length === 0) return null;
              return (
                <g key={key} data-testid={testId}>
                  {pts.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke={color}
                      strokeWidth={1.75}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      strokeDasharray={dashed ? '4 3' : undefined}
                      points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                    />
                  )}
                  {pts.map((p) => (
                    <circle key={p.day} cx={p.x} cy={p.y} r={2.5} fill={color}>
                      <title>{`${label} · ${p.day}: ${fmtPct(p.rate)} (${p.n})`}</title>
                    </circle>
                  ))}
                </g>
              );
            })}
            <DateAxisLabels days={ghostBoard.map((d) => d.day)} y={83} />
          </svg>
        )}
      </div>
    </Card>
  );
}

function RayCastSection() {
  const all = useAllAttempts('ray_cast');
  const byType = useMemo(() => rayAccuracyByType(all ?? []), [all]);
  return (
    <Card title="Ray-Casting" testId="ray-diagnostics">
      {all === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : all.length === 0 ? (
        <p className="text-sm text-zinc-500">No Ray-Casting answers logged yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {(Object.keys(RAY_TYPE_LABELS) as RayQuestionType[]).map((t) => (
            <Bar key={t} label={RAY_TYPE_LABELS[t]} n={byType[t].correct} of={byType[t].n} testId={`ray-type-${t}`} />
          ))}
        </ul>
      )}
    </Card>
  );
}

const KNIGHT_DISTANCES = [1, 2, 3, 4, 5, 6] as const;

function KnightRouteSection() {
  const all = useAllAttempts('knight_route');
  const byDist = useMemo(() => knightAccuracyByDistance(all ?? []), [all]);
  return (
    <Card title="Knight Route" testId="knight-diagnostics">
      {all === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : all.length === 0 ? (
        <p className="text-sm text-zinc-500">No Knight Route answers logged yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {KNIGHT_DISTANCES.map((d) => {
            const stat = byDist[d] ?? { n: 0, correct: 0 };
            return (
              <Bar
                key={d}
                label={`${d} ${d === 1 ? 'move' : 'moves'}`}
                n={stat.correct}
                of={stat.n}
                testId={`knight-dist-${d}`}
              />
            );
          })}
        </ul>
      )}
    </Card>
  );
}

const SLIDER_KINDS = [
  ['open', 'Open line'],
  ['blocked_line', 'Blocked direct line'],
  ['never', 'Never (bishop colour)'],
] as const;
const SLIDER_PIECE_ROWS = [
  ['rook', 'Rook'],
  ['bishop', 'Bishop'],
  ['queen', 'Queen'],
] as const;

/** M5: Slider Route accuracy by prompt kind and by piece. */
function SliderRouteSection() {
  const all = useAllAttempts('slider_route');
  const byKind = useMemo(() => accuracyByMeta(all ?? [], 'kind', SLIDER_KINDS.map(([k]) => k)), [all]);
  const byPiece = useMemo(() => accuracyByMeta(all ?? [], 'piece', SLIDER_PIECE_ROWS.map(([k]) => k)), [all]);
  const label = (rows: readonly (readonly [string, string])[], v: string) => rows.find(([k]) => k === v)?.[1] ?? v;
  return (
    <Card title="Slider Route" testId="slider-diagnostics">
      {all === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : all.length === 0 ? (
        <p className="text-sm text-zinc-500">No Slider Route answers logged yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-1.5">
            {byKind.map((r) => (
              <Bar key={r.value} label={label(SLIDER_KINDS, r.value)} n={r.correct} of={r.n} testId={`slider-kind-${r.value}`} />
            ))}
          </ul>
          <ul className="flex flex-col gap-1.5">
            {byPiece.map((r) => (
              <Bar key={r.value} label={label(SLIDER_PIECE_ROWS, r.value)} n={r.correct} of={r.n} testId={`slider-piece-${r.value}`} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** M5: the missed-puzzle review queue. */
function ReviewSection() {
  const ghostAll = useAllGhostAttempts();
  const s = useMemo(() => (ghostAll ? reviewSummary(ghostAll, Date.now()) : null), [ghostAll]);
  return (
    <Card title="Missed-puzzle review" testId="review-diagnostics">
      {!s ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : s.waiting + s.retired + s.reviews === 0 ? (
        <p className="text-sm text-zinc-500">Nothing missed yet. Missed Ghost-Ply puzzles come back after 1, 3 and 7 days.</p>
      ) : (
        <div className="flex flex-wrap gap-4 text-sm tabular-nums" data-testid="review-stats">
          <div>
            In review: <strong className="text-zinc-200">{s.waiting}</strong>
          </div>
          <div>
            Due now: <strong className="text-zinc-200">{s.due}</strong>
          </div>
          <div>
            Retired: <strong className="text-zinc-200">{s.retired}</strong>
          </div>
          <div>
            Reviews passed:{' '}
            <strong className="text-zinc-200">
              {s.reviewsPassed}/{s.reviews}
            </strong>
          </div>
        </div>
      )}
    </Card>
  );
}

/** M5: the last commute runs (session records of kind 'commute'). */
function CommuteSection() {
  const runs = useLiveQuery(() => db.sessions.where('kind').equals('commute').sortBy('startedAt'), []);
  const recent = [...(runs ?? [])].reverse().slice(0, 8);
  return (
    <Card title="Commute runs" testId="commute-diagnostics">
      {runs === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : runs.length === 0 ? (
        <p className="text-sm text-zinc-500">No commute runs yet.</p>
      ) : (
        <ul className="divide-y divide-zinc-800 text-sm">
          {recent.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
              <span>{new Date(r.startedAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              <span className="text-xs tabular-nums text-zinc-400">
                {r.endedAt === undefined ? 'not finished' : `${r.correct}/${r.reps} right`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ReplaySection() {
  const sessions = useReplaySessions(50);
  const dist = useMemo(() => candidateDistribution(sessions ?? []), [sessions]);
  const totalCandidates = CANDIDATE_GRADES.reduce((s, g) => s + dist[g], 0);
  const recent = [...(sessions ?? [])].reverse();
  return (
    <Card title="Replay" testId="replay-diagnostics">
      {sessions === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : sessions.length === 0 ? (
        <p className="text-sm text-zinc-500">No replays yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Audit accuracy over sessions</div>
            <div className="flex h-16 items-end gap-1" data-testid="replay-audit-trend">
              {sessions.map((s) => {
                const a = auditAccuracy(s);
                return (
                  <span
                    key={s.id}
                    title={`${s.title}: ${a === null ? 'no audits' : fmtPct(a)}`}
                    className={`w-3 rounded-t ${a === null ? 'bg-zinc-800' : 'bg-sky-500'}`}
                    style={{ height: `${a === null ? 8 : Math.max(8, a * 100)}%` }}
                  />
                );
              })}
            </div>
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Candidate moves</div>
            <ul className="flex flex-col gap-1.5">
              {CANDIDATE_GRADES.map((g) => (
                <Bar key={g} label={g[0]!.toUpperCase() + g.slice(1)} n={dist[g]} of={totalCandidates} />
              ))}
            </ul>
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Recent sessions</div>
            <ul className="divide-y divide-zinc-800 text-sm">
              {recent.slice(0, 10).map((s) => {
                const a = auditAccuracy(s);
                return (
                  <li key={s.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">{s.title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-zinc-400">
                      {new Date(s.startedAt).toLocaleDateString()} · audits {a === null ? '–' : fmtPct(a)} · {s.candidates.length} cand.
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}

function GhostSection() {
  const ghostAll = useAllGhostAttempts();
  const summary = useMemo(() => ghostSummary(ghostAll ?? []), [ghostAll]);
  const byPlies = new Map(summary.byLevel.map((l) => [l.plies, l]));
  const recent = [...(ghostAll ?? [])].slice(-10).reverse();

  return (
    <Card title="Ghost-Ply" testId="ghost-diagnostics">
      {ghostAll === undefined ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : summary.attempts === 0 ? (
        <p className="text-sm text-zinc-500">No Ghost-Ply tasks logged yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-4 text-sm tabular-nums">
            <div>
              Tasks: <strong className="text-zinc-200">{summary.attempts}</strong>
            </div>
            <div>
              Check accuracy: <strong className="text-zinc-200">{fmtPct(summary.checkAccuracy)}</strong>
            </div>
            <div>
              Move accuracy: <strong className="text-zinc-200">{fmtPct(summary.moveAccuracy)}</strong>
            </div>
            <div>
              Best level: <strong className="text-zinc-200">{summary.bestLevel ?? '–'}</strong>
            </div>
          </div>

          <ul className="flex flex-col gap-1.5">
            {GHOST_LEVELS.map((plies) => {
              const stat = byPlies.get(plies);
              const pct = stat && stat.n > 0 ? Math.round((stat.successes / stat.n) * 100) : 0;
              return (
                <li key={plies} className="grid grid-cols-[5.5rem_1fr_5rem] items-center gap-2 text-sm tabular-nums">
                  <span className="text-zinc-300">Level {plies}</span>
                  <span className="h-3 overflow-hidden rounded bg-zinc-800">
                    <span className="block h-full bg-sky-500" style={{ width: `${stat ? pct : 0}%` }} />
                  </span>
                  <span className="text-right text-zinc-400">
                    {stat ? `${stat.successes}/${stat.n} (${pct}%)` : '–'}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Recent tasks</div>
            <ul className="divide-y divide-zinc-800 text-sm">
              {recent.map((a) => {
                const ok = ghostSuccess(a);
                return (
                  <li key={`${a.puzzleId}-${a.timestamp}`} className="flex items-center justify-between gap-2 py-1.5">
                    <div className="flex items-center gap-3">
                      <a
                        href={`https://lichess.org/training/${a.puzzleId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-sky-400 hover:underline"
                      >
                        {a.puzzleId}
                      </a>
                      <span className="text-xs text-zinc-400">L{a.plies}</span>
                      {a.boardless && (
                        <span className="rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                          no board
                        </span>
                      )}
                    </div>
                    <span className={ok ? 'font-semibold text-emerald-400' : 'font-semibold text-red-400'}>
                      {ok ? '✓' : '✗'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}

const ALL_GATE_DRILLS: readonly DrillType[] = Object.keys(GATES) as DrillType[];

const CALIBRATION_DRILL_LABELS: Record<DrillType, string> = {
  color_parity: 'Color Parity',
  coordinate_lock: 'Coordinate Lock',
  name_square: 'Name the Square',
  geometry_link: 'Diagonal & Knight',
  ray_cast: 'Ray-Casting',
  knight_route: 'Knight Route',
  slider_route: 'Slider Route',
  relative_square: 'Relative Square',
};

const VERDICT_STYLE: Record<CalibrationVerdict, { label: string; badge: string }> = {
  not_enough_data: {
    label: 'Not enough data',
    badge: 'bg-zinc-800 text-zinc-300',
  },
  met: {
    label: 'Met',
    badge: 'bg-emerald-950 text-emerald-300 ring-1 ring-emerald-700/60',
  },
  accuracy_short: {
    label: 'Accuracy short',
    badge: 'bg-amber-950 text-amber-300 ring-1 ring-amber-700/60',
  },
  too_slow: {
    label: 'Too slow',
    badge: 'bg-amber-950 text-amber-300 ring-1 ring-amber-700/60',
  },
  both_short: {
    label: 'Both short',
    badge: 'bg-amber-950 text-amber-300 ring-1 ring-amber-700/60',
  },
};

function CalibrationSection() {
  const attempts = useAttemptsFor(ALL_GATE_DRILLS);
  const rows = useMemo(() => (attempts ? calibrationRows(attempts) : null), [attempts]);
  // R38 review: say "Copied" only when the clipboard took it, and go back to the label after a moment.
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (copyState === 'idle') return;
    const id = setTimeout(() => setCopyState('idle'), 2500);
    return () => clearTimeout(id);
  }, [copyState]);

  return (
    <Card title="Gate calibration" testId="calibration-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-zinc-400">
          Real numbers next to the graduation targets ({CALIBRATION_MIN_REPS}+ reps over {CALIBRATION_MIN_DAYS}+ days to judge).
        </p>
        <button
          type="button"
          data-testid="calibration-copy"
          disabled={!rows}
          onClick={() => {
            if (!rows) return;
            const text = calibrationSummary(rows, Date.now());
            if (!navigator.clipboard?.writeText) {
              setCopyState('failed');
              return;
            }
            navigator.clipboard.writeText(text).then(
              () => setCopyState('copied'),
              () => setCopyState('failed'),
            );
          }}
          className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
        >
          {copyState === 'copied' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed: clipboard blocked' : 'Copy calibration summary'}
        </button>
      </div>
      {!rows ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-xs tabular-nums">
            <thead className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="py-2 pr-3">Gate</th>
                <th className="py-2 pr-3">Reps / days</th>
                <th className="py-2 pr-3">Accuracy</th>
                <th className="py-2 pr-3">p50 / p75</th>
                <th className="py-2 pr-3">Last 40</th>
                <th className="py-2">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {rows.map((r) => {
                const v = VERDICT_STYLE[r.verdict];
                const sideLabel = r.side === 'all' ? '' : r.side === 'white' ? ' · White' : ' · Black';
                return (
                  <tr key={`${r.drill}-${r.side}`} data-testid={`calibration-row-${r.drill}-${r.side}`}>
                    <td className="py-2 pr-3">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-zinc-200">
                        <span>
                          {CALIBRATION_DRILL_LABELS[r.drill]}
                          {sideLabel}
                        </span>
                        {r.designGuess && (
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">guess</span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        ≥ {Math.round(r.gate.minAccuracy * 100)}% · &lt; {(r.gate.maxMedianMs / 1000).toFixed(1)}s
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-zinc-300">
                      {r.reps} / {r.days}d
                    </td>
                    <td className="py-2 pr-3 text-zinc-300">{fmtPct(r.accuracy)}</td>
                    <td className="py-2 pr-3 text-zinc-300">
                      {fmtMs(r.p50Ms)} / {fmtMs(r.p75Ms)}
                    </td>
                    <td className="py-2 pr-3 text-zinc-300">
                      {fmtPct(r.window.accuracy)} · {fmtMs(r.window.medianMs)}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-col items-start gap-0.5">
                        <span
                          data-testid={`calibration-verdict-${r.drill}-${r.side}`}
                          data-verdict={r.verdict}
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${v.badge}`}
                        >
                          {v.label}
                        </span>
                        {r.verdict === 'not_enough_data' && (
                          <span className="text-[11px] text-zinc-500">
                            {r.reps}/{CALIBRATION_MIN_REPS} reps · {r.days}/{CALIBRATION_MIN_DAYS} days
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function BackupCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const doExport = async () => {
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blindfold-trainer-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage(`Exported ${data.attempts.length} attempts.`);
  };

  const doImport = async (file: File) => {
    try {
      const parsed = parseBackup(JSON.parse(await file.text()));
      if (!parsed.ok) {
        setMessage(parsed.error);
        return;
      }
      const r = await importBackup(parsed.data);
      await syncParityGate();
      const dropped =
        parsed.droppedAttempts +
        parsed.droppedSessions +
        parsed.droppedGhostAttempts +
        parsed.droppedBlindGames +
        (parsed.droppedPgns ?? 0) +
        (parsed.droppedReplaySessions ?? 0);
      const ghostPart = r.ghostAdded ? `, ${r.ghostAdded} Ghost-Ply` : '';
      const blindPart =
        (r.blindGamesAdded ? `, ${r.blindGamesAdded} games` : '') +
        (r.replaySessionsAdded ? `, ${r.replaySessionsAdded} replays` : '') +
        (r.pgnsAdded ? `, ${r.pgnsAdded} PGN files` : '');
      setMessage(
        `Imported ${r.added} attempts${ghostPart}${blindPart} (${r.skipped} already here)${
          dropped ? `, ${dropped} invalid entries ignored` : ''
        }${r.settingsRestored ? ', settings restored' : ''}.`,
      );
    } catch {
      setMessage('That file is not valid JSON.');
    }
  };

  return (
    <Card title="Backup" testId="backup-card">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void doExport()}
          className="flex min-h-12 items-center gap-2 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium hover:bg-zinc-700"
          data-testid="export-btn"
        >
          <Download className="h-4 w-4" /> Export JSON
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex min-h-12 items-center gap-2 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium hover:bg-zinc-700"
          data-testid="import-btn"
        >
          <Upload className="h-4 w-4" /> Import JSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          data-testid="import-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => setConfirming((c) => !c)}
          className="flex min-h-12 items-center gap-2 rounded-lg bg-red-950 px-3 py-2 text-sm font-medium text-red-200 hover:bg-red-900"
          data-testid="reset-btn"
        >
          <RotateCcw className="h-4 w-4" /> Reset data
        </button>
      </div>
      {confirming && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-red-300">Deletes every attempt and session (settings stay). Type RESET:</span>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className="w-28 rounded bg-zinc-950 px-2 py-1 ring-1 ring-zinc-700"
            data-testid="reset-confirm"
          />
          <button
            type="button"
            disabled={confirmText !== 'RESET'}
            onClick={async () => {
              await resetAll();
              await saveSettings({ coordinateParityUnlocked: false });
              setConfirming(false);
              setConfirmText('');
              setMessage('All attempts deleted.');
            }}
            className="rounded bg-red-700 px-3 py-1 font-semibold disabled:opacity-30"
            data-testid="reset-go"
          >
            Delete
          </button>
        </div>
      )}
      {message && (
        <p className="text-sm text-zinc-300" data-testid="backup-message">
          {message}
        </p>
      )}
      <p className="text-xs text-zinc-500">Everything is stored only in this browser. Export to move it between devices.</p>
    </Card>
  );
}
