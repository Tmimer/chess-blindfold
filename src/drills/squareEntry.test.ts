import { describe, expect, it } from 'vitest';
import { EMPTY_ENTRY, formatEntry, pressEntryKey } from './squareEntry';

describe('squareEntry', () => {
  it('accepts file then rank and clears state', () => {
    const r1 = pressEntryKey(EMPTY_ENTRY, 'e');
    expect(r1).toEqual({ state: { file: 'e' }, square: null });
    const r2 = pressEntryKey(r1.state, '4');
    expect(r2).toEqual({ state: EMPTY_ENTRY, square: 'e4' });
  });

  it('ignores a rank when no file is pending', () => {
    expect(pressEntryKey(EMPTY_ENTRY, '4')).toEqual({ state: EMPTY_ENTRY, square: null });
  });

  it('replaces a pending file when a second file is pressed', () => {
    const r1 = pressEntryKey(EMPTY_ENTRY, 'e');
    const r2 = pressEntryKey(r1.state, 'd');
    const r3 = pressEntryKey(r2.state, '5');
    expect(r3).toEqual({ state: EMPTY_ENTRY, square: 'd5' });
  });

  it('clears on Backspace and Escape', () => {
    const pending = pressEntryKey(EMPTY_ENTRY, 'c').state;
    expect(pressEntryKey(pending, 'Backspace')).toEqual({ state: EMPTY_ENTRY, square: null });
    expect(pressEntryKey(pending, 'Escape')).toEqual({ state: EMPTY_ENTRY, square: null });
  });

  it('handles uppercase file keys and ignores other keys', () => {
    const r1 = pressEntryKey(EMPTY_ENTRY, 'E');
    expect(r1).toEqual({ state: { file: 'e' }, square: null });
    expect(pressEntryKey(r1.state, 'x')).toEqual({ state: { file: 'e' }, square: null });
    expect(pressEntryKey(r1.state, 'Enter')).toEqual({ state: { file: 'e' }, square: null });
  });

  it('formats the entry buffer', () => {
    expect(formatEntry(EMPTY_ENTRY)).toBe('__');
    expect(formatEntry({ file: 'e' })).toBe('e_');
  });
});
