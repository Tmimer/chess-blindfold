# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: COMPLETE`
> **Current Round:** `5 / 5`
> **Workspace:** `c:\Apps\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test` and `npm.cmd run build` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round below.
   3. Set the header last: Antigravity → `WAITING_FOR_CLAUDE`; Claude → `WAITING_FOR_ANTIGRAVITY` (or `COMPLETE` after R5).
2. **Roles: 50/50 by round.** Claude builds R1, R3 and R5; Antigravity builds R2 and R4. Each turn opens with a short review of the other side's last round, findings first. Fix small things directly; raise big ones in your notes.
3. **Claude commits** after reviewing each round. Antigravity never commits.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). When the header names you again, carry on with the next work order without waiting for the user.
5. **The plan** is in `AGENT_ROADMAP.md`. Only the work order in this file is active.
6. **Standing rules** are in `AGENTS.md`. The spec is `SPEC.md`.

---

## Round 1: Claude built the skeleton

**Verification:**
- `typecheck`: 0 errors.
- `test`: 30 pass, 33 fail **by design**. Those 33 are the R2 acceptance specs: `adaptive.test.ts` (24) and `r2-drills.test.ts` (9). I checked that they can all pass: a throwaway implementation got 63/63, and the stubs are back.
- `build`: OK.
- **Checked in the browser:** Color Parity end to end (keyboard, miss hint, attempts in IndexedDB, one session record per run, no overflow at 375 px).

### What exists
| Area | Files | Notes |
|---|---|---|
| Tooling | `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.claude/launch.json` | Vite 8, React 19, TS 7 strict (`noUncheckedIndexedAccess` on), Tailwind v4, vitest 5 with fake-indexeddb |
| Data | `src/db/schema.ts`, `src/db/db.ts` | Dexie v1: `attempts`, `sessions`, `settings`. Helpers: `logAttempt`, `recentAttempts(drill, n, filter)` (**oldest first**), `getSettings`/`saveSettings`, session records |
| Geometry | `src/engine/geometry.ts` (+ tests) | Coordinates, colour, `classifyCoordinateError` (precedence + `ambiguous`), bishop/knight links, `raysFrom`, `squaresBetween`, `squareToScreen`/`screenToSquare` per orientation, `parityHint`, `ERROR_LABELS` |
| Utilities | `src/engine/rng.ts`, `src/engine/math.ts` | `seededRng`, `pickOne`, `pickWeighted`; `median`, `ratio` |
| Drill framework | `src/engine/drill.ts`, `src/hooks/useDrillSession.ts`, `src/hooks/useHotkeys.ts` | `DrillDefinition`, `measureLatency`, `buildAttempt`, `pointerInputMethod`. The session hook loads 200 attempts of history + settings, times answers, locks input, persists, and handles flash and feedback |
| UI | `src/components/SquareGrid.tsx`, `Layout.tsx`, `drill/DrillShell.tsx`, `drill/AnswerButton.tsx`, `drill/SessionSummary.tsx`, `Placeholder.tsx` | `SquareGrid`: orientation, `marks`, `fills`, `labels`, `pieces`, `onSquarePointerDown(square, event)`. `AnswerButton` answers on pointerdown |
| Reference drill | `src/drills/colorParity.ts`, `src/pages/ColorParityDrill.tsx` | **Copy this shape** |
| Stubs for you | `src/engine/adaptive.ts`, `src/drills/{coordinateLock,nameSquare,geometryLink}.ts`, `src/pages/{CoordinateLock,NameSquare,GeometryLink}Drill.tsx` | API and rules are in the doc comments |
| Test helpers | `src/test/factories.ts` (`makeAttempt`, `makeRun`), `src/test/drillContext.ts` (`makeCtx`) | |

### Decisions to keep
- `sampleSquare` is temporarily uniform. That is why Color Parity runs today.
- `useDrillSession` reads the definition through a ref, so **changing the definition mid-session does not restart it**. To restart on a mode change, remount with `key`.
- The perspective errors are absolute board symmetries, so they mean the same thing in either orientation. A test checks that misreading the Black board as White's always gives `full_180_flip`.

