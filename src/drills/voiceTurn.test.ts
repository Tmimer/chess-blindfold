// ROUND 12 ACCEPTANCE SPEC (written by Claude). Do not edit.
import { describe, expect, it } from 'vitest';
import { IDLE, MAX_CONFIRM_ATTEMPTS, confirmPrompt, voiceTurnReducer, type VoiceTurnAction, type VoiceTurnState } from './voiceTurn';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// Knights on b1 and f3 can both reach d2.
const TWO_KNIGHTS = 'rnbqkbnr/pppppppp/8/8/8/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 1';

const run = (s: VoiceTurnState, ...a: VoiceTurnAction[]) => a.reduce(voiceTurnReducer, s);
const heard = (fen: string, ...alternatives: string[]): VoiceTurnAction => ({ type: 'heard', fen, alternatives });
const listen: VoiceTurnAction = { type: 'listen' };

describe('voiceTurnReducer', () => {
  it('accepts a clear move', () => {
    const s = run(IDLE, listen, heard(START, 'e four'));
    expect(s).toMatchObject({ phase: 'accepted', heard: 'e four', move: { uci: 'e2e4', san: 'e4' } });
  });

  it('rejects nonsense, and can listen again', () => {
    const s = run(IDLE, listen, heard(START, 'banana'));
    expect(s).toEqual({ phase: 'rejected', heard: 'banana', reason: 'none' });
    expect(run(s, listen)).toEqual({ phase: 'listening' });
  });

  it('asks which knight, then takes yes / ordinals / a fuller move', () => {
    const asking = run(IDLE, listen, heard(TWO_KNIGHTS, 'knight d2'));
    expect(asking.phase).toBe('confirm');
    if (asking.phase !== 'confirm') return;
    expect(asking.options.map((o) => o.san)).toEqual(['Nbd2', 'Nfd2']);
    expect(asking.attempts).toBe(0);
    expect(run(asking, heard(TWO_KNIGHTS, 'yes'))).toMatchObject({ phase: 'accepted', move: { uci: 'b1d2' } });
    expect(run(asking, heard(TWO_KNIGHTS, 'the second one'))).toMatchObject({ phase: 'accepted', move: { uci: 'f3d2' } });
    expect(run(asking, heard(TWO_KNIGHTS, 'knight f d2'))).toMatchObject({ phase: 'accepted', move: { uci: 'f3d2' } });
    expect(run(asking, heard(TWO_KNIGHTS, 'no'))).toEqual({ phase: 'rejected', heard: 'no', reason: 'cancelled' });
  });

  it('gives up after repeated unclear replies', () => {
    const asking = run(IDLE, listen, heard(TWO_KNIGHTS, 'knight d2'));
    const once = run(asking, heard(TWO_KNIGHTS, 'banana'));
    expect(once).toMatchObject({ phase: 'confirm', attempts: 1, heard: 'banana' });
    expect(MAX_CONFIRM_ATTEMPTS).toBe(2);
    expect(run(once, heard(TWO_KNIGHTS, 'pineapple'))).toEqual({ phase: 'rejected', heard: 'pineapple', reason: 'none' });
    // a legal move that is not one of the options does not count as an answer
    expect(run(asking, heard(TWO_KNIGHTS, 'e4'))).toMatchObject({ phase: 'confirm', attempts: 1 });
  });

  it('ignores late results and cancels from anywhere', () => {
    expect(run(IDLE, heard(START, 'e4'))).toBe(IDLE);
    const accepted = run(IDLE, listen, heard(START, 'e4'));
    expect(run(accepted, heard(START, 'd4'))).toBe(accepted);
    expect(run(IDLE, listen, { type: 'cancel' })).toEqual(IDLE);
    expect(run(IDLE, listen, listen)).toEqual({ phase: 'listening' });
  });
});

describe('confirmPrompt', () => {
  it('reads the options with the narrator voice', () => {
    const o = (san: string, uci: string) => ({ san, uci, distance: 0 });
    expect(confirmPrompt([o('Nbd2', 'b1d2'), o('Nfd2', 'f3d2')])).toBe('Did you mean Knight b d2 or Knight f d2?');
    expect(confirmPrompt([o('Rad1', 'a1d1'), o('Rfd1', 'f1d1'), o('Qd1', 'e2d1')])).toBe(
      'Did you mean Rook a d1, Rook f d1 or Queen d1?',
    );
  });
});
