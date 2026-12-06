import { ChevronRight, EyeOff, Ghost } from 'lucide-react';
import { Link } from 'react-router';
import { blindSummary, suggestedStage } from '../engine/blindStats';
import { currentLevel, ghostHistoryFor, ghostSummary } from '../engine/ghostLadder';
import { useBlindGames, useGhostAttempts } from '../hooks/useAttempts';

// Dashboard cards whose stats need chess.js (lazy-loaded by the Dashboard).

export function GhostCard() {
  const history = useGhostAttempts(200);
  if (!history) return <div className="h-24 animate-pulse rounded-2xl bg-zinc-900" />;
  const boardHist = ghostHistoryFor(history, false);
  const blindHist = ghostHistoryFor(history, true);
  const boardLevel = currentLevel(boardHist);
  const blindLevel = currentLevel(blindHist);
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
          {blindHist.length === 0 ? (
            <span className="rounded-full bg-sky-950 px-2.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-700/60">
              Level {boardLevel}
            </span>
          ) : (
            <>
              <span
                data-testid="ghost-card-board-level"
                className="rounded-full bg-sky-950 px-2.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-700/60"
              >
                Board L{boardLevel}
              </span>
              <span
                data-testid="ghost-card-boardless-level"
                className="rounded-full bg-emerald-950 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-700/60"
              >
                No board L{blindLevel}
              </span>
            </>
          )}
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

export function BlindGameCard() {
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
