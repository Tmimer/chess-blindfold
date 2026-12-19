// White-box audit (2026-12-19): what the app says, what it understands, and how the microphone
// recovers. All deterministic: no Web Speech, no randomness.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Square } from '../db/schema';
import { parseMoveInput } from './chess';
import { ALL_SQUARES } from './geometry';
import { parseSpokenCount, parseSpokenRayAnswer } from './rayVoice';
import { speakable, splitSpeech, spokenSan } from './speech';
import { createRecognizer, type Recognizer } from './speechRecognition';
import { isFatalVoiceError, restartDelayMs } from './voicePolicy';
import { parseSpokenMove, parseSpokenSquare, tokenize } from './voice';

const heard = (fen: string, said: string | string[]) => {
  const r = parseSpokenMove(fen, said);
  return r.status === 'ok' ? r.move.san : r.status;
};

describe('SAN -> speech', () => {
  it.each([
    ['O-O-O', 'castles queenside'],
    ['O-O-O+', 'castles queenside, check'],
    ['O-O#', 'castles kingside, checkmate'],
    ['Nbd2', 'Knight b d2'],
    ['N1d2', 'Knight 1 d2'],
    ['Qh4xe1', 'Queen h4 takes e1'],
    ['R1xe2+', 'Rook 1 takes e2, check'],
    ['exd6', 'e takes d6'],
    ['exd6 e.p.', 'e takes d6'],
    ['e8=Q+', 'e8, promotes to queen, check'],
    ['e8Q', 'e8, promotes to queen'],
    ['bxa1=N#', 'b takes a1, promotes to knight, checkmate'],
    ['Rxd8++', 'Rook takes d8, check'],
    ['Kxe7!!', 'King takes e7'],
  ])('%s -> "%s"', (san, said) => {
    expect(spokenSan(san)).toBe(said);
  });
});

describe('the a-file is spoken "ay", not "uh"', () => {
  // Measured with Windows' phoneme events: Microsoft David reads "a2" as "uh two".
  it.each([
    ['a2', 'A-2'],
    ['pawn a4, knight b1', 'pawn A-4, knight b1'],
    ['Rook a d1', 'Rook A-d1'],
    ['Rook a a1', 'Rook A-A-1'],
    ['a takes b4', 'A-takes b4'],
    ["Black's third rank, a file.", "Black's third rank, A-file."],
    ['e4 had a white knight.', 'e4 had a white knight.'],
    ['No, e5 has a black pawn.', 'No, e5 has a black pawn.'],
    ['Follow a classic game.', 'Follow a classic game.'],
  ])('%s', (text, out) => {
    expect(speakable(text)).toBe(out);
  });

  it('touches only the a-file', () => {
    for (const sq of ALL_SQUARES) expect(speakable(sq)).toBe(sq[0] === 'a' ? `A-${sq[1]}` : sq);
  });
});

describe('long lines are split before Chrome cuts them off', () => {
  const LIST =
    'White: king g1, queen d1, rook a1, rook f1, bishop c1, bishop c4, knight c3, knight f3, pawn a2, pawn b2, pawn c2, pawn d3. ' +
    'Black: king g8, queen d8, rook a8, rook f8, bishop c5, bishop c8, knight c6, knight f6, pawn a7, pawn b7, pawn c7, pawn d6. Black to play.';

  it('every part is short, nothing is lost, and breaks fall after punctuation', () => {
    const parts = splitSpeech(LIST);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(160);
    expect(parts.join(' ')).toBe(LIST);
    for (const p of parts.slice(0, -1)) expect(p).toMatch(/[.,;:!?]$/);
  });

  it('short lines stay whole; a wall of words still splits between words', () => {
    expect(splitSpeech('Knight takes f7, check')).toEqual(['Knight takes f7, check']);
    expect(splitSpeech('  ')).toEqual([]);
    const words = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
    const parts = splitSpeech(words);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(160);
    expect(parts.join(' ')).toBe(words);
  });
});

