import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router';
import type { GateMetric, GateResult } from '../engine/adaptive';

function Metric({ label, metric, spec }: { label?: string; metric: GateMetric; spec: GateResult['spec'] }) {
  const accOk = metric.accuracy !== null && metric.accuracy >= spec.minAccuracy;
  const msOk = metric.medianMs !== null && metric.medianMs < spec.maxMedianMs;
  const fill = Math.min(1, metric.n / spec.window);
  return (
    <div className="flex flex-col gap-1">
      {label && <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{label}</div>}
      <div className="flex items-baseline gap-3 text-sm tabular-nums">
        <span className={accOk ? 'text-emerald-400' : 'text-zinc-300'}>
          {metric.accuracy === null ? '–' : `${Math.round(metric.accuracy * 100)}%`}
          <span className="text-zinc-500"> / {Math.round(spec.minAccuracy * 100)}%</span>
        </span>
        <span className={msOk ? 'text-emerald-400' : 'text-zinc-300'}>
          {metric.medianMs === null ? '–' : `${Math.round(metric.medianMs)}ms`}
          <span className="text-zinc-500"> / {spec.maxMedianMs}</span>
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded bg-zinc-800" title={`${metric.n}/${spec.window} reps in window`}>
        <div className="h-full bg-sky-600" style={{ width: `${fill * 100}%` }} />
      </div>
    </div>
  );
}

export function GateCard({ title, to, gate }: { title: string; to: string; gate: GateResult | undefined }) {
  return (
    <Link
      to={to}
      data-testid={`gate-${gate?.drill ?? 'loading'}`}
      data-met={gate?.met ?? false}
      className={`flex flex-col gap-3 rounded-2xl border p-4 hover:border-zinc-600 ${
        gate?.met ? 'border-emerald-700 bg-emerald-950/30' : 'border-zinc-800 bg-zinc-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{title}</span>
        {gate?.met && (
          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-400">
            <CheckCircle2 className="h-4 w-4" /> Graduated
          </span>
        )}
      </div>
      {!gate ? (
        <div className="h-10 animate-pulse rounded bg-zinc-800" />
      ) : gate.white && gate.black ? (
        <div className="grid grid-cols-2 gap-3">
          <Metric label="White" metric={gate.white} spec={gate.spec} />
          <Metric label="Black" metric={gate.black} spec={gate.spec} />
        </div>
      ) : (
        <Metric metric={gate.overall} spec={gate.spec} />
      )}
    </Link>
  );
}
