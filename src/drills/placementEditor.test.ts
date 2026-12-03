// ROUND 9 ACCEPTANCE SPEC (written by Claude). Do not edit.
import { describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, createEditor, editorReducer, pieceCounts, type EditorAction, type EditorState } from './placementEditor';

const run = (s: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, s);

describe('editorReducer', () => {
  it('places, replaces and toggles', () => {
    let s = run(createEditor('wN'), { type: 'tap', square: 'f3' });
    expect(s.placed).toEqual({ f3: 'wN' });
    s = run(s, { type: 'brush', brush: 'bB' }, { type: 'tap', square: 'f3' });
    expect(s.placed).toEqual({ f3: 'bB' });
    s = run(s, { type: 'tap', square: 'f3' });
    expect(s.placed).toEqual({});
    expect(s.history).toHaveLength(3);
  });

  it('brush changes are not history', () => {
    const s = run(createEditor(), { type: 'brush', brush: 'bQ' });
    expect(s.brush).toBe('bQ');
    expect(s.history).toEqual([]);
  });

  it('pawns cannot go on the first or last rank', () => {
    const s = run(createEditor('wP'), { type: 'tap', square: 'e8' }, { type: 'brush', brush: 'bP' }, { type: 'tap', square: 'a1' });
    expect(s.placed).toEqual({});
    expect(s.history).toEqual([]);
  });

  it('one king per colour: placing again moves it', () => {
    const s = run(
      createEditor('wK'),
      { type: 'tap', square: 'e1' },
      { type: 'tap', square: 'g1' },
      { type: 'brush', brush: 'bK' },
      { type: 'tap', square: 'g8' },
    );
    expect(s.placed).toEqual({ g1: 'wK', g8: 'bK' });
  });

  it('erase, undo and clear', () => {
    let s = run(createEditor('wR'), { type: 'tap', square: 'a1' }, { type: 'tap', square: 'h1' });
    s = run(s, { type: 'brush', brush: 'erase' }, { type: 'tap', square: 'a1' }, { type: 'tap', square: 'a1' });
    expect(s.placed).toEqual({ h1: 'wR' });
    expect(s.history).toHaveLength(3); // the second erase on an empty square is a no-op
    s = run(s, { type: 'undo' });
    expect(s.placed).toEqual({ a1: 'wR', h1: 'wR' });
    s = run(s, { type: 'clear' });
    expect(s.placed).toEqual({});
    const again = run(s, { type: 'clear' });
    expect(again.history).toHaveLength(s.history.length);
    expect(run(createEditor(), { type: 'undo' })).toEqual(createEditor());
  });

  it('caps history and never mutates', () => {
    const start = createEditor('wN');
    const frozen = JSON.stringify(start);
    let s = start;
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) s = editorReducer(s, { type: 'tap', square: i % 2 ? 'c3' : 'f3' });
    expect(s.history).toHaveLength(HISTORY_LIMIT);
    expect(JSON.stringify(start)).toBe(frozen);
  });
});

describe('pieceCounts', () => {
  it('counts codes on the board', () => {
    expect(pieceCounts({ a2: 'wP', b2: 'wP', e1: 'wK', e8: 'bK' })).toEqual({ wP: 2, wK: 1, bK: 1 });
    expect(pieceCounts({})).toEqual({});
  });
});
