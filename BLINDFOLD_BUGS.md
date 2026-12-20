# Blindfold Chess Visualization PWA — Adversarial QA Bug Report

**Initial QA Build:** `4648f98`  
**Re-Verification Build:** HEAD (`5a4a3d5`, merging `d059a71` white-box audit + R34–R40)  
**Environments Tested (Live Browser Agent + Console & Network Monitoring):**
- **Desktop (`1440×900`):** Vite dev server (`http://localhost:5179/`) and production PWA preview (`http://localhost:4179/`).
- **Mobile (`390×844`):** Vite dev server (`http://localhost:5179/`).
- **Offline PWA Verification (`5a4a3d5`):** Fresh production build (`npm run build` → `vite preview` on `http://localhost:4179/`, Workbox `sw.js`, 70 precached entries) tested with the preview server completely shut down after registration.
- **Automated Audit Suites (`5a4a3d5`):** `tests/e2e/audit.spec.ts` (**14/14 passed** in Chromium) and audit Vitest suites (**119/119 passed**).
- **Re-Verification Console / Network Health:** `0` console errors and `0` HTTP 4xx/5xx failures across all Desktop (`1440×900`), Mobile (`390×844`), and true-offline PWA flows. *(On initial load of `4179` before SW refresh, an older cached bundle triggered `ChunkErrorBoundary` cleanly and recovered on `Reload` to `index-BZtWWq2_.js` with `0` errors afterward.)*

### Re-Verification Status Summary
- **P0:** **4 / 4 `[VERIFIED]`** (0 reopened)
- **P1:** **10 / 10 `[VERIFIED]`** (`P1-8` fixed in `a693d76`, 2026-12-20)
- **P2:** **4 / 4 `[VERIFIED]`** (`P2-1` fixed in `9fc7d34`, `P2-4` in the commit after it, 2026-12-20)

---

## P0 — Broken / Wrong Chess Geometry / Blindfold Integrity / Data Loss

### P0-1. `[VERIFIED]` Hidden pieces leak as visible SVG piece sprites (`piece.ghost`) on drag across all blindfold visibility stages
- **Area:** Pillar 3 (`/#/play`: `Blank Disks`, `Pawn Skeleton`, `Empty Board`) & Pillar 4 (`/#/replay` Candidate Move: `Empty Board`)
- **Fix (`5a4a3d5`):** `src/index.css:126–130` hides `.bt-vis-empty/pawns/disks piece.ghost` (`display: none !important`), and `src/components/ChessBoard.tsx:61` sets `draggable.showGhost: !faded`.
- **Re-Verification (Live Desktop `1440×900` + `audit.spec.ts:98`):**
  - Held mid-drag across `Blank Disks` (`g1 → f3`), `Pawn Skeleton` (`b1 → c3`), `Empty Board` (`e2 → e4`), and `/#/replay` Candidate Move (`d1 → d3`).
  - **Result:** `piece.ghost` count = **`0`**, `anyGhostVisible = false`, `square.move-dest` count = **`0`** across all 4 modes. Zero console errors.

---

### P0-2. `[VERIFIED]` Replay Candidate Move (`visibility="empty"`) leaks legal move destination dots (`square.move-dest`)
- **Area:** Pillar 4 (`/#/replay` → Candidate Move prompt)
- **Fix (`5a4a3d5`):** `src/components/ChessBoard.tsx:67` enforces `showDests: !faded && (p.showDests ?? true)` so no faded/empty board ever shows destination dots.
- **Re-Verification (Live Desktop `1440×900`):**
  - On `/#/replay` (`Paul Morphy – Duke Karl / Count Isouard`, Follow White → skip Move 5 Audit → Candidate Move on `[data-testid="candidate-board"]`):
  - Clicking `f1`: `square.move-dest` count = **`0`**.
  - Dragging `d1` mid-board: `square.move-dest` count = **`0`**, `piece.ghost` count = **`0`**. Zero console errors.

---

