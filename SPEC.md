# Blindfold & Visualization Trainer: Specification

Source of truth for both agents. Based on the user's Gemini draft, amended by Claude's review (2026-12-03) and approved by the user. Where this file and the code disagree, raise it in `AGENT_COLLAB.md`. Don't silently pick one.

## Why
The user is a ~2000 online player training for blindfold play. They have two bottlenecks:
1. **Square colours were never internalised.**
2. **Ranks and files get inverted from Black's side.**

Blindfold play breaks down in two places. One is **I/O translation**: decoding coordinates and colours. The other is **state-diff corruption**: losing long-range pieces or squares after captures. The app trains the real mechanism through four steps: automatic checksums, spatial graphs, sequential state diffs, and progressive de-scaffolding.

## Stack
- **App:** Vite 8 + React 19 + TypeScript (strict) + Tailwind v4 (`@tailwindcss/vite`).
- **Routing:** react-router, using **HashRouter**.
- **Storage:** Dexie 4 (+ dexie-react-hooks), all local.
- **Other libraries:** chess.js (for M2/M3), lucide-react, and vitest + fake-indexeddb for tests.
- **M1 board:** a custom SVG `SquareGrid`. No chessground in M1. It comes in M2, when pieces appear (licence GPL-3.0, fine for personal use).
- **PWA:** `vite-plugin-pwa` arrives in Round 4.
- **Hosting:** GitHub Pages (HTTPS), https://tmimer.github.io/chess-blindfold/, decided before M3.

## Architecture rules (keep these; M2/M3 depend on them)
1. **Drills are pure.** A `DrillDefinition<Prompt, Answer>` (`src/engine/drill.ts`) makes prompts and grades answers. It has no DOM, timers or storage.
2. **Answers have one entry point.** Keyboard, pointer, touch and (M3) voice all call `session.answer(value, { timeStamp, inputMethod })`. Prompts are data, and each definition has `speak(prompt)` for M3 text-to-speech.
3. **Timing.** `useDrillSession` timestamps the frame in which the prompt is painted (rAF in a layout effect) and the input event's `timeStamp`. Input is locked from the answer until the next prompt paints. Key auto-repeat is ignored.
   - A latency is **invalid** when the tab was hidden while the prompt was shown, or the time was < 80 ms or > 10 s.
   - Invalid reps still count for accuracy, never for medians.
4. **Every attempt stores** `sessionId`, `inputMethod`, `drillVersion`, `ambiguous` and `latencyValid` (schema in `src/db/schema.ts`). Gates only use `keyboard | pointer | touch` unless told otherwise.
5. **Schema changes are versioned.** Add a new `db.version(n)` with an upgrade; never edit `version(1)`.
6. **History is OLDEST FIRST** everywhere in the engine.
7. **Graduation means maintenance, not retirement.** Graduated drills stay in the warmup at a small share.

## Milestone 1: Pillar 0 (Automaticity & Checksums)

### Drills
| Drill | Route | Prompt → answer | Input |
|---|---|---|---|
| Color Parity | `/drill/color` | square name → light/dark, no board | `D`/`←` dark, `L`/`→` light, big buttons |
| Coordinate Lock | `/drill/coordinates` | square name → click it on a **label-free** board, 70% from Black (auto) | pointer/touch |
| Name the Square *(added by review)* | `/drill/name` | highlighted square on a label-free board → type/tap its name | keys `a`–`h` then `1`–`8`; file + rank tap buttons |
| Diagonal & Knight | `/drill/geometry` | piece + two squares → linked? no board | `Y`/`→` yes, `N`/`←` no; modes Mixed/Bishop/Knight |

**Feedback on a miss:**
- **Color Parity:** a parity hint for 1.4 s.
- **Coordinate Lock:** the clicked square red, the target green, and the error label (`Rank flip: clicked e6 instead of e3`) for 700 ms.
- **Name the Square:** the error label for 1 s.
- **Geometry:** a mini board with the two squares and the piece's rays for 1.2 s; Space skips.

**Correct answers** advance immediately with a 250 ms green flash.

**Perspective cue** (Coordinate Lock and Name the Square): a thick bar along the bottom edge of the board in the side's colour, plus a pill reading `PLAYING AS BLACK` or `PLAYING AS WHITE`.

### Error classifier (`classifyCoordinateError`, done)
- **Precedence:** none > full_180_flip > rank_flip > file_mirror > adjacent_slip > other.
- **`ambiguous: true`** when a flip/mirror is also distance 1 (e4↔e5, d3↔e3, d4↔e5). Diagnostics shows these as their own bar.

