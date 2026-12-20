import type { AnswerEvent } from '../../engine/drill';
import type { EntryState } from '../../drills/squareEntry';
import { FILES, RANKS } from '../../engine/geometry';
import { AnswerButton } from './AnswerButton';

export interface SquareKeypadProps {
  /** Test ids are `${idPrefix}-file-a` ... and `${idPrefix}-rank-1` ... */
  idPrefix: string;
  entry: EntryState;
  disabled?: boolean;
  onKey: (key: string, e: AnswerEvent) => void;
  className?: string;
}

const KEY = 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700';

/**
 * File keys then rank keys, eight to a row. On phones the rows run edge to edge
 * with no gaps, so each key is 1/8 of the screen (48.75 px at 390 px; P2-1)
 * while the keypad stays two rows high and the board keeps its size.
 */
export function SquareKeypad({ idPrefix, entry, disabled = false, onKey, className = KEY }: SquareKeypadProps) {
  const row = 'grid grid-cols-8 sm:gap-1';
  // Below `sm`: undo the page's px-4 so the keypad spans the screen; square keys with
  // hairline borders instead of gaps.
  const key = `${className} max-sm:rounded-none max-sm:border max-sm:border-zinc-950`;
  return (
    <div className="-mx-4 flex w-[calc(100%+2rem)] flex-col sm:mx-0 sm:w-full sm:max-w-md sm:gap-1.5">
      <div className={row}>
        {FILES.map((f) => (
          <AnswerButton
            key={f}
            size="sm"
            testId={`${idPrefix}-file-${f}`}
            disabled={disabled}
            className={`${key} ${entry.file === f ? 'ring-2 ring-inset ring-sky-400' : ''}`}
            onAnswer={(e) => onKey(f, e)}
          >
            {f}
          </AnswerButton>
        ))}
      </div>
      <div className={row}>
        {RANKS.map((r) => (
          <AnswerButton
            key={r}
            size="sm"
            testId={`${idPrefix}-rank-${r}`}
            disabled={disabled || entry.file === null}
            className={key}
            onAnswer={(e) => onKey(r, e)}
          >
            {r}
          </AnswerButton>
        ))}
      </div>
    </div>
  );
}