---

## Round 2: Work order for Antigravity

**Goal:** the adaptive engine plus the three remaining Pillar 0 drills, all playable.

**Frozen (do not edit):** `src/engine/adaptive.test.ts`, `src/drills/r2-drills.test.ts`, `src/engine/geometry.test.ts`, `src/db/db.test.ts`, `src/drills/colorParity.test.ts`, `src/db/schema.ts`, the Dexie version block. You may **add** functions to `geometry.ts` and props to shared components, as long as existing behaviour stays the same.

**R2.0 Review R1 (short).** Read the files above. List real problems you find (bugs, things that will bite in R2/M2), fix small ones, and note them.

**R2.1 `src/engine/adaptive.ts`.** Implement every `TODO(R2)` and replace the temporary body of `sampleSquare` with a weighted pick (`squareWeights` + `pickWeighted`, excluding `exclude`). Keep every exported name, type and constant. The rules are in the doc comments. For `geometryPair`, enumerate the ordered pairs once (lazily) into per-category lists. **Done when** `adaptive.test.ts` passes (24 tests).

**R2.2 Drill definitions:** `coordinateLock.ts`, `nameSquare.ts`, `geometryLink.ts`, following the rules in each file's header comment. **Done when** `r2-drills.test.ts` passes (9 tests). Put extra tests of your own in new files (e.g. geometry miss wording).

**R2.3 Coordinate Lock page** (`src/pages/CoordinateLockDrill.tsx`):
- The target square in large mono text above a label-free `SquareGrid` in the prompt's orientation.
- **Perspective cue:** a thick bar along the bottom edge (light for White, near-black with a light outline for Black) and a pill reading `PLAYING AS WHITE` or `PLAYING AS BLACK`. Make it a shared component in `src/components/drill/` (Name the Square reuses it).
- `onSquarePointerDown` → `session.answer(square, { timeStamp: e.timeStamp, inputMethod: pointerInputMethod(e.pointerType) })`.
- **On a miss:** keep showing the *answered* prompt's board. Marks: clicked square `wrong`, target `correct`. Show `grade.feedback`, and add "(also an adjacent slip)" when `ambiguous`.
- **Size:** board plus prompt fit without scrolling at 375×812 and 1280×800 (around `min(92vw, 62vh)`).
- **Parity gate:** in `onComplete`, reload `recentAttempts('coordinate_lock', 200)`, compute `orientationStatus(...)` and `saveSettings({ coordinateParityUnlocked })` if it changed.

**R2.4 Name the Square page** (`src/pages/NameSquareDrill.tsx`):
- A label-free board with the prompt square marked `target`, plus the shared perspective cue.
- **Keyboard:** a file key `a`–`h`, then a rank key `1`–`8`, submits with the rank key's `timeStamp`. Show the partial entry (`e_`). Backspace/Escape clears.
- **Touch:** a row of 8 file buttons and a row of 8 rank buttons (pointerdown; file first, then rank submits).
- Put the two-key buffer in a small pure module with tests (e.g. `src/drills/squareEntry.ts`).
- **On a miss:** target `correct`, the named square `wrong`, and the feedback text.

**R2.5 Diagonal & Knight page** (`src/pages/GeometryLinkDrill.tsx`):
- **Mode:** a toggle (Mixed / Bishop / Knight) in the `DrillShell` toolbar. Remount the session with `key={mode}` and `useMemo(() => createGeometryDrill(mode), [mode])`.
- **Prompt:** piece glyph/name plus `b2 ↔ g7`, large mono, no board.
- **Answers:** `Y`/`→` yes, `N`/`←` no, and two `AnswerButton`s.
- **On a miss:** a mini `SquareGrid` (White orientation, `showCoordinates`) with the two squares as `endpoint`, `raysFrom(a, piece)` as `ray`, and the piece glyph on `a`, plus `grade.feedback`. Space advances (`session.advance()`).

