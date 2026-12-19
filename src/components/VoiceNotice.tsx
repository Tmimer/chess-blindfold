// Shown before a voice-only run starts (Commute, voice-only game) when voice can't work yet. Once
// it has started there may be nobody looking at the screen.

import { useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { activeVoiceEngine, subscribeVoiceEngine, voiceSupported } from '../engine/speechRecognition';
import { VOSK_MODEL_MB, getVoskState, subscribeVosk, voskInstalled } from '../engine/voskEngine';

export function VoiceNotice() {
  const engine = useSyncExternalStore(subscribeVoiceEngine, activeVoiceEngine, () => null);
  const vosk = useSyncExternalStore(subscribeVosk, getVoskState, getVoskState);
  if (!voiceSupported()) {
    return (
      <p className="text-sm text-amber-400" data-testid="voice-unsupported">
        This browser cannot recognise speech, so you would have to tap or type your answers.
      </p>
    );
  }
  if (engine === 'offline' && !voskInstalled() && vosk.status !== 'ready') {
    return (
      <p className="text-sm text-amber-400" data-testid="voice-needs-download">
        Offline voice is not downloaded yet ({VOSK_MODEL_MB} MB, once).{' '}
        <Link to="/settings" className="inline-flex min-h-12 items-center font-semibold underline">
          Get it in Settings
        </Link>
      </p>
    );
  }
  return null;
}