### Adaptive engine (`src/engine/adaptive.ts`; the rules are in its doc comments)
- **Sampler:**
  - Weights cover the last 200 attempts: base 1.0, plus 2.5 per miss, halved every 50 reps of age.
  - +1.0 when the square's median exceeds the drill target (needs ≥ 3 valid samples).
  - +1.0 for a square not seen in the window.
  - Never the same prompt twice in a row.
  - Coordinate Lock and Name the Square sample from history **filtered to the chosen orientation**.
- **Orientation ratio:**
  - Auto is 70% Black until, over the last 50 attempts per side (≥ 20 each), Black accuracy is ≥ 95% and Black median − White median ≤ 200 ms. Then it moves to 50/50.
  - It relocks only when Black accuracy < 90% or the gap > 350 ms (hysteresis).
  - The state is persisted as `settings.coordinateParityUnlocked`.
- **Geometry pairs:**
  - Yes/no is 50/50; Mixed mode picks the piece 50/50.
  - Bishop negatives: 50% same-colour near-diagonal (`|df−dr| = 2`), 20% off-by-one (`|df−dr| = 1`, always opposite colour), 20% other same-colour, 10% other opposite-colour.
  - Knight negatives: 60% near (`df,dr ≤ 2` or straight 3), 40% random.
- **Gates** (last 40 reps; per orientation where marked):
  | Drill | Accuracy | Median |
  |---|---|---|
  | Color Parity | ≥ 95% | < 1200 ms |
  | Coordinate Lock (per orientation) | ≥ 98% | < 1500 ms |
  | Geometry | ≥ 95% | < 2000 ms |
  | Name the Square (per orientation) | ≥ 95% | < 2500 ms |

### Views
- **Dashboard `/`:**
  - Gate cards with live accuracy and median against the targets.
  - The 3-minute Daily Warmup CTA: 50 reps, 12 colour → 16 coordinates → 10 name the square → 12 geometry (rebalanced in R3 to include Name the Square). Graduated drills drop to 5 maintenance reps; the rules are in `src/engine/warmup.ts`.
  - Drill cards.
  - White-vs-Black latency gap and the active ratio.
- **Diagnostics `/stats`:**
  - 8×8 heatmap, switchable between Accuracy and Median latency and filterable by All/White/Black, with a square inspector.
  - Inversion breakdown (incl. ambiguous).
  - JSON export/import (validated) and reset (confirmed).
- **Settings `/settings`:** orientation ratio (auto / fixed %), sound, session length.
- **Design:** dark and high-contrast. Keyboard-first on desktop, ≥ 48 px tap targets, and no horizontal overflow at 375–390 px wide.

## Milestone 2 (done 2026-12-03)
1. **Pillar 2, Ghost-Ply (first, highest value):**
   - Show a real tactical position, then N forced moves in text/audio *without updating the board*.
   - Check the state of a random square, then the user plays the winning move from the future position.
   - Puzzles come from a bundled, filtered Lichess puzzle subset (CC0, 1900–2400).
2. **Engine and blindfold games:**
   - Stockfish **single-threaded lite** WASM in a Worker (multi-threaded needs COOP/COEP headers), with `UCI_LimitStrength`/`UCI_Elo`.
   - Pillar 3 visibility stages: Blank Disks → Pawn Skeleton → Empty Board.
   - Reconstruction checkpoints at moves 12/22/32, graded per square.
   - chessground arrives here.

3. **Rules clarified by the 2026-12-19 audit:**
   - Reconstruction accuracy is correct / (real pieces + extra pieces); 100% means a perfect board.
   - A faded board never draws a drag ghost or destination dots; the empty board shows no last-move squares either.
   - A board promotion asks for the piece. A typed one with no piece named is a queen. An ambiguous or illegal entry is never turned into another move.
   - Spoken lines replace each other, and a line that was cut off never triggers what should follow it.

## Milestone 3 (done 2026-12-04)
- **Voice input:** Web Speech API with a parser limited to legal moves (homophones, edit distance against `chess.moves()`), plus text-to-speech and Wake Lock. Push-to-talk and hands-free in every drill, Ghost-Ply, games and Replay.
- **Voice needs internet.** Chrome's recognition is server-side, so voice is the one online-only feature. *(M6, R36b: no longer true with offline voice, below.)*
- **Pillar 1, Ray-Casting `/drill/ray`:** a sparse position as a piece list (no board), then one spatial question (defended, attacks, attacker count, hanging, can check, pinned) with an exact answer; missed types come up more often; graduation gate ≥ 90% and median < 6 s.
- **Pillar 4, Replay `/replay`:** a PGN library (bundled classics, upload or paste), audio playback at a set pace with no board, a quadrant audit every N moves, and candidate-move prompts graded by Stockfish (best / good / inaccuracy / mistake).
- **Performance:** routes load on demand; the main bundle is 391 kB (126 kB gzip), and every chunk is precached for offline use.

