import { createContext, useContext } from 'react';
import { useSettings } from './useAttempts';

/**
 * M5 commute mode: forces hands-free voice for everything inside it, whatever Settings say,
 * and gives an intro line spoken before the first prompt of a stage.
 */
export interface VoiceMode {
  handsFree: boolean;
  intro?: string;
}

export const VoiceModeContext = createContext<VoiceMode | null>(null);

/** Hands-free from the commute context if there is one, else from Settings. */
export function useHandsFree(): { handsFree: boolean; intro: string | null; forced: boolean } {
  const ctx = useContext(VoiceModeContext);
  const settings = useSettings();
  return {
    handsFree: ctx?.handsFree ?? settings.voiceHandsFree ?? false,
    intro: ctx?.intro ?? null,
    forced: ctx !== null,
  };
}
