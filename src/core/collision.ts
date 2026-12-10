/**
 * Overlap warnings: furniture against furniture, against walls, in a door's swing and
 * outside every room. Rectangles are tested with the separating axis theorem.
 */
import { convexOverlap, pointInPolygon, rectCorners, type Vec2 } from './geometry';
import { isFlat } from './catalog';
import {
  detectRooms,
  pointOnWall,
  wallAngle,
  wallLength,
  type Item,
  type Opening,
  type Plan,
  type Wall,
} from './plan';

export type IssueKind = 'item' | 'wall' | 'door' | 'outside';

export interface Issue {
  kind: IssueKind;
  itemId: string;
  /** The other item, wall or door involved (absent for "outside"). */
  otherId?: string;
  /** Penetration depth in metres (0 for "outside"). */
  depth: number;
}

/** Ignore overlaps shallower than this (2 cm), so pieces can sit flush against each other. */
export const TOLERANCE = 0.02;

export const itemPolygon = (it: Item): Vec2[] => rectCorners({ x: it.x, y: it.y }, it.w, it.d, it.rot);

export function wallPolygon(w: Wall): Vec2[] {
  const len = wallLength(w);
  const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
  return rectCorners(mid, len, w.thickness, wallAngle(w));
}

/** Clear zone a door needs on both sides of its wall: door width × door width (the leaf swing). */
export function doorZone(plan: Plan, o: Opening): Vec2[] | null {
  const w = plan.walls.find((x) => x.id === o.wallId);
  if (!w || o.kind !== 'door') return null;
  const c = pointOnWall(w, o.offset);
  return rectCorners(c, o.width, o.width * 2 + w.thickness, wallAngle(w));
}

export function findIssues(plan: Plan): Issue[] {
  const issues: Issue[] = [];
  const items = plan.items;
  const polys = items.map(itemPolygon);
  const rooms = detectRooms(plan);

  for (let i = 0; i < items.length; i++) {
    const a = items[i]!;
    const flatA = isFlat(a.type);
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]!;
      if (flatA || isFlat(b.type)) continue;
      const d = convexOverlap(polys[i]!, polys[j]!);
      if (d > TOLERANCE) {
        issues.push({ kind: 'item', itemId: a.id, otherId: b.id, depth: d });
        issues.push({ kind: 'item', itemId: b.id, otherId: a.id, depth: d });
      }
    }
    if (flatA) continue;
    for (const w of plan.walls) {
      const d = convexOverlap(polys[i]!, wallPolygon(w));
      if (d > TOLERANCE) issues.push({ kind: 'wall', itemId: a.id, otherId: w.id, depth: d });
    }
    for (const o of plan.openings) {
      const z = doorZone(plan, o);
      if (!z) continue;
      const d = convexOverlap(polys[i]!, z);
      if (d > TOLERANCE) issues.push({ kind: 'door', itemId: a.id, otherId: o.id, depth: d });
    }
    if (rooms.length > 0 && !rooms.some((r) => pointInPolygon({ x: a.x, y: a.y }, r.polygon))) {
      issues.push({ kind: 'outside', itemId: a.id, depth: 0 });
    }
  }
  return issues;
}

/** Ids of items that have at least one issue. */
export function itemsWithIssues(issues: readonly Issue[]): Set<string> {
  return new Set(issues.map((i) => i.itemId));
}

/** One short human sentence per issue for the inspector panel. */
export function describeIssue(issue: Issue, plan: Plan): string {
  const name = (id?: string) => {
    const it = plan.items.find((x) => x.id === id);
    return it ? (it.label ?? it.type.replace(/-/g, ' ')) : 'item';
  };
  const cm = Math.round(issue.depth * 100);
  switch (issue.kind) {
    case 'item':
      return `Overlaps the ${name(issue.otherId)} by ${cm} cm`;
    case 'wall':
      return `Goes ${cm} cm into a wall`;
    case 'door':
      return `Blocks a door swing by ${cm} cm`;
    case 'outside':
      return 'Stands outside every room';
  }
}
