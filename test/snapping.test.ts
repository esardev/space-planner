import { describe, expect, it } from 'vitest';
import * as S from '../src/core/snapping';
import { addRectRoom, emptyPlan, vertices } from '../src/core/plan';

const plan = addRectRoom(emptyPlan(), 4, 3);
const ctx = { anchor: null, vertices: vertices(plan), walls: plan.walls };

describe('snapping', () => {
  it('snaps to a grid', () => {
    expect(S.snapToGrid({ x: 1.234, y: -0.04 }, 0.1)).toEqual({ x: 1.2, y: 0 });
    expect(S.snapToGrid({ x: 1.234, y: 2 }, 0)).toEqual({ x: 1.234, y: 2 });
  });

  it('finds the nearest vertex within a radius', () => {
    expect(S.nearestVertex({ x: 3.9, y: 0.1 }, ctx.vertices, 0.25)).toEqual({ x: 4, y: 0 });
    expect(S.nearestVertex({ x: 2, y: 2 }, ctx.vertices, 0.25)).toBeNull();
  });

  it('finds the nearest wall', () => {
    const w = S.nearestWall({ x: 2, y: 0.1 }, plan.walls, 0.2);
    expect(w?.wall.id).toBe('w1');
    expect(w?.point).toEqual({ x: 2, y: 0 });
    expect(S.nearestWall({ x: 2, y: 1.5 }, plan.walls, 0.2)).toBeNull();
  });

  it('snaps angle and rounds length', () => {
    const p = S.snapAngle({ x: 0, y: 0 }, { x: 2.02, y: 0.06 }, 15, 4, 0.05);
    expect(p).toEqual({ x: 2, y: 0 });
    expect(S.snapAngle({ x: 0, y: 0 }, { x: 2, y: 0.2 }, 15, 4, 0.05)).toBeNull();
    expect(S.snapAngle({ x: 0, y: 0 }, { x: 2, y: 0 }, 0, 4, 0.05)).toBeNull();
    expect(S.snapAngle({ x: 0, y: 0 }, { x: 1.33, y: 0 }, 15, 4, 0)).toEqual({ x: 1.33, y: 0 });
    const diag = S.snapAngle({ x: 0, y: 0 }, { x: 1, y: 1.02 }, 45, 4, 0.05)!;
    expect(diag.x).toBeCloseTo(diag.y);
  });

  it('runs the pipeline in priority order', () => {
    expect(S.snapPoint({ x: 3.95, y: 0.05 }, ctx).kind).toBe('vertex');
    expect(S.snapPoint({ x: 2.53, y: 2.01 }, { ...ctx, anchor: { x: 0.5, y: 2 } }).kind).toBe('angle');
    expect(S.snapPoint({ x: 2.03, y: 0.08 }, ctx)).toEqual({ point: { x: 2.03, y: 0 }, kind: 'wall' });
    expect(S.snapPoint({ x: 1.23, y: 1.48 }, ctx)).toEqual({ point: { x: 1.2, y: 1.5 }, kind: 'grid' });
    expect(S.snapPoint({ x: 1.23, y: 1.48 }, ctx, { ...S.DEFAULT_SNAP, grid: 0 }).kind).toBe('none');
  });

  it('snaps rotations', () => {
    expect(S.snapRotation(0.27)).toBeCloseTo(Math.PI / 12);
    expect(S.snapRotation(-Math.PI / 2, 90)).toBeCloseTo((3 * Math.PI) / 2);
  });
});
