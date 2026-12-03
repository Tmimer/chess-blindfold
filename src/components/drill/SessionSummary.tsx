import { Link } from 'react-router';
import type { AttemptLog, InversionErrorType } from '../../db/schema';
import { ERROR_LABELS } from '../../engine/geometry';
import { median } from '../../engine/math';
import { useHotkeys } from '../../hooks/useHotkeys';

export function SessionSummary({ attempts, onRestart }: { attempts: readonly AttemptLog[]; onRestart: () => void }) {
  useHotkeys({ Enter: onRestart, ' ': onRestart });
  const n = attempts.length;
  const correct = attempts.filter((a) => a.isCorrect).length;
  const med = median(attempts.filter((a) => a.latencyValid).map((a) => a.latencyMs));
  const errors = new Map<InversionErrorType, number>();
  for (const a of attempts) if (!a.isCorrect) errors.set(a.errorType, (errors.get(a.errorType) ?? 0) + 1);

  return (
    <div className="flex flex-col items-center gap-6 py-8 text-center" data-testid="session-summary">
      <div className="grid grid-cols-2 gap-8">
        <div>
          <div className="text-4xl font-bold tabular-nums">{n ? Math.round((correct / n) * 100) : 0}%</div>
          <div className="text-sm text-zinc-400">
            accuracy ({correct}/{n})
          </div>
        </div>
        <div>
          <div className="text-4xl font-bold tabular-nums">{med === null ? '–' : `${Math.round(med)}`}</div>
          <div className="text-sm text-zinc-400">median ms</div>
        </div>
      </div>
      {errors.size > 0 && (
        <ul className="flex flex-wrap justify-center gap-2 text-sm">
          {[...errors].map(([type, count]) => (
            <li key={type} className="rounded-full bg-zinc-800 px-3 py-1">
              {ERROR_LABELS[type]} × {count}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onRestart}
          className="rounded-xl bg-sky-600 px-6 py-3 font-semibold hover:bg-sky-500"
          data-testid="restart"
        >
          Again <span className="text-sky-200">(Enter)</span>
        </button>
        <Link to="/" className="rounded-xl bg-zinc-800 px-6 py-3 font-semibold hover:bg-zinc-700">
          Dashboard
        </Link>
      </div>
    </div>
  );
}
