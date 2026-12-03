import { useEffect, useState } from 'react';
import { decodePuzzles, type Puzzle, type PuzzleFile } from '../engine/ghostPly';

let cached: Promise<Puzzle[]> | null = null;

function loadPuzzles(): Promise<Puzzle[]> {
  if (!cached) {
    cached = fetch(`${import.meta.env.BASE_URL}puzzles/ghost.json`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to load puzzles (${res.status})`);
        }
        return res.json() as Promise<PuzzleFile>;
      })
      .then((data) => decodePuzzles(data))
      .catch((err) => {
        cached = null;
        throw err;
      });
  }
  return cached;
}

export function usePuzzles(): { puzzles: Puzzle[] | null; error: string | null } {
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadPuzzles()
      .then((loaded) => {
        if (!cancelled) {
          setPuzzles(loaded);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load puzzles');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { puzzles, error };
}
