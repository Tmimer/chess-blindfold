import { describe, expect, it } from 'vitest';
import { START_FEN } from '../engine/blindGame';
import { WEAKEST_QUADRANT, busiestQuadrant, weakestQuadrant, type PastAudit } from '../engine/repertoire';
import { chooseAuditQuadrant } from './replay';

const audit = (quadrant: string, accuracy: number, skipped = false): PastAudit => ({ quadrant, accuracy, skipped });

describe('chooseAuditQuadrant', () => {
  it('returns busiestQuadrant with reason "Most pieces" when mode is busiest', () => {
    expect(chooseAuditQuadrant(START_FEN, 'w', 'busiest', [])).toEqual({
      quadrant: busiestQuadrant(START_FEN, 'w'),
      reason: 'Most pieces',
    });
    expect(chooseAuditQuadrant(START_FEN, 'b', 'busiest', [audit('black_queenside', 0.1)])).toEqual({
      quadrant: busiestQuadrant(START_FEN, 'b'),
      reason: 'Most pieces',
    });
  });

  it('with weakest (or undefined) and empty pastAudits on START_FEN, returns weakestQuadrant and "Not audited yet"', () => {
    expect(chooseAuditQuadrant(START_FEN, 'w', 'weakest', [])).toEqual({
      quadrant: weakestQuadrant(START_FEN, 'w', []),
      reason: 'Not audited yet',
    });
    expect(chooseAuditQuadrant(START_FEN, 'b', undefined, [])).toEqual({
      quadrant: weakestQuadrant(START_FEN, 'b', []),
      reason: 'Not audited yet',
    });
  });

  it('when 3 quadrants are audited and 1 candidate is unaudited, returns the unaudited one with "Not audited yet"', () => {
    const past = [
      audit('white_queenside', 0.2),
      audit('white_kingside', 0.4),
      audit('black_queenside', 0.6),
    ];
    expect(chooseAuditQuadrant(START_FEN, 'w', 'weakest', past)).toEqual({
      quadrant: 'black_kingside',
      reason: 'Not audited yet',
    });
  });

  it('when all candidate quadrants have >= 1 audit, returns weakestQuadrant with "Your weakest area lately"', () => {
    const past = [
      audit('white_queenside', 1),
      audit('white_kingside', 0.5),
      audit('black_queenside', 0.9),
      audit('black_kingside', 0.8),
    ];
    expect(chooseAuditQuadrant(START_FEN, 'w', 'weakest', past)).toEqual({
      quadrant: weakestQuadrant(START_FEN, 'w', past),
      reason: 'Your weakest area lately',
    });
  });

  it('on a bare endgame FEN (< minPieces in every quadrant), falls back to busiestQuadrant with "Most pieces"', () => {
    const bare = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    expect(WEAKEST_QUADRANT.minPieces).toBeGreaterThan(1);
    expect(chooseAuditQuadrant(bare, 'w', 'weakest', [audit('white_kingside', 0.2)])).toEqual({
      quadrant: busiestQuadrant(bare, 'w'),
      reason: 'Most pieces',
    });
  });
});
