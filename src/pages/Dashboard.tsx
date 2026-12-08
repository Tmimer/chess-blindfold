import { ChevronRight, Flame, Headphones, RotateCcw, Settings as SettingsIcon, Timer } from 'lucide-react';
import { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { GateCard } from '../components/GateCard';
import { NAV_ITEMS } from '../components/Layout';
import type { DrillType } from '../db/schema';
import { GATES, evaluateGate, orientationStatus } from '../engine/adaptive';
import { HISTORY_WINDOW } from '../engine/drill';
import { REVIEW_DRILLS, drillDueCounts, drillReviewQueue, nextDrillDueAt, type ReviewDrill } from '../engine/drillReview';
import { dueCounts, nextDueAt, reviewQueue, startOfDayPlus } from '../engine/ghostReview';
import { todayPlan, type TodayItem } from '../engine/today';
import { dayKey, trainingStreak } from '../engine/trends';
import {
  useAllGhostAttempts,
  useAttemptsFor,
  useRecentAttempts,
  useReplaySessions,
  useSessionsByKind,
  useSettings,
  useStreakTimestamps,
} from '../hooks/useAttempts';
import { auditAccuracy } from '../engine/replayStats';

const DRILLS: readonly { drill: DrillType; to: string; title: string }[] = [
  { drill: 'color_parity', to: '/drill/color', title: 'Color Parity' },
  { drill: 'coordinate_lock', to: '/drill/coordinates', title: 'Coordinate Lock' },
  { drill: 'name_square', to: '/drill/name', title: 'Name the Square' },
  { drill: 'geometry_link', to: '/drill/geometry', title: 'Diagonal & Knight' },
  { drill: 'knight_route', to: '/drill/knight', title: 'Knight Route' },
  { drill: 'slider_route', to: '/drill/slider', title: 'Slider Route' },
  { drill: 'relative_square', to: '/drill/relative', title: 'Relative Square' },
  { drill: 'ray_cast', to: '/drill/ray', title: 'Ray-Casting' },
];

const GATE_DRILLS: readonly DrillType[] = Object.keys(GATES) as DrillType[];
const DRILL_BY_ID = Object.fromEntries(DRILLS.map((d) => [d.drill, d])) as Record<DrillType, (typeof DRILLS)[number]>;

// These two cards use chess.js-based stats; loading them lazily keeps chess.js out of the main chunk.
const GhostCard = lazy(() => import('../components/ProgressCards').then((m) => ({ default: m.GhostCard })));
const BlindGameCard = lazy(() => import('../components/ProgressCards').then((m) => ({ default: m.BlindGameCard })));
const CardSkeleton = () => <div className="h-24 animate-pulse rounded-2xl bg-zinc-900" />;

const BLURBS: Record<string, string> = {
  '/drill/color': 'Say light or dark for a named square. No board.',
  '/drill/coordinates': 'Click the named square on a label-free board, often from Black.',
  '/drill/name': 'A square lights up on a label-free board. Name it.',
  '/drill/geometry': 'Same diagonal? Knight move apart? Yes or no, no board.',
  '/drill/knight': 'How many knight moves from one square to another? No board.',
  '/drill/slider': 'Rook, bishop or queen around your own pawns: how many moves? No board.',
  '/drill/relative': "“Black's 3rd rank, c-file” is c6. Name squares from either side's point of view.",
  '/drill/ray': 'Read a piece list, answer: defended? pinned? hanging? No board.',
};

function useGate(drill: DrillType) {
  const h = useRecentAttempts(drill, HISTORY_WINDOW);
  return h && evaluateGate(drill, h);
}

function OrientationCard() {
  const settings = useSettings();
  const h = useRecentAttempts('coordinate_lock', HISTORY_WINDOW);
  if (!h) return <div className="h-28 animate-pulse rounded-2xl bg-zinc-900" />;
  const s = orientationStatus(h, settings.forceBlackRatio, settings.coordinateParityUnlocked);
  const fixed = typeof settings.forceBlackRatio === 'number';
  const gap = s.gapMs;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4" data-testid="orientation-card">
      <div className="text-sm font-semibold">Black-perspective gap</div>
      <div className="flex items-baseline gap-2">
        <span
          className={`text-3xl font-bold tabular-nums ${
            gap === null ? 'text-zinc-500' : gap <= 200 ? 'text-emerald-400' : gap <= 400 ? 'text-amber-400' : 'text-red-400'
          }`}
          data-testid="latency-gap"
        >
          {gap === null ? '–' : `${gap > 0 ? '+' : ''}${Math.round(gap)} ms`}
        </span>
        <span className="text-xs text-zinc-500">Black median − White median, Coordinate Lock</span>
      </div>
      <div className="text-sm text-zinc-400">
        Prompts: <span className="font-semibold text-zinc-200">{Math.round(s.blackRatio * 100)}% Black</span>
        {fixed ? ' (fixed in settings)' : s.parityMet ? ' (parity reached: balanced)' : ' (auto until Black catches up)'}
      </div>
    </div>
  );
}

