/**
 * The plan model and the pure operations on it. Every operation returns a new plan;
 * nothing here touches the DOM or Three.js, so all of it is unit-tested.
 */
import { angleOf, dist, EPS, lerp, normalize, polygonArea, signedArea, sub, type Vec2 } from './geometry';

export type OpeningKind = 'door' | 'window';
export type FloorMaterial = 'oak' | 'walnut' | 'tile' | 'concrete' | 'carpet';
export type LightPreset = 'day' | 'evening' | 'night';

export interface Wall {
  id: string;
  a: Vec2;
  b: Vec2;
  /** Thickness in metres, centred on the a→b line. */
  thickness: number;
}

export interface Opening {
  id: string;
  wallId: string;
  kind: OpeningKind;
  /** Distance from wall.a to the centre of the opening, along the wall, in metres. */
  offset: number;
  width: number;
  height: number;
  /** Height of the bottom edge above the floor (0 for doors). */
  sill: number;
}

export interface Item {
  id: string;
  /** Catalog key, or "model" for an imported .glb. */
  type: string;
  x: number;
  y: number;
  /** Rotation around the vertical axis, radians. */
  rot: number;
  w: number;
  d: number;
  h: number;
  color: string;
  label?: string;
  /** Session id of an imported model (models are not stored in the plan file). */
  model?: string;
}

export interface Plan {
  version: 1;
  name: string;
  wallHeight: number;
  walls: Wall[];
  openings: Opening[];
  items: Item[];
  floor: FloorMaterial;
  wallColor: string;
  light: LightPreset;
}

export const LIMITS = {
  minWall: 0.1,
  maxWall: 50,
  minThickness: 0.05,
  maxThickness: 0.6,
  minHeight: 2,
  maxHeight: 6,
  /** Minimum solid wall kept between an opening and a wall end / another opening. */
  openingMargin: 0.05,
} as const;

export const FLOORS: readonly FloorMaterial[] = ['oak', 'walnut', 'tile', 'concrete', 'carpet'];
export const LIGHTS: readonly LightPreset[] = ['day', 'evening', 'night'];

export function emptyPlan(name = 'Untitled space'): Plan {
  return {
    version: 1,
    name,
    wallHeight: 2.6,
    walls: [],
    openings: [],
    items: [],
    floor: 'oak',
    wallColor: '#e9e4dc',
    light: 'day',
  };
}

/** Next id with the given prefix that is not used anywhere in the plan ("w7", "o3", "i12"). */
export function nextId(plan: Plan, prefix: string): string {
  let max = 0;
  for (const list of [plan.walls, plan.openings, plan.items] as { id: string }[][]) {
    for (const { id } of list) {
      if (id.startsWith(prefix)) {
        const n = Number(id.slice(prefix.length));
        if (Number.isInteger(n) && n > max) max = n;
      }
    }
  }
  return `${prefix}${max + 1}`;
}

export const wallLength = (w: Wall): number => dist(w.a, w.b);
export const wallAngle = (w: Wall): number => angleOf(w.a, w.b);

/** Point on the wall centreline at `offset` metres from a. */
export function pointOnWall(w: Wall, offset: number): Vec2 {
  const l = wallLength(w);
  return lerp(w.a, w.b, l < EPS ? 0 : offset / l);
}

export function addWall(plan: Plan, a: Vec2, b: Vec2, thickness = 0.15): { plan: Plan; id: string | null } {
  if (dist(a, b) < LIMITS.minWall) return { plan, id: null };
  const id = nextId(plan, 'w');
  const t = clamp(thickness, LIMITS.minThickness, LIMITS.maxThickness);
  return { plan: { ...plan, walls: [...plan.walls, { id, a: { ...a }, b: { ...b }, thickness: t }] }, id };
}

/** A closed rectangle of walls with its top-left corner at `origin`. */
export function addRectRoom(
  plan: Plan,
  width: number,
  depth: number,
  origin: Vec2 = { x: 0, y: 0 },
  thickness = 0.15,
): Plan {
  const { x, y } = origin;
  const pts: Vec2[] = [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + depth },
    { x, y: y + depth },
  ];
  let p = plan;
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i]!, pts[(i + 1) % 4]!, thickness).plan;
  return p;
}

export function removeWall(plan: Plan, id: string): Plan {
  return {
    ...plan,
    walls: plan.walls.filter((w) => w.id !== id),
    openings: plan.openings.filter((o) => o.wallId !== id),
  };
}

/**
 * Split a wall at a point on it (used when a new wall ends on an existing one, so the
 * T-junction becomes a real vertex and rooms on both sides are detected). Openings move
 * to whichever half contains them.
 */
