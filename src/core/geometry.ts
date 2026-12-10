/**
 * Plain 2D geometry on the floor plane. x grows to the right, y grows "down" the plan
 * (which becomes +z in the 3D scene). Everything is in metres.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export const EPS = 1e-9;

export const v = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const len = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

export function normalize(a: Vec2): Vec2 {
  const l = len(a);
  return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
}

/** Left-hand normal of a direction (rotated +90°). */
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x });

export function rotate(p: Vec2, angle: number, origin: Vec2 = { x: 0, y: 0 }): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c };
}

/** Angle of the vector a→b in radians, in (-π, π]. */
export const angleOf = (a: Vec2, b: Vec2): number => Math.atan2(b.y - a.y, b.x - a.x);

/** Closest point on segment ab to p, with the parameter t in [0, 1]. */
export function projectOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; distance: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  const point = lerp(a, b, t);
  return { point, t, distance: dist(p, point) };
}

/** Signed area by the shoelace formula; positive for counter-clockwise in a y-up frame. */
export function signedArea(poly: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

export const polygonArea = (poly: readonly Vec2[]): number => Math.abs(signedArea(poly));

export function perimeter(poly: readonly Vec2[], closed = true): number {
  let s = 0;
  const n = closed ? poly.length : poly.length - 1;
  for (let i = 0; i < n; i++) s += dist(poly[i]!, poly[(i + 1) % poly.length]!);
  return s;
}

/** Area-weighted centroid; falls back to the vertex mean for degenerate polygons. */
export function centroid(poly: readonly Vec2[]): Vec2 {
  const a = signedArea(poly);
  if (Math.abs(a) < EPS) {
    const n = Math.max(1, poly.length);
    return poly.reduce((acc, p) => ({ x: acc.x + p.x / n, y: acc.y + p.y / n }), { x: 0, y: 0 });
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

/** Even-odd point in polygon test. Points exactly on an edge may go either way. */
export function pointInPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Proper or touching intersection of segments ab and cd. Returns the point, or null. */
export function segmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < EPS) return null; // parallel or collinear: treated as no single crossing
  const t = cross(sub(c, a), s) / den;
  const u = cross(sub(c, a), r) / den;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return lerp(a, b, t);
}

/** Corners of a rectangle of size w×d centred on c and rotated by `rot` (radians), counter-clockwise order. */
export function rectCorners(c: Vec2, w: number, d: number, rot: number): Vec2[] {
  const hw = w / 2;
  const hd = d / 2;
  return [v(-hw, -hd), v(hw, -hd), v(hw, hd), v(-hw, hd)].map((p) => add(rotate(p, rot), c));
}

/** Axis-aligned bounds of a point set. */
export function bounds(points: readonly Vec2[]): { min: Vec2; max: Vec2 } {
  if (points.length === 0) return { min: v(0, 0), max: v(0, 0) };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { min: v(minX, minY), max: v(maxX, maxY) };
}

/**
 * Separating axis test for two convex polygons. Returns the overlap depth along the
 * least-penetration axis (0 when they only touch or are apart).
 */
export function convexOverlap(a: readonly Vec2[], b: readonly Vec2[]): number {
  let best = Infinity;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const axis = normalize(perp(sub(q, p)));
      if (len(axis) < EPS) continue;
      let aMin = Infinity;
      let aMax = -Infinity;
      for (const x of a) {
        const k = dot(x, axis);
        aMin = Math.min(aMin, k);
        aMax = Math.max(aMax, k);
      }
      let bMin = Infinity;
      let bMax = -Infinity;
      for (const x of b) {
        const k = dot(x, axis);
        bMin = Math.min(bMin, k);
        bMax = Math.max(bMax, k);
      }
      const o = Math.min(aMax, bMax) - Math.max(aMin, bMin);
      if (o <= 1e-6) return 0;
      best = Math.min(best, o);
    }
  }
  return best === Infinity ? 0 : best;
}
