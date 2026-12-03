# Milestone 1 roadmap: 5 rounds, alternating (agreed with the user on 2026-12-03)

Written by Claude. **Antigravity: do not start a round from this file.** Only the work order copied into `AGENT_COLLAB.md` is active. Claude adjusts each one for what the previous review found.

| Round | Builder | Scope | Status |
|---|---|---|---|
| R1 | Claude | Skeleton: tooling, schema/Dexie, geometry + classifier, drill framework, SquareGrid, Layout/routes, Color Parity reference drill, R2 acceptance specs, collaboration files | done |
| R2 | Antigravity | `adaptive.ts` (sampler, orientation ratio, distractors, gates), Coordinate Lock, Name the Square, Diagonal & Knight (definitions + pages); review of R1 | done |
| R3 | Claude | Review/fix R2 + commit. `stats.ts`, Diagnostics (heatmap, inversion bars, export/import/reset), Dashboard gate cards + latency-gap card, R4 acceptance specs | done |
| R4 | Antigravity | Warmup runner (12/16/10/12 + maintenance), Settings page, sound cues, `vite-plugin-pwa` (manifest, icons, offline), mobile polish, Playwright e2e smoke; review of R3 | done |
| R5 | Claude | Review/fix R4 + final verification + commit. M1 done. Write the M2 roadmap (Ghost-Ply first) | done |

## Previews of later work orders (subject to change)

### R3 (Claude)
- **`src/engine/stats.ts`:**
  - Per-square accuracy and median, filterable by drill, orientation and input method.
  - White/Black gap.
  - Error breakdown, with ambiguous errors as their own bucket.
- **Diagnostics page:**
  - Heatmap via `SquareGrid` `fills` + `labels`.
  - Square inspector on hover/tap.
- **Export/import:** JSON `{ app: 'blindfold-trainer', schema: 1, exportedAt, attempts, sessions, settings }`, validated on import (merge, skipping duplicates by `sessionId + timestamp + targetSquare`). Reset with a typed confirmation.
- **Dashboard:** gate cards from `evaluateGate`, plus an orientation status card.

### R4 (Antigravity)
- **Warmup runner:**
  - Chains `useDrillSession` stages with a shared `sessionId` and `kind: 'warmup'`.
  - A graduated drill keeps 5 reps (maintenance) and gives its other reps to the weakest drill.
  - Ends on a summary across the stages.
- **Settings:** writes through `saveSettings`. Ratio: auto, or fixed 0–100% Black.
- **Sound:** short WebAudio beeps, no asset files, off by default.
- **PWA:** `vite-plugin-pwa` with `registerType: 'autoUpdate'`, generated icons, and offline precache. This is the one approved install: `vite-plugin-pwa` and `@playwright/test`.
- **e2e:** one smoke test per drill and one for the warmup, at 390×844 and 1280×800, with no horizontal overflow.

---

# Milestone 2 roadmap: proposal (written by Claude at the end of M1, 2026-12-03)

**Not started.** The user decides when to begin and answers the open questions below first. Same protocol: 50/50 by round, acceptance specs from the round before, Claude commits.

| Round | Builder | Scope | Model hint (Antigravity) |
|---|---|---|---|
| R6 | Claude | `chess.js` helpers; a `ChessBoard` chessground wrapper (useRef/useEffect) with visibility classes (normal / blank disks / pawn skeleton / empty); puzzle pipeline script (filter the Lichess puzzle DB to 1900–2400 rated, short forced lines, about 5–10k puzzles, bundled as compact JSON); Ghost-Ply pure engine (`ghostPly.ts`: build an N-ply narration from a puzzle line, choose a square-state check question, grade the final move); R7 specs | n/a |
| R7 | Antigravity | Ghost-Ply page: the board stays on the start position while N moves are narrated (text, plus `speechSynthesis` if on); a square-state check ("what is on f7 now?"); the user plays the winning move from the future position by typed SAN or by clicking from/to on the stale board; difficulty ladder N = 2…8 driven by accuracy; Ghost-Ply stats on Dashboard/Diagnostics; e2e | Carbon for the page state machine; Neon for stats UI |
| R8 | Claude | Stockfish **single-threaded lite** WASM in a Worker (`engine/stockfish.ts`: UCI wrapper, `UCI_LimitStrength`/`UCI_Elo`, movetime); blindfold game-loop engine (who to move, move input via SAN parser, checkpoint schedule at moves 12/22/32); reconstruction grader (per square: correct / missing / wrong piece / phantom); R9 specs | n/a |
| R9 | Antigravity | Pillar 3 game page: Elo slider; visibility stage per game (Blank Disks → Pawn Skeleton → Empty Board); move list; reconstruction checkpoints where you place pieces on an empty board and get graded with decay logged; game history; e2e | Carbon for game loop/reconstruction; Neon for UI polish |
| R10 | Claude | Final review, performance on phone, commit; M3 roadmap (voice) | n/a |

**Open questions for the user before R6:**
1. **Puzzle data:** the Lichess puzzle database is a ~250 MB compressed download (CC0). OK to download it once to build the filtered JSON (only the small filtered file is committed)?
2. **Stockfish:** OK to add the `stockfish` npm package (lite single-threaded build, about 7 MB WASM, GPL-3.0)? Fine for personal use; it matters only if you publish the app.
3. **Hosting for the phone** (needed for M3 voice and to install it there): GitHub Pages, Netlify, or local only for now?
