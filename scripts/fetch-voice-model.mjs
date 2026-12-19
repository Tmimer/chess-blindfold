// Put the offline voice model (Vosk small English, 41 MB) in public/models/ so `vite build`
// ships it. It is not committed: downloaded once into .cache/voice/ and checked by SHA-256.
// Usage: npm run voice:model   (deploy runs it too)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FILE = 'vosk-model-small-en-us-0.15.tar.gz';
// The model as packaged for vosk-browser (a .tar.gz of the official Alphacephei model).
const SOURCE = `https://ccoreilly.github.io/vosk-browser/models/${FILE}`;
const SHA256 = 'f0b24bb92a48ca575b6a96500d6b543f0f079c573dfe85bbe16001fc0404e1d8';

const cached = path.join('.cache', 'voice', FILE);
const target = path.join('public', 'models', FILE);

const sha = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');

if (fs.existsSync(target) && sha(target) === SHA256) {
  console.log(`Voice model ready: ${target}`);
  process.exit(0);
}
if (!fs.existsSync(cached) || sha(cached) !== SHA256) {
  console.log(`Downloading ${SOURCE} ...`);
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`Voice model download failed: HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(cached), { recursive: true });
  fs.writeFileSync(cached, Buffer.from(await res.arrayBuffer()));
  if (sha(cached) !== SHA256) throw new Error('Voice model checksum mismatch; not using it.');
}
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.copyFileSync(cached, target);
console.log(`Voice model ready: ${target}`);
