import { describe, expect, it } from 'vitest';
import * as g from '../src/core/geometry';

const sq = [g.v(0, 0), g.v(2, 0), g.v(2, 2), g.v(0, 2)];

describe('vectors', () => {
  it('does basic arithmetic', () => {
    expect(g.add(g.v(1, 2), g.v(3, 4))).toEqual({ x: 4, y: 6 });
    expect(g.sub(g.v(1, 2), g.v(3, 4))).toEqual({ x: -2, y: -2 });
    expect(g.scale(g.v(1, 2), 2)).toEqual({ x: 2, y: 4 });
    expect(g.dot(g.v(1, 0), g.v(0, 1))).toBe(0);
    expect(g.cross(g.v(1, 0), g.v(0, 1))).toBe(1);
    expect(g.len(g.v(3, 4))).toBe(5);
    expect(g.dist(g.v(0, 0), g.v(3, 4))).toBe(5);
    expect(g.lerp(g.v(0, 0), g.v(2, 2), 0.5)).toEqual({ x: 1, y: 1 });
    expect(g.normalize(g.v(0, 0))).toEqual({ x: 0, y: 0 });
    expect(g.len(g.normalize(g.v(3, 4)))).toBeCloseTo(1);
    expect(g.perp(g.v(1, 0))).toEqual({ x: -0, y: 1 });
  });
  it('rotates around an origin', () => {
    const p = g.rotate(g.v(1, 0), Math.PI / 2);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1);
    const q = g.rotate(g.v(2, 1), Math.PI, g.v(1, 1));
    expect(q.x).toBeCloseTo(0);
    expect(q.y).toBeCloseTo(1);
    expect(g.angleOf(g.v(0, 0), g.v(0, 1))).toBeCloseTo(Math.PI / 2);
  });
});

describe('segments', () => {
  it('projects onto a segment and clamps', () => {
    expect(g.projectOnSegment(g.v(1, 1), g.v(0, 0), g.v(2, 0))).toMatchObject({ t: 0.5, distance: 1 });
    expect(g.projectOnSegment(g.v(-1, 0), g.v(0, 0), g.v(2, 0)).t).toBe(0);
    expect(g.projectOnSegment(g.v(5, 0), g.v(0, 0), g.v(2, 0)).t).toBe(1);
    expect(g.projectOnSegment(g.v(5, 0), g.v(1, 1), g.v(1, 1)).t).toBe(0);
  });
  it('intersects crossing segments only', () => {
    expect(g.segmentIntersection(g.v(0, 0), g.v(2, 2), g.v(0, 2), g.v(2, 0))).toEqual({ x: 1, y: 1 });
    expect(g.segmentIntersection(g.v(0, 0), g.v(1, 0), g.v(0, 1), g.v(1, 1))).toBeNull();
    expect(g.segmentIntersection(g.v(0, 0), g.v(1, 1), g.v(3, 0), g.v(2, 5))).toBeNull();
  });
});

describe('polygons', () => {
  it('measures area, perimeter and centroid', () => {
    expect(g.polygonArea(sq)).toBe(4);
    expect(g.signedArea(sq)).toBe(4);
    expect(g.signedArea([...sq].reverse())).toBe(-4);
    expect(g.perimeter(sq)).toBe(8);
    expect(g.perimeter(sq, false)).toBe(6);
    expect(g.centroid(sq)).toEqual({ x: 1, y: 1 });
    expect(g.centroid([g.v(0, 0), g.v(2, 0), g.v(4, 0)])).toEqual({ x: 2, y: 0 });
    expect(g.centroid([])).toEqual({ x: 0, y: 0 });
  });
  it('tests point containment', () => {
    expect(g.pointInPolygon(g.v(1, 1), sq)).toBe(true);
    expect(g.pointInPolygon(g.v(3, 1), sq)).toBe(false);
  });
  it('builds rotated rectangles and bounds', () => {
    const r = g.rectCorners(g.v(0, 0), 2, 1, Math.PI / 2);
    const b = g.bounds(r);
    expect(b.max.x).toBeCloseTo(0.5);
    expect(b.max.y).toBeCloseTo(1);
    expect(g.bounds([])).toEqual({ min: { x: 0, y: 0 }, max: { x: 0, y: 0 } });
  });
  it('finds convex overlap depth', () => {
    const a = g.rectCorners(g.v(0, 0), 2, 2, 0);
    expect(g.convexOverlap(a, g.rectCorners(g.v(1.5, 0), 2, 2, 0))).toBeCloseTo(0.5);
    expect(g.convexOverlap(a, g.rectCorners(g.v(2, 0), 2, 2, 0))).toBe(0);
    expect(g.convexOverlap(a, g.rectCorners(g.v(5, 5), 1, 1, 0.3))).toBe(0);
    // diamond reaching into a square corner
    expect(g.convexOverlap(a, g.rectCorners(g.v(1.3, 1.3), 1, 1, Math.PI / 4))).toBeGreaterThan(0);
    expect(g.convexOverlap(a, g.rectCorners(g.v(2.5, 2.5), 1, 1, Math.PI / 4))).toBe(0);
    // degenerate polygon edge is skipped
    expect(g.convexOverlap([g.v(0, 0), g.v(0, 0), g.v(1, 0), g.v(1, 1)], a)).toBeGreaterThan(0);
  });
});
