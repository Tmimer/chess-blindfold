import { describe, expect, it } from 'vitest';
import { isPerfectAudit, pastedName } from './replay';
import { START_FEN } from '../engine/blindGame';
import { parsePgnGames } from '../engine/repertoire';
import { moveListText, moverOfPly, pendingStop, replayPlan } from './replay';

const OPERA = parsePgnGames(`[White "Morphy"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`)[0]!;

describe('replayPlan', () => {
  it('audits every N moves and asks a candidate after every other audit, for the followed side', () => {
    expect(OPERA.moves).toHaveLength(33);
    const w = replayPlan(OPERA, 'w', 5);
    expect(w.audits).toEqual([9, 19, 29]);
    expect(w.candidates).toEqual([10, 30]); // after ply 9 White moves next (ply 10)
    const b = replayPlan(OPERA, 'b', 5);
    expect(b.candidates).toEqual([11, 31]); // Black's next move
    expect(w.fens).toHaveLength(34);
    expect(w.fens[0]).toBe(START_FEN);
  });

  it('drops a candidate past the end of the game', () => {
    const short = { ...OPERA, moves: OPERA.moves.slice(0, 12) };
    expect(replayPlan(short, 'b', 5).candidates).toEqual([11]);
    expect(replayPlan({ ...OPERA, moves: OPERA.moves.slice(0, 11) }, 'b', 5).candidates).toEqual([]);
  });
});

describe('pendingStop', () => {
  const plan = { audits: [9], candidates: [10] };
  it('stops for the audit, then the candidate, then plays on', () => {
    const done = { audits: new Set<number>(), candidates: new Set<number>() };
    expect(pendingStop(plan, 9, done)).toBeNull();
    expect(pendingStop(plan, 10, done)).toEqual({ kind: 'audit', ply: 9 });
    done.audits.add(9);
    expect(pendingStop(plan, 10, done)).toEqual({ kind: 'candidate', ply: 10 });
    done.candidates.add(10);
    expect(pendingStop(plan, 10, done)).toBeNull();
  });
});

describe('moverOfPly / moveListText', () => {
  it('numbers moves, including games that start with Black', () => {
    expect(moveListText(OPERA, 3)).toBe('1. e4 e5 2. Nf3');
    const g = parsePgnGames('[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]\n\n7... Kd7 8. e4 Ke6 *')[0]!;
    expect(moverOfPly(g.startFen, 0)).toBe('b');
    expect(moveListText(g, 3)).toBe('7... Kd7 8. e4 Ke6');
  });
});

describe('audit credit and pasted names (audit 2026-12-19)', () => {
  it('extra pieces lose the credit, also in audits stored before the score counted them', () => {
    const a = { accuracy: 1, phantom: 0, skipped: false };
    expect(isPerfectAudit(a)).toBe(true);
    expect(isPerfectAudit({ ...a, phantom: 2 })).toBe(false);
    expect(isPerfectAudit({ ...a, accuracy: 0.9 })).toBe(false);
    expect(isPerfectAudit({ ...a, skipped: true })).toBe(false);
  });

  it('names pasted games after the first one', () => {
    const game = (White?: string, Black?: string) => ({
      headers: { ...(White ? { White } : {}), ...(Black ? { Black } : {}) } as Record<string, string>,
      startFen: START_FEN,
      moves: [],
    });
    expect(pastedName([game('Morphy', 'Anderssen')])).toBe('Morphy \u2013 Anderssen');
    expect(pastedName([game('Tal'), game('A', 'B'), game()])).toBe('Tal \u2013 ? (+2 more)');
    expect(pastedName([game()])).toBe('Pasted game');
    expect(pastedName([game(), game()])).toBe('Pasted games (2)');
  });
});
