/**
 * The demo apartment shown on first load: a 6 × 4.5 m living room with kitchen and dining,
 * and a 3.6 × 4.5 m bedroom behind a partition. Every piece is placed to the centimetre and
 * the plan has no overlap warnings (a unit test keeps it that way).
 */
import { catalogEntry } from './catalog';
import { emptyPlan, type Item, type Plan } from './plan';

const Q = Math.PI / 2;

function item(id: string, type: string, x: number, y: number, rot = 0, over: Partial<Item> = {}): Item {
  const e = catalogEntry(type);
  if (!e) throw new Error(`unknown catalog type ${type}`);
  return { id, type, x, y, rot, w: e.w, d: e.d, h: e.h, color: e.color, ...over };
}

export function samplePlan(): Plan {
  const p = emptyPlan('Two-room flat (sample)');
  p.walls = [
    { id: 'w1', a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, thickness: 0.15 },
    { id: 'w2', a: { x: 6, y: 0 }, b: { x: 9.6, y: 0 }, thickness: 0.15 },
    { id: 'w3', a: { x: 9.6, y: 0 }, b: { x: 9.6, y: 4.5 }, thickness: 0.15 },
    { id: 'w4', a: { x: 9.6, y: 4.5 }, b: { x: 6, y: 4.5 }, thickness: 0.15 },
    { id: 'w5', a: { x: 6, y: 4.5 }, b: { x: 0, y: 4.5 }, thickness: 0.15 },
    { id: 'w6', a: { x: 0, y: 4.5 }, b: { x: 0, y: 0 }, thickness: 0.15 },
    { id: 'w7', a: { x: 6, y: 0 }, b: { x: 6, y: 4.5 }, thickness: 0.1 },
  ];
  p.openings = [
    { id: 'o1', wallId: 'w5', kind: 'door', offset: 5.0, width: 0.9, height: 2.1, sill: 0 },
    { id: 'o2', wallId: 'w7', kind: 'door', offset: 3.4, width: 0.8, height: 2.1, sill: 0 },
    { id: 'o3', wallId: 'w1', kind: 'window', offset: 4.2, width: 1.6, height: 1.4, sill: 0.8 },
    { id: 'o4', wallId: 'w6', kind: 'window', offset: 2.3, width: 1.4, height: 1.4, sill: 0.8 },
    { id: 'o5', wallId: 'w3', kind: 'window', offset: 3.0, width: 1.2, height: 1.3, sill: 0.9 },
  ];
  p.items = [
    item('i1', 'kitchen-run', 1.45, 0.385),
    item('i2', 'fridge', 2.98, 0.4),
    item('i3', 'dining-table', 1.5, 2.25, 0, { w: 1.4 }),
    item('i4', 'chair', 1.15, 1.55),
    item('i5', 'chair', 1.85, 1.55),
    item('i6', 'chair', 1.15, 2.95, Math.PI),
    item('i7', 'chair', 1.85, 2.95, Math.PI),
    item('i8', 'rug', 3.9, 3.35),
    item('i9', 'sofa', 3.9, 2.55),
    item('i10', 'coffee-table', 3.9, 3.35),
    item('i11', 'tv-unit', 3.9, 4.215, Math.PI),
    item('i12', 'armchair', 2.55, 3.55, 3 * Q),
    item('i13', 'plant', 5.6, 0.5),
    item('i14', 'floor-lamp', 5.25, 2.15),
    item('i15', 'bed-double', 7.8, 1.1),
    item('i16', 'nightstand', 6.72, 0.3),
    item('i17', 'nightstand', 8.88, 0.3),
    item('i18', 'wardrobe', 8.55, 4.125, Math.PI),
    item('i19', 'desk', 9.175, 2.75, Q),
    item('i20', 'office-chair', 8.5, 2.75, 3 * Q),
    item('i21', 'plant', 6.45, 4.1),
  ];
  return p;
}
