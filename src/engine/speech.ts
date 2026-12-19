const PIECE_NAMES: Record<string, string> = {
  K: 'King',
  Q: 'Queen',
  R: 'Rook',
  B: 'Bishop',
  N: 'Knight',
};

const PROMO_NAMES: Record<string, string> = {
  Q: 'queen',
  R: 'rook',
  B: 'bishop',
  N: 'knight',
};

/** Convert a SAN move string into natural spoken English for speechSynthesis. */
export function spokenSan(san: string): string {
  let core = san.replace(/\s*e\.?p\.?(?=[+#!?]*$)/i, '').replace(/[!?]+$/, '');

  let suffix = '';
  if (core.endsWith('#')) {
    suffix = ', checkmate';
    core = core.slice(0, -1);
  } else if (core.endsWith('+')) {
    suffix = ', check';
    core = core.replace(/\++$/, '');
  }

  if (core === 'O-O' || core === '0-0') {
    return `castles kingside${suffix}`;
  }
  if (core === 'O-O-O' || core === '0-0-0') {
    return `castles queenside${suffix}`;
  }

  let promo = '';
  const promoMatch = /[a-h][18]=?([QRBN])$/.exec(core);
  if (promoMatch) {
    const pieceChar = promoMatch[1];
    const promoName = pieceChar ? PROMO_NAMES[pieceChar] : undefined;
    if (promoName) {
      promo = `, promotes to ${promoName}`;
      core = core.slice(0, -1).replace(/=$/, '');
    }
  }

  const m = /^([KQRBN])?([a-h]?[1-8]?)?(x)?([a-h][1-8])$/.exec(core);
  if (!m) return san;

  const [, piece, disambig, capture, dest] = m;
  const parts: string[] = [];
  if (piece) {
    const pieceName = PIECE_NAMES[piece];
    if (pieceName) parts.push(pieceName);
  }
  if (disambig) parts.push(disambig);
  if (capture) parts.push('takes');
  if (dest) parts.push(dest);

  return `${parts.join(' ')}${promo}${suffix}`;
}

export function canSpeak(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Respell the a-file for the speech engine: a lone "a" is read as the article ("a2" -> "uh
 * two", measured with Windows' phoneme events on Microsoft David), "A-2" is read "ay two".
 * The English article ("a white knight") is left alone.
 */
export function speakable(text: string): string {
  return text.replace(/\ba(?=[1-8]\b)/g, 'A-').replace(/\ba (?=(?:A-[1-8]|[b-h][1-8]|takes|file)\b)/g, 'A-');
}

/**
 * Longest piece handed to the speech engine at once. Chrome stops some voices after about
 * 15 s without ever reporting the end; 160 characters stay under that at a slow pace.
 */
export const SPEECH_PART_CHARS = 160;

/** Split a line into parts of at most SPEECH_PART_CHARS: after sentences, else commas, else words. */
export function splitSpeech(text: string): string[] {
  const parts: string[] = [];
  let rest = text.trim().replace(/\s+/g, ' ');
  while (rest.length > SPEECH_PART_CHARS) {
    const window = rest.slice(0, SPEECH_PART_CHARS + 1);
    const after = (re: RegExp) => Math.max(0, ...[...window.matchAll(re)].map((m) => m.index + 1));
    const cut = after(/[.!?](?= )/g) || after(/[,;:](?= )/g) || window.lastIndexOf(' ');
    const at = cut > 0 ? cut : SPEECH_PART_CHARS;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/**
 * The line being spoken. There is only one: starting another, `cancelAllSpeech`, or the line's
 * own cancel() retires it, and a retired line never calls its onEnd (the browser reports a
 * cut-off line as an error, which used to count as "finished" and could reopen the mic or move
 * a paused commute on).
 */
let active: { retire: () => void } | null = null;
/** Held so Chrome can't garbage-collect an utterance before its `end` event. */
const held = new Set<SpeechSynthesisUtterance>();

function silence(): void {
  held.clear();
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore cancellation errors.
  }
}

/** Stop speaking and drop every pending callback. For pause, stop, unmount and route changes. */
export function cancelAllSpeech(): void {
  active?.retire();
  active = null;
  silence();
}

/** Say a line and forget about it. It replaces whatever is being said. */
export function speak(text: string, lang?: string): void {
  if (canSpeak()) speakThen(text, () => undefined, lang);
}
/**
 * Safety timeout for SpeechSynthesisUtterance when voices are present, long enough for
 * multi-sentence Ray-Casting prompts without hanging forever if an OS browser swallows onend.
 */
export function speechFallbackMs(text: string): number {
  return Math.min(18_000, Math.max(400, text.length * 90));
}

/** Upper bound of `speechHardCapMs`. */
export const SPEECH_HARD_CAP_MS = 60_000;

/**
 * Longest wait for a line that started playing and never reports its end: about 250 ms per
 * character (a slow voice measured 143), at least the safety timer + 5 s, at most 60 s. Some
 * Chrome voices cut long lines off without `onend` and leave `speaking` true; this bounds the hang.
 */
export function speechHardCapMs(text: string): number {
  return Math.min(SPEECH_HARD_CAP_MS, Math.max(speechFallbackMs(text) + 5_000, text.length * 250));
}
/** How often to check `speechSynthesis.speaking` once the safety timer has run out. */
const SPEAKING_POLL_MS = 200;

/**
 * Speak text, then invoke onEnd once, when synthesis finishes or hits a safety timeout
 * (headless browsers often lack TTS voices so onend never fires). Returns cancel().
 *
 * - Replaces whatever is being said; the replaced line's onEnd is never called.
 * - Long text is spoken in parts (`splitSpeech`), each with its own safety timer.
 * - Testing pass (2026-12-07): when the safety timer runs out while the line is still playing or
 *   still queued, keep waiting (polling `speaking` / `pending`) up to `speechHardCapMs(text)`. A
 *   real voice can be slower than 90 ms per character, and a speech engine slow to start can miss
 *   a short line's 400 ms; ending early opened the mic while the app talked.
 */
export function speakThen(text: string, onEnd: () => void, lang?: string): () => void {
  active?.retire();
  let done = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const self = {
    retire: () => {
      done = true;
      clear();
    },
  };
  active = self;

  const finish = () => {
    if (done) return;
    self.retire();
    if (active === self) active = null;
    onEnd();
  };
  const cancel = () => {
    if (done) return; // finished or replaced: the voice belongs to someone else now
    self.retire();
    if (active === self) active = null;
    silence();
  };

  const parts = splitSpeech(text);
  if (!canSpeak() || parts.length === 0) {
    timer = setTimeout(finish, 0);
    return cancel;
  }

  const speakPart = (i: number) => {
    const part = parts[i]!;
    let partDone = false;
    const next = () => {
      if (done || partDone) return;
      partDone = true;
      clear();
      if (i + 1 < parts.length) speakPart(i + 1);
      else finish();
    };
    try {
      const synth = window.speechSynthesis;
      if (i === 0) synth.cancel();
      // A voice left paused (a known Chrome state) would never start.
      if (synth.paused) synth.resume();
      const u = new SpeechSynthesisUtterance(speakable(part));
      held.clear();
      held.add(u);
      if (lang) u.lang = lang;
      const startedAt = Date.now();
      let started = false;
      u.onstart = () => {
        started = true;
      };
      u.onend = next;
      u.onerror = next;
      const hasVoices = typeof synth.getVoices === 'function' && synth.getVoices().length > 0;
      const timeoutMs = hasVoices ? speechFallbackMs(part) : Math.min(600, Math.max(150, part.length * 10));
      const capMs = speechHardCapMs(part);
      const onTimeout = () => {
        timer = null;
        if (done || partDone) return;
        // Keep waiting while the line plays or is queued, and while it hasn't started at all: a
        // cold speech engine, or one shared with other apps, can hold a line back for seconds
        // with both flags false. Go on early only when it started and went quiet without onend.
        let busy = false;
        try {
          busy = synth.speaking || synth.pending;
        } catch {
          // Treat as idle.
        }
        if ((busy || !started) && Date.now() - startedAt < capMs) {
          timer = setTimeout(onTimeout, Math.min(SPEAKING_POLL_MS, capMs - (Date.now() - startedAt)));
          return;
        }
        // Out of patience with a line still playing or never started: stop it, so it can't talk
        // over the microphone that opens next.
        if (busy || !started) synth.cancel();
        next();
      };
      timer = setTimeout(onTimeout, timeoutMs);
      synth.speak(u);
    } catch {
      clear();
      timer = setTimeout(finish, 0);
    }
  };
  speakPart(0);
  return cancel;
}