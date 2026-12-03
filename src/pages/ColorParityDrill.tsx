// REFERENCE PAGE. The other drill pages follow this shape:
// useDrillSession(def) (session length comes from settings) -> hotkeys -> <DrillShell> with prompt + inputs.

import type { ReactNode } from 'react';
import type { SquareColor } from '../db/schema';
import { AnswerButton } from '../components/drill/AnswerButton';
import { DrillShell } from '../components/drill/DrillShell';
import { colorParityDrill } from '../drills/colorParity';
import { LIGHT_DARK, parseSpokenChoice } from '../engine/voice';
import { useDrillSession, type DrillSessionOptions } from '../hooks/useDrillSession';
import { useDrillVoice } from '../hooks/useDrillVoice';
import { useHotkeys } from '../hooks/useHotkeys';

export interface ColorParityViewProps {
  options?: DrillSessionOptions;
  title?: string;
  subtitle?: ReactNode;
  toolbar?: ReactNode;
  showSummary?: boolean;
}

export function ColorParityView({
  options = {},
  title = 'Color Parity',
  subtitle = 'Is the square light or dark?',
  toolbar,
  showSummary = true,
}: ColorParityViewProps) {
  const session = useDrillSession(colorParityDrill, options);
  const { phase, prompt, last } = session;
  const voiceBar = useDrillVoice({
    def: colorParityDrill,
    session,
    parse: (t) => parseSpokenChoice(t, LIGHT_DARK),
  });

  const answer = (color: SquareColor) => (e: KeyboardEvent) =>
    session.answer(color, { timeStamp: e.timeStamp, inputMethod: 'keyboard' });
  useHotkeys(
    {
      d: answer('dark'),
      ArrowLeft: answer('dark'),
      l: answer('light'),
      ArrowRight: answer('light'),
      ' ': () => session.advance(),
    },
    phase === 'prompt' || phase === 'feedback',
  );

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  return (
    <DrillShell title={title} subtitle={subtitle} session={session} toolbar={toolbar} voiceBar={voiceBar} showSummary={showSummary}>
      <div className="flex flex-col items-center gap-6 py-6">
        <div
          className={`font-mono text-8xl font-bold tracking-tight md:text-9xl ${showMiss ? 'text-red-400' : ''}`}
          data-testid="color-prompt"
        >
          {shown?.square ?? ''}
        </div>
        <p className="min-h-6 text-center text-sm text-zinc-300" data-testid="drill-feedback">
          {showMiss ? last.grade.feedback : ''}
        </p>
        <div className="flex w-full max-w-md gap-3">
          <AnswerButton
            testId="answer-dark"
            hint="D / ←"
            className="bg-zinc-800 text-zinc-100 ring-1 ring-zinc-600 hover:bg-zinc-700"
            disabled={phase !== 'prompt'}
            onAnswer={(e) => session.answer('dark', e)}
          >
            Dark
          </AnswerButton>
          <AnswerButton
            testId="answer-light"
            hint="L / →"
            className="bg-zinc-200 text-zinc-900 hover:bg-white"
            disabled={phase !== 'prompt'}
            onAnswer={(e) => session.answer('light', e)}
          >
            Light
          </AnswerButton>
        </div>
      </div>
    </DrillShell>
  );
}

export function ColorParityDrill() {
  return <ColorParityView />;
}