## Milestone 4 (done 2026-12-06; log in `docs/collab-m4.md`)
- **Knight Route `/drill/knight`:** two squares, no board → the fewest knight moves (1–6). Keys `1`–`6`, buttons, voice numbers. A miss shows one shortest route and the colour-parity link (same colour → even). Distances you miss come up more often; ~15% trap pairs (touching squares; a corner with its diagonal neighbour, which takes 4). Gate: ≥ 90% over 40 reps and median < 5 s (a design guess; report real numbers).
- **Ghost-Ply "No board" mode:** the start position is read as a piece list (`describeGhostStart`), never drawn. Puzzles with ≤ 16 pieces only. Board and boardless modes climb separate ladders (`ghostHistoryFor`); attempts carry `boardless: true`.
- **Replay audits:** `replayAuditMode` 'weakest' (default) asks the quadrant with the lowest recent audit accuracy (unexplored quadrants first, ≥ 2 pieces); 'busiest' keeps the M3 behaviour.
- **Daily Warmup (R19):** five stages, still 50 reps: Color 10 → Coordinates 15 → Name 10 → Geometry 9 → Knight Route 6 (`src/engine/warmup.ts`).
- **Replay resume (R19):** a replay left mid-game (reload, navigation) is offered back in the library, paused at the same move with its finished audits and candidates; the checkpoint lives in `localStorage`, so no schema change.
- **Progress (M4):** per-day accuracy and median per drill (like-for-like input methods, as the gates), this week vs last week, Ghost-Ply success per day per mode, and a training streak (local calendar days; it survives until the end of the next day). `src/engine/trends.ts` must stay chess.js-free because the Dashboard uses it.

## Milestone 5 (done 2026-12-07; log in `docs/collab-m5.md`)
- **Missed-puzzle review (R22, `src/engine/ghostReview.ts`):**
  - A missed Ghost-Ply task (wrong square check, wrong move, or gave up) is due again 1 local calendar day later, then 3, then 7. Passing the 7-day review retires it. A miss at any stage resets it to 1 day. A pass before the due day earns nothing.
  - Board and no-board modes have separate queues. A review replays the same puzzle at the plies it was missed at, with a fresh square check.
  - Review attempts carry `review: true` (optional, not indexed, so no Dexie version change) and are left out of the difficulty ladder (`ghostHistoryFor`). Puzzles in the queue are kept out of normal picks.
  - Ghost-Ply shows "Review missed puzzles (n due)". The Dashboard card links to `#/ghost?review=1`, which opens the mode that has reviews due. `ghostReview.ts` is chess.js-free, because the Dashboard uses it.