describe('speech -> squares: every square in every homophone', () => {
  const FILE_WORDS: Record<string, string[]> = {
    a: ['a', 'A', 'ay', 'alpha'],
    b: ['b', 'be', 'bee', 'bravo'],
    c: ['c', 'see', 'sea', 'charlie'],
    d: ['d', 'dee', 'delta'],
    e: ['e', 'ee', 'echo'],
    f: ['f', 'ef', 'foxtrot'],
    g: ['g', 'gee', 'golf'],
    h: ['h', 'aitch', 'hotel'],
  };
  const RANK_WORDS: Record<string, string[]> = {
    1: ['1', 'one', 'won'],
    2: ['2', 'two', 'too', 'to'],
    3: ['3', 'three', 'tree', 'free'],
    4: ['4', 'four', 'for', 'fore'],
    5: ['5', 'five'],
    6: ['6', 'six', 'sicks'],
    7: ['7', 'seven'],
    8: ['8', 'eight', 'ate'],
  };
  it('all 64', () => {
    let n = 0;
    for (const sq of ALL_SQUARES) {
      for (const f of FILE_WORDS[sq[0]!]!) {
        for (const r of RANK_WORDS[sq[1]!]!) {
          expect(parseSpokenSquare(`${f} ${r}`), `${f} ${r}`).toBe(sq);
          n++;
        }
      }
      expect(parseSpokenSquare(sq.toUpperCase())).toBe(sq);
      expect(parseSpokenSquare(`it's on ${sq}, I think`)).toBe(sq);
    }
    expect(n).toBeGreaterThan(500);
  });
});

describe('speech -> moves', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const CASTLE = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  const CAPTURES = '4k3/8/2n5/1P1p4/4P3/5N2/8/4K3 w - - 0 1';
  const PROMO = '3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1';

  it.each([
    [START, 'night sea free', 'Nc3'],
    [START, 'knight to see three', 'Nc3'],
    [START, 'night eff three', 'Nf3'],
    [START, 'a knight to f3', 'Nf3'],
    [START, 'e for', 'e4'],
    [START, 'be for', 'b4'],
    [START, 'bee fore', 'b4'],
    [CAPTURES, 'e captures d5', 'exd5'],
    [CAPTURES, 'ee takes dee five', 'exd5'],
    [CAPTURES, 'e captured d five', 'exd5'],
    [CAPTURES, 'be takes sea six', 'bxc6'],
    [CAPTURES, 'bee ex c6', 'bxc6'],
    [PROMO, 'e ate queen', 'e8=Q'],
    [PROMO, 'e8 promotes to a knight', 'e8=N'],
    [PROMO, 'e takes d8 underpromotes to rook', 'exd8=R'],
    [PROMO, 'exd8=Q', 'exd8=Q'],
  ])('%#: "%s" %s', (fen, said, san) => {
    expect(heard(fen, said)).toBe(san);
  });

  it('castling long is never heard as castling short', () => {
    for (const said of [
      'castles queenside', 'castle queen side', "castles queen's side", 'castles queens side', 'castle to the queen side',
      "castle on the queen's side", 'queenside castle', 'queen side castling', 'long castle', 'castle long', 'castles long side',
      'O-O-O', '0-0-0', 'o o o', 'OOO', '000', 'oh oh oh',
    ]) {
      expect(heard(CASTLE, said), said).toBe('O-O-O');
    }
    for (const said of [
      'castles', 'castle', 'castling', 'castles kingside', 'castle king side', "castles king's side", 'castle to the king side',
      'short castle', 'castle short side', 'O-O', '0-0', 'OO', '00', 'king g1',
    ]) {
      expect(heard(CASTLE, said), said).toBe('O-O');
    }
  });

  it('a castling call that is not legal is not turned into the other one', () => {
    const shortOnly = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/RN2K2R w KQkq - 0 1';
    expect(heard(shortOnly, "castles queen's side")).not.toBe('O-O');
    expect(heard(shortOnly, 'O-O-O')).not.toBe('O-O');
    expect(heard(shortOnly, 'castles')).toBe('O-O');
    const longOnly = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K1NR w KQkq - 0 1';
    expect(heard(longOnly, 'castles kingside')).not.toBe('O-O-O');
    expect(heard(longOnly, 'castles')).toBe('O-O-O');
  });

  it('en passant', () => {
    const ep = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';
    for (const said of ['e takes d6', 'e takes d6 en passant', 'pawn takes d six en passant']) expect(heard(ep, said), said).toBe('exd6');
  });

  it('"b c4" asks when both the bishop and the b-pawn can go there, and never guesses', () => {
    const both = '4k3/8/8/8/2p5/1P1B4/8/4K3 w - - 0 1';
    expect(heard(both, 'Bc4')).toBe('ambiguous');
    expect(heard(both, 'bishop c4')).not.toBe('bxc4');
    expect(heard(both, 'b takes c4')).toBe('bxc4');
    // With only one of them legal there is nothing to ask.
    expect(heard('4k3/8/8/8/8/3B4/8/4K3 w - - 0 1', 'Bc4')).toBe('Bc4');
  });

  it('what the app says is what it understands, a-file respelling included', () => {
    const fen = 'r3k2r/1P4P1/8/8/1p6/P6P/8/R3K2R w KQkq - 0 1';
    for (const san of ['O-O', 'O-O-O', 'axb4', 'a4', 'bxa8=Q+', 'bxa8=N', 'b8=R+', 'gxh8=Q+', 'Ra2', 'Rd1', 'Rf1', 'Rhg1', 'Ke2']) {
      const legal = parseMoveInput(fen, san);
      if (!legal) continue;
      expect(heard(fen, spokenSan(legal.san)), san).toBe(legal.san);
      expect(heard(fen, speakable(spokenSan(legal.san))), `${san} respelled`).toBe(legal.san);
    }
  });

  it('tokenize is stable on punctuation and case', () => {
    expect(tokenize('E, takes D-5!')).toEqual(tokenize('e takes d5'));
    expect(tokenize('NIGHT F3?')).toEqual(['N', 'f', '3']);
  });
});

