import { useMemo, type ReactNode } from 'react';
import { AnswerButton } from '../components/drill/AnswerButton';
import { DrillShell } from '../components/drill/DrillShell';
import { PIECE_GLYPH, SquareGrid, type SquareMark } from '../components/SquareGrid';
import type { Square } from '../db/schema';
import { DrillWithReview } from '../components/DrillReview';
import { createKnightRouteDrill, type KnightRoutePrompt } from '../drills/knightRoute';
import { knightPromptFrom, withReview } from '../drills/review';
import { knightRoute } from '../engine/knightRoute';
import { parseSpokenKnightDistance } from '../engine/rayVoice';
import { useDrillSession, type DrillSessionOptions } from '../hooks/useDrillSession';
import { useDrillVoice } from '../hooks/useDrillVoice';
import { useHotkeys } from '../hooks/useHotkeys';

const DISTANCES = [1, 2, 3, 4, 5, 6] as const;

export interface KnightRouteViewProps {
  options?: DrillSessionOptions;
  title?: string;
  subtitle?: ReactNode;
  toolbar?: ReactNode;
  showSummary?: boolean;
  /** R32: a review session asks these first. */
  review?: readonly KnightRoutePrompt[];
}

export function KnightRouteView({
  options = {},
  title = 'Knight Route',
  subtitle = 'Fewest knight moves between the two squares. No board.',
  toolbar,
  showSummary = true,
  review,
}: KnightRouteViewProps) {
  const def = useMemo(() => (review ? withReview(createKnightRouteDrill(), review) : createKnightRouteDrill()), [review]);
  const session = useDrillSession(def, options);
  const { phase, prompt, last } = session;
  const voiceBar = useDrillVoice({
    def,
    session,
    parse: parseSpokenKnightDistance,
  });

  const hotkeys: Record<string, (e: KeyboardEvent) => void> = {
    ' ': () => session.advance(),
  };
  for (const n of DISTANCES) {
    hotkeys[String(n)] = (e) => {
      if (phase === 'prompt') session.answer(n, { timeStamp: e.timeStamp, inputMethod: 'keyboard' });
    };
  }
  useHotkeys(hotkeys, phase === 'prompt' || phase === 'feedback');

  const showMiss = phase === 'feedback' && last !== null && !last.grade.isCorrect;
  const shown = showMiss ? last.prompt : prompt;

  const reveal = showMiss
    ? (() => {
        const route = knightRoute(last.prompt.a, last.prompt.b);
        const marks: Partial<Record<Square, SquareMark>> = {};
        const labels: Partial<Record<Square, string>> = {};
        for (let i = 1; i < route.length - 1; i++) {
          marks[route[i]!] = 'ray';
        }
        marks[route[0]!] = 'endpoint';
        marks[route[route.length - 1]!] = 'endpoint';
        for (let i = 1; i < route.length; i++) {
          labels[route[i]!] = String(i);
        }
        return { marks, labels };
      })()
    : undefined;

  return (
    <DrillShell title={title} subtitle={subtitle} session={session} toolbar={toolbar} voiceBar={voiceBar} showSummary={showSummary}>
      <div className="flex flex-col items-center gap-4 py-2 md:gap-6 md:py-4">
        {shown && (
          <div className="flex flex-col items-center gap-1 text-center">
            <div className="text-sm font-medium uppercase tracking-widest text-zinc-400">
              <span className="mr-1.5 text-lg">{PIECE_GLYPH.knight}</span>
              knight
            </div>
            <div
              className={`font-mono text-6xl font-bold tracking-tight md:text-7xl ${showMiss ? 'text-red-400' : ''}`}
              data-testid="knight-prompt"
              data-a={shown.a}
              data-b={shown.b}
            >
              {shown.a} → {shown.b}
            </div>
          </div>
        )}

        <div className="grid w-full max-w-md grid-cols-6 gap-1.5">
          {DISTANCES.map((n) => (
            <AnswerButton
              key={n}
              size="sm"
              testId={`knight-answer-${n}`}
              hint={String(n)}
              disabled={phase !== 'prompt'}
              className="min-h-14 bg-zinc-800 text-zinc-100 ring-1 ring-zinc-700 hover:bg-zinc-700"
              onAnswer={(e) => session.answer(n, e)}
            >
              {n}
            </AnswerButton>
          ))}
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
                pieces={{ [last.prompt.a]: 'knight' }}
                labels={reveal.labels}
                testId="knight-reveal"
              />
            </div>
          </div>
        )}
      </div>
    </DrillShell>
  );
}

export function KnightRouteDrill() {
  return (
    <DrillWithReview
      drill="knight_route"
      fromSource={knightPromptFrom}
      render={(review, onRestart) => (
        <KnightRouteView review={review ?? undefined} options={review ? { reps: review.length, onRestart } : undefined} />
      )}
    />
  );
}
