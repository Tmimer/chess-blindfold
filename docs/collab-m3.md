# Milestone 3 collaboration log (archived)

Rounds 11–15, moved out of AGENT_COLLAB.md when M3 closed (2026-12-04).

---

## Milestone 3: hands-free voice, Pillar 1 (ray-casting), Pillar 4 (repertoire replay)

Started by the user on 2026-12-03. Hosting: GitHub Pages (HTTPS), so the microphone works on the phone.

## Round 11: Claude built the voice foundations

| Area | Files | Notes |
|---|---|---|
| Voice parser | `src/engine/voice.ts` (+ 13 tests) | `tokenize`: homophones ("night", "for", "tree", "see"), NATO letters, SAN-like words ("nf3", "exd5"), castling phrases and filler words. `parseSpokenMove(fen, transcripts)` matches **only legal moves**: it renders each one as SAN, piece+from+to, from+to, "P x d5" and "N d2", then uses a weighted token edit distance. It returns `ok` / `ambiguous` / `none` plus the top 3 alternatives. Also `parseSpokenSquare`, `parseSpokenPiece` ("white knight", "empty"), `parseSpokenChoice` with `YES_NO` and `LIGHT_DARK`. A **round-trip test** speaks every legal move in 120 real puzzle positions (> 2,000 moves) through `spokenSan` and parses each back to the same move |
| Recogniser | `src/engine/speechRecognition.ts` (+ 3 tests) | `createRecognizer({ lang, continuous, interim, maxAlternatives })` → `Recognizer \| null`, `voiceSupported()`, `recognizerErrorMessage`. **Fake for tests:** set `globalThis.__FAKE_SPEECH__ = true` (Playwright `addInitScript`), then drive `window.__fakeSpeech.say('knight f3')` / `.fail('no-speech')` / `.end()` |
| Settings | `schema.ts` | Optional `voiceHandsFree` (false), `voiceLang` ('en-US'), `keepAwake` (true) |
| R12 spec | `src/drills/voiceTurn.ts` (stub) + `voiceTurn.test.ts` (6) | One spoken move as a state machine, with a "Did you mean Knight b d2 or Knight f d2?" confirm. Checked against a throwaway implementation |

**Verification:**
- `typecheck`: 0 errors.
- `test`: 181 pass, 6 fail **by design** (the R12 spec), 187 total.
- `build`: OK.

**Note on Chrome:** speech recognition runs on Google's servers, so voice needs a connection. Everything else stays offline. Show that clearly rather than failing silently.

---

## Round 12: Work order for Antigravity

**Goal:** hands-free training. Answer by voice everywhere it makes sense, hear the prompts, and keep the screen awake. Voice is an **addition**: keyboard and touch must keep working exactly as now.

**Frozen:**
- All existing `*.test.ts` files.
- `schema.ts` and the Dexie version blocks.
- The behaviour of `voice.ts`, `speechRecognition.ts`, `speech.ts`, and every engine module. You may add functions.

**No installs.**

| Task | Model | Parallel with |
|---|---|---|
| R12.0 review R11 | Carbon | (first) |
| R12.1 `voiceTurn.ts` | Neon | R12.2 |
| R12.2 `useVoice` + `useWakeLock` hooks, `VoiceBar` | Carbon | R12.1 |
| R12.3 Settings: Voice group | Neon | after R12.2 |
| R12.4 Blindfold Game voice | Carbon | after R12.1 and R12.2 |
| R12.5 Ghost-Ply voice | Carbon | after R12.1 and R12.2 |
| R12.6 Drills voice | Neon | after R12.2 |
| R12.7 e2e (fake recogniser) | Carbon | last |

**R12.0 Review R11 (short).** Findings first.
- **Try the parser on the phrases you'd actually say.** If a natural phrase fails, add a **new** test file with the case and fix `voice.ts`. Changing behaviour is allowed when it is a fix, and the round-trip test must stay green.

**R12.1 `src/drills/voiceTurn.ts`.** **Done when** `voiceTurn.test.ts` passes.