describe('spoken counts', () => {
  it('number homophones', () => {
    expect(['won', 'too', 'free', 'fore', 'five'].map((w) => parseSpokenCount(w))).toEqual([1, 2, 3, 4, 5]);
    expect(parseSpokenRayAnswer('sea six', 'square_or_none')).toBe('c6' satisfies Square);
  });
});

describe('restarting the microphone in hands-free mode', () => {
  it('does not loop when nothing can fix itself', () => {
    for (const e of ['not-allowed', 'unsupported', 'audio-capture', 'model-missing'] as const) {
      expect(isFatalVoiceError(e)).toBe(true);
      expect(restartDelayMs(e, 1)).toBeNull();
    }
  });

  it('backs off on network trouble instead of retrying 8 times a second', () => {
    const waits = [1, 2, 3, 4, 5, 6, 10].map((n) => restartDelayMs('network', n)!);
    expect(waits[0]).toBeGreaterThanOrEqual(1000);
    for (let i = 1; i < waits.length; i++) expect(waits[i]).toBeGreaterThanOrEqual(waits[i - 1]!);
    expect(waits.at(-1)).toBeLessThanOrEqual(15_000);
    expect(restartDelayMs('aborted', 4)!).toBeGreaterThan(restartDelayMs('aborted', 1)!);
  });

  it('silence while you think never closes the mic for more than a second', () => {
    for (let n = 1; n < 30; n++) expect(restartDelayMs('no-speech', n)!).toBeLessThanOrEqual(800);
    expect(restartDelayMs(null, 0)).toBeLessThanOrEqual(200);
  });
});

describe('the browser recogniser', () => {
  class FakeSR {
    static last: FakeSR;
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    /** Chrome: 'starting' and 'stopping' both make start() throw. */
    state: 'idle' | 'starting' | 'on' | 'stopping' = 'idle';
    starts = 0;
    constructor() {
      FakeSR.last = this;
    }
    start() {
      if (this.state !== 'idle') throw new Error('InvalidStateError');
      this.state = 'starting';
      this.starts++;
    }
    stop() {
      if (this.state !== 'idle') this.state = 'stopping';
    }
    began() {
      this.state = 'on';
      this.onstart?.();
    }
    ended() {
      this.state = 'idle';
      this.onend?.();
    }
  }

  let rec: Recognizer;
  beforeEach(() => {
    vi.stubGlobal('webkitSpeechRecognition', FakeSR);
    rec = createRecognizer({ continuous: true })!;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a start during a stop is remembered, not lost', () => {
    rec.start();
    rec.stop(); // before onstart: the session never reported itself as listening
    rec.start(); // throws inside: Chrome is still stopping
    expect(FakeSR.last.starts).toBe(1);
    FakeSR.last.ended();
    expect(FakeSR.last.starts).toBe(2);
    FakeSR.last.began();
    expect(rec.listening).toBe(true);
  });

  it('a stop after that cancels the remembered start', () => {
    rec.start();
    rec.stop();
    rec.start();
    rec.stop();
    FakeSR.last.ended();
    expect(FakeSR.last.starts).toBe(1);
  });
});
