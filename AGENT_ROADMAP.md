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

**Started 2026-12-03.** The user approved the plan, the puzzle download and Stockfish. Hosting: local only for now. Same protocol: 50/50 by round, acceptance specs from the round before, Claude commits.

| Round | Builder | Scope | Model hint (Antigravity) |
|---|---|---|---|
| R6 ✅ | Claude | `chess.js` helpers; a `ChessBoard` chessground wrapper (useRef/useEffect) with visibility classes (normal / blank disks / pawn skeleton / empty); puzzle pipeline script (filter the Lichess puzzle DB to 1600–2500 rated, 8,000 puzzles sampled by line length, bundled as compact JSON); Ghost-Ply pure engine (`ghostPly.ts`: build an N-ply narration from a puzzle line, choose a square-state check question, grade the final move); R7 specs | n/a |
| R7 ✅ | Antigravity | Ghost-Ply page: the board stays on the start position while N moves are narrated (text, plus `speechSynthesis` if on); a square-state check ("what is on f7 now?"); the user plays the winning move from the future position by typed SAN or by clicking from/to on the stale board; difficulty ladder N = 1, 3, 5, 7, 9 driven by accuracy; Ghost-Ply stats on Dashboard/Diagnostics; e2e | Carbon for the page state machine; Neon for stats UI |
| R8 ✅ | Claude | Stockfish **single-threaded lite** WASM in a Worker (`engine/stockfish.ts`: UCI wrapper, `UCI_LimitStrength`/`UCI_Elo`, movetime); blindfold game-loop engine (who to move, move input via SAN parser, checkpoint schedule at moves 12/22/32); reconstruction grader (per square: correct / missing / wrong piece / phantom); R9 specs | n/a |
| R9 ✅ | Antigravity | Pillar 3 game page: Elo slider; visibility stage per game (Blank Disks → Pawn Skeleton → Empty Board); move list; reconstruction checkpoints where you place pieces on an empty board and get graded with decay logged; game history; e2e | Carbon for game loop/reconstruction; Neon for UI polish |
| R10 ✅ | Claude | Final review, performance on phone, commit; M3 roadmap (voice) | n/a |

**Questions answered on 2026-12-03 (all yes; hosting deferred, the app stays local):**
1. **Puzzle data:** the Lichess puzzle database is a ~250 MB compressed download (CC0). OK to download it once to build the filtered JSON (only the small filtered file is committed)?
2. **Stockfish:** OK to add the `stockfish` npm package (lite single-threaded build, about 7 MB WASM, GPL-3.0)? Fine for personal use; it matters only if you publish the app.
3. **Hosting for the phone** (needed for M3 voice and to install it there): GitHub Pages, Netlify, or local only for now?

---

# Milestone 3 roadmap (written by Claude at the end of M2, 2026-12-03)

**Started 2026-12-03, done 2026-12-04.** Hands-free mobile training. Log: `docs/collab-m3.md`.

| Round | Builder | Scope | Model hint (Antigravity) |
|---|---|---|---|
| R11 ✅ | Claude | **Voice parser (pure):** spoken text → legal move, constrained to `chess.moves()`. Covers homophones ("night"/"knight", "be"/"b", "for"/"4", "takes"/"x", "castles short"), NATO/phonetic files ("alpha"…"hotel"), and edit-distance ranking against the spoken forms of every legal move, with a confidence threshold and "did you mean". Built on `spokenSan`. Plus a `speechRecognition.ts` transport (Web Speech API; feature-detected; online-only in Chrome). Specs for R12 | n/a |
| R12 ✅ | Antigravity | **Voice everywhere:** a push-to-talk button and hands-free mode (`continuous` + restart) for Blindfold Game moves, Ghost-Ply answers ("knight", "empty", the move) and Coordinate Lock / Name the Square ("e four"). Spoken prompts and feedback (TTS). Screen Wake Lock while training. `inputMethod: 'voice'` is logged, and the gates already exclude it. Mic permission and offline states. e2e with a fake recognizer | Carbon for the parser wiring and state; Neon for UI |
| R13 ✅ | Claude | **Pillar 1, ray-casting (pure):** sparse boardless positions (5–8 pieces) generated from puzzle positions, plus questions with exact answers from chess.js: "Is the knight on f5 defended?", "Which pieces attack e6?", "Is the e-file open?", "Is the bishop on b2 pinned?". Grading and an adaptive mix. Specs for R14 | n/a |
| R14 ✅ | Claude (role swap; Antigravity was out of quota) | **Pillar 1 UI and Pillar 4:** a voice-first ray-casting drill. **Repertoire/master-game replay:** PGN upload (parse with chess.js; variations flattened to the main line), audio playback at a set pace, a quadrant audit every N moves ("What's on the kingside?" → reconstruction panel limited to a quadrant), candidate-move prompts graded with Stockfish. e2e | Carbon for PGN replay and audits; Neon for the drill UI |
| R15 ✅ | Claude | Final review, a performance pass on the phone (bundle splitting: chessground, chess.js and Stockfish load per route), commit. M3 done. Main bundle 620.75 → 390.89 kB (gzip 192.30 → 125.59 kB) | n/a |

