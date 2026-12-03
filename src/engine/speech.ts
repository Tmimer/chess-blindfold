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

export function speak(text: string): void {
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  } catch {
    // Ignore speech synthesis errors in restricted browser environments.
  }
}