function StreakCard() {
  const timestamps = useStreakTimestamps();
  if (timestamps === undefined) return <div className="h-16 animate-pulse rounded-2xl bg-zinc-900" />;
  const streak = trainingStreak(timestamps, Date.now());
  const hint =
    streak.current > 0 && !streak.activeToday
      ? `Train today to keep your ${streak.current}-day streak`
      : streak.activeToday
        ? 'Trained today ✓'
        : 'Start a training streak today';
  return (
    <div
      className="flex items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
      data-testid="dashboard-streak"
    >
      <Flame className={`h-7 w-7 shrink-0 ${streak.current > 0 ? 'text-amber-400' : 'text-zinc-600'}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-zinc-400">Streak</span>
            <span className="text-lg font-bold tabular-nums text-zinc-100" data-testid="streak-current">
              {streak.current} {streak.current === 1 ? 'day' : 'days'}
            </span>
          </div>
          <span className="text-xs tabular-nums text-zinc-400" data-testid="streak-best">
            Best: {streak.best} {streak.best === 1 ? 'day' : 'days'}
          </span>
        </div>
        <div className="mt-0.5 text-sm text-zinc-400" data-testid="streak-hint">
          {hint}
        </div>
      </div>
    </div>
  );
}

/** M5: missed Ghost-Ply puzzles that are due again. Hidden until something has been missed. */
function ReviewCard() {
  const history = useAllGhostAttempts();
  const queue = history ? reviewQueue(history) : [];
  // R29: re-render when the next item falls due (e.g. at midnight), so an open Dashboard
  // doesn't keep showing yesterday's count.
  const [, setTick] = useState(0);
  const wakeAt = [nextDueAt(queue, false, Date.now()), nextDueAt(queue, true, Date.now())].filter((x): x is number => x !== null);
  const nextWake = wakeAt.length ? Math.min(...wakeAt) : null;
  useEffect(() => {
    if (nextWake === null) return;
    const id = setTimeout(() => setTick((n) => n + 1), Math.min(Math.max(0, nextWake - Date.now()) + 1000, 2 ** 31 - 1));
    return () => clearTimeout(id);
  }, [nextWake]);
  if (!history || queue.length === 0) return null;
  const now = Date.now();
  const counts = dueCounts(queue, now);
  const total = counts.board + counts.boardless;
  const nextAt = [nextDueAt(queue, false, now), nextDueAt(queue, true, now)].filter((x): x is number => x !== null);
  const next = nextAt.length ? new Date(Math.min(...nextAt)) : null;
  const detail =
    total > 0
      ? [counts.board > 0 && `${counts.board} board`, counts.boardless > 0 && `${counts.boardless} no board`]
          .filter(Boolean)
          .join(' · ')
      : next
        ? `Next one ${next.toLocaleDateString(undefined, { weekday: 'long' })}. ${queue.length} in review.`
        : `${queue.length} in review.`;
  return (
    <Link
      to="/ghost?review=1"
      data-testid="dashboard-review-card"
      className={`flex items-center gap-4 rounded-2xl border p-4 ${
        total > 0 ? 'border-amber-700/60 bg-amber-950/40 hover:border-amber-500' : 'border-zinc-800 bg-zinc-900 hover:border-zinc-600'
      }`}
    >
      <RotateCcw className={`h-7 w-7 shrink-0 ${total > 0 ? 'text-amber-400' : 'text-zinc-600'}`} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">
          {total > 0 ? (
            <>
              <span data-testid="review-due-count">{total}</span> missed {total === 1 ? 'puzzle' : 'puzzles'} to review
            </>
          ) : (
            'Missed-puzzle review'
          )}
        </div>
        <div className="mt-0.5 text-sm text-zinc-400">{detail}</div>
      </div>
      <ChevronRight className="h-5 w-5 text-zinc-600" />
    </Link>
  );
}

const REVIEW_LINKS: Record<ReviewDrill, { to: string; label: string }> = {
  knight_route: { to: '/drill/knight?review=1', label: 'Knight Route' },
  slider_route: { to: '/drill/slider?review=1', label: 'Slider Route' },
  relative_square: { to: '/drill/relative?review=1', label: 'Relative Square' },
};

/** R32: missed drill items due again, one link per drill. Hidden until one is due. */
function DrillReviewCard() {
  const history = useAttemptsFor(REVIEW_DRILLS);
  const queue = history ? drillReviewQueue(history) : [];
  const [, setTick] = useState(0);
  const nextWake = nextDrillDueAt(queue, Date.now());
  useEffect(() => {
    if (nextWake === null) return;
    const id = setTimeout(() => setTick((n) => n + 1), Math.min(Math.max(0, nextWake - Date.now()) + 1000, 2 ** 31 - 1));
    return () => clearTimeout(id);
  }, [nextWake]);
  const counts = drillDueCounts(queue, Date.now());
  const due = REVIEW_DRILLS.filter((d) => counts[d] > 0);
  if (due.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-amber-700/60 bg-amber-950/40 p-4" data-testid="dashboard-drill-review">
      <div className="flex items-center gap-3">
        <RotateCcw className="h-6 w-6 shrink-0 text-amber-400" />
        <span className="font-semibold">Missed drill items to review</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {due.map((d) => (
          <Link
            key={d}
            to={REVIEW_LINKS[d].to}
            data-testid={`drill-review-link-${d}`}
            className="flex min-h-12 items-center gap-2 rounded-xl bg-zinc-900 px-4 text-sm font-semibold hover:bg-zinc-800"
          >
            {REVIEW_LINKS[d].label} <span className="tabular-nums text-amber-300">{counts[d]}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function ReplayCard() {
  const sessions = useReplaySessions(20);
  if (!sessions) return <div className="h-24 animate-pulse rounded-2xl bg-zinc-900" />;
  const last = sessions[sessions.length - 1];
  const acc = last ? auditAccuracy(last) : null;
  const goodOrBest = last ? last.candidates.filter((c) => c.grade === 'best' || c.grade === 'good').length : 0;
  return (
    <Link
      to="/replay"
      data-testid="dashboard-replay-card"
      className="flex items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 hover:border-zinc-600"
    >
      <Headphones className="h-7 w-7 shrink-0 text-sky-400" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">Replay</div>
        <div className="mt-0.5 text-sm text-zinc-400 tabular-nums">
          {last ? (
            <>
              Last audits: <strong className="text-zinc-200">{acc === null ? '–' : `${Math.round(acc * 100)}%`}</strong> ·
              Candidates best/good: <strong className="text-zinc-200">{goodOrBest}/{last.candidates.length}</strong>
            </>
          ) : (
            'Listen to a classic game, no board.'
          )}
        </div>
      </div>
      <ChevronRight className="h-5 w-5 text-zinc-600" />
    </Link>
  );
}

function TodayCard() {
  const sessions = useSessionsByKind('warmup');
  const ghostHistory = useAllGhostAttempts();
  const drillAttempts = useAttemptsFor(GATE_DRILLS);
  const [, setMidnightTick] = useState(0);
  const today = dayKey(Date.now());

  useEffect(() => {
    const now = Date.now();
    const nextMidnight = startOfDayPlus(now, 1);
    const id = setTimeout(
      () => setMidnightTick((n) => n + 1),
      Math.min(Math.max(0, nextMidnight - now) + 1000, 2 ** 31 - 1),
    );
    return () => clearTimeout(id);
  }, [today]);

  if (!sessions || !ghostHistory || !drillAttempts) {
    return <div className="h-24 animate-pulse rounded-2xl bg-zinc-900" data-testid="today-card" />;
  }

  const now = Date.now();
  const ghost = dueCounts(reviewQueue(ghostHistory), now);
  const drillDue = drillDueCounts(drillReviewQueue(drillAttempts), now);
  const gates = GATE_DRILLS.map((drill) => evaluateGate(drill, drillAttempts));
  const items = todayPlan({
    now,
    sessions,
    ghostDue: ghost.board + ghost.boardless,
    drillDue,
    gates,
  });

  const renderItem = (item: TodayItem) => {
    if (item.kind === 'warmup') {
      return {
        key: 'warmup',
        to: '/warmup',
        testId: 'today-item-warmup',
        limit: undefined,
        label: 'Daily Warmup · 3 min',
      };
    }
    if (item.kind === 'ghost_review') {
      return {
        key: 'ghost_review',
        to: '/ghost?review=1',
        testId: 'today-item-ghost_review',
        limit: undefined,
        label: `${item.count} missed ${item.count === 1 ? 'puzzle' : 'puzzles'} to review`,
      };
    }
    if (item.kind === 'drill_review') {
      const d = DRILL_BY_ID[item.drill];
      return {
        key: `drill_review-${item.drill}`,
        to: `${d.to}?review=1`,
        testId: `today-item-drill_review-${item.drill}`,
        limit: undefined,
        label: `${d.title}: ${item.count} to review`,
      };
    }
    const d = DRILL_BY_ID[item.drill];
    const gate = gates.find((g) => g.drill === item.drill)!;
    const metric = item.side === 'all' ? gate.overall : item.side === 'white' ? gate.white! : gate.black!;
    const prefix = item.side === 'all' ? d.title : `${d.title} · ${item.side === 'white' ? 'White' : 'Black'}`;
    let detail: string;
    if (item.limit === 'reps') {
      detail = `${item.repsShort} more ${item.repsShort === 1 ? 'rep' : 'reps'} to fill the window`;
    } else if (item.limit === 'accuracy') {
      const pts = Math.round(item.accuracyShortPts);
      const targetPct = Math.round(gate.spec.minAccuracy * 100);
      detail = `${pts} ${pts === 1 ? 'point' : 'points'} short of ${targetPct}%`;
    } else if (metric.medianMs === null) {
      detail = `need valid timed reps (target under ${(gate.spec.maxMedianMs / 1000).toFixed(1)} s)`;
    } else {
      const slowSec = (item.slowByMs / 1000).toFixed(1);
      const medSec = (metric.medianMs / 1000).toFixed(1);
      const targetSec = (gate.spec.maxMedianMs / 1000).toFixed(1);
      detail = `${slowSec} s too slow (median ${medSec} s, target under ${targetSec} s)`;
    }
    return {
      key: `gate-${item.drill}-${item.side}`,
      to: d.to,
      testId: `today-item-gate-${item.drill}-${item.side}`,
      limit: item.limit,
      label: `${prefix}: ${detail}`,
    };
  };

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4" data-testid="today-card">
      <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Today</div>
      {items.length === 0 ? (
        <p className="text-sm font-medium text-emerald-400" data-testid="today-empty">
          All caught up for today ✓
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((item) => {
            const view = renderItem(item);
            return (
              <Link
                key={view.key}
                to={view.to}
                data-testid={view.testId}
                data-limit={view.limit}
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm font-medium text-zinc-100 hover:border-zinc-600"
              >
                <span className="min-w-0 flex-1 break-words">{view.label}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Dashboard() {
  const gates = {
    color_parity: useGate('color_parity'),
    coordinate_lock: useGate('coordinate_lock'),
    name_square: useGate('name_square'),
    geometry_link: useGate('geometry_link'),
    ray_cast: useGate('ray_cast'),
    knight_route: useGate('knight_route'),
    slider_route: useGate('slider_route'),
    relative_square: useGate('relative_square'),
  };
  const graduated = DRILLS.filter((d) => gates[d.drill]?.met).length;
  const drillLinks = NAV_ITEMS.filter((n) => n.to.startsWith('/drill/'));

  return (
    <section className="flex flex-col gap-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pillars 0 &amp; 1 · Automaticity &amp; Ray-Casting</h1>
          <p className="text-sm text-zinc-400">
            Square colours, coordinates, and boardless ray-casting until they cost nothing. {graduated}/{DRILLS.length} drills graduated.
          </p>
        </div>
        <Link
          to="/settings"
          data-testid="mobile-settings-link"
          aria-label="Settings"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-white md:hidden"
        >
          <SettingsIcon className="h-5 w-5" />
        </Link>
      </header>

      <TodayCard />

      <Link
        to="/warmup"
        data-testid="warmup-cta"
        className="flex items-center gap-4 rounded-2xl bg-sky-700 p-4 font-semibold hover:bg-sky-600"
      >
        <Timer className="h-7 w-7 shrink-0" />
        <div className="flex-1">
          <div className="text-lg">3-Minute Daily Warmup</div>
          <div className="text-sm font-normal text-sky-100">All six core drills in one run, weighted to what is not yet automatic.</div>
        </div>
        <ChevronRight className="h-5 w-5" />
      </Link>

      <Link
        to="/commute"
        data-testid="commute-cta"
        className="flex items-center gap-4 rounded-2xl border border-sky-800/60 bg-zinc-900 p-4 hover:border-sky-600"
      >
        <Headphones className="h-7 w-7 shrink-0 text-sky-400" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Commute Mode</div>
          <div className="text-sm text-zinc-400">
            Hands-free and eyes-free: four voice drills, no-board Ghost-Ply, and a classic opening.
          </div>
        </div>
        <ChevronRight className="h-5 w-5 text-zinc-600" />
      </Link>

      <StreakCard />

      <ReviewCard />
      <DrillReviewCard />

      <div>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-zinc-500">
          Graduation gates (last {GATES.color_parity.window} reps)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {DRILLS.map((d) => (
            <GateCard key={d.drill} title={d.title} to={d.to} gate={gates[d.drill]} />
          ))}
        </div>
      </div>

      <OrientationCard />

      <div className="grid gap-3 sm:grid-cols-2">
        <Suspense fallback={<CardSkeleton />}>
          <GhostCard />
        </Suspense>
        <Suspense fallback={<CardSkeleton />}>
          <BlindGameCard />
        </Suspense>
        <ReplayCard />
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-zinc-500">Drills</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {drillLinks.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="group flex items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 hover:border-zinc-600"
            >
              <Icon className="h-6 w-6 shrink-0 text-sky-400" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{label}</div>
                <div className="text-sm text-zinc-400">{BLURBS[to]}</div>
              </div>
              <ChevronRight className="h-5 w-5 text-zinc-600 group-hover:text-zinc-300" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
