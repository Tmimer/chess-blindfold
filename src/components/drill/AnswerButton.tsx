import type { ReactNode } from 'react';
import type { AnswerEvent } from '../../engine/drill';
import { pointerInputMethod } from '../../engine/drill';

export interface AnswerButtonProps {
  onAnswer: (event: AnswerEvent) => void;
  children: ReactNode;
  /** Hotkey hint shown under the label, e.g. "D / ←". */
  hint?: string;
  size?: 'lg' | 'sm';
  className?: string;
  disabled?: boolean;
  testId?: string;
}

/**
 * Big touch target that answers on pointerdown (not click) so latency isn't
 * inflated by the click delay. Keyboard users use the page's hotkeys instead.
 */
export function AnswerButton({ onAnswer, children, hint, size = 'lg', className, disabled, testId }: AnswerButtonProps) {
  const sizeClass = size === 'sm' ? 'min-h-12 rounded-xl text-lg' : 'min-h-24 rounded-2xl text-2xl';
  return (
    <button
      type="button"
      disabled={disabled}
      data-testid={testId}
      tabIndex={-1}
      onPointerDown={(e) => {
        if (e.button !== 0 || disabled) return;
        e.preventDefault();
        onAnswer({ timeStamp: e.timeStamp, inputMethod: pointerInputMethod(e.pointerType) });
      }}
      className={`flex flex-1 touch-manipulation select-none flex-col items-center justify-center gap-1 font-bold transition-transform active:scale-[0.98] disabled:opacity-40 ${sizeClass} ${className ?? ''}`}
    >
      {children}
      {hint && <span className="hidden text-xs font-medium opacity-60 md:block">{hint}</span>}
    </button>
  );
}
