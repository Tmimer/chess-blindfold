import { createContext, useContext } from 'react';
import { parseRunCommand } from '../engine/commute';
import { useSettings } from './useAttempts';

/**
 * M5 commute mode: forces hands-free voice for everything inside it, whatever Settings say,
 * and gives an intro line spoken before the first prompt of a stage.
 */
export interface VoiceMode {
  handsFree: boolean;
  intro?: string;
  /** R31: saying "pause" in any stage calls this. */
  onPause?: () => void;
}

export const VoiceModeContext = createContext<VoiceMode | null>(null);

/** Hands-free from the commute context if there is one, else from Settings. */
export function useHandsFree(): { handsFree: boolean; intro: string | null; forced: boolean; onPause: (() => void) | null } {
  const ctx = useContext(VoiceModeContext);
  const settings = useSettings();
  return {
    handsFree: ctx?.handsFree ?? settings.voiceHandsFree ?? false,
    intro: ctx?.intro ?? null,
    forced: ctx !== null,
    onPause: ctx?.onPause ?? null,
  };
}

/** R31: true (and the run paused) when `onPause` is set and one alternative says "pause". */
export function handlePauseCommand(onPause: (() => void) | null, alternatives: readonly string[]): boolean {
  if (!onPause || !alternatives.some((a) => parseRunCommand(a) === 'pause')) return false;
  onPause();
  return true;
}