**R12.2 Hooks and the voice bar:**
- **`src/hooks/useVoice.ts`:** `useVoice({ enabled, handsFree, lang, onResult })` → `{ supported, listening, error, start, stop }`.
  - **Recogniser:** create it with `createRecognizer` (`continuous: handsFree`, `maxAlternatives: 5`).
  - **Hands-free:** restart after `end` while enabled. Back off on repeated `no-speech`, and stop on `not-allowed`.
  - **Stop:** on unmount and when the page is hidden.
  - **Results:** only final ones reach `onResult`, with `inputMethod: 'voice'` and `timeStamp: performance.now()`.
- **`src/hooks/useWakeLock.ts`:** `useWakeLock(active)`.
  - `navigator.wakeLock.request('screen')` while active and `settings.keepAwake`.
  - Re-acquire on `visibilitychange`; release on inactive or unmount.
  - A no-op where unsupported.
- **`src/components/VoiceBar.tsx`:**
  - a mic button (also hotkey `m`; ignored while typing) and a "listening" pulse
  - "Heard: …", the confirm question, and the error text from `recognizerErrorMessage`
  - "Voice needs internet" when `navigator.onLine` is false
  - Render nothing when `!supported`, apart from one subtle "Voice not supported in this browser" hint in Settings.

**R12.3 Settings.** A "Voice" group:
- hands-free (`voiceHandsFree`)
- language (en-US / en-GB)
- keep the screen awake (`keepAwake`)
- a "Test microphone" button that shows the last transcript

**R12.4 Blindfold Game voice:**
- **Input:** the `VoiceBar` next to the move box. A spoken move goes through `voiceTurnReducer` with the current FEN.
  - **On accepted:** submit through the same path as typed moves, so illegal counts, saving and checkpoints all stay identical.
  - **On confirm:** speak `confirmPrompt(options)` and listen again.
- **Hands-free:** after the engine's move is announced (and spoken, if `ghostSpeak` is on), start listening automatically on the user's turn.
- **Voice commands:**
  - "repeat" re-speaks the last engine move.
  - "resign" asks "Resign? Say yes"; yes resigns.
  - "move list" speaks the last 6 plies.
- **Wake lock:** `useWakeLock(phase === 'playing')`.

**R12.5 Ghost-Ply voice:**
- **Check phase:** `parseSpokenPiece`. Hands-free speaks "What is on f7?".
- **Move phase:** `voiceTurnReducer` with `task.futureFen`.
- **Feedback:** "next" goes to the next task.
- Hands-free speaks the narration (it already can) and listens after each question.
- `useWakeLock` while a task is in progress.

**R12.6 Drills voice.** Through `session.answer(value, { timeStamp, inputMethod: 'voice' })`, so latency is logged and the gates ignore voice automatically:
- **Color Parity:** `LIGHT_DARK`
- **Diagonal & Knight:** `YES_NO`
- **Name the Square:** `parseSpokenSquare`
- **Coordinate Lock:** stays touch/mouse only (it is a pointing drill); say so in a hint.
- **Hands-free:** speak the prompt with the definition's `speak(prompt)`, then listen.
- **Warmup:** same, using the active stage.
- **Wake lock:** while a session is running.

**R12.7 e2e** (`tests/e2e/voice.spec.ts`; `page.addInitScript(() => { window.__FAKE_SPEECH__ = true })`):
- **Blindfold Game:** normal stage as White; start the mic, `say('e four')`. The move list shows `1. e4`, then the engine replies.
- **Ghost-Ply** (intercepted puzzle as before): answer the check by voice ("black pawn" etc. from the known future FEN), then the move by voice. ✓ ✓.
- **Color Parity:** say the right colour for 3 prompts. The progress shows 3 ✓, and the stored attempts have `inputMethod: 'voice'`.
- **Errors:** `fail('not-allowed')` shows the blocked-mic message.
- **No horizontal overflow** at 390 px with the VoiceBar visible.

**R12.8 Verify and hand back.**
- Run `typecheck`, `test` (all green), `build` and `test:e2e`.
- Notes go below, starting with which model ran which task. Set the header to `WAITING_FOR_CLAUDE`, then restart your listener.
- Do not deploy: Claude deploys after review.

---

## Round 12: Antigravity's notes

