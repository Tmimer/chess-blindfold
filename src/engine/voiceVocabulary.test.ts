import { describe, expect, it } from 'vitest';
import { isGiveUp, parseRunCommand, parseStudyCommand } from './commute';
import { parseSpokenCount, parseSpokenRayAnswer, parseSpokenSliderAnswer } from './rayVoice';
import { LIGHT_DARK, YES_NO, parseSpokenChoice, parseSpokenMove, parseSpokenPiece, parseSpokenSquare } from './voice';
import {
  VOICE_VOCABULARY,
  parseVoiceEnginePref,
  resolveVoiceEngine,
  voskGrammar,
  voskTranscript,
} from './voiceVocabulary';

const vocab = new Set(VOICE_VOCABULARY);
/** Fails the test if a phrase uses a word the offline grammar can't produce. */
function say(phrase: string): string {
  for (const w of phrase.split(' ')) expect(vocab.has(w), `"${w}" (in "${phrase}") is not in the grammar`).toBe(true);
  return phrase;
}

const NUMBER = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('offline voice grammar', () => {
  it('is lower-case single words, each once, plus [unk]', () => {
    expect(VOICE_VOCABULARY.length).toBe(vocab.size);
    for (const w of VOICE_VOCABULARY) expect(w).toMatch(/^[a-z']+$/);
    const g = JSON.parse(voskGrammar()) as string[];
    expect(g[g.length - 1]).toBe('[unk]');
    expect(g.slice(0, -1)).toEqual([...VOICE_VOCABULARY]);
  });

  it('every square can be said as a file letter and a number word', () => {
    for (const f of 'abcdefgh') {
      for (let r = 1; r <= 8; r++) expect(parseSpokenSquare(say(`${f} ${NUMBER[r - 1]}`))).toBe(`${f}${r}`);
    }
    expect(parseSpokenSquare(say('echo four'))).toBe('e4');
  });

  it('pieces, moves and castling', () => {
    expect(parseSpokenPiece(say('white knight'))).toBe('wN');
    expect(parseSpokenPiece(say('black pawn'))).toBe('bP');
    expect(parseSpokenPiece(say('empty'))).toBe('empty');
    expect(parseSpokenMove(START, say('knight f three'))).toMatchObject({ status: 'ok', move: { san: 'Nf3' } });
    expect(parseSpokenMove(START, say('e four'))).toMatchObject({ status: 'ok', move: { san: 'e4' } });
    const castle = '4k3/8/8/8/8/8/8/4K2R w K - 0 1';
    expect(parseSpokenMove(castle, say('castles king side'))).toMatchObject({ status: 'ok', move: { san: 'O-O' } });
    expect(parseSpokenMove(castle, say('o o'))).toMatchObject({ status: 'ok', move: { san: 'O-O' } });
  });

  it('yes / no, light / dark, counts and ray answers', () => {
    for (const w of [...YES_NO.yes, ...YES_NO.no].filter((x) => !x.includes(' '))) {
      if (w === 'affirmative' || w === 'negative') continue; // not worth the grammar space
      expect(vocab.has(w), w).toBe(true);
    }
    expect(parseSpokenChoice(say('yes'), YES_NO)).toBe('yes');
    expect(parseSpokenChoice(say('nope'), YES_NO)).toBe('no');
    expect(parseSpokenChoice(say('light'), LIGHT_DARK)).toBe('light');
    expect(parseSpokenChoice(say('dark'), LIGHT_DARK)).toBe('dark');
    expect(parseSpokenCount(say('three'))).toBe(3);
    expect(parseSpokenSliderAnswer(say('never'))).toBe(0);
    expect(parseSpokenRayAnswer(say('none'), 'square_or_none')).toBe('none');
  });

  it('run commands, give up, study start', () => {
    expect(parseRunCommand(say('pause'))).toBe('pause');
    expect(parseRunCommand(say('hold on'))).toBe('pause');
    expect(parseRunCommand(say('resume'))).toBe('resume');
    expect(parseRunCommand(say('carry on'))).toBe('resume');
    expect(parseRunCommand(say('say again'))).toBe('repeat');
    expect(isGiveUp(say("don't know"))).toBe(true);
    expect(isGiveUp(say('give up'))).toBe(true);
    expect(isGiveUp(say('no idea'))).toBe(true);
    expect(parseStudyCommand(say('ready'))).toBe('start');
    expect(parseStudyCommand(say('repeat'))).toBe('repeat');
    say('next first second third');
  });

  it('R37.0: Blindfold Game voice commands are in the grammar', () => {
    say('resign');
    say('move list');
    say('last moves');
  });
});

describe('voskTranscript', () => {
  it('drops [unk] words and averages word confidence', () => {
    const r = voskTranscript({ text: 'e [unk] four', result: [{ conf: 1 }, { conf: 0.5 }, { conf: 0.6 }] })!;
    expect(r.text).toBe('e four');
    expect(r.confidence).toBeCloseTo(0.7, 10);
  });
  it('is null when nothing (or only [unk]) was heard', () => {
    expect(voskTranscript({ text: '' })).toBeNull();
    expect(voskTranscript({ text: '[unk] [unk]' })).toBeNull();
    expect(voskTranscript(null)).toBeNull();
  });
  it('confidence is 0 without word results and stays within 0..1', () => {
    expect(voskTranscript({ text: 'yes' })).toEqual({ text: 'yes', confidence: 0 });
    expect(voskTranscript({ text: 'yes', result: [{ conf: 1.4 }] })!.confidence).toBe(1);
  });
});

describe('resolveVoiceEngine', () => {
  const both = { browser: true, offline: true };
  it('auto prefers the browser recogniser and falls back to offline (Firefox)', () => {
    expect(resolveVoiceEngine('auto', both)).toBe('browser');
    expect(resolveVoiceEngine('auto', { browser: false, offline: true })).toBe('offline');
    expect(resolveVoiceEngine('auto', { browser: false, offline: false })).toBeNull();
  });
  it('an explicit choice wins when available, else the other one', () => {
    expect(resolveVoiceEngine('offline', both)).toBe('offline');
    expect(resolveVoiceEngine('offline', { browser: true, offline: false })).toBe('browser');
    expect(resolveVoiceEngine('browser', { browser: false, offline: true })).toBe('offline');
  });
  it('parses the stored preference, defaulting to auto', () => {
    expect(parseVoiceEnginePref('offline')).toBe('offline');
    expect(parseVoiceEnginePref('browser')).toBe('browser');
    expect(parseVoiceEnginePref(null)).toBe('auto');
    expect(parseVoiceEnginePref('junk')).toBe('auto');
  });
});
