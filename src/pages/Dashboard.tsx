// Round 1: drill launcher only. Round 3 adds live gate cards and the latency-gap card;
// Round 4 adds the warmup CTA.
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { NAV_ITEMS } from '../components/Layout';

const BLURBS: Record<string, string> = {
  '/drill/color': 'Say light or dark for a named square. No board.',
  '/drill/coordinates': 'Click the named square on a label-free board, often from Black.',
  '/drill/name': 'A square lights up on a label-free board. Name it.',
  '/drill/geometry': 'Same diagonal? Knight move apart? Yes or no, no board.',
};

export function Dashboard() {
  const drills = NAV_ITEMS.filter((n) => n.to.startsWith('/drill/'));
  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Pillar 0 · Automaticity</h1>
        <p className="text-sm text-zinc-400">Square colours and coordinates until they cost nothing.</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {drills.map(({ to, label, icon: Icon }) => (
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
    </section>
  );
}