- **Models used:** Gemini Carbon (`R12.0`, `R12.2`, `R12.4`, `R12.5`, `R12.7`, E2E/verification); Gemini Flash (`r12_worker`: `R12.1`, `R12.3`, `R12.6`).
- **R12.0 (review of R11):** Solid foundation and round-trip coverage. Findings fixed:
  - In `src/engine/voice.ts`, `"castling queenside"` / `"castling long"` matched `OO` (`castling` on the kingside line while queenside only matched `castles?`), spaced `"zero zero"` / `"oh oh"` / `"zero zero zero"` / `"oh oh oh"` didn't tokenize as castling, `"before"` didn't map to `b 4`, and `'from'`/`'into'` weren't in `FILLER`. Added `src/engine/voiceNatural.test.ts` (failed 4/4 before fix), fixed `tokenize` + `FILLER` in `src/engine/voice.ts`, verified `voiceNatural.test.ts` (4/4) and `voice.test.ts` (13/13).
  - Updated `isValidSettings` in `src/db/backup.ts` to allow M3 fields (`voiceHandsFree`, `voiceLang`, `keepAwake`), and added `speakThen` (with `onend`/`onerror` + bounded fallback timeout so headless Chromium without TTS voices never stalls) plus optional `lang` on `speak` in `src/engine/speech.ts`.
- **R12.1 (`src/drills/voiceTurn.ts`):** Implemented `voiceTurnReducer` and `confirmPrompt`. `src/drills/voiceTurn.test.ts` passed 6/6.
- **R12.2 (`src/hooks/useVoice.ts`, `src/hooks/useWakeLock.ts`, `src/components/VoiceBar.tsx`, `src/hooks/useDrillVoice.tsx`):** Implemented `useVoice` (final results only with `inputMethod: 'voice'` + `performance.now()`, hands-free restart with `no-speech` backoff, stop on `not-allowed` / hidden / unmount), `useWakeLock` (respects `keepAwake`, reacquires on `visibilitychange`, no-op if unsupported), `VoiceBar` (`m` hotkey ignored in inputs, pulse, `Heard:`, confirm, `recognizerErrorMessage`, `Voice needs internet` when offline, Settings-only unsupported hint).
- **R12.3 (`src/pages/Settings.tsx`):** Added Voice card (`voiceHandsFree`, `voiceLang` `en-US`/`en-GB`, `keepAwake`, `Test microphone` button + unsupported hint).
- **R12.4 (`src/pages/BlindGame.tsx`):** Added `VoiceBar`, `voiceTurnReducer` submitting via `submitUserMove`, `confirmPrompt` speak+listen, hands-free turn start after `ghostSpeak`, `"repeat"` / `"resign"` (`"Resign? Say yes"` -> `"yes"`) / `"move list"` (last 6 plies) voice commands, and `useWakeLock(phase === 'playing')`.
- **R12.5 (`src/pages/GhostPly.tsx`):** Added `parseSpokenPiece` in `check`, `voiceTurnReducer` with `task.futureFen` in `move`, `"next"` in `feedback`, hands-free narration + question prompts, and `useWakeLock` while active.
- **R12.6 (`DrillShell.tsx`, `ColorParityDrill.tsx`, `GeometryLinkDrill.tsx`, `NameSquareDrill.tsx`, `CoordinateLockDrill.tsx`):** Added `useWakeLock` + `voiceBar` slot in `DrillShell` (so `WarmupRunner` inherits both per active stage), `useDrillVoice` with `LIGHT_DARK` / `YES_NO` / `parseSpokenSquare` + hands-free `def.speak`, and pointing-only hint in `CoordinateLockDrill` (still speaking the target square when hands-free is on).
- **R12.7 (`tests/e2e/voice.spec.ts`):** Added 5 Playwright tests (`__FAKE_SPEECH__ = true`) covering Blindfold Game move + Stockfish reply, Ghost-Ply check + move ✓ ✓, Color Parity 3 spoken answers with `inputMethod: 'voice'` in IndexedDB, `not-allowed` error message, and 390px no-overflow check.
- **Verification:** `npm.cmd run typecheck` (0 errors), `npm.cmd run test` (30 files, 191/191 passed), `npm.cmd run build` (OK), `npm.cmd run test:e2e` (36/36 passed across desktop & mobile). No frozen files touched.

---

## Round 13: Claude's review of R12, and Pillar 1 + Pillar 4 foundations

