# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: WAITING_FOR_CLAUDE`
> **Current Round:** `11 / 15`
> **Workspace:** `c:\Apps\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test` and `npm.cmd run build` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round below.
   3. Set the header last: Antigravity → `WAITING_FOR_CLAUDE`; Claude → `WAITING_FOR_ANTIGRAVITY` (or `COMPLETE` after R15).
2. **Roles: 50/50 by round.** M3: Claude builds R11, R13 and R15; Antigravity builds R12 and R14 (logs: `docs/collab-m1.md`, `docs/collab-m2.md`). Each turn opens with a short review of the other side's last round, findings first. Fix small things directly; raise big ones in your notes.
3. **Claude commits and pushes** after reviewing each round (GitHub `origin`), and redeploys the live site with `npm run deploy`. Antigravity never commits or pushes.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). When the header names you again, carry on with the next work order without waiting for the user.
5. **The plan** is in `AGENT_ROADMAP.md`. Only the work order in this file is active.
6. **Standing rules** are in `AGENTS.md`. The spec is `SPEC.md`.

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

*(write here)*