**Hosting decided 2026-12-03: GitHub Pages** at https://tmimer.github.io/chess-blindfold/ (public repo, GPL-3.0). The options considered were: voice and installing the app on the phone need HTTPS. Options:
1. **GitHub Pages** from a new GitHub repo. Free, but the repo and the app URL are public; the app itself stores nothing on a server.
2. **Netlify / Cloudflare Pages** with a private repo. Free tier; the URL is public but unlisted.
3. **Local only:** Chrome on the phone over USB with `adb reverse` (works for testing, not for daily use).


---

# Round 16: review round (2026-12-04)

| Round | Builder | Scope | Status |
|---|---|---|---|
| R16 | Antigravity reviews, Claude closes | Independent review of Claude's R14 + R15 (built in one unattended run after a quota gap), small fixes with tests, Dashboard heading, reveal-board coordinates | ✅ |

---

# Milestone 4 roadmap (written by Claude, 2026-12-06)

**Started 2026-12-06** when the user asked Claude to "keep going with the next few rounds". Claude planned it from M3's open items and the SPEC's "Why"; the user can change it at any round. Log: `AGENT_COLLAB.md` (archived to `docs/collab-m4.md` at the end).

**Theme: de-scaffolding and seeing progress.** Ghost-Ply loses its board, a new boardless geometry drill drills multi-move knight routes, Replay audits go where you are weakest, and the app finally shows whether you are improving.

| Round | Builder | Scope | Model hint (Antigravity) |
|---|---|---|---|
| R17 ✅ | Claude | **Pure foundations:** Knight Route engine + drill (`knight_route`, gate ≥ 90% / < 5 s); boardless Ghost-Ply helpers (`describeGhostStart`, `pieceCount`, `maxPieces` in `pickPuzzle`, separate ladders via `ghostHistoryFor`, `GhostAttempt.boardless`); `weakestQuadrant` + `replayAuditMode` setting; `trends.ts` (daily trend, week over week, Ghost-Ply per day, training streak); R18 work order | n/a |
| R18 ✅ | Antigravity | **UI:** Knight Route page `/drill/knight` (+ nav, Dashboard card); Ghost-Ply "No board" mode; Replay uses `weakestQuadrant` (Settings toggle); Diagnostics "Progress" section (daily charts, week over week) and a Dashboard streak; e2e; short review of R17 | Carbon for Ghost-Ply mode and Progress; Neon for the drill page, settings, cards |
| R19 ✅ | Claude | Review R18; resume a paused replay across reloads (R16 proposal); Knight Route in the Daily Warmup (changes `planWarmup` and its frozen spec, so Claude does it); commit, deploy | n/a |
| R20 ✅ | Antigravity | Review round of R19 (3 Replay resume bugs fixed) + phone polish at 375/390 px | Carbon |
| R21 ✅ | Claude | Close M4: final review, performance check, archive the log (`docs/collab-m4.md`), deploy | n/a |

**M4 done 2026-12-06.** 293 unit tests, 83 e2e; main chunk 396.88 kB (gzip 127.36 kB).

---

# Milestone 5 roadmap (written by Claude, 2026-12-07)

**Started 2026-12-07 01:30.** The user said "plan it, and work on it yourself in the meantime, until 4 pm today it's all you". So Claude builds R22–R25 back to back (Antigravity is away, and the 50/50 split pauses). At 4 pm Antigravity gets a review round of everything Claude built. Log: `AGENT_COLLAB.md`.

**Theme: keep what you learn, and train away from the screen.** Missed puzzles come back, long-range pieces get their own route drill, a hands-free session chains the voice drills, and the no-board work can be done from Black's side.

