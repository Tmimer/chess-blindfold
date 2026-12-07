import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { VoiceBar } from '../components/VoiceBar';
import type { DrillDefinition, DrillPromptBase } from '../engine/drill';
import { handsFreePromptText, parseRunCommand } from '../engine/commute';
import { speakThen } from '../engine/speech';
import { useSettings } from './useAttempts';
import { handlePauseCommand, useHandsFree } from './voiceMode';
import type { DrillSession } from './useDrillSession';
import { useVoice, type VoiceResultEvent } from './useVoice';

export interface UseDrillVoiceOptions<P extends DrillPromptBase, A> {
  def: DrillDefinition<P, A>;
  session: DrillSession<P, A>;
  parse: (transcript: string) => A | null;
  hint?: string;
}

/**
 * Shared voice wiring for Pillar 0 drills:
 * - Parses final voice transcripts through `parse` and calls `session.answer(val, { timeStamp, inputMethod: 'voice' })`.
 * - In hands-free mode, speaks `def.speak(prompt)` first and starts listening once speech finishes.
 * - Returns the rendered `<VoiceBar />` element to pass to `<DrillShell voiceBar={...} />`.
 */
export function useDrillVoice<P extends DrillPromptBase, A>({
  def,
  session,
  parse,
  hint,
}: UseDrillVoiceOptions<P, A>): ReactNode {
  const settings = useSettings();
  const { handsFree, intro, onPause } = useHandsFree();
  const lang = settings.voiceLang ?? 'en-US';
  const onPauseRef = useRef(onPause);
  onPauseRef.current = onPause;
  const defRef = useRef(def);
  defRef.current = def;
  const langRef = useRef(lang);
  langRef.current = lang;
  const cancelSpeechRef = useRef<(() => void) | null>(null);

  const phaseRef = useRef(session.phase);
  phaseRef.current = session.phase;
  const parseRef = useRef(parse);
  parseRef.current = parse;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;

  const [unmatchedHint, setUnmatchedHint] = useState<string | null>(null);
  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);

  const onResult = useCallback((event: VoiceResultEvent) => {
    if (phaseRef.current !== 'prompt') return;
    // R31: "pause" (commute) and "repeat" (any hands-free drill) before the answer parse.
    if (handlePauseCommand(onPauseRef.current, event.alternatives)) return;
    const prompt = sessionRef.current.prompt;
    if (handsFreeRef.current && prompt && event.alternatives.some((a) => parseRunCommand(a) === 'repeat')) {
      setUnmatchedHint(null);
      voiceRef.current?.stop();
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = speakThen(
        defRef.current.speak(prompt),
        () => {
          if (phaseRef.current === 'prompt' && sessionRef.current.prompt === prompt) voiceRef.current?.start();
        },
        langRef.current,
      );
      return;
    }
    for (const alt of event.alternatives) {
      const parsed = parseRef.current(alt);
      if (parsed !== null) {
        setUnmatchedHint(null);
        if (!handsFreeRef.current) voiceRef.current?.stop();
        sessionRef.current.answer(parsed, { timeStamp: event.timeStamp, inputMethod: 'voice' });
        return;
      }
    }
    setUnmatchedHint('Try again');
  }, []);

  const enabled = session.phase === 'prompt' || session.phase === 'feedback';
  const voice = useVoice({ enabled, handsFree, lang, onResult });
  voiceRef.current = voice;

  const promptKey = session.prompt?.key ?? null;
  useEffect(() => {
    setUnmatchedHint(null);
    if (!handsFree) {
      voiceRef.current?.stop();
      return;
    }
    if (session.phase !== 'prompt' || !session.prompt) {
      voiceRef.current?.stop();
      return;
    }
    voiceRef.current?.stop();
    // M5: hands-free means eyes-free, so a miss is spoken before the next prompt, and a
    // commute stage's intro before its first prompt.
    const last = sessionRef.current.last;
    const text = handsFreePromptText(def.speak(session.prompt), {
      intro: sessionRef.current.answered === 0 ? intro : null,
      missedExpected: last && !last.grade.isCorrect ? last.grade.expected : null,
    });
    const cancel = speakThen(
      text,
      () => {
        if (phaseRef.current === 'prompt') {
          voiceRef.current?.start();
        }
      },
      lang,
    );
    return () => {
      cancel();
      // A "repeat" read-back of this prompt must not outlive it.
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = null;
    };
  }, [handsFree, session.phase, promptKey, session.prompt, def, lang, intro]);

  return (
    <VoiceBar
      supported={voice.supported}
      listening={voice.listening}
      error={voice.error}
      heard={voice.lastHeard}
      hint={unmatchedHint ?? hint}
      enabled={session.phase === 'prompt'}
      onStart={voice.start}
      onStop={voice.stop}
    />
  );
}
