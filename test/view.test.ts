import { describe, expect, it } from 'vitest';
import { MAX_SCALE, MIN_SCALE, fitView, gridStep, pan, toScreen, toWorld, zoomAt } from '../src/core/view';

describe('view', () => {
  const v = { scale: 50, ox: 100, oy: 20 };

  it('round-trips world and screen points', () => {
    const s = toScreen(v, { x: 2, y: 3 });
    expect(s).toEqual({ x: 200, y: 170 });
    expect(toWorld(v, s)).toEqual({ x: 2, y: 3 });
  });

  it('zooms about a fixed point', () => {
    const at = { x: 300, y: 200 };
    const before = toWorld(v, at);
    const z = zoomAt(v, at, 2);
    expect(z.scale).toBe(100);
    const after = toWorld(z, at);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('clamps the zoom', () => {
    expect(zoomAt(v, { x: 0, y: 0 }, 1000).scale).toBe(MAX_SCALE);
    expect(zoomAt(v, { x: 0, y: 0 }, 0.0001).scale).toBe(MIN_SCALE);
  });

  it('pans', () => {
    expect(pan(v, 5, -5)).toEqual({ scale: 50, ox: 105, oy: 15 });
  });

  it('fits content into the viewport', () => {
    const f = fitView(
      [
        { x: 0, y: 0 },
        { x: 10, y: 5 },
      ],
      1100,
      700,
      50,
    );
    expect(f.scale).toBe(100);
    expect(toScreen(f, { x: 5, y: 2.5 })).toEqual({ x: 550, y: 350 });
  });

  it('falls back for an empty plan', () => {
    expect(fitView([], 800, 600)).toEqual({ scale: 60, ox: 400, oy: 300 });
  });

  it('picks a readable grid step', () => {
    expect(gridStep(400)).toBe(0.05);
    expect(gridStep(60)).toBe(0.25);
    expect(gridStep(13)).toBe(2);
    expect(gridStep(1)).toBe(10);
  });
});
