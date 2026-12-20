import { describe, expect, it } from 'vitest';
import { boardConfigKey, toConfig, type ChessBoardProps } from './boardConfig';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const base: ChessBoardProps = { fen: START, orientation: 'white' };
const dests = () => new Map([['e2', ['e3', 'e4']] as const, ['g1', ['f3', 'h3']] as const]);

describe('boardConfigKey (P2-4: update the board only when its config changes)', () => {
  it('is equal for equal props, even with fresh Map and array instances', () => {
    const a = toConfig({ ...base, movable: { color: 'white', dests: dests() }, lastMove: ['e2', 'e4'] });
    const b = toConfig({ ...base, movable: { color: 'white', dests: dests() }, lastMove: ['e2', 'e4'] });
    expect(boardConfigKey(a)).toBe(boardConfigKey(b));
  });

  it('changes with the position, the side, the marks, the legal moves and interactivity', () => {
    const k = (p: ChessBoardProps) => boardConfigKey(toConfig(p));
    const ref = k({ ...base, movable: { color: 'white', dests: dests() } });
    expect(k({ ...base, fen: START.replace(' w ', ' b '), movable: { color: 'white', dests: dests() } })).not.toBe(ref);
    expect(k({ ...base, orientation: 'black', movable: { color: 'white', dests: dests() } })).not.toBe(ref);
    expect(k({ ...base, marks: { e4: 'target' }, movable: { color: 'white', dests: dests() } })).not.toBe(ref);
    expect(k({ ...base, movable: { color: 'white', dests: new Map([['e2', ['e4']]]) } })).not.toBe(ref);
    expect(k(base)).not.toBe(ref);
  });
});

describe('toConfig', () => {
  it('is view-only without movable or onSquareSelect', () => {
    expect(toConfig(base).viewOnly).toBe(true);
    expect(toConfig({ ...base, onSquareSelect: () => {} }).viewOnly).toBe(false);
    expect(toConfig({ ...base, movable: { color: 'white', dests: dests() } }).viewOnly).toBe(false);
  });

  it('a faded board shows no drag ghost or destination dots; the empty board no last move', () => {
    for (const visibility of ['disks', 'pawns', 'empty'] as const) {
      const c = toConfig({ ...base, visibility, movable: { color: 'white', dests: dests() }, lastMove: ['e2', 'e4'] });
      expect(c.draggable?.showGhost, visibility).toBe(false);
      expect(c.movable?.showDests, visibility).toBe(false);
      expect(c.lastMove, visibility).toEqual(visibility === 'empty' ? undefined : ['e2', 'e4']);
    }
    expect(toConfig({ ...base, movable: { color: 'white', dests: dests() } }).movable?.showDests).toBe(true);
  });
});