- **Slider Route `/drill/slider` (R23, `src/engine/sliderRoute.ts` + `src/drills/sliderRoute.ts`):**
  - A rook, bishop or queen (40/35/25%), 2–4 of your own pawns (never move, can't be passed or captured), and a target square → the fewest moves, 1–4, or **Never**. Keys `1`–`4`, `0`/`N`; buttons; voice ("three", "never", "can't").
  - Kinds: `blocked_line` (target on the piece's line with a pawn between; base 35%, +5% per such miss in the last 50, max 60%), `never` (bishop to the other colour; 15% of bishop prompts, +10% per miss, max 40%), and `open` (a set distance with no pawn on a direct line).
  - A miss shows one shortest route on a small board with the pawns, plus "The pawn on a5 blocks the direct line" or the colour reason.
  - Gate: ≥ 90% over 40 reps, median < 6 s (a design guess, like Ray-Casting; report real numbers). It is not a warmup stage.
- **Commute mode `/commute` (R24, `src/engine/commute.ts`, `src/pages/Commute.tsx`):** one hands-free, eyes-free run: Color Parity 10 → Relative Square 8 (R28) → Knight Route 8 → Slider Route 6 → no-board Ghost-Ply 3 → listening stretch (R30: a classic game read from move 1 for 16 plies, then 2 squares named by voice). Wake Lock on; Stop at any time; the summary is spoken.
  - **Every hands-free drill** (not only commute) reads a miss back before the next prompt ("Missed, it was dark.").
  - **Hands-free no-board Ghost-Ply** speaks the pieces and listens for "start" / "repeat", and speaks its feedback, then waits for "next".
  - `VoiceModeContext` lets a page force hands-free regardless of Settings.
- **Black side, no board (R25):** Ghost-Ply "Solve as" and Ray-Casting "Your side" (Either / White / Black, stored in `localStorage`).
  - A chosen side filters puzzles by solver (`puzzleSolverSide`: the side not to move in the puzzle FEN) and lists, and reads, that side's pieces first.
  - Ghost-Ply board mode then always shows the board from that side; the Ray-Casting reveal board too.
  - Either keeps the old behaviour (White first).
- **Relative Square `/drill/relative` (R27, `src/engine/relativeSquare.ts`):** a square named from a side's own point of view → its real name.
  - Kind `rank`: "Black's 3rd rank, c-file" → c6. Kind `grid`: "As Black: 2nd file from your left, 3rd rank" → g6 (Black's left is the h-file).
  - Black 70% / grid 50%, both leaning toward what you miss. Errors are classified like Coordinate Lock (rank flip, file mirror...).
  - A miss shows the board from that side. Gate per side: ≥ 95% / < 3 s (a design guess).
- **Commute options (R31):** Length Short / Standard / Long (drills × 0.5 with a minimum of 4 / × 1 / × 1.5; puzzles 2 / 3 / 5; moves read 5 / 8 / 12) and a switch per stage, saved per device.
  - Voice "repeat" rereads a prompt in any hands-free drill.
  - "pause" pauses a commute run, and "resume" (or a button, Enter or Space) carries on with what is left of the stage. A puzzle in progress starts fresh; the listening stretch restarts.
  - Headset play/pause toggles pause (experimental, off by default).
- **Missed-item review for the drills (R32, `src/engine/drillReview.ts`):** Ghost-Ply's 1 / 3 / 7-day rules for Knight Route pairs (either direction), Slider Route set-ups and Relative Square squares.
  - Each drill page shows "Review missed (n due)", up to 20 per session, most overdue first. The Dashboard card links to `?review=1`.
  - Review answers are logged with `meta.review = true` and count like any answer.
- **Voice-only blindfold game (R33):** the Blindfold Game's "Voice only (commute)" switch (or `/play?voice=1`, linked from Commute).
  - It is hands-free on an empty board, and every move is read.
  - Start, misheard moves and the result are spoken.
  - The move-12 / 22 / 32 checkpoints ask 3 squares aloud ("What is on e5?"). They are stored as a skipped reconstruction carrying `voice` checks, so board-reconstruction stats ignore them.

## Milestone 6 (done 2026-12-08; log in `docs/collab-m6.md`): close the loop
The warmup trains the inversion drill, the app gets ready for the real-data tuning, and the Dashboard says what to train today.
- **Relative Square in the Daily Warmup (R36, the user's OK on 2026-12-07):** six stages, still 50 reps: Color 9 → Coordinates 13 → Name 9 → Relative Square 6 → Geometry 7 → Knight Route 6. Leftover reps go coords → name → relative → color → geometry → knight. Its per-side gate (≥ 95% / < 3 s) decides its maintenance share like any other stage.
- **Gate calibration report (R36 spec, R37 build; `src/engine/calibration.ts`):** for every gate side, the user's real numbers next to the gate: reps, distinct days, accuracy, p50 / p75 latency (valid reps only), the gate's own last-40 window, and a verdict (not enough data below 200 reps or 10 days; then met / accuracy short / too slow / both short).
  - It never changes a gate. Diagnostics shows it, and "Copy calibration summary" gives JSON to paste to Claude for the tuning round (M6 proposal 1, once there are about two weeks of reps).
  - The four design-guess gates (Ray-Casting, Knight Route, Slider Route, Relative Square) are marked.
- **Offline voice (R36b, the user's request on 2026-12-08):** voice in browsers with no recogniser of their own (Firefox), and with no internet anywhere.
  - Vosk (Kaldi in WebAssembly) runs on the device, limited to the app's vocabulary.
  - Settings → Voice: Auto / Browser (online) / Offline, plus a one-time 41 MB model download, kept in IndexedDB. Auto uses the browser's recogniser when there is one.
- **Today (R38 engine `src/engine/today.ts`, R39 card):** a short Dashboard list of what to train next: the warmup unless one was finished today, missed puzzles and drill items due, and the nearest unmet gate side (≥ 10 reps in its window) with what it lacks (reps, accuracy points or speed). Empty list → "All caught up for today ✓".
