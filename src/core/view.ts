/**
 * The 2D editor camera: metres ↔ screen pixels, zoom about a point, fit to content.
 */
import { bounds, type Vec2 } from './geometry';

export interface View {
  /** Pixels per metre. */
  scale: number;
  /** Screen position of the world origin, in CSS pixels. */
  ox: number;
  oy: number;
}

export const MIN_SCALE = 12;
export const MAX_SCALE = 600;

export const toScreen = (v: View, p: Vec2): Vec2 => ({ x: v.ox + p.x * v.scale, y: v.oy + p.y * v.scale });
export const toWorld = (v: View, s: Vec2): Vec2 => ({ x: (s.x - v.ox) / v.scale, y: (s.y - v.oy) / v.scale });

/** Zoom by `factor` keeping the world point under screen point `at` fixed. */
export function zoomAt(v: View, at: Vec2, factor: number): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
  const w = toWorld(v, at);
  return { scale, ox: at.x - w.x * scale, oy: at.y - w.y * scale };
}

export const pan = (v: View, dx: number, dy: number): View => ({ ...v, ox: v.ox + dx, oy: v.oy + dy });

/** Fit the points into a width×height viewport with `pad` pixels of margin. */
export function fitView(points: readonly Vec2[], width: number, height: number, pad = 48): View {
  if (points.length === 0 || width <= 0 || height <= 0) return { scale: 60, ox: width / 2, oy: height / 2 };
  const b = bounds(points);
  const w = Math.max(b.max.x - b.min.x, 1);
  const h = Math.max(b.max.y - b.min.y, 1);
  const scale = Math.min(
    MAX_SCALE,
    Math.max(MIN_SCALE, Math.min((width - 2 * pad) / w, (height - 2 * pad) / h)),
  );
  const cx = (b.min.x + b.max.x) / 2;
  const cy = (b.min.y + b.max.y) / 2;
  return { scale, ox: width / 2 - cx * scale, oy: height / 2 - cy * scale };
}

/** A grid step (metres) that keeps grid lines at least `minPx` apart at this zoom. */
export function gridStep(scale: number, minPx = 14): number {
  for (const s of [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10]) if (s * scale >= minPx) return s;
  return 10;
}