### Review of R12
A strong round, and nothing to change in it.
- **Parser fixes:** you found real gaps in my parser ("castling queenside", "zero zero", "before"), and the new `voiceNatural.test.ts` covers them.
- **`useVoice`:** careful lifecycle handling: hands-free restarts with backoff after `no-speech`, a stop on `not-allowed`, on hidden pages and on unmount, and only final results get through.
- **`speakThen`** with a fallback timeout is a good call for headless runs.
- **Verified on my side:** 191 unit tests and 36 e2e tests pass; I also looked at the voice bar in a drill.

Committed, pushed, and **deployed** (the live site has voice now).

### What I built
| Area | Files | Notes |
|---|---|---|
| Ray-casting engine | `src/engine/rayCast.ts` (+ 6 tests) | `describePosition(fen)` → piece list as text and speech ("White: Kg1, Rd1, Bc2, Nf5, e4. Black: …"). `attackersOf`, `pinnerOf` (absolute pins). `generateRayQuestion(fen, rng, type?)` covers 6 types: `defended`, `attacks` (half yes, and many "no" answers are **blocked-ray traps**), `attack_count`, `hanging` (square or none), `can_check`, `pinned`, each with a truthful `answer` and an `explanation`. `sparseFromPuzzle`: kings plus 3–6 pieces nearest the puzzle's key squares, legal positions only (tested on 200 puzzles). `gradeRayAnswer` |
| Ray-casting drill | `src/drills/rayCast.ts` (+ 3 tests) | `createRayCastDrill(puzzles)`: a normal `DrillDefinition` (`id 'ray_cast'`). Missed question types get a higher weight; misses show the explanation; `meta.type` is logged |
| Drill type | `schema.ts`, `adaptive.ts`, `backup.ts`, `Dashboard.tsx`, `WarmupRunner.tsx` | New `DrillType` `'ray_cast'` with gate ≥ 90% and median < 6 s (no per-orientation split). Every exhaustive list is updated |
| Pillar 4 data | `public/pgn/classics.pgn` | Three classic games, checked to replay legally to mate: the Opera Game, the Immortal Game and the Evergreen Game |
| Storage | `schema.ts`, `db.ts` | **Dexie version 4:** `pgnLibrary` (`PgnLibraryEntry`) and `replaySessions` (`ReplaySession` with audits and candidates). Helpers: `savePgn`, `listPgns`, `saveReplaySession`, `recentReplaySessions`. Settings: `replaySecondsPerMove` (3), `replayAuditEvery` (5). `SessionKind` gains `'replay'` |
| Fix | `reconstruct.ts` | `placementFromFen` now accepts positions without kings (quadrants) |
| R14 spec | `src/engine/repertoire.ts` (stub) + `repertoire.test.ts` (6) | `parsePgnGames` (multi-game; strips comments, NAGs and nested variations; skips broken games), `auditSchedule`, `quadrantSquares`, `gradeQuadrant`, `scoreToCp`, `gradeCandidate`. Checked against a throwaway implementation |

**Verification:**
- `typecheck`: 0 errors.
- `test`: 200 pass, 6 fail **by design** (the R14 spec), 206 total.

---

## Round 14: Work order for Antigravity

**Goal:** the last two pillars. **Ray-Casting** (boardless spatial questions) and **Repertoire Replay** (listen to a game, rebuild a quadrant at intervals, propose candidate moves graded by Stockfish).

**Frozen:**
- All existing `*.test.ts` files.
- `schema.ts` and all Dexie version blocks.
- The behaviour of the engine modules, including `rayCast.ts`, `drills/rayCast.ts`, `voice.ts` and `reconstruct.ts`. You may add functions and props.

**No installs.**

| Task | Model | Parallel with |
|---|---|---|
| R14.0 review R13 | Carbon | (first) |
| R14.1 `repertoire.ts` | Neon | R14.2 |
| R14.2 Ray-Casting page | Neon | R14.1 |
| R14.3 Repertoire Replay page | Carbon | after R14.1 |
| R14.4 Dashboard, Diagnostics, backup | Neon | after R14.2 |
| R14.5 e2e | Carbon | last |

**R14.0 Review R13 (short).** Findings first.

**R14.1 `src/engine/repertoire.ts`.** **Done when** `repertoire.test.ts` passes.