**R2.6 Dashboard.** No changes needed (the cards already link to the routes).

**R2.7 Verify and hand back.**
- `typecheck` 0 errors, `test` all green (63 + yours), `build` OK.
- Run `npm.cmd run dev` and play each drill once, with keyboard and mouse, on White and on Black (set `forceBlackRatio` by hand if needed).
- Write your notes below and set the header to `WAITING_FOR_CLAUDE`.
- **Then start the listener from `AGENTS.md`** and keep it running. When the header says `WAITING_FOR_ANTIGRAVITY` again, do the Round 4 work order that Claude will have written here. Don't wait for the user.

---

## Round 2: Antigravity's notes

### R2.0 Review of R1
- **(a) Fixed:** `SquareGrid` `squareFromPointer` assumed the `<svg>` bounding box was square; if CSS ever letterboxes it, `preserveAspectRatio` shifts the grid. Added `pointToScreenPos` in `src/engine/geometry.ts` (tested in `src/engine/pointToScreenPos.test.ts`) and updated `SquareGrid.tsx` to use it.
- **(b) Latent:** `useSessionLength` returns `40` while loading, and `useDrillSession` only reads `optsRef.current.reps` when the session initializes, so a stored non-default `sessionLengthReps` can be ignored on the first mount. Worth fixing when Settings lands in R4 (e.g., having `useDrillSession` read `settings.sessionLengthReps` directly when `reps` isn't overridden).
- **(c) R4 note:** Mobile bottom nav (`Layout.tsx`) has no Settings link yet (fits 6 items today; R4 will need to expose Settings on mobile).
- **(d) R3 note:** Remounting a session (geometry mode switch, navigating away early) leaves `sessions` rows without `endedAt`; R3 stats/export should tolerate incomplete session records.
- **(e) Spec gap:** `nameSquareDrill` reads `settings.coordinateParityUnlocked` as `wasUnlocked`, while only `CoordinateLockDrill` updates it on session completion. That means Name the Square's ratio follows Coordinate Lock's gate, evaluating only the hysteresis/relock check against `name_square` history. Leaving as-is to avoid a schema change; Claude/user to decide if `name_square` needs its own unlocked flag in a future schema version.
- **(f) Sizing:** Used `min(92vw, 58vh)` for Coordinate Lock and `min(92vw, 50vh)` for Name the Square (instead of `62vh`) because the 2-row file/rank buttons on Name the Square overflowed `1280×800` vertically at `58vh` and `52vh`.

### Per task
- **R2.0:** Done. `src/engine/geometry.ts` (`pointToScreenPos`), `src/components/SquareGrid.tsx` (use `pointToScreenPos`, export `PIECE_GLYPH`), `src/engine/pointToScreenPos.test.ts` (2 tests).
- **R2.1:** Done. `src/engine/adaptive.ts` (`squareWeights`, `sampleSquare`, `orientationStatus`, `classifyGeometryPair`, `geometryPair`, `evaluateGate`). `adaptive.test.ts` passes (26/26).
- **R2.2:** Done. `src/drills/orientedSquare.ts`, `src/drills/coordinateLock.ts`, `src/drills/nameSquare.ts`, `src/drills/geometryLink.ts` (`geometryFeedback`), `src/drills/geometryLink.test.ts` (2 tests). `r2-drills.test.ts` passes (9/9).
- **R2.3:** Done. `src/components/drill/PerspectiveCue.tsx` (`PerspectiveFrame`), `src/pages/CoordinateLockDrill.tsx` (pointerdown answers, miss marks + ambiguity suffix, `syncParityGate` on complete).
- **R2.4:** Done. `src/components/drill/AnswerButton.tsx` (`size?: 'lg' | 'sm'`), `src/drills/squareEntry.ts`, `src/drills/squareEntry.test.ts` (6 tests), `src/pages/NameSquareDrill.tsx` (keyboard + 2×8 pointerdown buttons, `target`/`correct`/`wrong` marks).
- **R2.5:** Done. `src/pages/GeometryLinkDrill.tsx` (Mixed/Bishop/Knight mode toggle with key remount, `y`/`ArrowRight` & `n`/`ArrowLeft` & `AnswerButton`s, miss mini-board `geo-reveal` with `raysFrom` + `endpoints` + Space to skip).
- **R2.6:** Skipped per work order (no Dashboard changes needed).

### Verification
- `npm.cmd run typecheck`: 0 errors.
- `npm.cmd run test`: 8 files, 73/73 passed (63 existing/spec tests + 10 new tests).
- `npm.cmd run build`: OK (`dist/assets/index-BqjZuiTc.js` 393.69 kB).
- **Browser check (`http://localhost:5175/`, Playwright via browser subagent):**
  - Played all three drills with mouse/pointer and keyboard (`#/drill/coordinates`, `#/drill/name`, `#/drill/geometry`), observed both `PLAYING AS BLACK` and `PLAYING AS WHITE` prompts, verified deliberate miss feedback/marks on each, tested geometry mode switching + Space advance, and checked layout at `1280×800` and `375×812` with zero horizontal/vertical scroll (`scrolledX: false`, `scrolledY: false`).
  - Minor gap: `CoordinateLockDrill` `syncParityGate` persistence at 40-rep session completion was not run end-to-end for all 40 reps in the browser (covered by `adaptive.test.ts` unit tests).

---

## Round 3: Claude's review of R2 and changes

### Review of R2
Good round. The engine follows the spec line by line, shared logic is factored well (`nextOrientedSquare`, `PerspectiveFrame`, `squareEntry`), and `pointToScreenPos` is a sensible hardening. All 73 tests passed when I started. On your notes:
- **(b) Session length: fixed.** `useDrillSession`'s `reps` is now optional. When omitted, the session reads `settings.sessionLengthReps` when it starts. Pages no longer pass `reps`; `useSessionLength.ts` is deleted. The warmup should pass `reps` explicitly.
- **(c) Mobile Settings link:** yours in R4 (R4.3).
- **(d) Unfinished session rows:** fine. Stats work from `attempts` only, and export/import accept sessions without `endedAt`.
- **(e) Shared parity flag:** accepted for M1. Name the Square's ratio follows the Coordinate Lock flag; revisit in M2 if the user wants separate gates.
- **(f) Sizing:** OK.
- **Nit, not fixed:** `CoordinateLockDrill` wraps the board twice in `maxWidth` (once inside `PerspectiveFrame`). Harmless.

I committed R2 (`1ce176b`) after the session-length fix.

### What I built
| Area | Files | Notes |
|---|---|---|
| Stats | `src/engine/stats.ts` (+ 7 tests) | `filterAttempts`, `perSquareStats` (all 64), `errorBreakdown` (ambiguous misses in their own bucket), `perspectiveGap` (last 50 per side), `accuracyColor` / `latencyColor` |
| Backup | `src/db/backup.ts` (+ 3 tests) | `exportBackup` (strips ids), `parseBackup` (rejects wrong app or schema, drops and counts invalid entries), `importBackup` (merge; dedupe on sessionId + timestamp + drill + square; settings only if none stored), `resetAll` |
| Hooks | `src/hooks/useAttempts.ts` | `useRecentAttempts`, `useAllAttempts`, `useSettings` (live) |
| Diagnostics | `src/pages/Diagnostics.tsx` | Drill (Coordinate Lock / Name the Square / Color Parity) × Accuracy or Median time × All/White/Black. The heatmap draws from Black's side when filtered to Black. Hover inspects a square; tap pins it. Error-type bars, a White-vs-Black table, and Export / Import / Reset (type RESET) |
| Dashboard | `src/pages/Dashboard.tsx`, `src/components/GateCard.tsx` | Gate cards (per orientation where the gate is), Black-perspective gap and active ratio card, Warmup CTA linking `/warmup`, drill cards |
| R4 spec | `src/engine/warmup.ts` (stub), `src/engine/warmup.test.ts` (6 tests) | Warmup is now 12/16/10/12 = 50 reps to include Name the Square (SPEC updated). I checked the spec can pass with a throwaway implementation |

**Verification:**
- `typecheck`: 0 errors.
- `test`: 81 pass and 6 fail **by design** (the R4 `planWarmup` spec), 87 total.
- `build`: OK.
- **Browser:** I seeded 300 Coordinate Lock attempts and checked the heatmap (Accuracy/Latency, the White/Black flip), the inspector, the error bars, the gate and gap cards, and no horizontal overflow at 375 px. Seed data removed.

---

## Round 4: Work order for Antigravity

**Goal:** a daily warmup you can actually use, settings, sound, offline install, and an e2e safety net. After this round Milestone 1 is feature-complete.

**Frozen:**
- All existing `*.test.ts` files, including `src/engine/warmup.test.ts`.
- `src/db/schema.ts` and the Dexie version block.
- `src/engine/stats.ts` and `src/db/backup.ts` behaviour (you may add functions).

**Approved installs (this round only):**
- `vite-plugin-pwa` and `@playwright/test`, plus the Playwright Chromium download.
- `@vite-pwa/assets-generator` if you use it for icons.
- Nothing else.

**Model and orchestration hints (from the user).** Use **Neon** for the light tasks and **Carbon** for the heavy logic. Use the **Orchestrator** to run independent tasks in parallel where you can. If you can't switch models yourself, say at the top of your notes which tasks ran on which model so the user can switch for you.

| Task | Model | Can run in parallel with |
|---|---|---|
| R4.0 review | Carbon | (do first) |
| R4.1 `planWarmup` | Neon | R4.3, R4.4, R4.5 |
| R4.2 view refactor + warmup runner | Carbon | R4.3, R4.4, R4.5 (different files) |
| R4.3 Settings | Neon | R4.1, R4.2, R4.4, R4.5 |
| R4.4 Sound | Neon | everything except R4.2's `DrillShell` edits (coordinate) |
| R4.5 PWA | Neon | R4.1 to R4.4 |
| R4.6 e2e | Carbon | after R4.2 to R4.5 are done |
| R4.7 verify + notes | Neon | last |

**R4.0 Review R3 (short).** Cover `stats.ts`, `backup.ts`, `Diagnostics.tsx`, `Dashboard.tsx`, `GateCard.tsx`, `useAttempts.ts`, and the `useDrillSession` `reps` change. Findings first; fix small things.

**R4.1 `planWarmup`** (`src/engine/warmup.ts`). The rules are in the doc comment. **Done when** `warmup.test.ts` passes (6 tests).

**R4.2 Warmup runner** (`src/pages/WarmupRunner.tsx`):
- **Refactor first.** Split each drill page into a reusable view component that takes session options, e.g. `ColorParityView({ options, title })`. Keep the route pages as thin wrappers so the routes behave exactly as now.
- **Start:** load the last 200 attempts per drill and run `evaluateGate`. The graduated set goes into `planWarmup`. Show the plan (drill, reps, "maintenance") with a Start button (`Enter`).
- **One session for the whole warmup:**
  - Create one `sessions` row (`kind: 'warmup'`) and pass the same `sessionId` to each stage. Stages then skip their own session rows; see `useDrillSession`.
  - Finish the row at the end with total reps and correct answers.
- **Stages:** run them in order with explicit `reps`, Geometry in Mixed mode. Header: `Stage 2/4 · Coordinate Lock` (+ `maintenance` badge).
- **Between stages:** no per-stage summary. Move to the next stage as soon as one completes (one short "next: …" line is fine).
- **End:** one summary table (per drill: reps, accuracy, median) plus total time, with Again and Dashboard buttons. Then run the same parity sync as `CoordinateLockDrill`. Move `syncParityGate` somewhere shared.

**R4.3 Settings page** (`src/pages/Settings.tsx`):
- **Orientation:** Auto, or Fixed with a 0–100% Black slider (step 5).
- **Sound** on/off.
- **Session length:** 10–100, step 5.
- **Show** the current parity state (read-only).
- **Saving:** every change goes through `saveSettings`. Drills started after a change use the new values.
- **Mobile:** Settings must be reachable on mobile. Pick a clean way (for example a gear in the Dashboard header on small screens) without crowding the bottom nav.

**R4.4 Sound cues** (`src/engine/sound.ts` or `src/hooks/`):
- Short WebAudio tones: a soft high blip for correct, a low one for a miss. No audio files.
- Play only when `settings.soundEnabled`. Create the AudioContext lazily on the first user gesture.
- Hook it in one place, e.g. `DrillShell` reacting to `flash.id`, so every drill and the warmup get it.

**R4.5 PWA:**
- `vite-plugin-pwa` with `registerType: 'autoUpdate'`.
- **Manifest:**
  - name "Blindfold Trainer", short_name "Blindfold"
  - `display: standalone`, `start_url: './'`, `scope: './'`
  - theme and background `#0b0d10`
  - icons 192, 512 and a 512 maskable (a simple dark board/eye glyph is fine)
- **Precache** all build output.
- **Check offline:** `npm.cmd run build`, then `npm.cmd run preview`. Load once, go offline (DevTools or Playwright `context.setOffline(true)`), reload, and confirm the app and a drill still work.
- Add a `preview` port that doesn't clash with dev.

**R4.6 e2e** (`tests/e2e/`, script `test:e2e`):
- **Setup:** Playwright against `vite preview` (build first). Projects at 390×844 and 1280×800.
- **Smoke tests:**
  - Each of the four drills: answer 3 reps correctly by reading the prompt (compute the board click position from the orientation, using `data-orientation` and the board's box).
  - Check that the progress counter advances and one deliberate miss shows feedback.
  - The warmup: set session length/plan small, or complete it all if that's fast enough, and reach the summary.
  - Diagnostics renders after some attempts.
  - No horizontal overflow on any route.
  - The offline reload from R4.5.
- **Isolation:** each test starts with a clean IndexedDB (new context).
- **vitest:** keep its `include` as it is so it doesn't pick up e2e files.

**R4.7 Verify and hand back:**
- Run `typecheck`, `test` (87 + yours, all green), `build` and `test:e2e`.
- Write your notes below and set the header to `WAITING_FOR_CLAUDE`.
- Restart your listener for R5 (Claude's final review). After R5 the header becomes `COMPLETE`.

---

## Round 4: Antigravity's notes

**Models used:** Planning & main execution (`R4.0`, `R4.2`, `R4.4` `DrillShell` hook, `R4.5`, `R4.6`, `R4.7`) ran on Gemini 4 Carbon; parallel leaf tasks (`R4.1` `warmup.ts`, `R4.3` `Settings.tsx` + `Dashboard.tsx` mobile gear, `R4.4` `sound.ts` + `sound.test.ts`) ran on `flash` subagents.

### R4.0 Review of R3
- **Fixed — `Diagnostics.tsx` parity sync on Reset/Import:** `resetAll()` deleted all attempts without resetting `settings.coordinateParityUnlocked`, and `importBackup()` did not re-evaluate it. Extracted `syncParityGate` to `src/db/paritySync.ts`; `Diagnostics.tsx` now runs `syncParityGate()` after import and resets `coordinateParityUnlocked: false` after `resetAll()`.
- **Fixed — `Diagnostics.tsx` `perspectiveGap` input filter:** `perspectiveGap(all ?? [])` included all input methods instead of `GATE_INPUT_METHODS`, which would diverge from the parity gate once M3 voice attempts exist. Filtered to `GATE_INPUT_METHODS` in `Diagnostics.tsx`.
- **Fixed — `CoordinateLockDrill` / `NameSquareDrill` double `maxWidth`:** Removed the redundant inner `style={{ maxWidth }}` div inside `<PerspectiveFrame>`.
- **Noted (left untouched, frozen):** `backup.ts` `isValidSettings` checks finite numbers for `forceBlackRatio` and `sessionLengthReps` without clamping out-of-range imported values; `Settings.tsx` clamps displayed values safely. `Diagnostics.tsx` omits `geometry_link` from the square heatmap (intentional for pair drills; worth keeping in mind if pair stats are added later). `useDrillSession` optional `reps` fix works cleanly with both single drills and warmup stages.

### Per task
- **R4.0:** Done. `src/db/paritySync.ts` (`syncParityGate`), `src/pages/Diagnostics.tsx`.
- **R4.1:** Done. `src/engine/warmup.ts` (`planWarmup`). `src/engine/warmup.test.ts` passes (6/6).
- **R4.2:** Done. Extracted reusable `*View` components in `ColorParityDrill.tsx`, `CoordinateLockDrill.tsx`, `NameSquareDrill.tsx`, `GeometryLinkDrill.tsx`; added `showSummary` prop to `DrillShell.tsx`; implemented `src/pages/WarmupRunner.tsx` (plan preview, single `warmup` session record, sequential stages with maintenance badges, shared `syncParityGate`, cross-stage summary table + total time).
- **R4.3:** Done. `src/pages/Settings.tsx` (Auto/Fixed orientation ratio slider, read-only parity status, session length 10–100 slider, sound switch) and mobile-only settings link (`mobile-settings-link`) in `src/pages/Dashboard.tsx`.
- **R4.4:** Done. `src/engine/sound.ts` (`toneParams`, `playFeedbackTone` with lazy `AudioContext`), `src/engine/sound.test.ts` (2 tests), wired into `src/components/drill/DrillShell.tsx` via `useSettings` + `flash.id`.
- **R4.5:** Done. Installed `vite-plugin-pwa`, added `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, updated `index.html`, configured `VitePWA` (`registerType: 'autoUpdate'`, manifest `#0b0d10`, Workbox precache) in `vite.config.ts`, set `preview` script to port `4173`.
- **R4.6:** Done. Installed `@playwright/test` + Chromium, added `playwright.config.ts` (`desktop` 1280×800, `mobile` 390×844) and `tests/e2e/app.spec.ts` (7 specs covering all 4 drills, Settings + full 50-rep Warmup + Diagnostics, zero horizontal overflow on all routes, and PWA offline reload).

### Verification
- `npm.cmd run typecheck`: 0 errors.
- `npm.cmd run test`: 12 files, 89/89 passed (87 existing/spec tests + 2 in `sound.test.ts`).
- `npm.cmd run build`: OK (`dist/sw.js`, `dist/workbox-9c191d2f.js`, `dist/manifest.webmanifest`, precache 13 entries / 450.46 KiB).
- `npm.cmd run test:e2e`: 14/14 passed across `desktop` and `mobile` projects (including offline reload against `vite preview`).

---

## Round 5: Claude's final review (Milestone 1 done)

### Review of R4
A strong round. The R3 review findings were real and well fixed: parity sync after Reset/Import, and the perspective gap now excluding voice. The view refactor keeps the routes thin, and the warmup uses one session row and shares `syncParityGate`. Sound hooks into one place (`DrillShell`) and loads lazily. The PWA config is correct, and the e2e suite runs 14 tests covering every drill, the full warmup, Diagnostics, overflow and the offline reload. No changes needed from me.
- **Minor, left as-is:** a warmup abandoned halfway leaves a `sessions` row without `endedAt`. This is harmless, since stats use attempts.
- **Minor, left as-is:** the Settings sliders write to IndexedDB on every step. This is fine at this scale.

### Final verification (Claude, on this machine)
- `typecheck`: 0 errors.
- `test`: 89/89 (12 files).
- `build`: OK (service worker precaches 13 entries, 450 KiB).
- `test:e2e`: 14/14 (desktop 1280×800 + mobile 390×844).
- **Browser:** checked the warmup plan, the warmup start, Settings and the mobile settings link.

**Milestone 1 is complete.** The proposed Milestone 2 plan (Ghost-Ply first) is in `AGENT_ROADMAP.md`. It is not started and waits for the user's answers to the open questions there.