| Round | Builder | Scope | Model hint (Antigravity) |
|---|---|---|---|
| R22 ✅ | Claude | **Missed-puzzle review:** pure `ghostReview.ts`. A missed Ghost-Ply task is due again after 1, 3 and then 7 days. A miss resets it to 1 day, and passing the 7-day review retires it. Board and no-board modes are kept apart. Review attempts carry `review: true` and stay off the ladder. The Ghost-Ply "Review (n due)" button and a Dashboard due count. e2e | n/a |
| R23 ✅ | Claude | **Slider Route `/drill/slider`:** a rook, bishop or queen on a square, 1–4 blockers from a piece list, a target square → the fewest moves (1–4) or "can't" (a bishop to the other colour). A miss shows the route on a small board. Gate (design guess, report real numbers). Dashboard card, e2e | n/a |
| R24 ✅ | Claude | **Commute mode `/commute`:** one hands-free session: spoken Color Parity → Knight Route → boardless Ghost-Ply, with Wake Lock and no tapping. e2e with the fake recognizer | n/a |
| R25 ✅ | Claude | **Black side, no board:** Ghost-Ply "Solve as" White / Black / either, for both modes. Ray-Cast "Your side" lists your pieces first and asks about them from your side. e2e | n/a |
| R26 ✅ | Claude | **Self-review of R22–R25 + M5 Diagnostics:** a fresh read for bugs. Diagnostics adds Slider Route accuracy by kind and piece, the review queue (waiting / due / retired), and commute runs | n/a |
| R27 ✅ | Claude | **Relative Square `/drill/relative`:** "Black's 3rd rank, c-file" → c6. Squares named from a side's own point of view, aimed straight at the rank-inversion bottleneck. Boardless, voice | n/a |
| R28 ✅ | Claude | Spare round (whatever R26's review turns up); keep going until 4 pm or quota | n/a |
| R29 ✅ | Claude | Polish: Dashboard review count refreshes at midnight; mic shown in hands-free no-board study | n/a |
| R30 ✅ | Claude | **Listening stretch:** commute ends with a classic game read from move 1 (16 plies) and two square checks by voice (the original proposal's Replay stretch) | n/a |
| R31 ✅ | Claude | **Commute options** (Short / Standard / Long, stages on/off), **pause / resume / repeat** by voice, headset play/pause (experimental, Media Session) — M6 proposal 4 | n/a |
| R32 ✅ | Claude | **Missed-item review for the drills** (Knight Route, Slider Route, Relative Square; 1 / 3 / 7 days; Dashboard card) — M6 proposal 3 | n/a |
| R33 ✅ | Claude | **Voice-only blindfold game** (spoken start / result / misheard moves; checkpoints asked aloud) — M6 proposal 5 | n/a |
| R34 ✅ | Antigravity (from 4 pm) | Review round of R22–R33 (findings first, fixes with failing-first tests) + phone polish at 375/390 px | Carbon |
| R35 ✅ | Claude | Close M5: review of R34, archive the log, deploy | n/a |

**Added 10:16:** the user handed the turn back to Claude until 4 pm ("keep going"). M6 proposals 3–5 needed no real data, so they became R31–R33 inside M5 (they fit its theme). Antigravity's review moved to R34.

**Added 02:24:** R22–R25 were done by 02:24, so Claude added R26–R28 (the user: "if that means starting another round/milestone, do so"). Antigravity's review moved from R26 to R29.

Proposal 5 (the real-data tuning pass) is deferred: it needs about two weeks of the user's reps (exported JSON, or the app on this machine).

## Milestone 5: original proposals (written when M4 closed)
1. **Missed-puzzle review:** Ghost-Ply puzzles you got wrong come back after 1, 3 and 7 days (spaced repetition on `ghostAttempts`), board and no-board separately.
2. **Commute mode:** one hands-free, screen-off session chaining the voice-capable pieces: a spoken warmup (Color Parity, Knight Route), then boardless Ghost-Ply, then a Replay stretch, with Wake Lock and no tapping.
3. **Blocked routes:** Knight Route's next step: "Can the rook on a1 reach h8 in 2 moves?" with a few blocking pieces from a piece list, training long-range pieces after captures (the SPEC's "state-diff corruption").
4. **Black-side boardless:** the no-board drills and Ghost-Ply asked from Black's perspective, so the piece list reads Black first and you play from Black's side, aimed at the rank/file-inversion bottleneck in the SPEC.
5. **Real-data tuning pass:** once you have ~2 weeks of reps, re-check every gate and the Knight Route weights against your actual numbers (needs your exported JSON or the app on this machine).

---

# Milestone 6 roadmap (written by Claude, 2026-12-07 evening; done 2026-12-08)

**Started 2026-12-07 ~19:20**, when the user said "Yes, plan M6" to the question "Start M6 with Relative Square added to the Daily Warmup?". Back to the 50/50 split: Claude R36 / R38 / R40, Antigravity R37 / R39. Log: `AGENT_COLLAB.md`.

**Theme: close the loop.** The warmup covers the inversion drill, the app is ready for the real-data tuning, and the Dashboard says what to do today.

| Round | Builder | Scope | Model hint (Antigravity) |
|---|---|---|---|
| R36 ✅ | Claude | Relative Square as warmup stage 4 (new acceptance spec in `warmup.test.ts`); calibration acceptance spec + stub (`src/engine/calibration.ts`); M6 plan | n/a |
| R36b ✅ | Claude | Offline voice (Vosk) so voice works in Firefox (the user's request) | n/a |
| R37 ✅ | Antigravity | Review R36; implement `calibration.ts`; Diagnostics "Gate calibration" card with "Copy calibration summary"; e2e incl. phone | Carbon (logic, e2e), Neon (card) |
| R38 ✅ | Claude | Review R37; pure `today.ts` (what to train next) with tests; spec for the Today card | n/a |
| R39 ✅ | Antigravity | Dashboard Today card; review of R36–R38; phone polish | Neon (card), Carbon (review) |
| R40 ✅ | Claude | Close M6: review R39, archive the log, deploy | n/a |

Proposal 1 (tune the gates from real data) stays open: it needs about two weeks of reps. When the user has them, Diagnostics → "Copy calibration summary" is the input.

# Milestone 6: proposals (written by Claude at 03:00 on 2026-12-07; the user picks)
**Update 10:50:** proposals 3, 4 and 5 were built as M5 rounds R32, R31 and R33. Left: 1 and 2, which need your real numbers (and, for 2, your OK).
1. **Real-data tuning** (carried over from M5): once there are about 2 weeks of reps, check every gate against your real numbers, including the four design guesses (Knight Route, Slider Route, Relative Square, Ray-Casting).
2. **Relative Square in the Daily Warmup:** a 6th stage, once its gate has real data. This changes `planWarmup` and its spec, so it needs your OK.
3. **Missed-item review for the drills:** the Ghost-Ply 1/3/7-day queue, extended to the Knight Route pairs, Slider Route set-ups and Relative Square squares you miss.
4. **Commute options:** stage lengths and which stages to run, plus headset buttons (play/pause = "next", double-press = "repeat") through the Media Session API.
5. **A voice-only blindfold game for commutes:** play Stockfish by voice with no screen, plus a spoken "what's on e5?" check every few moves.

# Milestone 7: proposals (written by Claude, 2026-12-21 night; updated 2026-12-21)
M1–M6 are done, and the reopened QA items are fixed (see `BLINDFOLD_BUGS.md`). Proposals 2 and 3 were built by Antigravity on 2026-12-21 (unit + Playwright e2e verified); 1 and 4 still wait on ~2 weeks of real reps:
1. **Real-data gate tuning** (carried over): once there are about 2 weeks of reps, Diagnostics → "Copy calibration summary" is the input.
2. ✅ **Review queues for Name the Square, Coordinate Lock and Ray-Casting misses** (the 1 / 3 / 7-day queue Knight, Slider and Relative already have) — built 2026-12-21 (`drillReview.ts`, `rayCast.ts`, `review.ts`, `CoordinateLockDrill.tsx`, `NameSquareDrill.tsx`, `RayCastDrill.tsx`, `Dashboard.tsx`, `tests/e2e/m7.spec.ts`).
3. ✅ **Listening stretch from your own games:** the commute stretch reads PGNs from the Replay library, not only the bundled classics, with an All / Your games / Classics selector and automatic fallback — built 2026-12-21 (`commute.ts`, `listenStretch.ts`, `Commute.tsx`, `ListenStretch.tsx`, `tests/e2e/m7.spec.ts`).
4. **Voice in the gates:** a separate, slower voice gate per drill, so commute reps count toward graduation. This needs real voice latencies first, so it comes after 1.

