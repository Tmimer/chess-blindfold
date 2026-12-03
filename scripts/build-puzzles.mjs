// Build public/puzzles/ghost.json from the Lichess puzzle database (CC0).
// Usage: node scripts/build-puzzles.mjs <lichess_db_puzzle.csv.zst> <out.json>
// Download: https://database.lichess.org/lichess_db_puzzle.csv.zst (about 300 MB)
//
// Keeps well-rated, popular puzzles with forced lines long enough for Ghost-Ply,
// then reservoir-samples per narration length so long lines are not drowned out.
// Seeded, so the same input gives the same output.

import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node scripts/build-puzzles.mjs <in.csv.zst> <out.json>');
  process.exit(1);
}

const FILTER = { minRating: 1600, maxRating: 2500, maxDeviation: 90, minPopularity: 85, minPlays: 300, maxMoves: 12 };
// Bucket = largest odd narration length the puzzle supports (9 = 9 or more).
const TARGET = { 1: 1500, 3: 2500, 5: 2000, 7: 1200, 9: 800 };

let seed = 20261203;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) >>> 0;
  return seed / 4294967296;
};

const buckets = Object.fromEntries(Object.keys(TARGET).map((k) => [k, { seen: 0, items: [] }]));
let total = 0;
let kept = 0;

// Lichess writes pzstd output: a skippable frame (magic 0x184D2A5?, holding the next
// frame's size) before every zstd frame. Node's decoder rejects skippable frames, so
// strip them and feed only real frames.
async function* zstdFrames(path) {
  const buf = fs.readFileSync(path);
  let off = 0;
  while (off < buf.length) {
    const magic = buf.readUInt32LE(off);
    if ((magic & 0xfffffff0) === 0x184d2a50) {
      const size = buf.readUInt32LE(off + 4);
      const next = size >= 4 ? buf.readUInt32LE(off + 8) : 0;
      off += 8 + size;
      if (next > 0) {
        yield buf.subarray(off, off + next);
        off += next;
      }
    } else {
      yield buf.subarray(off); // plain zstd from here on
      break;
    }
  }
}
const decoder = zlib.createZstdDecompress();
(async () => {
  for await (const chunk of zstdFrames(input)) if (!decoder.write(chunk)) await new Promise((r) => decoder.once('drain', r));
  decoder.end();
})();
const src = decoder;
const rl = readline.createInterface({ input: src, crlfDelay: Infinity });
let header = true;
for await (const line of rl) {
  if (header) {
    header = false;
    continue;
  }
  total++;
  // PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
  const c = line.split(',');
  if (c.length < 8) continue;
  const [id, fen, movesStr, rating, dev, pop, plays, themes] = c;
  const r = Number(rating);
  if (r < FILTER.minRating || r > FILTER.maxRating) continue;
  if (Number(dev) > FILTER.maxDeviation || Number(pop) < FILTER.minPopularity || Number(plays) < FILTER.minPlays) continue;
  const moves = movesStr.split(' ');
  if (moves.length < 2 || moves.length > FILTER.maxMoves) continue;
  const n = moves.length - 1;
  const maxPlies = n % 2 === 1 ? n : n - 1;
  if (maxPlies < 1) continue;
  const key = String(Math.min(9, maxPlies));
  const b = buckets[key];
  kept++;
  b.seen++;
  const row = [id, fen, movesStr, r, themes];
  if (b.items.length < TARGET[key]) b.items.push(row);
  else {
    const j = Math.floor(rnd() * b.seen);
    if (j < TARGET[key]) b.items[j] = row;
  }
}

const puzzles = Object.values(buckets)
  .flatMap((b) => b.items)
  .sort((a, b) => (a[0] < b[0] ? -1 : 1));
fs.writeFileSync(output, JSON.stringify({ v: 1, puzzles }));
console.log(
  `read ${total}, passed filter ${kept}, wrote ${puzzles.length}:`,
  Object.entries(buckets).map(([k, b]) => `${k}:${b.items.length}/${b.seen}`).join(' '),
  `${(fs.statSync(output).size / 1024).toFixed(0)} KB`,
);