export function splitWall(
  plan: Plan,
  wallId: string,
  at: Vec2,
): { plan: Plan; ids: [string, string] | null } {
  const w = plan.walls.find((x) => x.id === wallId);
  if (!w) return { plan, ids: null };
  const l = wallLength(w);
  const cut = dist(w.a, at);
  if (cut < LIMITS.minWall || l - cut < LIMITS.minWall) return { plan, ids: null };
  const id2 = nextId(plan, 'w');
  const first: Wall = { ...w, b: { ...at } };
  const second: Wall = { ...w, id: id2, a: { ...at } };
  const walls = plan.walls.flatMap((x) => (x.id === wallId ? [first, second] : [x]));
  const openings = plan.openings.map((o) =>
    o.wallId !== wallId || o.offset <= cut ? o : { ...o, wallId: id2, offset: o.offset - cut },
  );
  return { plan: { ...plan, walls, openings }, ids: [w.id, id2] };
}

/** Every distinct wall endpoint (merged within 1 mm). */
export function vertices(plan: Plan): Vec2[] {
  const out: Vec2[] = [];
  for (const w of plan.walls) {
    for (const p of [w.a, w.b]) if (!out.some((q) => dist(p, q) < 1e-3)) out.push({ ...p });
  }
  return out;
}

/** Move every wall endpoint that sits at `from` to `to`, keeping joined walls joined. */
export function moveVertex(plan: Plan, from: Vec2, to: Vec2): Plan {
  const near = (p: Vec2) => dist(p, from) < 1e-3;
  const walls = plan.walls.map((w) => ({
    ...w,
    a: near(w.a) ? { ...to } : w.a,
    b: near(w.b) ? { ...to } : w.b,
  }));
  // Drop walls that collapsed to (almost) nothing.
  const dead = new Set(walls.filter((w) => wallLength(w) < LIMITS.minWall).map((w) => w.id));
  const next = {
    ...plan,
    walls: walls.filter((w) => !dead.has(w.id)),
    openings: plan.openings.filter((o) => !dead.has(o.wallId)),
  };
  return { ...next, openings: next.openings.map((o) => fitOpening(next, o) ?? o) };
}

/** Set a wall's length by moving its b end along the wall direction (joined walls follow). */
export function setWallLength(plan: Plan, wallId: string, length: number): Plan {
  const w = plan.walls.find((x) => x.id === wallId);
  if (!w) return plan;
  const l = clamp(length, LIMITS.minWall, LIMITS.maxWall);
  const dir = normalize(sub(w.b, w.a));
  const to = { x: w.a.x + dir.x * l, y: w.a.y + dir.y * l };
  return moveVertex(plan, w.b, to);
}

export function setWallThickness(plan: Plan, wallId: string, thickness: number): Plan {
  const t = clamp(thickness, LIMITS.minThickness, LIMITS.maxThickness);
  return { ...plan, walls: plan.walls.map((w) => (w.id === wallId ? { ...w, thickness: t } : w)) };
}

export function setWallHeight(plan: Plan, h: number): Plan {
  return { ...plan, wallHeight: clamp(h, LIMITS.minHeight, LIMITS.maxHeight) };
}

/** Default sizes that match common European practice. */
export function openingDefaults(kind: OpeningKind): Pick<Opening, 'width' | 'height' | 'sill'> {
  return kind === 'door' ? { width: 0.9, height: 2.1, sill: 0 } : { width: 1.2, height: 1.3, sill: 0.9 };
}

/**
 * Clamp an opening so it fits its wall: not wider than the wall, kept off the ends and
 * below the ceiling. Returns null if it cannot fit at all or would overlap another opening.
 */
export function fitOpening(plan: Plan, o: Opening): Opening | null {
  const w = plan.walls.find((x) => x.id === o.wallId);
  if (!w) return null;
  const l = wallLength(w);
  const m = LIMITS.openingMargin;
  const width = Math.min(o.width, l - 2 * m);
  if (width < 0.3) return null;
  const offset = clamp(o.offset, m + width / 2, l - m - width / 2);
  const sill = o.kind === 'door' ? 0 : clamp(o.sill, 0, plan.wallHeight - 0.3);
  const height = clamp(o.height, 0.3, plan.wallHeight - sill - 0.05);
  const fitted: Opening = { ...o, width, offset, sill, height };
  const clash = plan.openings.some(
    (x) => x.id !== o.id && x.wallId === o.wallId && Math.abs(x.offset - offset) < (x.width + width) / 2 + m,
  );
  return clash ? null : fitted;
}

export function addOpening(
  plan: Plan,
  wallId: string,
  kind: OpeningKind,
  offset: number,
  size: Partial<Pick<Opening, 'width' | 'height' | 'sill'>> = {},
): { plan: Plan; id: string | null } {
  const id = nextId(plan, 'o');
  const o = fitOpening(plan, { id, wallId, kind, offset, ...openingDefaults(kind), ...size });
  if (!o) return { plan, id: null };
  return { plan: { ...plan, openings: [...plan.openings, o] }, id };
}

