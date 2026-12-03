// Copy the single-threaded Stockfish lite build into public/engine so the app can
// start it as a Web Worker (works on any static host: no COOP/COEP headers needed).
import fs from 'node:fs';
import path from 'node:path';

const src = path.join('node_modules', 'stockfish');
const out = path.join('public', 'engine');
fs.mkdirSync(out, { recursive: true });
for (const [from, to] of [
  ['bin/stockfish-19-lite-single.js', 'stockfish.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish.wasm'],
  ['Copying.txt', 'COPYING-stockfish.txt'],
]) {
  fs.copyFileSync(path.join(src, from), path.join(out, to));
  console.log(`${from} -> ${path.join(out, to)}`);
}
