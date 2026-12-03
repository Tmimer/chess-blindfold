import type { ReactNode } from 'react';
import type { Orientation } from '../../db/schema';

/** Shared perspective cue (pill + bottom bar) framing a label-free board. */
export function PerspectiveFrame({
  orientation,
  boardMaxWidth = 'min(92vw, 58vh)',
  children,
}: {
  orientation: Orientation;
  boardMaxWidth?: string;
  children: ReactNode;
}) {
  const isWhite = orientation === 'white';
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div
        data-testid="perspective-pill"
        data-orientation={orientation}
        className={`rounded-full px-3 py-1 text-xs font-bold tracking-widest ${
          isWhite ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-950 text-zinc-100 ring-1 ring-zinc-400'
        }`}
      >
        {isWhite ? 'PLAYING AS WHITE' : 'PLAYING AS BLACK'}
      </div>
      <div className="w-full" style={{ maxWidth: boardMaxWidth }}>
        {children}
        <div
          data-testid="perspective-bar"
          className={`h-3 w-full rounded-b ${isWhite ? 'bg-zinc-100' : 'bg-zinc-950 ring-1 ring-zinc-300'}`}
        />
      </div>
    </div>
  );
}
