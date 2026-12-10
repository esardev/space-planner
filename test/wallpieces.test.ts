import { describe, expect, it } from 'vitest';
import { piecesArea, wallPieces } from '../src/core/wallpieces';
import type { Opening } from '../src/core/plan';

const op = (offset: number, width: number, sill: number, height: number): Opening => ({
  id: 'o',
  wallId: 'w',
  kind: sill > 0 ? 'window' : 'door',
  offset,
  width,
  height,
  sill,
});

describe('wallPieces', () => {
  it('returns one full box for a wall without openings', () => {
    expect(wallPieces(4, 2.6, [])).toEqual([{ from: 0, to: 4, bottom: 0, top: 2.6 }]);
  });

  it('extends both ends for corners', () => {
    expect(wallPieces(4, 2.6, [], 0.075)).toEqual([{ from: -0.075, to: 4.075, bottom: 0, top: 2.6 }]);
  });

  it('leaves a lintel above a door and no sill', () => {
    const p = wallPieces(4, 2.6, [op(2, 1, 0, 2.1)]);
    expect(p).toEqual([
      { from: 0, to: 1.5, bottom: 0, top: 2.6 },
      { from: 1.5, to: 2.5, bottom: 2.1, top: 2.6 },
      { from: 2.5, to: 4, bottom: 0, top: 2.6 },
    ]);
  });

  it('leaves a sill and a lintel around a window', () => {
    const p = wallPieces(4, 2.6, [op(2, 1.2, 0.9, 1.3)]);
    expect(p).toHaveLength(4);
    expect(p[1]).toEqual({ from: 1.4, to: 2.6, bottom: 0, top: 0.9 });
    expect(p[2]!.bottom).toBeCloseTo(2.2);
  });

  it('handles a full-height opening and sorts openings', () => {
    const p = wallPieces(5, 2, [op(4, 1, 0, 2), op(1, 1, 0, 2)]);
    expect(p.map((x) => [x.from, x.to])).toEqual([
      [0, 0.5],
      [1.5, 3.5],
      [4.5, 5],
    ]);
  });

  it('computes the solid area', () => {
    const p = wallPieces(4, 2.5, [op(2, 1, 0, 2)]);
    expect(piecesArea(p)).toBeCloseTo(4 * 2.5 - 2);
  });

  it('ignores openings outside the wall', () => {
    expect(wallPieces(2, 2, [op(5, 1, 0, 2)])).toHaveLength(1);
  });

  it('copes with overlapping openings', () => {
    const p = wallPieces(4, 2, [op(1.5, 1, 0, 2), op(2, 1, 0, 2)]);
    expect(p.map((x) => [x.from, x.to])).toEqual([
      [0, 1],
      [2.5, 4],
    ]);
  });
});
