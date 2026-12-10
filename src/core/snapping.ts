/**
 * Snapping for the plan editor. Priority: an existing wall end, then a clean angle with a
 * rounded length, then the grid. Each result says what it snapped to so the UI can show it.
 */
import { angleOf, dist, projectOnSegment, type Vec2 } from './geometry';
import type { Wall } from './plan';

export type SnapKind = 'vertex' | 'wall' | 'angle' | 'grid' | 'none';

export interface SnapResult {
  point: Vec2;
  kind: SnapKind;
}

export interface SnapOptions {
  /** Grid step in metres (0 disables the grid). */
  grid: number;
  /** Capture radius for vertices and walls, in metres (depends on zoom). */
  radius: number;
  /** Angle step in degrees for wall direction (0 disables). */
  angleStep: number;
  /** Tolerance in degrees within which the angle snaps. */
  angleTolerance: number;
  /** Length rounding step in metres while drawing from an anchor. */
  lengthStep: number;
}

export const DEFAULT_SNAP: SnapOptions = {
  grid: 0.1,
  radius: 0.25,
  angleStep: 15,
  angleTolerance: 4,
  lengthStep: 0.05,
};

export function snapToGrid(p: Vec2, step: number): Vec2 {
  if (step <= 0) return { ...p };
  const r = (x: number) => Math.round(x / step) * step;
  // Normalise -0 and floating noise.
  return { x: +r(p.x).toFixed(6) + 0, y: +r(p.y).toFixed(6) + 0 };
}

export function nearestVertex(p: Vec2, vertices: readonly Vec2[], radius: number): Vec2 | null {
  let best: Vec2 | null = null;
  let bd = radius;
  for (const q of vertices) {
    const d = dist(p, q);
    if (d <= bd) {
      bd = d;
      best = q;
    }
  }
  return best ? { ...best } : null;
}

export function nearestWall(
  p: Vec2,
  walls: readonly Wall[],
  radius: number,
): { wall: Wall; point: Vec2; t: number; distance: number } | null {
  let best: { wall: Wall; point: Vec2; t: number; distance: number } | null = null;
  for (const wall of walls) {
    const r = projectOnSegment(p, wall.a, wall.b);
    if (r.distance <= radius && (!best || r.distance < best.distance)) best = { wall, ...r };
  }
  return best;
}

/**
 * Snap the direction from `anchor` to `p` to the nearest multiple of `step` degrees when it is
 * within `tolerance`, and round the length to `lengthStep`. Returns null if the angle is not close.
 */
export function snapAngle(
  anchor: Vec2,
  p: Vec2,
  step: number,
  tolerance: number,
  lengthStep: number,
): Vec2 | null {
  if (step <= 0) return null;
  const ang = (angleOf(anchor, p) * 180) / Math.PI;
  const snapped = Math.round(ang / step) * step;
  if (Math.abs(ang - snapped) > tolerance) return null;
  let l = dist(anchor, p);
  if (lengthStep > 0) l = Math.max(lengthStep, Math.round(l / lengthStep) * lengthStep);
  const rad = (snapped * Math.PI) / 180;
  const fix = (x: number) => +x.toFixed(6) + 0;
  return { x: fix(anchor.x + Math.cos(rad) * l), y: fix(anchor.y + Math.sin(rad) * l) };
}

/** Full snapping pipeline used while drawing or dragging a wall end. */
export function snapPoint(
  p: Vec2,
  ctx: { anchor: Vec2 | null; vertices: readonly Vec2[]; walls: readonly Wall[] },
  opts: SnapOptions = DEFAULT_SNAP,
): SnapResult {
  const vtx = nearestVertex(p, ctx.vertices, opts.radius);
  if (vtx) return { point: vtx, kind: 'vertex' };
  if (ctx.anchor) {
    const a = snapAngle(ctx.anchor, p, opts.angleStep, opts.angleTolerance, opts.lengthStep);
    if (a) return { point: a, kind: 'angle' };
  }
  const w = nearestWall(p, ctx.walls, opts.radius * 0.6);
  if (w && w.t > 0.02 && w.t < 0.98) return { point: w.point, kind: 'wall' };
  if (opts.grid > 0) return { point: snapToGrid(p, opts.grid), kind: 'grid' };
  return { point: { ...p }, kind: 'none' };
}

/** Snap a rotation to `stepDeg` degrees (used for furniture with Shift held). */
export function snapRotation(rad: number, stepDeg = 15): number {
  const step = (stepDeg * Math.PI) / 180;
  const tau = Math.PI * 2;
  return ((((Math.round(rad / step) * step) % tau) + tau) % tau) + 0;
}