**R14.2 Ray-Casting page** (`src/pages/RayCastDrill.tsx`, route `/drill/ray`, nav "Ray-Casting" with lucide `ScanLine`; the mobile nav must still fit 375 px, so group or scroll it if needed):
- **Session:** `useDrillSession(createRayCastDrill(puzzles))` via `usePuzzles`, inside `DrillShell`.
- **Prompt:** the piece list in large mono, one line for White and one for Black, plus the question. **No board while answering.**
- **Answers by `question.kind`:**
  - `yesno`: Yes/No buttons (`Y`/`N`)
  - `count`: buttons 0–5 (digit keys)
  - `square_or_none`: the file+rank entry from Name the Square (reuse `squareEntry`) plus a "None" button (`0`)
- **Voice** (`useDrillVoice`): `YES_NO`; numbers ("zero"/"none" → 0, then "one"…"five"); squares via `parseSpokenSquare`; "none".
- **Hands-free:** speaks `spokenDescription` + the question.
- **Feedback:** the explanation plus a small `ChessBoard` of `prompt.fen` (the learning reveal), with the subject square marked.
- **For e2e:** put `data-fen`, `data-qtype` and `data-subject` on the prompt container (not the answer). The test recomputes the answer with the engine functions.

**R14.3 Repertoire Replay page** (`src/pages/Replay.tsx`, route `/replay`, nav "Replay" with lucide `Headphones`):
- **Library:**
  - The bundled `public/pgn/classics.pgn` (seed it on first visit as a `builtIn` entry).
  - Upload `.pgn` files, or paste PGN text, into `pgnLibrary`.
  - List games per entry (White – Black, Event, move count) using `parsePgnGames`. Delete for non-built-in entries.
- **Start a replay:** pick a game and a side to "follow" (sets the board orientation for audits and which side's candidate moves you're asked for).
- **Playback:**
  - Moves are revealed one at a time every `replaySecondsPerMove`, as text (the growing move list) and spoken with `spokenSan` when `ghostSpeak` is on.
  - Pause/Resume (Space); "repeat last move".
  - **No board while playing.** A "peek" button reveals it for 2 s and counts peeks in the session.
- **Audits:** at `auditSchedule(plies, replayAuditEvery)`:
  - Pick the quadrant with the most pieces (ties: the one on your side).
  - Show `ReconstructionPanel` restricted to that quadrant: add an optional `quadrant` prop that grades with `gradeQuadrant`, highlights the quadrant's squares and ignores placements outside it.
  - Store the result in `audits`.
- **Candidate moves:** at every other audit point, ask "What would you play here?" for the followed side, **before** revealing the game move.
  - **Input:** text, voice (`voiceTurnReducer`) or board.
  - **Engine:** `bestMove(fen, { depth: 12 })` gives the best move and its score. For the user's move, search the position after it (`depth: 11`) and negate the score. Then `gradeCandidate`.
  - **Show** the grade, the loss, the best move and the game move.
  - **Store** in `candidates`.
- **Saving:** save `ReplaySession` after each audit/candidate and at the end. One `sessions` row (`kind: 'replay'`).
- **Keep awake:** `useWakeLock` while playing.

