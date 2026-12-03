# Milestone 1 roadmap: 5 rounds, alternating (agreed with the user on 2026-12-03)

Written by Claude. **Antigravity: do not start a round from this file.** Only the work order copied into `AGENT_COLLAB.md` is active. Claude adjusts each one for what the previous review found.

| Round | Builder | Scope | Status |
|---|---|---|---|
| R1 | Claude | Skeleton: tooling, schema/Dexie, geometry + classifier, drill framework, SquareGrid, Layout/routes, Color Parity reference drill, R2 acceptance specs, collaboration files | done |
| R2 | Antigravity | `adaptive.ts` (sampler, orientation ratio, distractors, gates), Coordinate Lock, Name the Square, Diagonal & Knight (definitions + pages); review of R1 | done |
| R3 | Claude | Review/fix R2 + commit. `stats.ts`, Diagnostics (heatmap, inversion bars, export/import/reset), Dashboard gate cards + latency-gap card, R4 acceptance specs | done |
| R4 | Antigravity | Warmup runner (12/16/10/12 + maintenance), Settings page, sound cues, `vite-plugin-pwa` (manifest, icons, offline), mobile polish, Playwright e2e smoke; review of R3 | active |
| R5 | Claude | Review/fix R4 + final verification + commit. M1 done. Write the M2 roadmap (Ghost-Ply first) | |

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
