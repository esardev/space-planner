/**
 * Furniture placement helpers: push a wall-standing piece flush against the nearest wall
 * (back to the wall, front into the room), and pick a free spot for a new piece.
 */
import { add, centroid, dot, normalize, perp, projectOnSegment, scale, sub, type Vec2 } from './geometry';
import { catalogEntry, type CatalogEntry } from './catalog';
import { detectRooms, type Item, type Plan, type Wall, wallLength } from './plan';

/**
 * If `item` is within `radius` of a wall, return the pose that puts its back flush against the
 * wall's inner face, facing into the room. Local +y is the item's front.
 */
export function snapToWall(
  item: Pick<Item, 'x' | 'y' | 'w' | 'd'>,
  walls: readonly Wall[],
  radius = 0.35,
): { x: number; y: number; rot: number; wallId: string } | null {
  const c = { x: item.x, y: item.y };
  let best: { x: number; y: number; rot: number; wallId: string; gap: number } | null = null;
  for (const w of walls) {
    const l = wallLength(w);
    if (l < item.w * 0.5) continue;
    const pr = projectOnSegment(c, w.a, w.b);
    const dir = normalize(sub(w.b, w.a));
    let n = normalize(perp(dir));
    if (dot(sub(c, pr.point), n) < 0) n = scale(n, -1);
    // Distance from the wall face to the item's back edge if it were already facing the room.
    const gap = Math.abs(dot(sub(c, pr.point), n)) - w.thickness / 2 - item.d / 2;
    if (gap > radius || gap < -item.d) continue;
    // Keep the piece inside the wall's length.
    const along = Math.min(Math.max(dot(sub(c, w.a), dir), item.w / 2), l - item.w / 2);
    const base = add(w.a, scale(dir, along));
    const pos = add(base, scale(n, w.thickness / 2 + item.d / 2));
    const rot = (Math.atan2(-n.x, n.y) + Math.PI * 2) % (Math.PI * 2);
    if (!best || Math.abs(gap) < Math.abs(best.gap)) {
      best = { x: +pos.x.toFixed(4), y: +pos.y.toFixed(4), rot: +rot.toFixed(6), wallId: w.id, gap };
    }
  }
  if (!best) return null;
  const { gap: _g, ...pose } = best;
  return pose;
}

/** A new item of catalog `type` at `at` (or the centre of the first room / the origin). */
export function newItemFromCatalog(plan: Plan, type: string, at?: Vec2): Omit<Item, 'id'> | null {
  const e: CatalogEntry | undefined = catalogEntry(type);
  if (!e) return null;
  let p = at;
  if (!p) {
    const rooms = detectRooms(plan);
    p = rooms.length > 0 ? centroid(rooms[0]!.polygon) : { x: 0, y: 0 };
  }
  const item: Omit<Item, 'id'> = { type, x: p.x, y: p.y, rot: 0, w: e.w, d: e.d, h: e.h, color: e.color };
  if (e.wallMounted) {
    const s = snapToWall(item, plan.walls);
    if (s) return { ...item, x: s.x, y: s.y, rot: s.rot };
  }
  return item;
}