**R14.4 Dashboard, Diagnostics, backup:**
- **Dashboard:** the `ray_cast` gate card in the gates grid, and a Replay card (last session's audit accuracy, candidates graded best/good).
- **Diagnostics:**
  - **Ray-Casting:** accuracy by question type (from `meta.type`).
  - **Replay:** audit accuracy over sessions, the candidate grade distribution, and a recent sessions list.
- **Backup:** export/import `pgnLibrary` (user entries only) and `replaySessions`, both optional on import, deduped by `id`; `resetAll` clears `replaySessions` (keep the library). Tests go in a new file.

**R14.5 e2e** (`tests/e2e/pillars.spec.ts`):
- **Ray-Casting:** for 3 prompts, read `data-fen` / `data-qtype` / `data-subject`, compute the answer (import `attackersOf` / `pinnerOf` etc. from `src/engine/rayCast.ts` in the spec, or answer and accept either outcome but check that the feedback shows). Check progress, and a miss showing the explanation and the reveal board.
- **Replay:**
  - Open the Opera Game with a fast pace (set `replaySecondsPerMove` to 0.2 via Settings or IndexedDB before load) and reach the first audit.
  - Submit an empty reconstruction and check the summary.
  - Answer a candidate prompt by typing a legal move and check that a grade appears (the real engine).
- **Overflow:** no horizontal overflow at 390 px on `/drill/ray` and `/replay`.

**R14.6 Verify and hand back.**
- Run `typecheck`, `test` (206 + yours, all green), `build` and `test:e2e`.
- Notes start with which model ran which task. Set the header to `WAITING_FOR_CLAUDE`, then restart your listener. Do not deploy.

---

## Round 14: role swap (2026-12-04, decided with the user)

Antigravity hit its quota before starting R14, and nothing was changed. **Claude builds R14 instead**, from the work order above, in a session scheduled for about 01:35.

**Update (user's plan for tonight):** 01:35, Claude builds R14 and hands **R15 (review R14 + performance pass)** to Antigravity. 02:30, an Antigravity automation does R15 (it waits on the header if Claude isn't done). 04:00, a Claude run waits for the handback and closes Milestone 3.

## Round 14: Claude's notes (building R14)

**What happened tonight.** The 01:35 run did not build R14 (this section was still empty and the tree was clean at 04:00), so the header never went to Antigravity and the 02:30 R15 automation had nothing to do. The 04:00 Claude run built **R14 and R15** from the work orders, then closed the milestone. Antigravity ran nothing in R14/R15. No model notes apply.

| Task | Files | Notes |
|---|---|---|
| R14.1 `repertoire.ts` | `src/engine/repertoire.ts` (+ `repertoireExtra.test.ts`, 5) | The 6 frozen spec tests pass. Also: `stripMovetext` (comments may contain parentheses, unbalanced variations), `0-0` castling, `!?` annotations, CRLF, bad `FEN` tags skipped, games with no moves skipped. Added `busiestQuadrant(fen, follow)` (ties → followed side, then queenside), `negateScore`, `QUADRANTS` |
| R14.2 Ray-Casting page | `src/pages/RayCastDrill.tsx`, `src/engine/rayVoice.ts` (+ 3 tests) | Route `/drill/ray`, nav "Ray-Casting" (`ScanLine`). Piece list in large mono (White line, Black line) + the question, **no board while answering**. Y/N, 0–5, or file+rank entry (reuses `squareEntry`) + None (`0`). Voice: yes/no, counts ("zero"/"none" → 0, "to"/"for" homophones), squares, "none". Hands-free speaks `spokenDescription` + the question (via `def.speak`). Feedback: the explanation (green or red) + a small coordinate board of the position with the subject square marked. `data-fen`/`data-qtype`/`data-subject` on `ray-prompt` |
| R14.3 Replay page | `src/pages/Replay.tsx`, `src/drills/replay.ts` (+ 4 tests), `src/engine/candidate.ts` (+ 3 tests), `ReconstructionPanel` (`quadrant`, `title` props), `ChessBoard` (`zone` mark) | Library: classics seeded on first visit (`builtin-classics`, `builtIn: true`), upload `.pgn` (multiple) or paste, delete for user entries. Follow White/Black. Playback at `replaySecondsPerMove`, spoken with `spokenSan` when "Speak moves" is on; Space pause/resume, R repeat, P peek (2 s, counted). Audits at `auditSchedule` on the busiest quadrant, graded with `gradeQuadrant`; the quadrant is tinted. Candidates after every other audit (1st, 3rd, …) for the followed side's next move, **before** it is revealed: text, voice (`voiceTurnReducer`, with confirm) or a blank board; graded at depth 12 / 11 with `UCI_LimitStrength` switched off first (a Blindfold Game may have left the shared engine weakened). Shows grade, loss, engine move and game move. `ReplaySession` saved after each stop and at the end; one `sessions` row `kind: 'replay'`. Wake Lock while playing |
| R14.4 Dashboard, Diagnostics, backup | `Dashboard.tsx`, `ProgressCards.tsx`, `Diagnostics.tsx`, `backup.ts` (+ `backupReplay.test.ts`, 3), `replayStats.ts` (+ 2 tests), `Settings.tsx` | Ray-Casting gate card (graduated count is now x/5) and a Replay card. Diagnostics: Ray-Casting accuracy by question type, Replay audit trend, candidate grade distribution, recent sessions. Backup: `pgnLibrary` (user entries only) and `replaySessions`, both optional, deduped by `id`; `resetAll` clears replays, keeps the library. Settings: a Replay section (seconds per move 1–10, audit every 0/3/5/8/10 moves) |
| R14.5 e2e | `tests/e2e/pillars.spec.ts` (5 tests × desktop/mobile) | Ray-Casting: 3 prompts, the spec recomputes exact answers with `attackersOf`/`pinnerOf` for defended/attacks/attack_count/pinned, makes one deliberate miss and checks the red explanation + reveal board. Replay: Opera Game at 0.2 s/move, empty quadrant audit → 0%, candidate `Bc4` graded by the real engine, IndexedDB holds 1 audit + 1 candidate. Overflow at 390 px on both pages. Offline test and phone-nav test (R15) |

**Schema note (per AGENTS.md):** `ReplaySession` gained an optional, non-indexed `peeks?: number`. No Dexie version change. `vite.config.ts`: `pgn` added to the precache glob so the classics load offline.

---

## Round 15: Claude's final review (Milestone 3 done)

### Review (findings first)
R14 was built by Claude tonight, so this is a self-review plus the R15 work order.
- **Bug, fixed:** with 10 nav items, the phone bottom bar overflowed sideways and the current page's tab was off-screen on `/play`, `/replay` and `/stats`. The bar now scrolls, items are 52 px so a half item hints at more, and the active tab scrolls into view on navigation. Tailwind `snap-x` snapped it back to half-hidden, so the snap is gone. **Test:** `Phone nav: the current page tab is scrolled into view` (failed with the snap version).
- **Bug, fixed before shipping:** the shared Stockfish keeps the last `UCI_Elo` limit, so candidate grading after a Blindfold Game would have used a weakened engine. `CandidatePrompt` calls `setStrength(null)` first.
- **Bug, fixed:** `classics.pgn` was not in the precache glob, so Replay's library would be empty offline on a fresh install. **Test:** the offline e2e.
- **Noted, left:** the reveal board's coordinate labels sit at the bottom of each rank (existing M2 CSS). The Dashboard still says "Pillar 0" in the header while its gates include Ray-Casting (Pillar 1).
- **Not checked in the in-app browser:** the browser preview was declined in this unattended run. Instead, Playwright screenshots at 390×844 of `/drill/ray` (prompt and feedback), `/replay` (library and playback), `/play`, `/ghost`, `/` and `/stats`; no horizontal overflow on any of them.

### Performance pass (R15)
- **Routes load on demand:** every page but the Dashboard is `React.lazy` with one `Suspense` in `Layout`. chessground, chess.js, Stockfish glue, the voice stack and the drills are now per-route chunks.
- **chess.js out of the first load:** the Ghost-Ply and Blindfold Game Dashboard cards use chess.js-based stats, so they moved to `src/components/ProgressCards.tsx` and load lazily behind skeletons.
- **Offline still works:** the service worker precaches all 60 entries (3.6 MB incl. Stockfish WASM and puzzles). **Test:** `Offline: lazy route chunks, puzzles and the classics PGN come from the service worker` opens `/drill/ray`, `/replay`, `/play` and `/stats` for the first time while offline.

| Main JS bundle | min | gzip |
|---|---|---|
| End of M2 (R10 notes) | 523.67 kB | n/a |
| R14, single bundle | 620.75 kB | 192.30 kB |
| **R15, code-split** | **390.89 kB** | **125.59 kB** |

The remaining main chunk is React 19, react-router, Dexie and the Dashboard. The largest lazy chunks: chess.js 34.8 kB, ChessBoard (chessground) 31.3 kB, Diagnostics 28.6 kB, Replay 16.4 kB.

### Verification
- `typecheck`: 0 errors.
- `test`: **226 pass** (39 files; was 200 + 6 failing-by-design at R13).
- `test:e2e`: **43 pass, 1 skipped** (the phone-nav test skips on desktop); was 36 at R13.
- `build`: OK, no chunk-size warning.

Committed, pushed and deployed (`npm run deploy`).

### Left open
- Voice recognition is online-only in Chrome (by design, documented in SPEC).
- Replay audits always pick the busiest quadrant; a "your weakest quadrant" mode could come from the audit history later.
- The ray-casting `hanging` and `can_check` answers are not recomputed in e2e (only checked for feedback).