### P0-3. `[VERIFIED]` Underpromotion is impossible via board click/drag, breaking 5 bundled Ghost-Ply puzzles
- **Area:** Pillar 2 (`/#/ghost`), Pillar 3 (`/#/play`), Pillar 4 (`/#/replay` Candidate Move)
- **Fix (`5a4a3d5`):** Added `src/components/PromotionPicker.tsx` (`q`/`r`/`b`/`n` + `Cancel`, `48×48 px` buttons, keyboard hotkeys), `isPromotionMove()` in `src/engine/chess.ts:156`, and `pendingPromotion` / `choose_promotion` handling across `GhostPly.tsx`, `BlindGame.tsx`, and `Replay.tsx`.
- **Re-Verification (Live Desktop `1440×900` + `audit.spec.ts:126, 150`):**
  - **Live Browser Agent (`C73cj` position on `/#/replay` Candidate Move):** Pasted legal FEN/PGN reaching `C73cj`'s promotion turn (`8/P1k2pp1/1nN5/1P6/2r1n1Pp/1K5P/4R3/8 w`). Clicking `a7` → `a8` opened `[data-testid="promotion-picker"]` (`promote-q/r/b/n` all `48×48 px`, `promote-cancel` `64.9×48 px`). Clicking `Cancel` dismissed the picker cleanly without submitting; re-tapping `a7` → `a8` and clicking `[data-testid="promote-n"]` submitted **`a8=N+`** (`You: a8=N+`).
  - **Playwright Chromium (`tests/e2e/audit.spec.ts`):** Both `Ghost-Ply: a knight promotion can be solved by tapping` (`C73cj` pattern on `/#/ghost`, `ghost-feedback-move` → `✓`) and `a pawn tapped to the last rank asks for the piece: underpromotion by board` (`/#/play` `1. a8=R+`) passed. Zero console errors.

---

### P0-4. `[VERIFIED]` Reconstruction & Replay Audit grading reports `100% accuracy` despite extra phantom pieces
- **Area:** Pillar 3 (`/#/lab/reconstruct`, `/#/play` checkpoints) & Pillar 4 (`/#/replay` quadrant audits)
- **Fix (`5a4a3d5`):** `src/engine/reconstruct.ts:82` includes phantoms in the denominator (`const total = Object.keys(actual).length + phantom.length`), and `src/drills/replay.ts:106` (`isPerfectAudit`) requires `!a.skipped && a.accuracy === 1 && a.phantom === 0`.
- **Re-Verification (Live Desktop `1440×900` + `auditRules.test.ts:140–181`):**
  - On `/#/lab/reconstruct` (Move 12, 22 actual pieces), placed all 22 exact pieces **plus** 3 extra white pawns on `a4`, `b4`, and `c4` (25 placed) and submitted.
  - **Observed live:** `[data-testid="reconstruct-summary"]` displayed **`88% accuracy`** (`22 / 25`, strictly `< 100%`) with `22 correct · 0 displaced · 0 wrong · 0 missing · 3 extra`. Zero console errors.

---

## P1 — Logic / Voice / Fading / Contrast Bugs

### P1-1. `[VERIFIED]` Chessground rank coordinate labels (`coords.ranks`) have inverted low-contrast colors in both White and Black orientations
- **Area:** Pillar 0 / Pillar 1 (`/#/drill/ray` reveal board and any `<ChessBoard coordinates />`)
- **Fix (`5a4a3d5`):** `src/index.css:110–123` inverted `:nth-child(odd)` / `:nth-child(even)` rules for `.ranks` to match their left-edge (`a`-file / `h`-file) placement.
- **Re-Verification (Live Desktop `1440×900` + `audit.spec.ts:169`):**
  - Visually verified on `/#/drill/ray` reveal board in both White (`8, 6, 4, 2` dark `#0f172a` on light; `7, 5, 3, 1` light `#f8fafc` on dark) and Black (`1, 3, 5, 7` dark on light; `2, 4, 6, 8` light on dark) orientations, and verified exact computed RGB values in `audit.spec.ts:169`.

---

### P1-2. `[VERIFIED]` `useVoice` loops infinitely every `120 ms` on `network` / `audio-capture` errors in hands-free mode, showing contradictory `"Listening…"` + red error
- **Area:** Pillar 4 (`/#/commute`, `/#/play?voice=1`, hands-free drills, `/#/settings`)
- **Fix (`5a4a3d5`):** Added `src/engine/voicePolicy.ts` (marking `audio-capture` and `model-missing` fatal, exponential backoff `1 s–15 s` on `network`), updated `src/hooks/useVoice.ts`, and gated `VoiceBar.tsx:34` (`const listening = micOpen && !isVoiceDown(error)`).
- **Re-Verification (Live Desktop `1440×900` + `audit.spec.ts:267`):**
  - On `/#/commute` Paused screen with `[data-testid="voice-error"]` visible (`"No internet: this browser recognises speech online. Offline voice (Settings) works without it."`), `[data-testid="voice-mic-btn"]` showed `aria-pressed="false"` and `"Voice (M)"` (no contradictory `"Listening…"`).
  - `audit.spec.ts:267` verified backoff (`2–4` opens in 5 s instead of `~40`) and automatic recovery.