export function updateOpening(plan: Plan, id: string, patch: Partial<Omit<Opening, 'id'>>): Plan {
  const cur = plan.openings.find((o) => o.id === id);
  if (!cur) return plan;
  const o = fitOpening(plan, { ...cur, ...patch });
  if (!o) return plan;
  return { ...plan, openings: plan.openings.map((x) => (x.id === id ? o : x)) };
}

export function removeOpening(plan: Plan, id: string): Plan {
  return { ...plan, openings: plan.openings.filter((o) => o.id !== id) };
}

export function addItem(plan: Plan, item: Omit<Item, 'id'>): { plan: Plan; id: string } {
  const id = nextId(plan, 'i');
  return { plan: { ...plan, items: [...plan.items, { ...item, id }] }, id };
}

export function updateItem(plan: Plan, id: string, patch: Partial<Omit<Item, 'id'>>): Plan {
  return { ...plan, items: plan.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) };
}

export function removeItem(plan: Plan, id: string): Plan {
  return { ...plan, items: plan.items.filter((it) => it.id !== id) };
}

/** Rotate an item by `delta` radians, normalised into [0, 2π). */
export function rotateItem(plan: Plan, id: string, delta: number): Plan {
  const it = plan.items.find((x) => x.id === id);
  if (!it) return plan;
  const tau = Math.PI * 2;
  return updateItem(plan, id, { rot: (((it.rot + delta) % tau) + tau) % tau });
}

export function duplicateItem(plan: Plan, id: string, shift = 0.3): { plan: Plan; id: string | null } {
  const it = plan.items.find((x) => x.id === id);
  if (!it) return { plan, id: null };
  const { id: _old, ...rest } = it;
  return addItem(plan, { ...rest, x: it.x + shift, y: it.y + shift });
}

export interface Room {
  /** Closed loop of wall centreline points. */
  polygon: Vec2[];
  area: number;
  /** Clear floor area, approximated by shrinking the centreline loop by half a wall thickness. */
  clearArea: number;
  wallIds: string[];
}

/**
 * Find closed rooms in the wall graph by walking the faces of the planar graph:
 * at each vertex take the next edge clockwise, which traces every bounded face once.
 */
export function detectRooms(plan: Plan): Room[] {
  const pts = vertices(plan);
  const idx = (p: Vec2) => pts.findIndex((q) => dist(p, q) < 1e-3);
  interface Edge {
    from: number;
    to: number;
    wall: Wall;
    ang: number;
  }
  const out: Edge[][] = pts.map(() => []);
  for (const w of plan.walls) {
    const i = idx(w.a);
    const j = idx(w.b);
    if (i === j) continue;
    out[i]!.push({ from: i, to: j, wall: w, ang: angleOf(pts[i]!, pts[j]!) });
    out[j]!.push({ from: j, to: i, wall: w, ang: angleOf(pts[j]!, pts[i]!) });
  }
  for (const list of out) list.sort((p, q) => p.ang - q.ang);
  const used = new Set<string>();
  const key = (e: Edge) => `${e.from}>${e.to}>${e.wall.id}`;
  const rooms: Room[] = [];
  for (const list of out) {
    for (const start of list) {
      if (used.has(key(start))) continue;
      const loop: Edge[] = [];
      let e: Edge | undefined = start;
      let guard = 0;
      while (e && !used.has(key(e)) && guard++ < 10_000) {
        used.add(key(e));
        loop.push(e);
        const atTo: Edge[] = out[e.to]!;
        // Position of the reverse edge in the sorted list; the face continues with the previous one.
        const rev = atTo.findIndex((x) => x.to === e!.from && x.wall.id === e!.wall.id);
        e = atTo[(rev - 1 + atTo.length) % atTo.length];
      }
      if (!e || e !== start || loop.length < 3) continue;
      const polygon = loop.map((x) => pts[x.from]!);
      // With this turn rule bounded faces come out with positive shoelace area; the outer face is negative.
      if (signedArea(polygon) <= EPS) continue;
      const area = polygonArea(polygon);
      // Strip of half-thickness along every wall, plus the corner squares counted twice (exact for rectangles).
      const strip = loop.reduce((s, x) => s + wallLength(x.wall) * x.wall.thickness, 0) / 2;
      const corners = loop.reduce((s, x) => s + (x.wall.thickness / 2) ** 2, 0);
      const clearArea = Math.max(0, area - strip + corners);
      rooms.push({ polygon, area, clearArea, wallIds: loop.map((x) => x.wall.id) });
    }
  }
  return rooms;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
