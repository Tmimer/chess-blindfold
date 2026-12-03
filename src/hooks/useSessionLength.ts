import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings } from '../db/db';
import { DEFAULT_SETTINGS } from '../db/schema';

/** settings.sessionLengthReps, live. Falls back to the default while loading. */
export function useSessionLength(): number {
  return useLiveQuery(async () => (await getSettings()).sessionLengthReps, [], DEFAULT_SETTINGS.sessionLengthReps);
}
