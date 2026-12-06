import { describe, expect, it } from 'vitest';
import { parseBackup } from '../db/backup';
import { DEFAULT_SETTINGS } from '../db/schema';
import { START_FEN } from './blindGame';
import { WEAKEST_QUADRANT, busiestQuadrant, weakestQuadrant, type PastAudit } from './repertoire';

const audit = (quadrant: string, accuracy: number, skipped = false): PastAudit => ({ quadrant, accuracy, skipped });

describe('weakestQuadrant', () => {
  it('with no history, asks an unexplored quadrant: most pieces, own side first', () => {
    expect(weakestQuadrant(START_FEN, 'w', [])).toBe('white_queenside');
    expect(weakestQuadrant(START_FEN, 'b', [])).toBe('black_queenside');
  });

  it('asks never-audited quadrants before audited ones', () => {
    const past = [audit('white_queenside', 1), audit('white_kingside', 0.5)];
    expect(weakestQuadrant(START_FEN, 'w', past)).toBe('black_queenside');
  });

  it('picks the lowest mean accuracy once all are audited', () => {
    const past = [
      audit('white_queenside', 1),
      audit('white_kingside', 0.5),
      audit('black_queenside', 0.9),
      audit('black_kingside', 0.8),
    ];
    expect(weakestQuadrant(START_FEN, 'w', past)).toBe('white_kingside');
  });

  it('counts a skipped audit as 0', () => {
    const past = [
      audit('white_queenside', 0.6),
      audit('white_kingside', 1, true),
      audit('black_queenside', 0.9),
      audit('black_kingside', 0.8),
    ];
    expect(weakestQuadrant(START_FEN, 'w', past)).toBe('white_kingside');
  });

  it('only the last window audits of a quadrant count', () => {
    const past = [
      audit('white_queenside', 0), // old, falls out of the window
      ...Array.from({ length: WEAKEST_QUADRANT.window }, () => audit('white_queenside', 1)),
      audit('white_kingside', 0.9),
      audit('black_queenside', 0.9),
      audit('black_kingside', 0.9),
    ];
    expect(weakestQuadrant(START_FEN, 'w', past)).toBe('white_kingside');
  });

  it('skips quadrants with too few pieces, and falls back to the busiest when none qualify', () => {
    // White: Kg1, Rf1, g2, h2. Black: Kg8 only, plus a lone a7 pawn.
    const fen = '6k1/p7/8/8/8/8/6PP/5RK1 w - - 0 1';
    expect(weakestQuadrant(fen, 'w', [audit('white_kingside', 1)])).toBe('white_kingside');
    const bare = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    expect(weakestQuadrant(bare, 'w', [])).toBe(busiestQuadrant(bare, 'w'));
  });
});

describe('replayAuditMode setting', () => {
  it('defaults to weakest and survives a backup round trip', () => {
    expect(DEFAULT_SETTINGS.replayAuditMode).toBe('weakest');
    const file = { app: 'blindfold-trainer', schema: 1, attempts: [], sessions: [], settings: { ...DEFAULT_SETTINGS, replayAuditMode: 'busiest' } };
    const r = parseBackup(file);
    expect(r.ok && r.data.settings?.replayAuditMode).toBe('busiest');
    const bad = parseBackup({ ...file, settings: { ...DEFAULT_SETTINGS, replayAuditMode: 'random' } });
    expect(bad.ok && bad.data.settings).toBeNull();
  });
});
