import { describe, expect, it } from 'vitest';
import { pointToScreenPos } from './geometry';

describe('pointToScreenPos', () => {
  it('maps coordinates in a square rect and excludes out-of-bounds', () => {
    const rect = { left: 0, top: 0, width: 80, height: 80 };
    expect(pointToScreenPos(5, 5, rect)).toEqual({ col: 0, row: 0 });
    expect(pointToScreenPos(79, 79, rect)).toEqual({ col: 7, row: 7 });
    expect(pointToScreenPos(80, 5, rect)).toBeNull();
  });

  it('accounts for letterboxing in a wide rect', () => {
    const rect = { left: 0, top: 0, width: 200, height: 100 };
    expect(pointToScreenPos(40, 50, rect)).toBeNull();
    expect(pointToScreenPos(100, 50, rect)).toEqual({ col: 4, row: 4 });
    expect(pointToScreenPos(51, 1, rect)).toEqual({ col: 0, row: 0 });
  });
});
