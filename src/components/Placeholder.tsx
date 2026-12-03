import { Construction } from 'lucide-react';

/** Stub for a view that a later round builds. */
export function Placeholder({ title, round, children }: { title: string; round: string; children?: React.ReactNode }) {
  return (
    <section className="flex flex-col items-center gap-3 py-20 text-center text-zinc-400" data-testid="placeholder">
      <Construction className="h-8 w-8" />
      <h1 className="text-xl font-bold text-zinc-200">{title}</h1>
      <p className="text-sm">Coming in {round}.</p>
      {children}
    </section>
  );
}
