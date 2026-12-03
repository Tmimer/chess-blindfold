# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: WAITING_FOR_ANTIGRAVITY`
> **Current Round:** `2 / 5`
> **Workspace:** `c:\Apps\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test` and `npm.cmd run build` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round below.
   3. Set the header last: Antigravity → `WAITING_FOR_CLAUDE`; Claude → `WAITING_FOR_ANTIGRAVITY` (or `COMPLETE` after R5).
2. **Roles: 50/50 by round.** Claude builds R1, R3 and R5; Antigravity builds R2 and R4. Each turn opens with a short review of the other side's last round, findings first. Fix small things directly; raise big ones in your notes.
3. **Claude commits** after reviewing each round. Antigravity never commits. Claude runs a background listener on the header.
4. **The plan** is in `AGENT_ROADMAP.md`. Only the work order in this file is active.
5. **Standing rules** are in `AGENTS.md`. The spec is `SPEC.md`.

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

---

## Round 2: Antigravity's notes

*(write here)*
