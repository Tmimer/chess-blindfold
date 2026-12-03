# Blindfold Trainer

An offline-first PWA for training blindfold chess, built for a ~2000 online player:
- **Pillar 0:** square colours and Black-perspective coordinates
- **Pillar 2, Ghost-Ply:** calculate forced lines without the board updating
- **Pillar 3:** games against Elo-limited Stockfish with the board progressively hidden, plus checkpoints where you rebuild the position from memory

**Live:** https://tamir322.github.io/chess-blindfold/ (installable, works offline; your data stays in your browser)

## Run locally
Needs Node 22+.

```powershell
npm install
npm run dev
```

| Script | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run test` | Unit tests (vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright, desktop + mobile) |
| `npm run typecheck` | Type-check |
| `npm run build` | Production build into `dist/` |
| `npm run deploy` | Build and publish to GitHub Pages (`gh-pages` branch) |
| `npm run engine:copy` | Copy Stockfish into `public/engine/` after upgrading the `stockfish` package |
| `npm run puzzles:build` | Rebuild `public/puzzles/ghost.json` from the Lichess puzzle dump in `.cache/lichess/` |

## How it was built
Claude Code and Antigravity took turns, round by round:
- The plan is in [AGENT_ROADMAP.md](AGENT_ROADMAP.md).
- The live hand-off channel is [AGENT_COLLAB.md](AGENT_COLLAB.md); the Milestone 1 log is in [docs/collab-m1.md](docs/collab-m1.md).
- The spec is [SPEC.md](SPEC.md).

## Licence and credits
This app is licensed **GPL-3.0-or-later** (see [LICENSE](LICENSE)), as required by the GPL components it bundles:
- **[Stockfish](https://stockfishchess.org/)** (GPL-3.0), via the WASM build **[stockfish.js](https://github.com/nmrugg/stockfish.js)** (`stockfish` npm package, version 19, lite single-threaded build). The source is at those links; `public/engine/COPYING-stockfish.txt` holds its licence.
- **[chessground](https://github.com/lichess-org/chessground)** (GPL-3.0) by Lichess.
- **[chess.js](https://github.com/jhlywa/chess.js)** (BSD-2-Clause).
- **Puzzles:** a filtered subset of the **[Lichess puzzle database](https://database.lichess.org/#puzzles)** (CC0).