---

### P1-3. `[VERIFIED]` `parseMoveInput` rejects valid lowercase promotion notation with `=` (`e8=q`, `e8=n`)
- **Area:** Pillar 2 (`/#/ghost`), Pillar 3 (`/#/play`), Pillar 4 (`/#/replay` Candidate Move)
- **Fix (`5a4a3d5`):** `src/engine/chess.ts:71–133` rewritten to match directly against legal verbose moves, accepting `[=/(]?([a-z])\)?` case-insensitively and strictly rejecting ambiguous/invalid promotions.
- **Re-Verification (`auditRules.test.ts:102–138`):** All 25 tests pass including `e8=q`, `e8=n`, `exd8=q`, `E8=Q`, `e8(Q)`, `e8/r`, and `Bxc4` vs `bxc4`.

---

### P1-4. `[VERIFIED]` Audio Replay Pause and Exit do not cancel active `speechSynthesis` utterances
- **Area:** Pillar 4 (`/#/replay`)
- **Fix (`5a4a3d5`):** `Replay.tsx:498–501` (`togglePause` calls `cancelAllSpeech()`), `Layout.tsx:45` (`useEffect(() => cancelAllSpeech, [pathname])`), `CandidatePrompt` uses `speakThen` with cleanup, and `CoordinateLockDrill.tsx` cancels on unmount.
- **Re-Verification (Live Desktop `1440×900` + `audit.spec.ts:215, 237`):**
  - Live Replay Pause held move playback (`e4`) cleanly with `0` console errors; `audit.spec.ts:215` & `237` verified speech cancels immediately on Pause and route navigation, and Resume repeats the interrupted move before advancing.

---

### P1-5. `[VERIFIED]` Uncancelled `speakThen` handles in `ListenStretch`, `VoiceCheckpoint`, `BlindGame`, and `GhostPly` can fire callbacks after cancel/unmount
- **Area:** Pillar 4 (`/#/commute` ListenStretch, `/#/play?voice=1` VoiceCheckpoint & BlindGame, `/#/ghost`)
- **Fix (`5a4a3d5`):** `src/engine/speech.ts:108–193` tracks a single `active` line retired by `cancelAllSpeech()`, `cancel()`, or any new `speakThen()`, ensuring a cut-off utterance's `onerror` never invokes `onEnd()`. `VoiceCheckpoint`, `BlindGame`, `GhostPly`, `Commute`, and `Layout` call `cancelAllSpeech` on unmount/pause/stop.
- **Re-Verification (Live Desktop `1440×900` + `audit.spec.ts:191` + `speakThen.test.ts`):**
  - Live Commute Pause during `Listen: a classic opening` stayed cleanly on `[data-testid="commute-paused"]` for 2.5 s+ with no premature stage finish; `audit.spec.ts:191` (4 s wait with simulated `onerror` on cancel) and all 16 `speakThen.test.ts` tests passed.

---

