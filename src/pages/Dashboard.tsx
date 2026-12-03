import { ChevronRight, EyeOff, Ghost, Settings as SettingsIcon, Timer } from 'lucide-react';
import { Link } from 'react-router';
import { GateCard } from '../components/GateCard';
import { NAV_ITEMS } from '../components/Layout';
import type { DrillType } from '../db/schema';
import { GATES, evaluateGate, orientationStatus } from '../engine/adaptive';
import { blindSummary, suggestedStage } from '../engine/blindStats';
import { HISTORY_WINDOW } from '../engine/drill';
import { currentLevel, ghostSummary } from '../engine/ghostLadder';
import { useBlindGames, useGhostAttempts, useRecentAttempts, useSettings } from '../hooks/useAttempts';

const DRILLS: readonly { drill: DrillType; to: string; title: string }[] = [
  { drill: 'color_parity', to: '/drill/color', title: 'Color Parity' },
  { drill: 'coordinate_lock', to: '/drill/coordinates', title: 'Coordinate Lock' },
  { drill: 'name_square', to: '/drill/name', title: 'Name the Square' },
  { drill: 'geometry_link', to: '/drill/geometry', title: 'Diagonal & Knight' },
];

const BLURBS: Record<string, string> = {
  '/drill/color': 'Say light or dark for a named square. No board.',
  '/drill/coordinates': 'Click the named square on a label-free board, often from Black.',
  '/drill/name': 'A square lights up on a label-free board. Name it.',
  '/drill/geometry': 'Same diagonal? Knight move apart? Yes or no, no board.',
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

function GhostCard() {
  const history = useGhostAttempts(200);
  if (!history) return <div className="h-24 animate-pulse rounded-2xl bg-zinc-900" />;
  const level = currentLevel(history);
  const recent20 = ghostSummary(history.slice(-20));
  const full = ghostSummary(history);
  const rateText = recent20.successRate === null ? '–' : `${Math.round(recent20.successRate * 100)}%`;
  return (
    <Link
      to="/ghost"
      data-testid="dashboard-ghost-card"
      className="flex items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 hover:border-zinc-600"
    >
      <Ghost className="h-7 w-7 shrink-0 text-sky-400" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">Ghost-Ply</span>
          <span className="rounded-full bg-sky-950 px-2.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-700/60">
            Level {level}
          </span>
        </div>
        <div className="mt-0.5 text-sm text-zinc-400 tabular-nums">
          Last 20: <strong className="text-zinc-200">{rateText}</strong> · Best level:{' '}
          <strong className="text-zinc-200">{full.bestLevel ?? '–'}</strong>
        </div>
      </div>
      <ChevronRight className="h-5 w-5 text-zinc-600" />
    </Link>
  );
}

const STAGE_NAME: Record<string, string> = {
  normal: 'Normal',
  disks: 'Blank Disks',
  pawns: 'Pawn Skeleton',
  empty: 'Empty Board',
};

function BlindGameCard() {
  const games = useBlindGames(50);
  if (!games) return <div className="h-24 animate-pulse rounded-2xl bg-zinc-900" />;
  const stage = suggestedStage(games);
  const s = blindSummary(games);
  const allRecons = games.flatMap((g) => g.reconstructions).filter((r) => !r.skipped);
  const lastRecon = allRecons.length > 0 ? allRecons[allRecons.length - 1] : undefined;
  const lastAcc = lastRecon ? `${Math.round(lastRecon.accuracy * 100)}%` : '–';
  return (
    <Link
      to="/play"
      data-testid="dashboard-play-card"
      className="flex items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 hover:border-zinc-600"
    >
      <EyeOff className="h-7 w-7 shrink-0 text-sky-400" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">Blindfold Game</span>
          <span className="rounded-full bg-sky-950 px-2.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-700/60">
            {STAGE_NAME[stage] ?? stage}
          </span>
        </div>
        <div className="mt-0.5 text-sm text-zinc-400 tabular-nums">
          W/D/L: <strong className="text-zinc-200">{s.wins}/{s.draws}/{s.losses}</strong> · Last checkpoint:{' '}
          <strong className="text-zinc-200">{lastAcc}</strong>
        </div>
      </div>
      <ChevronRight className="h-5 w-5 text-zinc-600" />
    </Link>
  );
}

export function Dashboard() {
  const gates = {
    color_parity: useGate('color_parity'),
    coordinate_lock: useGate('coordinate_lock'),
    name_square: useGate('name_square'),
    geometry_link: useGate('geometry_link'),
    ray_cast: useGate('ray_cast'),
  };
  const graduated = DRILLS.filter((d) => gates[d.drill]?.met).length;
  const drillLinks = NAV_ITEMS.filter((n) => n.to.startsWith('/drill/'));

  return (
    <section className="flex flex-col gap-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pillar 0 · Automaticity</h1>
          <p className="text-sm text-zinc-400">
            Square colours and coordinates until they cost nothing. {graduated}/{DRILLS.length} drills graduated.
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

      <Link
        to="/warmup"
        data-testid="warmup-cta"
        className="flex items-center gap-4 rounded-2xl bg-sky-700 p-4 font-semibold hover:bg-sky-600"
      >
        <Timer className="h-7 w-7 shrink-0" />
        <div className="flex-1">
          <div className="text-lg">3-Minute Daily Warmup</div>
          <div className="text-sm font-normal text-sky-100">All four drills in one run, weighted to what is not yet automatic.</div>
        </div>
        <ChevronRight className="h-5 w-5" />
      </Link>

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
        <GhostCard />
        <BlindGameCard />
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
