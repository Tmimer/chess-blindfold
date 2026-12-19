import { useMemo, type ReactNode } from 'react';
import { AnswerButton } from '../components/drill/AnswerButton';
import { DrillShell } from '../components/drill/DrillShell';
import { SquareGrid, type SquareMark } from '../components/SquareGrid';
import type { Square } from '../db/schema';
import { DrillWithReview } from '../components/DrillReview';
import { sliderPromptFrom, withReview } from '../drills/review';
import { createSliderRouteDrill, type SliderRoutePrompt } from '../drills/sliderRoute';
import { parseSpokenSliderAnswer } from '../engine/rayVoice';
import { PAWN_GLYPH, SLIDER_GLYPH, SLIDER_NEVER, sliderRoute } from '../engine/sliderRoute';
import { useDrillSession, type DrillSessionOptions } from '../hooks/useDrillSession';
import { useDrillVoice } from '../hooks/useDrillVoice';
import { useHotkeys } from '../hooks/useHotkeys';

const COUNTS = [1, 2, 3, 4] as const;

export interface SliderRouteViewProps {
  options?: DrillSessionOptions;
  title?: string;
  subtitle?: ReactNode;
  toolbar?: ReactNode;
  showSummary?: boolean;
  /** R32: a review session asks these first. */
  review?: readonly SliderRoutePrompt[];
}

export function SliderRouteView({
  options = {},
  title = 'Slider Route',
  subtitle = 'Fewest moves to the target. Your own pawns never move and block the way. No board.',
  toolbar,
  showSummary = true,
  review,
}: SliderRouteViewProps) {
  const def = useMemo(() => (review ? withReview(createSliderRouteDrill(), review) : createSliderRouteDrill()), [review]);
  const session = useDrillSession(def, options);
  const { phase, prompt, last } = session;
  const voiceBar = useDrillVoice({ def, session, parse: parseSpokenSliderAnswer });

  const answerKey = (n: number) => (e: KeyboardEvent) => {
    if (phase === 'prompt') session.answer(n, { timeStamp: e.timeStamp, inputMethod: 'keyboard' });
  };
  const hotkeys: Record<string, (e: KeyboardEvent) => void> = {
    ' ': () => session.advance(),
    '0': answerKey(SLIDER_NEVER),
    n: answerKey(SLIDER_NEVER),
  };
  for (const n of COUNTS) hotkeys[String(n)] = answerKey(n);
  useHotkeys(hotkeys, phase === 'prompt' || phase === 'feedback');

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  const reveal = showMiss
    ? (() => {
        const p = last.prompt;
        const route = sliderRoute(p.piece, p.from, p.to, p.blockers) ?? [p.from];
        const marks: Partial<Record<Square, SquareMark>> = { [p.from]: 'endpoint', [p.to]: 'endpoint' };
        const labels: Partial<Record<Square, string>> = {};
        route.forEach((sq, i) => {
          if (i > 0 && i < route.length - 1) marks[sq] = 'ray';
          if (i > 0) labels[sq] = String(i);
        });
        const glyphs: Partial<Record<Square, string>> = { [p.from]: SLIDER_GLYPH[p.piece] };
        for (const b of p.blockers) glyphs[b] = PAWN_GLYPH;
        return { marks, labels, glyphs };
      })()
    : undefined;

  return (
    <DrillShell title={title} subtitle={subtitle} session={session} toolbar={toolbar} voiceBar={voiceBar} showSummary={showSummary}>
      <div className="flex flex-col items-center gap-4 py-2 md:gap-6 md:py-4">
        {shown && (
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="text-sm font-medium uppercase tracking-widest text-zinc-400">
              <span className="mr-1.5 text-lg">{SLIDER_GLYPH[shown.piece]}</span>
              {shown.piece}
            </div>
            <div
              className={`font-mono text-5xl font-bold tracking-tight md:text-7xl ${showMiss ? 'text-red-400' : ''}`}
              data-testid="slider-prompt"
              data-piece={shown.piece}
              data-from={shown.from}
              data-to={shown.to}
              data-blockers={shown.blockers.join(',')}
            >
              {shown.from} → {shown.to}
            </div>
            <div className="font-mono text-lg text-zinc-300 md:text-xl" data-testid="slider-pawns">
              <span className="text-zinc-500">Pawns:</span> {shown.blockers.join(', ')}
            </div>
          </div>
        )}

        <div className="grid w-full max-w-md grid-cols-5 gap-1.5">
          {COUNTS.map((n) => (
            <AnswerButton
              key={n}
              size="sm"
              testId={`slider-answer-${n}`}
              hint={String(n)}
              disabled={phase !== 'prompt'}
              className="min-h-14 bg-zinc-800 text-zinc-100 ring-1 ring-zinc-700 hover:bg-zinc-700"
              onAnswer={(e) => session.answer(n, e)}
            >
              {n}
            </AnswerButton>
          ))}
          <AnswerButton
            size="sm"
            testId="slider-answer-never"
            hint="0 / N"
            disabled={phase !== 'prompt'}
            className="min-h-14 bg-zinc-800 text-zinc-100 ring-1 ring-zinc-700 hover:bg-zinc-700"
            onAnswer={(e) => session.answer(SLIDER_NEVER, e)}
          >
            Never
          </AnswerButton>
        </div>

        {showMiss && reveal && (
          <div className="flex w-full flex-col items-center gap-2">
            <p className="text-center text-sm text-zinc-300" data-testid="drill-feedback">
              {last.grade.feedback}
            </p>
            <p className="text-xs text-zinc-500">Space to continue</p>
            <div className="w-full max-w-56">
              <SquareGrid
                orientation="white"
                showCoordinates
                marks={reveal.marks}
                glyphs={reveal.glyphs}
                labels={reveal.labels}
                testId="slider-reveal"
              />
            </div>
          </div>
        )}
      </div>
    </DrillShell>
  );
}

export function SliderRouteDrill() {
  return (
    <DrillWithReview
      drill="slider_route"
      fromSource={sliderPromptFrom}
      render={(review, onRestart) => (
        <SliderRouteView review={review ?? undefined} options={review ? { reps: review.length, onRestart } : undefined} />
      )}
    />
  );
}
