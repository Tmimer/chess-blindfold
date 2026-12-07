import { useEffect, useRef } from 'react';
import { silentWavDataUri } from '../engine/silentWav';

/**
 * R31 (experimental): route a headset's play/pause button to `onToggle` while `enabled`.
 *
 * Browsers only send media keys to a page that plays audio, so this loops a silent clip and
 * registers Media Session handlers. Play and pause both toggle: on Android, speech recognition
 * can take audio focus and pause the clip, so the browser's idea of "playing" can be stale.
 * Not verified on a real phone yet.
 */
export function useMediaKeys(enabled: boolean, onToggle: () => void, title: string): void {
  const onToggleRef = useRef(onToggle);
  onToggleRef.current = onToggle;

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const audio = new Audio(silentWavDataUri(1));
    audio.loop = true;
    const keepPlaying = () => void audio.play().catch(() => undefined);
    keepPlaying();
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({ title, artist: 'Blindfold Trainer' });
    } catch {
      // MediaMetadata is missing in some browsers.
    }
    const toggle = () => {
      onToggleRef.current();
      keepPlaying();
    };
    const actions: MediaSessionAction[] = ['play', 'pause'];
    for (const a of actions) {
      try {
        ms.setActionHandler(a, toggle);
      } catch {
        // Unsupported action.
      }
    }
    return () => {
      for (const a of actions) {
        try {
          ms.setActionHandler(a, null);
        } catch {
          // Unsupported action.
        }
      }
      audio.pause();
      audio.removeAttribute('src');
    };
  }, [enabled, title]);
}