### P1-6. `[VERIFIED]` Blindfold Game `Empty Board` still renders `square.last-move` (and `check`) highlights
- **Area:** Pillar 3 (`/#/play` with `Empty Board`)
- **Fix (`5a4a3d5`):** `src/components/ChessBoard.tsx:57` suppresses `lastMove` whenever `visibility === 'empty'` (and `ChessBoard` never passes Chessground's `check` flag).
- **Re-Verification (Live Desktop `1440×900`, Mobile `390×844`, & Offline Preview):**
  - After playing `1. e3 e5` (Desktop) and `1. e4 e5` (Mobile & Offline Preview) on `Empty Board`, `[data-testid="play-board"] square.last-move` count was **`0`** in every environment.

---

### P1-7. `[VERIFIED]` Voice-only pages give no warning in unsupported browsers, and `VoiceBar` keeps the mic button clickable while offline
- **Area:** Pillar 4 (`/#/commute`, `/#/play?voice=1`, `VoiceBar`)
- **Fix (`5a4a3d5`):** `Commute.tsx` and `BlindGame.tsx` show `[data-testid="voice-needs-download"]` (when offline voice is available to download) or `[data-testid="voice-unsupported"]` (when Web Audio + SpeechRecognition are both unavailable) before start; `VoiceBar.tsx:80` disables `voice-mic-btn` when `!reachable && !listening` (offline with browser engine, while allowing offline Vosk engine).
- **Re-Verification (`audit.spec.ts:300, 322`):** Both Playwright tests passed in Chromium (`voice-offline` + disabled mic on browser engine offline; working mic on offline engine; `voice-needs-download` and `voice-unsupported` notices on `/#/commute` and `/#/play?voice=1`).

---

### P1-8. `[VERIFIED]` `NameSquareDrill` and `RelativeSquareDrill` wipe and drop a 2-key answer entered during the pre-paint `rAF` window
- **Area:** Pillar 0 (`/#/drill/name`) & Pillar 1 (`/#/drill/relative`); the same code was in Pillar 1 Ray-Casting (`/#/drill/ray`, square answers)
- **Reopened on `5a4a3d5`:** the pages reset the entry *before* calling `session.answer()`, which returns early until the first `requestAnimationFrame` after the prompt commits.
- **Fix (`a693d76`):** `session.answer()` now returns whether it took the answer (`src/hooks/useDrillSession.ts`). New `enterSquareKey()` (`src/drills/squareEntry.ts`) clears the entry only on an accepted answer; a refused one leaves the file selected, so one more rank key finishes it. Name, Relative and Ray-Casting use it, and their per-prompt reset is now a layout effect, so it can't wipe a key typed between commit and paint. Input stays locked until the prompt paints: an answer can never be to a prompt that wasn't on screen (with a 0 ms pause after a correct answer, the lock is what stops a rolled-over key answering the next prompt).
- **Verification:** `tests/e2e/reopened.spec.ts` › `P1-8: … keeps a square typed before the prompt paints` (holds `rAF` after rep 1, types file + rank, expects `e_` and no answer, releases, one rank key answers: desktop + mobile, Name + Relative). It failed before the fix (`Expected "g_"`, `Received "__"`). Unit: `squareEntry.test.ts` › `enterSquareKey (P1-8)` (3 tests).

---

### P1-9. `[VERIFIED]` Pasting multiple PGNs on `/#/replay` creates duplicate `"Pasted games"` sections
- **Area:** Pillar 4 (`/#/replay`)
- **Fix (`5a4a3d5`):** `src/drills/replay.ts:111–116` (`pastedName`) names pasted entries from the first game's `White – Black` headers (with `(+N more)` for multi-game pastes), used by `Replay.tsx:171–179`.
- **Re-Verification (Live Desktop `1440×900`):**
  - Pasted two distinct PGNs (`C73cj` vs `Underpromo`, and `Alpha` vs `Beta`).
  - **Observed live:** Library rendered distinct `<h2>` headings **`C73cj – Underpromo`** and **`Alpha – Beta`** instead of duplicate `"Pasted games"`.

---

### P1-10. `[VERIFIED]` Voice tokeniser `"b"` / `"B"` disambiguation and TTS `"a"`-file pronunciation
- **Area:** Pillar 4 (`src/engine/voice.ts`, `src/engine/speech.ts`)
- **Fix (`5a4a3d5`):**
  - **TTS `"a"`-file pronunciation:** `src/engine/speech.ts:76–78` (`speakable()`) respells `a`-file tokens (`Rook a d1` → `Rook A-d1`, `a2` → `A-2`, `a takes b4` → `A-takes b4`) without altering English articles (`"a white knight"`).
  - **Voice `"b"` vs `"bishop"`:** `src/engine/voice.ts:112` emits `'b*'` for `"b takes ..."` so `"b takes c4"` unambiguously selects `bxc4` and `"bishop c4"` selects `Bc4`, while `"Bc4"` intentionally reports `'ambiguous'` when both `Bc4` and `bxc4` are legal because ASR sentence-cases spoken `"b c4"`.
- **Re-Verification (`auditVoice.test.ts:40–59, 179–196`):** All 55 tests passed.

---

## P2 — Mobile (`390×844`) & UX Friction

### P2-1. `[VERIFIED]` Multiple interactive buttons violate the `48×48 px` minimum tap target size on Mobile (`390×844`) *(Partially Fixed)*
- **Area:** Mobile (`390×844`) across Pillars 0–4, Diagnostics, and Settings
- **Verified Fixed (`boundingBox()` at `390×844` on `5a4a3d5`):**
  - **`VoiceBar` mic button (`voice-mic-btn`):** **`93.6 × 48 px`** (fixed from `89.6 × 26 px`; `min-h-12 min-w-12` added in `VoiceBar.tsx:84`).
  - **`/#/play` Resign button (`play-resign`):** **`60.1 × 48 px`** (fixed from `60.1 × 28 px`; `min-h-12` added in `BlindGame.tsx`).
  - **`/#/stats` Diagnostics controls:** Heights fixed to **`48 px`** (`Coordinate Lock` `108.7×48`, `Accuracy` `68.8×48`, `White` `52.4×48`, `Black` `48.6×48`, `Copy PGN` `78.5×48`, `Copy calibration summary` / `Export JSON` / `Import JSON` / `Reset data` all `48 px` tall).
- **Still Open at `390×844` (Reopened):**
  - **`/#/drill/name` file & rank keypads (`name-file-a..h`, `name-rank-1..8`):** **`39.4 × 48 px`** (width `< 48 px`).
  - **`/#/drill/relative` file & rank keypads (`relative-file-a..h`, `relative-rank-1..8`):** **`41.25 × 48 px`** (width `< 48 px`).
  - **`/#/drill/ray` `square_or_none` keypad (`ray-file-a..h`, `ray-rank-1..8`):** same 8-column row (`< 48 px` wide).
  - **`/#/stats` `All` heatmap filter button:** **`34.3 × 48 px`** (width `< 48 px`).

- **Fix (`9fc7d34`, 2026-12-20):** a shared `SquareKeypad` (`src/components/drill/SquareKeypad.tsx`) for Name, Relative and Ray-Casting: two rows of eight, edge to edge on phones, so each key is 48.75 × 48 px at 390 px and the board keeps its size. (A 4-column layout was tried first, but it pushed the last row under the bottom nav.) The Diagnostics filter buttons are now at least 48 px wide. The sweep also found and fixed three targets the report didn't list: the Diagonal & Knight mode buttons (24 px tall), the Settings sliders (8 px) and the Board Lab buttons (28 px).
- **Verification:** `tests/e2e/reopened.spec.ts` › `P2-1 at 390×844` measures every reported key and filter, and sweeps every route (plus a started game, Ghost-Ply, Replay and Commute) for any button, link or input under 48 × 48. Result: none. Note: at 375 px wide the keys are 46.9 px.

---

### P2-2. `[VERIFIED]` Horizontal layout shift (`7.5 px`) on `/#/ghost` between `check` and `move` phases on Desktop
- **Area:** Pillar 2 (`/#/ghost`, Desktop `1440×900`)
- **Re-Verification (Live Desktop `1440×900`):**
  - `check` phase `ghost-board` `boundingBox`: `{ x: 422.125, y: 164, width: 487.75, height: 487.75 }`.
  - `move` phase `ghost-board` `boundingBox`: `{ x: 422.125, y: 164, width: 487.75, height: 487.75 }`.
  - **Observed shift:** **`0 px`** (`dx = 0`, `dy = 0`). *(Note: `<main>` does not set `scrollbar-gutter: stable`, so a scrollbar-toggle shift could still occur on viewport heights right at the scroll threshold, though it did not reproduce on `1440×900`.)*

---

### P2-3. `[VERIFIED]` `Settings` is omitted from the horizontally scrolling `mobile-nav` bar
- **Area:** Mobile Navigation (`390×844`, `src/components/Layout.tsx:80`)
- **Fix (`5a4a3d5`):** Appended `{ to: '/settings', short: 'Settings', icon: SettingsIcon }` to `[data-testid="mobile-nav"]`.
- **Re-Verification (Live Mobile `390×844`):**
  - `[data-testid="mobile-nav"]` now renders **14 links** (`52 × 56 px` each) including **`Settings`** (`#/settings`). Scrolling and tapping `Settings` navigated cleanly to `/#/settings` (`0` console errors).

---

### P2-4. `[VERIFIED]` Copy, pluralization, text-selection, and render-efficiency polish issues *(Partially Fixed)*
- **Verified Fixed (`5a4a3d5`):**
  - **Dashboard `commute-cta` copy:** Now reads `"Hands-free and eyes-free: four voice drills, no-board Ghost-Ply, and a classic opening."` (verified live on Desktop & Mobile).
  - **Blindfold Game resume banner pluralization:** Now reads **`"1 move"`** (singular, verified live on Desktop: `"white vs 1320 Elo · Empty Board · 1 move"`).
- **Still Open (Minor Polish — Reopened):**
  - Rapid clicking `SquareGrid` on `/#/drill/coordinates` still lacks `select-none` on the drill wrapper.
  - `/#/play?voice=1` still renders the visual board and text move input alongside `VoiceBar`.
  - `src/components/ChessBoard.tsx:83–101` still destroys/recreates Chessground when `interactive` toggles and calls `apiRef.current?.set(toConfig(props))` without a dependency array (no visual piece flash observed).

- **Fix (2026-12-20, the commit after `9fc7d34`):**
  - `DrillShell`'s drill area is `select-none`, so rapid taps in any drill select no text.
  - A voice-only game (`/#/play?voice=1`) draws no board (it can still be revealed after the game) and folds the text box under "Type a move instead".
  - `ChessBoard` creates one Chessground per board and switches `viewOnly` with `set()` instead of rebuilding the board. It calls `set()` only when the config changes (`boardConfigKey`, `src/components/boardConfig.ts`), plus once after each user move so a refused move snaps back.
- **Verification:** `tests/e2e/reopened.spec.ts` › `P2-4: …` (3 tests; the board test failed on the old `ChessBoard`), `src/components/boardConfig.test.ts` (4 tests).

---

## Verified Passing Matrix (`5a4a3d5` Re-Verification + Offline PWA)

| Checklist Area | Live Browser Agent & Automated Verification Results (`5a4a3d5`) |
| --- | --- |
| **Pillar 0 — Automaticity** | `SquareGrid` orientation & dark-square parity (`a1`/`h8`) intact; `0` console errors; Mobile `390×844` zero horizontal overflow across all 14 nav routes including new `Today` card (`today-card` `right = 359 <= 390`). |
| **Pillar 1 — Ray-Casting & Geometry** | Rank coordinate contrast fixed in both White & Black orientations (`P1-1 [VERIFIED]`); `auditGeometry.test.ts` (13/13 tests, including brute-force pin validation across all 64 squares) passed. |
| **Pillar 2 — Ghost-Ply Calculation** | `PromotionPicker` (`P0-3 [VERIFIED]`) solves Knight underpromotion via board click/drag (`a8=N+`); `e8=q`/`e8=n` typed promotions pass (`P1-3 [VERIFIED]`); `0 px` board shift on Desktop `1440×900` (`P2-2 [VERIFIED]`); `auditRules.test.ts` (25/25) passed. |
| **Pillar 3 — Fading & Reconstruction** | Zero `piece.ghost` drag leaks on `Blank Disks`, `Pawn Skeleton`, `Empty Board` (`P0-1 [VERIFIED]`); zero `square.last-move` squares on `Empty Board` (`P1-6 [VERIFIED]`); phantom pieces drop reconstruction accuracy to `88%` (`22/25`, strictly `< 100%`, `P0-4 [VERIFIED]`). |
| **Pillar 4 — Audio & Voice** | Replay Candidate Move shows `0` destination dots & `0` drag ghosts (`P0-2 [VERIFIED]`); `VoiceBar` drops contradictory `"Listening…"` on network error (`P1-2 [VERIFIED]`); Replay Pause, Commute Pause, route-change speech cancellation, unsupported/offline voice handling, distinct pasted PGN headings, and `a`-file TTS respelling all verified (`P1-4`, `P1-5`, `P1-7`, `P1-9`, `P1-10 [VERIFIED]`). |
| **PWA & Offline Persistence (`5a4a3d5`)** | Fresh production `vite preview` build (`http://localhost:4179/`, `dist/sw.js` precaching 70 entries) persisted streak (`1 day`, `Trained today ✓`), Today card, and Diagnostics (`8 attempts`). With `vite preview` **completely shut down**, full page reload booted cleanly from SW cache with **`0` console errors** and **`0` failed network requests**, persisted a new offline drill rep (`8 → 9 attempts`), loaded `ghost.json` and `classics.pgn` offline, and ran Stockfish WASM (`1. e4 e5`, `square.last-move = 0`) completely offline. |
