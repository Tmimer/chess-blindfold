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
  let core = san.replace(/[!?]+$/, '');

  let suffix = '';
  if (core.endsWith('#')) {
    suffix = ', checkmate';
    core = core.slice(0, -1);
  } else if (core.endsWith('+')) {
    suffix = ', check';
    core = core.slice(0, -1);
  }

  if (core === 'O-O' || core === '0-0') {
    return `castles kingside${suffix}`;
  }
  if (core === 'O-O-O' || core === '0-0-0') {
    return `castles queenside${suffix}`;
  }

  let promo = '';
  const promoMatch = /=([QRBN])$/.exec(core);
  if (promoMatch) {
    const pieceChar = promoMatch[1];
    const promoName = pieceChar ? PROMO_NAMES[pieceChar] : undefined;
    if (promoName) {
      promo = `, promotes to ${promoName}`;
      core = core.slice(0, -2);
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

export function speak(text: string, lang?: string): void {
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (lang) u.lang = lang;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore speech synthesis errors in restricted browser environments.
  }
}

/**
 * Safety timeout for SpeechSynthesisUtterance when voices are present, long enough for
 * multi-sentence Ray-Casting prompts without hanging forever if an OS browser swallows onend.
 */
export function speechFallbackMs(text: string): number {
  return Math.min(18_000, Math.max(400, text.length * 90));
}

/**
 * Speak text, then invoke onEnd when synthesis finishes or hits a safety timeout
 * (headless browsers often lack TTS voices so onend never fires). Returns cancel().
 */
export function speakThen(text: string, onEnd: () => void, lang?: string): () => void {
  let done = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const finish = () => {
    if (done) return;
    done = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    onEnd();
  };
  const cancel = () => {
    done = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (canSpeak()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation errors.
      }
    }
  };

  if (!canSpeak() || !text.trim()) {
    timer = setTimeout(finish, 0);
    return cancel;
  }

  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (lang) u.lang = lang;
    u.onend = finish;
    u.onerror = finish;
    const hasVoices = typeof window.speechSynthesis.getVoices === 'function' && window.speechSynthesis.getVoices().length > 0;
    const timeoutMs = hasVoices ? speechFallbackMs(text) : Math.min(600, Math.max(150, text.length * 10));
    timer = setTimeout(finish, timeoutMs);
    window.speechSynthesis.speak(u);
  } catch {
    timer = setTimeout(finish, 0);
  }
  return cancel;
}
