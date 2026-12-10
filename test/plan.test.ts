import { describe, expect, it } from 'vitest';
import * as P from '../src/core/plan';
import { samplePlan } from '../src/core/samples';

const room = (w = 4, d = 3) => P.addRectRoom(P.emptyPlan(), w, d);

describe('walls', () => {
  it('adds walls with sequential ids and refuses tiny ones', () => {
    let p = P.emptyPlan();
    const a = P.addWall(p, { x: 0, y: 0 }, { x: 3, y: 0 });
    expect(a.id).toBe('w1');
    p = a.plan;
    expect(P.addWall(p, { x: 0, y: 0 }, { x: 0.05, y: 0 }).id).toBeNull();
    expect(P.addWall(p, { x: 0, y: 0 }, { x: 0, y: 2 }, 5).plan.walls[1]!.thickness).toBe(
      P.LIMITS.maxThickness,
    );
    expect(P.nextId(p, 'w')).toBe('w2');
  });

  it('builds a closed rectangle', () => {
    const p = room();
    expect(p.walls).toHaveLength(4);
    expect(P.vertices(p)).toHaveLength(4);
    expect(P.wallLength(p.walls[0]!)).toBe(4);
    expect(P.wallAngle(p.walls[1]!)).toBeCloseTo(Math.PI / 2);
    expect(P.pointOnWall(p.walls[0]!, 1)).toEqual({ x: 1, y: 0 });
  });

  it('moves shared vertices so joined walls stay joined', () => {
    const p = P.moveVertex(room(), { x: 4, y: 0 }, { x: 5, y: 0 });
    expect(p.walls[0]!.b).toEqual({ x: 5, y: 0 });
    expect(p.walls[1]!.a).toEqual({ x: 5, y: 0 });
  });

  it('removes walls that collapse and their openings', () => {
    let p = room();
    p = P.addOpening(p, 'w1', 'window', 2).plan;
    p = P.moveVertex(p, { x: 4, y: 0 }, { x: 0, y: 0 });
    expect(p.walls.find((w) => w.id === 'w1')).toBeUndefined();
    expect(p.openings).toHaveLength(0);
  });

  it('sets length, thickness and height within limits', () => {
    let p = P.setWallLength(room(), 'w1', 6);
    expect(P.wallLength(p.walls[0]!)).toBeCloseTo(6);
    expect(p.walls[1]!.a.x).toBeCloseTo(6);
    expect(P.setWallLength(p, 'nope', 3)).toBe(p);
    p = P.setWallThickness(p, 'w1', 0.01);
    expect(p.walls[0]!.thickness).toBe(P.LIMITS.minThickness);
    expect(P.setWallHeight(p, 99).wallHeight).toBe(P.LIMITS.maxHeight);
  });

  it('removes a wall with its openings', () => {
    let p = P.addOpening(room(), 'w1', 'door', 2).plan;
    p = P.removeWall(p, 'w1');
    expect(p.walls).toHaveLength(3);
    expect(p.openings).toHaveLength(0);
  });

  it('splits a wall and moves openings to the right half', () => {
    let p = P.addOpening(room(), 'w1', 'window', 3).plan;
    const s = P.splitWall(p, 'w1', { x: 2, y: 0 });
    expect(s.ids).toEqual(['w1', 'w5']);
    p = s.plan;
    expect(p.walls).toHaveLength(5);
    expect(p.openings[0]).toMatchObject({ wallId: 'w5', offset: 1 });
    expect(P.splitWall(p, 'w1', { x: 0.01, y: 0 }).ids).toBeNull();
    expect(P.splitWall(p, 'zzz', { x: 1, y: 0 }).ids).toBeNull();
  });
});

