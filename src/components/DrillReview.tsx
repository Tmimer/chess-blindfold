// R32: the missed-item review on a drill page. Shows "Review missed (n due)"; a review session
// asks the due items (most overdue first), then the bar offers the usual drill again.

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { drillDueCounts, drillReviewQueue, dueDrillReviews, type ReviewDrill, type ReviewSource } from '../engine/drillReview';
import { useAllAttempts } from '../hooks/useAttempts';

export function DrillWithReview<P>({
  drill,
  fromSource,
  render,
}: {
  drill: ReviewDrill;
  fromSource: (s: ReviewSource) => P | null;
  /** `review` is the prompt list of a review session, or null for the usual drill. */
  render: (review: P[] | null, onReviewRestart: () => void) => ReactNode;
}) {
  const history = useAllAttempts(drill);
  const [searchParams] = useSearchParams();
  const [review, setReview] = useState<P[] | null>(null);
  const [run, setRun] = useState(0);
  const [autoPending, setAutoPending] = useState(() => searchParams.get('review') === '1');

  const queue = history ? drillReviewQueue(history) : [];
  const now = Date.now();
  /** At most DRILL_REVIEW_MAX per session; the label counts all that are due. */
  const due = dueDrillReviews(queue, drill, now);
  const dueCount = drillDueCounts(queue, now)[drill];

  const start = () => {
    const prompts = due.map((i) => fromSource(i.source)).filter((p): p is P => p !== null);
    if (prompts.length === 0) return;
    setReview(prompts);
    setRun((n) => n + 1);
  };
  const stop = () => {
    setReview(null);
    setRun((n) => n + 1);
  };
  const restartReview = () => {
    const prompts = due.map((i) => fromSource(i.source)).filter((p): p is P => p !== null);
    if (prompts.length === 0) {
      stop();
      return;
    }
    setReview(prompts);
    setRun((n) => n + 1);
  };

  // Dashboard link (?review=1): start the review once the history has loaded (avoiding an orphan non-review session).
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    if (!autoPending || !history) return;
    setAutoPending(false);
    startRef.current();
  }, [autoPending, history]);

  if (autoPending) {
    return <p className="py-16 text-center text-zinc-500">Loading…</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {review ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-700/60 bg-amber-950/40 px-3 py-1.5">
          <span className="text-sm font-semibold text-amber-300" data-testid="drill-review-status">
            Review: {review.length} {review.length === 1 ? 'item' : 'items'} you missed
          </span>
          <button
            type="button"
            data-testid="drill-review-stop"
            onClick={stop}
            className="min-h-12 rounded-xl px-3 text-sm font-semibold text-amber-200 hover:bg-amber-900/50"
          >
            Back to the drill
          </button>
        </div>
      ) : (
        dueCount > 0 && (
          <button
            type="button"
            data-testid="drill-review-start"
            onClick={start}
            className="min-h-12 w-full rounded-2xl border border-amber-700/60 bg-amber-950/40 px-4 text-sm font-semibold text-amber-200 hover:bg-amber-900/50"
          >
            Review missed ({dueCount} due)
          </button>
        )
      )}
      <Fragment key={run}>{render(review, restartReview)}</Fragment>
    </div>
  );
}
