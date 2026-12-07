import type { Orientation } from '../db/schema';

/** M5 "Solve as / Your side": either side, or always White, or always Black. */
export type SidePref = 'either' | Orientation;

const SIDES: readonly SidePref[] = ['either', 'white', 'black'];
const LABEL: Record<SidePref, string> = { either: 'Either', white: 'White', black: 'Black' };

/** Reads a stored side preference; anything unknown (or no storage) is 'either'. */
export function readSidePref(key: string): SidePref {
  try {
    const v = localStorage.getItem(key);
    return SIDES.includes(v as SidePref) ? (v as SidePref) : 'either';
  } catch {
    return 'either';
  }
}

export function writeSidePref(key: string, value: SidePref): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (private mode).
  }
}

/** 'either' -> undefined (no filter). */
export const sideFilter = (pref: SidePref): Orientation | undefined => (pref === 'either' ? undefined : pref);

export function SidePicker({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: SidePref;
  onChange: (next: SidePref) => void;
  testId: string;
}) {
  return (
    <div role="group" aria-label={label} data-testid={testId} className="inline-flex items-center gap-1.5 text-xs font-semibold">
      <span className="text-zinc-500">{label}</span>
      <span className="inline-flex rounded-xl border border-zinc-700 bg-zinc-900 p-0.5">
        {SIDES.map((s) => (
          <button
            key={s}
            type="button"
            data-testid={`${testId}-${s}`}
            aria-pressed={value === s}
            onClick={() => onChange(s)}
            className={`min-h-12 min-w-12 rounded-lg px-2.5 py-1 transition-colors ${
              value === s ? 'bg-sky-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {LABEL[s]}
          </button>
        ))}
      </span>
    </div>
  );
}
