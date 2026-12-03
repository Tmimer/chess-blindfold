import type { Orientation, Square } from '../db/schema';
import { orientationStatus, pickOrientation, sampleSquare } from '../engine/adaptive';
import type { DrillContext } from '../engine/drill';

/** Shared prompt generator for orientation-sensitive board drills. */
export function nextOrientedSquare(
  ctx: DrillContext<{ square: Square }>,
  targetMs: number,
): { key: string; square: Square; orientation: Orientation } {
  const { blackRatio } = orientationStatus(
    ctx.history,
    ctx.settings.forceBlackRatio,
    ctx.settings.coordinateParityUnlocked,
  );
  const orientation = pickOrientation(blackRatio, ctx.rng);
  const square = sampleSquare({
    history: ctx.history.filter((a) => a.orientation === orientation),
    rng: ctx.rng,
    targetMs,
    exclude: ctx.previous?.square,
  });
  return { key: `${orientation}:${square}`, square, orientation };
}