describe('openings', () => {
  it('uses sensible defaults', () => {
    expect(P.openingDefaults('door')).toEqual({ width: 0.9, height: 2.1, sill: 0 });
    expect(P.openingDefaults('window').sill).toBe(0.9);
  });

  it('clamps an opening into its wall', () => {
    const r = P.addOpening(room(), 'w1', 'door', 0);
    const o = r.plan.openings[0]!;
    expect(o.offset).toBeCloseTo(0.05 + 0.45);
    expect(o.sill).toBe(0);
  });

  it('refuses overlapping openings and missing walls', () => {
    const p = P.addOpening(room(), 'w1', 'window', 2).plan;
    expect(P.addOpening(p, 'w1', 'window', 2.4).id).toBeNull();
    expect(P.addOpening(p, 'w9', 'door', 1).id).toBeNull();
    expect(P.addOpening(p, 'w1', 'door', 3.4).id).toBe('o2');
  });

  it('refuses an opening on a wall that is too short', () => {
    const p = P.addWall(P.emptyPlan(), { x: 0, y: 0 }, { x: 0.3, y: 0 }).plan;
    expect(P.addOpening(p, 'w1', 'door', 0.15).id).toBeNull();
  });

  it('keeps windows below the ceiling and updates/removes them', () => {
    let p = P.addOpening(room(), 'w2', 'window', 1.5, { sill: 2.5, height: 2 }).plan;
    const o = p.openings[0]!;
    expect(o.sill + o.height).toBeLessThanOrEqual(p.wallHeight);
    p = P.updateOpening(p, o.id, { width: 1.5 });
    expect(p.openings[0]!.width).toBe(1.5);
    expect(P.updateOpening(p, 'nope', { width: 1 })).toBe(p);
    expect(P.updateOpening(p, o.id, { wallId: 'missing' })).toBe(p);
    expect(P.removeOpening(p, o.id).openings).toHaveLength(0);
  });
});

describe('items', () => {
  const base = { type: 'sofa', x: 1, y: 1, rot: 0, w: 2, d: 0.9, h: 0.8, color: '#123456' };
  it('adds, updates, rotates, duplicates and removes', () => {
    const added = P.addItem(room(), base);
    let p = added.plan;
    const id = added.id;
    expect(id).toBe('i1');
    p = P.updateItem(p, id, { x: 2 });
    expect(p.items[0]!.x).toBe(2);
    p = P.rotateItem(p, id, -Math.PI / 2);
    expect(p.items[0]!.rot).toBeCloseTo((3 * Math.PI) / 2);
    expect(P.rotateItem(p, 'zz', 1)).toBe(p);
    const d = P.duplicateItem(p, id);
    expect(d.id).toBe('i2');
    expect(d.plan.items[1]!.x).toBeCloseTo(2.3);
    expect(P.duplicateItem(p, 'zz').id).toBeNull();
    expect(P.removeItem(d.plan, id).items).toHaveLength(1);
  });
});

describe('rooms', () => {
  it('detects a single rectangle with clear area', () => {
    const rooms = P.detectRooms(room(4, 3));
    expect(rooms).toHaveLength(1);
    expect(rooms[0]!.area).toBeCloseTo(12);
    expect(rooms[0]!.clearArea).toBeCloseTo((4 - 0.15) * (3 - 0.15));
    expect(rooms[0]!.wallIds).toHaveLength(4);
  });

  it('finds nothing in an open chain', () => {
    let p = P.addWall(P.emptyPlan(), { x: 0, y: 0 }, { x: 3, y: 0 }).plan;
    p = P.addWall(p, { x: 3, y: 0 }, { x: 3, y: 3 }).plan;
    expect(P.detectRooms(p)).toHaveLength(0);
  });

  it('detects both rooms of the sample flat', () => {
    const rooms = P.detectRooms(samplePlan());
    expect(rooms.map((r) => Math.round(r.area * 100) / 100).sort((a, b) => a - b)).toEqual([16.2, 27]);
  });

  it('works regardless of wall direction', () => {
    let p = P.emptyPlan();
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 3 },
      { x: 2, y: 3 },
      { x: 2, y: 0 },
    ];
    p = P.addWall(p, pts[0]!, pts[1]!).plan;
    p = P.addWall(p, pts[2]!, pts[1]!).plan;
    p = P.addWall(p, pts[2]!, pts[3]!).plan;
    p = P.addWall(p, pts[0]!, pts[3]!).plan;
    expect(P.detectRooms(p).map((r) => r.area)).toEqual([6]);
  });

  it('ignores a zero-length wall', () => {
    const p = room();
    p.walls.push({ id: 'w9', a: { x: 1, y: 1 }, b: { x: 1, y: 1 }, thickness: 0.1 });
    expect(P.detectRooms(p)).toHaveLength(1);
  });
});

describe('clamp', () => {
  it('clamps', () => {
    expect(P.clamp(5, 0, 1)).toBe(1);
    expect(P.clamp(-5, 0, 1)).toBe(0);
  });
});
