// Relative Square (M5): a square named from one side's own point of view -> its real name.
// Aimed at the SPEC's second bottleneck, ranks and files inverted from Black's side:
//   rank kind: "Black's 3rd rank, c-file" -> c6     (rank counted from that side)
//   grid kind: "As Black: 2nd file from your left, 3rd rank" -> g6  (rank and file both)
// Pure.

import type { Orientation, Square } from '../db/schema';
import { coordsToSquare, squareToCoords } from './geometry';

export type RelativeKind = 'rank' | 'grid';

export interface RelativeSpec {
  side: Orientation;
  kind: RelativeKind;
  /** 1..8: rank counted from `side`'s back rank. */
  relRank: number;
  /** 1..8: file counted from `side`'s left (grid kind). For the rank kind, the absolute file index + 1. */
  relFile: number;
}

/** The real square. White's left is the a-file and its 1st rank is rank 1; Black's are h and 8. */
export function relativeToSquare(s: RelativeSpec): Square {
  const rank = s.side === 'white' ? s.relRank - 1 : 8 - s.relRank;
  const file = s.kind === 'rank' || s.side === 'white' ? s.relFile - 1 : 8 - s.relFile;
  return coordsToSquare(file, rank);
}

/** The relative description of a real square, from `side`, in the given kind (inverse of relativeToSquare). */
export function squareToRelative(square: Square, side: Orientation, kind: RelativeKind): RelativeSpec {
  const { file, rank } = squareToCoords(square);
  return {
    side,
    kind,
    relRank: side === 'white' ? rank + 1 : 8 - rank,
    relFile: kind === 'rank' || side === 'white' ? file + 1 : 8 - file,
  };
}

const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'] as const;
const SPOKEN_ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'] as const;
const FILE_LETTERS = 'abcdefgh';
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** "Black's 3rd rank, c-file" / "As Black: 2nd file from your left, 3rd rank" and the spoken forms. */
export function describeRelative(s: RelativeSpec): { text: string; spoken: string } {
  const side = cap(s.side);
  if (s.kind === 'rank') {
    const file = FILE_LETTERS[s.relFile - 1]!;
    return {
      text: `${side}'s ${ORD[s.relRank - 1]} rank, ${file}-file`,
      spoken: `${side}'s ${SPOKEN_ORD[s.relRank - 1]} rank, ${file} file.`,
    };
  }
  return {
    text: `As ${side}: ${ORD[s.relFile - 1]} file from your left, ${ORD[s.relRank - 1]} rank`,
    spoken: `As ${side}. ${cap(SPOKEN_ORD[s.relFile - 1]!)} file from your left, ${SPOKEN_ORD[s.relRank - 1]} rank.`,
  };
}

/** The miss feedback: why the square is what it is. */
export function relativeExplanation(s: RelativeSpec): string {
  const target = relativeToSquare(s);
  const rankPart =
    s.side === 'white'
      ? `White's ${ORD[s.relRank - 1]} rank is rank ${s.relRank}`
      : `Black's ${ORD[s.relRank - 1]} rank is rank ${9 - s.relRank} (9 − ${s.relRank})`;
  if (s.kind === 'rank') return `${rankPart}, so ${target}.`;
  const filePart =
    s.side === 'white'
      ? `White's left is the a-file, so file ${s.relFile} is ${target[0]}`
      : `Black's left is the h-file, so file ${s.relFile} from the left is ${target[0]}`;
  return `${filePart}; ${rankPart}. ${target}.`;
}
