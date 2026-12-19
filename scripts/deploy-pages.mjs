// Build and publish dist/ to the gh-pages branch (GitHub Pages "deploy from branch").
// Usage: npm run deploy   (needs a GitHub remote named origin)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });
const out = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();

const remote = out('git remote get-url origin');
const sha = out('git rev-parse --short HEAD');
const dirty = out('git status --porcelain');
if (dirty) console.warn('Warning: uncommitted changes are included in this build.');

run('npm run voice:model'); // the offline voice model is not in git
run('npm run build');
fs.writeFileSync(path.join('dist', '.nojekyll'), ''); // serve files as-is

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-pages-'));
fs.cpSync('dist', tmp, { recursive: true });
run('git init -q -b gh-pages', tmp);
run(`git -c user.name="${out('git config user.name')}" -c user.email="${out('git config user.email')}" add -A`, tmp);
run(
  `git -c user.name="${out('git config user.name')}" -c user.email="${out('git config user.email')}" commit -q -m "Deploy ${sha}"`,
  tmp,
);
run(`git push -q -f "${remote}" gh-pages`, tmp);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`Deployed ${sha} to gh-pages.`);
