import { describe, expect, it } from 'vitest';
import * as C from '../src/core/collision';
import * as P from '../src/core/plan';
import { samplePlan } from '../src/core/samples';
import { CATALOG, CATEGORIES, catalogEntry, isFlat } from '../src/core/catalog';

const it0 = { rot: 0, h: 0.8, color: '#888888' };
const withItems = (...items: Omit<P.Item, 'id'>[]) => {
  let p = P.addRectRoom(P.emptyPlan(), 5, 4);
  for (const x of items) p = P.addItem(p, x).plan;
  return p;
};

describe('findIssues', () => {
  it('the sample flat is free of warnings', () => {
    expect(C.findIssues(samplePlan())).toEqual([]);
  });

  it('reports two overlapping pieces on both sides', () => {
    const p = withItems(
      { ...it0, type: 'sofa', x: 2, y: 2, w: 2, d: 1 },
      { ...it0, type: 'armchair', x: 2.8, y: 2, w: 1, d: 1 },
    );
    const issues = C.findIssues(p);
    expect(issues.filter((i) => i.kind === 'item')).toHaveLength(2);
    expect(issues[0]!.depth).toBeCloseTo(0.7);
    expect(C.itemsWithIssues(issues)).toEqual(new Set(['i1', 'i2']));
  });

  it('lets pieces touch within the tolerance', () => {
    const p = withItems(
      { ...it0, type: 'sofa', x: 2, y: 2, w: 2, d: 1 },
      { ...it0, type: 'chair', x: 3.49, y: 2, w: 1, d: 1 },
    );
    expect(C.findIssues(p)).toEqual([]);
  });

  it('lets rugs lie under furniture', () => {
    const p = withItems(
      { ...it0, type: 'rug', x: 2, y: 2, w: 2, d: 2, h: 0.01 },
      { ...it0, type: 'sofa', x: 2, y: 2, w: 1, d: 1 },
    );
    expect(C.findIssues(p)).toEqual([]);
  });

  it('flags pieces in a wall, in a door swing and outside the room', () => {
    let p = withItems(
      { ...it0, type: 'wardrobe', x: 1, y: 0.1, w: 1, d: 0.6 },
      { ...it0, type: 'plant', x: 9, y: 9, w: 0.5, d: 0.5 },
    );
    p = P.addOpening(p, 'w3', 'door', 2.5).plan; // bottom wall, x = 2.5
    p = P.addItem(p, { ...it0, type: 'chair', x: 2.5, y: 3.5, w: 0.5, d: 0.5 }).plan;
    const kinds = C.findIssues(p).map((i) => `${i.itemId}:${i.kind}`);
    expect(kinds).toContain('i1:wall');
    expect(kinds).toContain('i2:outside');
    expect(kinds).toContain('i3:door');
  });

  it('skips the outside check while there is no closed room', () => {
    let p = P.addWall(P.emptyPlan(), { x: 0, y: 0 }, { x: 3, y: 0 }).plan;
    p = P.addItem(p, { ...it0, type: 'plant', x: 9, y: 9, w: 0.5, d: 0.5 }).plan;
    expect(C.findIssues(p)).toEqual([]);
  });

  it('builds wall polygons and door zones', () => {
    const p = P.addOpening(P.addRectRoom(P.emptyPlan(), 4, 3), 'w1', 'window', 2).plan;
    expect(C.wallPolygon(p.walls[0]!)).toHaveLength(4);
    expect(C.doorZone(p, p.openings[0]!)).toBeNull();
    expect(C.doorZone(p, { ...p.openings[0]!, wallId: 'nope', kind: 'door' })).toBeNull();
  });

  it('describes every kind of issue', () => {
    const p = withItems({ ...it0, type: 'coffee-table', x: 2, y: 2, w: 1, d: 1, label: 'Low table' });
    expect(C.describeIssue({ kind: 'item', itemId: 'x', otherId: 'i1', depth: 0.123 }, p)).toBe(
      'Overlaps the Low table by 12 cm',
    );
    expect(C.describeIssue({ kind: 'item', itemId: 'x', otherId: 'zz', depth: 0.1 }, p)).toBe(
      'Overlaps the item by 10 cm',
    );
    expect(C.describeIssue({ kind: 'wall', itemId: 'x', depth: 0.05 }, p)).toBe('Goes 5 cm into a wall');
    expect(C.describeIssue({ kind: 'door', itemId: 'x', depth: 0.3 }, p)).toBe(
      'Blocks a door swing by 30 cm',
    );
    expect(C.describeIssue({ kind: 'outside', itemId: 'x', depth: 0 }, p)).toBe('Stands outside every room');
    const q = withItems({ ...it0, type: 'coffee-table', x: 2, y: 2, w: 1, d: 1 });
    expect(C.describeIssue({ kind: 'item', itemId: 'x', otherId: 'i1', depth: 0.1 }, q)).toBe(
      'Overlaps the coffee table by 10 cm',
    );
  });
});

describe('catalog', () => {
  it('has unique types, valid colours and categories', () => {
    const types = CATALOG.map((e) => e.type);
    expect(new Set(types).size).toBe(types.length);
    const cats = new Set(CATEGORIES.map((c) => c.id));
    for (const e of CATALOG) {
      expect(e.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(cats.has(e.category)).toBe(true);
      expect(Math.min(e.w, e.d, e.h)).toBeGreaterThan(0);
    }
    expect(catalogEntry('sofa')?.name).toBe('Sofa');
    expect(catalogEntry('nope')).toBeUndefined();
    expect(isFlat('rug')).toBe(true);
    expect(isFlat('sofa')).toBe(false);
  });
});
