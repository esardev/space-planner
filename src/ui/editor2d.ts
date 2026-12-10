/**
 * The 2D plan editor on a <canvas>: draw walls and rooms, place doors and windows, move and
 * rotate furniture. All edits go through pure functions in src/core and are committed to the
 * host (which owns undo/redo); this file only turns pointer input into those calls and paints.
 */
import {
  add,
  angleOf,
  centroid,
  dist,
  normalize,
  perp,
  pointInPolygon,
  projectOnSegment,
  scale,
  sub,
  type Vec2,
} from '../core/geometry';
import {
  addOpening,
  addRectRoom,
  addWall,
  detectRooms,
  moveVertex,
  pointOnWall,
  splitWall,
  updateItem,
  updateOpening,
  vertices,
  wallAngle,
  wallLength,
  type Item,
  type OpeningKind,
  type Plan,
  type Wall,
} from '../core/plan';
import { itemPolygon } from '../core/collision';
import { catalogEntry } from '../core/catalog';
import { snapToWall } from '../core/placement';
import {
  DEFAULT_SNAP,
  nearestWall,
  snapPoint,
  snapRotation,
  snapToGrid,
  type SnapKind,
} from '../core/snapping';
import { fitView, gridStep, pan, toScreen, toWorld, zoomAt, type View } from '../core/view';
import { formatArea, formatLength, parseLength, type UnitSystem } from '../core/units';

export type Tool = 'select' | 'wall' | 'room' | 'door' | 'window';
export type Selection = { kind: 'wall' | 'opening' | 'item'; id: string } | null;

export interface EditorHost {
  plan(): Plan;
  commit(next: Plan, group?: string): void;
  seal(): void;
  selection(): Selection;
  select(sel: Selection): void;
  tool(): Tool;
  setTool(t: Tool): void;
  unit(): UnitSystem;
  snap(): boolean;
  issues(): Set<string>;
  hint(text: string): void;
  askLength(initial: string): Promise<number | null>;
  notify(text: string, kind?: 'ok' | 'warn' | 'info'): void;
}

type Drag =
  | { kind: 'pan'; last: Vec2 }
  | { kind: 'item'; id: string; grab: Vec2; moved: boolean }
  | { kind: 'rotate'; id: string }
  | { kind: 'vertex'; at: Vec2; moved: boolean }
  | { kind: 'wall'; id: string; start: Vec2; a: Vec2; b: Vec2; moved: boolean }
  | { kind: 'opening'; id: string; moved: boolean }
  | { kind: 'room'; from: Vec2; to: Vec2 }
  | null;

const HANDLE_PX = 26;

export class Editor2D {
  view: View = { scale: 60, ox: 80, oy: 80 };
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private drag: Drag = null;
  private pointers = new Map<number, Vec2>();
  private pinch: { d: number; mid: Vec2 } | null = null;
  private hover: Vec2 | null = null;
  private hoverSnap: SnapKind = 'none';
  private chain: { start: Vec2; anchor: Vec2 } | null = null;
  private space = false;
  private raf = 0;
  private colors: Record<string, string> = {};
  private ro: ResizeObserver;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly host: EditorHost,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e));
    canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.request();
    });
    canvas.addEventListener('dblclick', () => this.finishChain());
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !isTyping(e)) this.space = true;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.space = false;
    });
    this.resize();
  }

  // ---- public ---------------------------------------------------------------------------

  request(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.paint();
    });
  }

  refreshTheme(): void {
    const cs = getComputedStyle(document.documentElement);
    for (const k of [
      'plan-bg',
      'plan-grid',
      'plan-grid-major',
      'wall',
      'wall-sel',
      'room',
      'text',
      'muted',
      'accent',
      'accent-2',
      'danger',
      'glass',
      'item-stroke',
    ]) {
      this.colors[k] = cs.getPropertyValue(`--${k}`).trim() || '#888';
    }
    this.request();
  }

  fit(): void {
    const p = this.host.plan();
    const pts = [...vertices(p), ...p.items.flatMap((it) => itemPolygon(it))];
    this.view = fitView(pts, this.w, this.h, Math.min(72, Math.max(36, this.w * 0.07)));
    this.request();
  }

  /** World point at the centre of the viewport (where new furniture goes when tapped). */
  centre(): Vec2 {
    return toWorld(this.view, { x: this.w / 2, y: this.h / 2 });
  }

  worldAt(clientX: number, clientY: number): Vec2 {
    const r = this.canvas.getBoundingClientRect();
    return toWorld(this.view, { x: clientX - r.left, y: clientY - r.top });
  }

  zoom(factor: number): void {
    this.view = zoomAt(this.view, { x: this.w / 2, y: this.h / 2 }, factor);
    this.request();
  }

  cancel(): boolean {
    if (this.chain) {
      this.chain = null;
      this.host.hint(this.toolHint());
      this.request();
      return true;
    }
    if (this.drag) {
      this.drag = null;
      this.request();
      return true;
    }
    return false;
  }

  /** Called by the host when the tool changes. */
  toolChanged(): void {
    this.chain = null;
    this.drag = null;
    this.host.hint(this.toolHint());
    this.canvas.style.cursor = this.host.tool() === 'select' ? 'default' : 'crosshair';
    this.request();
  }

  /** Typed length while drawing a wall: place the next point at that length along the current direction. */
  async typedLength(first: string): Promise<void> {
    if (!this.chain || !this.hover) return;
    const anchor = this.chain.anchor;
    const dir = normalize(sub(this.hover, anchor));
    if (dir.x === 0 && dir.y === 0) return;
    const l = await this.host.askLength(first);
    if (l === null || !this.chain) return;
    this.placeChainPoint(add(anchor, scale(dir, l)), 'none');
  }

  isDrawing(): boolean {
    return this.chain !== null;
  }

  finishChain(): void {
    if (!this.chain) return;
    this.chain = null;
    this.host.seal();
    this.host.hint(this.toolHint());
    this.request();
  }

  toolHint(): string {
    switch (this.host.tool()) {
      case 'wall':
        return this.chain
          ? 'Click to add the next corner · type a number for an exact length · double-click or Enter to finish · Esc to stop'
          : 'Click to start a wall. Corners snap to walls, 15° angles and the grid';
      case 'room':
        return 'Drag to draw a rectangular room';
      case 'door':
        return 'Click on a wall to add a door';
      case 'window':
        return 'Click on a wall to add a window';
      default:
        return 'Drag furniture to move it · drag the round handle to rotate · drag a corner or a wall to reshape · scroll to zoom';
    }
  }

  // ---- input ----------------------------------------------------------------------------

  private local(e: PointerEvent | WheelEvent): Vec2 {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private snapOpts() {
    const on = this.host.snap();
    return {
      ...DEFAULT_SNAP,
      grid: on ? (this.view.scale > 120 ? 0.05 : 0.1) : 0,
      radius: 12 / this.view.scale,
      angleStep: on ? 15 : 0,
      lengthStep: on ? 0.05 : 0,
    };
  }

  private snapped(world: Vec2, anchor: Vec2 | null, exclude?: Vec2) {
    const p = this.host.plan();
    const verts = vertices(p).filter((v) => !exclude || dist(v, exclude) > 1e-3);
    const walls = exclude
      ? p.walls.filter((w) => dist(w.a, exclude) > 1e-3 && dist(w.b, exclude) > 1e-3)
      : p.walls;
    const extra = this.chain && this.chain.start ? [this.chain.start] : [];
    return snapPoint(world, { anchor, vertices: [...verts, ...extra], walls }, this.snapOpts());
  }

  private onDown(e: PointerEvent): void {
    this.canvas.setPointerCapture(e.pointerId);
    const s = this.local(e);
    this.pointers.set(e.pointerId, s);
    if (this.pointers.size === 2) {
      // second finger: switch to pinch/pan and drop whatever the first finger started
      const [a, b] = [...this.pointers.values()] as [Vec2, Vec2];
      this.pinch = { d: dist(a, b), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      this.drag = null;
      return;
    }
    const world = toWorld(this.view, s);
    if (e.button === 1 || e.button === 2 || this.space) {
      this.drag = { kind: 'pan', last: s };
      return;
    }
    const tool = this.host.tool();
    const plan = this.host.plan();
    if (tool === 'wall') {
      const sn = this.snapped(world, this.chain?.anchor ?? null);
      this.placeChainPoint(sn.point, sn.kind);
      return;
    }
    if (tool === 'room') {
      const p = this.host.snap() ? snapToGrid(world, 0.05) : world;
      this.drag = { kind: 'room', from: p, to: p };
      return;
    }
    if (tool === 'door' || tool === 'window') {
      this.placeOpening(world, tool);
      return;
    }
    // select tool
    const sel = this.host.selection();
    if (sel?.kind === 'item') {
      const it = plan.items.find((x) => x.id === sel.id);
      if (it && dist(s, toScreen(this.view, this.handlePos(it))) < 14) {
        this.drag = { kind: 'rotate', id: it.id };
        return;
      }
    }
    const hit = this.hit(world, s);
    if (!hit) {
      this.host.select(null);
      this.drag = { kind: 'pan', last: s };
      return;
    }
    if (hit.kind === 'vertex') {
      this.host.select(null);
      this.drag = { kind: 'vertex', at: hit.at, moved: false };
      return;
    }
    this.host.select({ kind: hit.kind, id: hit.id });
    if (hit.kind === 'item') {
      const it = plan.items.find((x) => x.id === hit.id)!;
      this.drag = { kind: 'item', id: hit.id, grab: sub(world, { x: it.x, y: it.y }), moved: false };
    } else if (hit.kind === 'opening') {
      this.drag = { kind: 'opening', id: hit.id, moved: false };
    } else {
      const w = plan.walls.find((x) => x.id === hit.id)!;
      this.drag = { kind: 'wall', id: w.id, start: world, a: { ...w.a }, b: { ...w.b }, moved: false };
    }
  }

  private onMove(e: PointerEvent): void {
    const s = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, s);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()] as [Vec2, Vec2];
      const d = dist(a, b);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.view = pan(
        zoomAt(this.view, mid, d / Math.max(1, this.pinch.d)),
        mid.x - this.pinch.mid.x,
        mid.y - this.pinch.mid.y,
      );
      this.pinch = { d, mid };
      this.request();
      return;
    }
    const world = toWorld(this.view, s);
    const tool = this.host.tool();
    if (tool === 'wall' || tool === 'door' || tool === 'window' || (tool === 'room' && !this.drag)) {
      if (tool === 'wall') {
        const sn = this.snapped(world, this.chain?.anchor ?? null);
        this.hover = sn.point;
        this.hoverSnap = sn.kind;
      } else {
        this.hover = this.host.snap() && tool === 'room' ? snapToGrid(world, 0.05) : world;
        this.hoverSnap = 'none';
      }
      this.request();
    }
    const d = this.drag;
    if (!d) {
      if (tool === 'select' && e.pointerType === 'mouse') {
        const h = this.hit(world, s);
        this.canvas.style.cursor = h ? (h.kind === 'vertex' ? 'move' : 'grab') : 'default';
      }
      return;
    }
    const plan = this.host.plan();
    switch (d.kind) {
      case 'pan': {
        this.view = pan(this.view, s.x - d.last.x, s.y - d.last.y);
        d.last = s;
        this.request();
        break;
      }
      case 'room': {
        d.to = this.host.snap() ? snapToGrid(world, 0.05) : world;
        this.request();
        break;
      }
      case 'item': {
        const it = plan.items.find((x) => x.id === d.id);
        if (!it) break;
        let p = sub(world, d.grab);
        if (this.host.snap()) p = snapToGrid(p, 0.01);
        let patch: Partial<Item> = { x: p.x, y: p.y };
        if (this.host.snap() && catalogEntry(it.type)?.wallMounted && !e.altKey) {
          const pose = snapToWall({ ...it, ...p }, plan.walls, 0.18);
          if (pose) patch = { x: pose.x, y: pose.y, rot: pose.rot };
        }
        d.moved = true;
        this.host.commit(updateItem(plan, d.id, patch), `move:${d.id}`);
        this.canvas.style.cursor = 'grabbing';
        break;
      }
      case 'rotate': {
        const it = plan.items.find((x) => x.id === d.id);
        if (!it) break;
        let rot = angleOf({ x: it.x, y: it.y }, world) - Math.PI / 2;
        rot =
          this.host.snap() && !e.altKey
            ? snapRotation(rot, 15)
            : ((rot % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        this.host.commit(updateItem(plan, d.id, { rot }), `rot:${d.id}`);
        break;
      }
      case 'vertex': {
        const sn = this.snapped(world, null, d.at);
        if (dist(sn.point, d.at) < 1e-6) break;
        const next = moveVertex(plan, d.at, sn.point);
        d.at = sn.point;
        d.moved = true;
        this.hover = sn.point;
        this.hoverSnap = sn.kind;
        this.host.commit(next, 'vertex');
        break;
      }
      case 'wall': {
        const w = plan.walls.find((x) => x.id === d.id);
        if (!w) break;
        const n = normalize(perp(sub(d.b, d.a)));
        let k = (world.x - d.start.x) * n.x + (world.y - d.start.y) * n.y;
        if (this.host.snap()) k = Math.round(k / 0.05) * 0.05;
        const na = add(d.a, scale(n, k));
        const nb = add(d.b, scale(n, k));
        let next = moveVertex(plan, w.a, na);
        next = moveVertex(next, w.b, nb);
        d.moved = true;
        this.host.commit(next, `wall:${d.id}`);
        break;
      }
      case 'opening': {
        const o = plan.openings.find((x) => x.id === d.id);
        const w = o && plan.walls.find((x) => x.id === o.wallId);
        if (!o || !w) break;
        const pr = projectOnSegment(world, w.a, w.b);
        let offset = pr.t * wallLength(w);
        if (this.host.snap()) offset = Math.round(offset / 0.05) * 0.05;
        d.moved = true;
        this.host.commit(updateOpening(plan, o.id, { offset }), `open:${o.id}`);
        break;
      }
    }
  }

  private onUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    const d = this.drag;
    this.drag = null;
    if (d?.kind === 'room') {
      const wdt = Math.abs(d.to.x - d.from.x);
      const dep = Math.abs(d.to.y - d.from.y);
      if (wdt >= 0.6 && dep >= 0.6) {
        const origin = { x: Math.min(d.from.x, d.to.x), y: Math.min(d.from.y, d.to.y) };
        this.host.commit(addRectRoom(this.host.plan(), wdt, dep, origin));
        this.host.seal();
        this.host.notify(
          `Room ${formatLength(wdt, this.host.unit())} × ${formatLength(dep, this.host.unit())} added`,
        );
      } else this.host.notify('Drag a bit further: a room needs at least 60 × 60 cm', 'info');
      this.request();
    }
    if (d && d.kind !== 'pan') this.host.seal();
    if (this.host.tool() === 'select') this.canvas.style.cursor = 'default';
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const s = this.local(e);
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX) * 1.2 || e.deltaMode !== 0) {
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016) * (e.deltaMode === 1 ? 16 : 1));
      this.view = zoomAt(this.view, s, k);
    } else this.view = pan(this.view, -e.deltaX, -e.deltaY);
    this.request();
  }

  // ---- edits ----------------------------------------------------------------------------

  private placeChainPoint(p: Vec2, kind: SnapKind): void {
    let plan = this.host.plan();
    const splitIfOnWall = (pt: Vec2) => {
      const hit = nearestWall(pt, plan.walls, 1e-3);
      if (hit && hit.t > 1e-3 && hit.t < 1 - 1e-3) plan = splitWall(plan, hit.wall.id, pt).plan;
    };
    if (!this.chain) {
      if (kind === 'wall') {
        splitIfOnWall(p);
        if (plan !== this.host.plan()) this.host.commit(plan, 'chain');
      }
      this.chain = { start: p, anchor: p };
      this.host.hint(this.toolHint());
      this.request();
      return;
    }
    const a = this.chain.anchor;
    if (dist(a, p) < 0.1) {
      // clicking the same spot again ends the chain
      this.finishChain();
      return;
    }
    if (kind === 'wall' || kind === 'vertex' || kind === 'none') splitIfOnWall(p);
    const res = addWall(plan, a, p);
    if (!res.id) return;
    this.host.commit(res.plan, 'chain');
    this.host.seal();
    const closed =
      dist(p, this.chain.start) < 1e-3 || (kind === 'vertex' && this.vertexIsShared(res.plan, p));
    if (closed) {
      const rooms = detectRooms(res.plan).length;
      this.finishChain();
      if (rooms > 0) this.host.notify('Room closed — switch to 3D to walk through it');
      return;
    }
    this.chain.anchor = p;
    this.request();
  }

  private vertexIsShared(plan: Plan, p: Vec2): boolean {
    let n = 0;
    for (const w of plan.walls) if (dist(w.a, p) < 1e-3 || dist(w.b, p) < 1e-3) n++;
    return (
      n >= 3 ||
      (n === 2 && !!this.chain && dist(p, this.chain.anchor) > 1e-3 && dist(p, this.chain.start) > 1e-3)
    );
  }

  private placeOpening(world: Vec2, kind: OpeningKind): void {
    const plan = this.host.plan();
    const hit = nearestWall(world, plan.walls, Math.max(0.3, 18 / this.view.scale));
    if (!hit) {
      this.host.notify(`Click on a wall to place the ${kind}`, 'info');
      return;
    }
    let offset = hit.t * wallLength(hit.wall);
    if (this.host.snap()) offset = Math.round(offset / 0.05) * 0.05;
    const res = addOpening(plan, hit.wall.id, kind, offset);
    if (!res.id) {
      this.host.notify(`The ${kind} does not fit there`, 'warn');
      return;
    }
    this.host.commit(res.plan);
    this.host.seal();
    this.host.select({ kind: 'opening', id: res.id });
  }

  // ---- hit testing ----------------------------------------------------------------------

  private handlePos(it: Item): Vec2 {
    const front = { x: -Math.sin(it.rot), y: Math.cos(it.rot) };
    return add({ x: it.x, y: it.y }, scale(front, it.d / 2 + HANDLE_PX / this.view.scale));
  }

  private hit(
    world: Vec2,
    screen: Vec2,
  ): { kind: 'item' | 'opening' | 'wall'; id: string } | { kind: 'vertex'; at: Vec2 } | null {
    const plan = this.host.plan();
    const px = 1 / this.view.scale;
    for (const v of vertices(plan))
      if (dist(toScreen(this.view, v), screen) < 9) return { kind: 'vertex', at: v };
    for (const o of plan.openings) {
      const w = plan.walls.find((x) => x.id === o.wallId);
      if (!w) continue;
      const c = pointOnWall(w, o.offset);
      const dir = normalize(sub(w.b, w.a));
      const a = add(c, scale(dir, -o.width / 2));
      const b = add(c, scale(dir, o.width / 2));
      if (projectOnSegment(world, a, b).distance < w.thickness / 2 + 5 * px)
        return { kind: 'opening', id: o.id };
    }
    // topmost item first; flat rugs last so the furniture on them wins
    const items = [...plan.items]
      .reverse()
      .sort((p, q) => Number(catalogEntry(p.type)?.flat ?? 0) - Number(catalogEntry(q.type)?.flat ?? 0));
    for (const it of items) if (pointInPolygon(world, itemPolygon(it))) return { kind: 'item', id: it.id };
    for (const w of plan.walls) {
      if (projectOnSegment(world, w.a, w.b).distance < w.thickness / 2 + 5 * px)
        return { kind: 'wall', id: w.id };
    }
    return null;
  }

  // ---- painting -------------------------------------------------------------------------

  private resize(): void {
    const el = this.canvas.parentElement ?? this.canvas;
    const r = { width: el.clientWidth, height: el.clientHeight };
    if (r.width < 2 || r.height < 2) return;
    const first = this.w === 0;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.canvas.style.width = `${r.width}px`;
    this.canvas.style.height = `${r.height}px`;
    if (first) {
      this.refreshTheme();
      this.fit();
    }
    this.request();
  }

  private paint(): void {
    const c = this.ctx;
    const C = this.colors;
    const v = this.view;
    const plan = this.host.plan();
    const unit = this.host.unit();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = C['plan-bg']!;
    c.fillRect(0, 0, this.w, this.h);
    this.paintGrid();

    // rooms
    const rooms = detectRooms(plan);
    for (const r of rooms) {
      c.beginPath();
      r.polygon.forEach((p, i) => {
        const s = toScreen(v, p);
        if (i) c.lineTo(s.x, s.y);
        else c.moveTo(s.x, s.y);
      });
      c.closePath();
      c.fillStyle = C.room!;
      c.fill();
    }

    // furniture (flat first)
    const sel = this.host.selection();
    const bad = this.host.issues();
    const items = [...plan.items].sort(
      (p, q) => Number(catalogEntry(q.type)?.flat ?? 0) - Number(catalogEntry(p.type)?.flat ?? 0),
    );
    for (const it of items) this.paintItem(it, sel?.kind === 'item' && sel.id === it.id, bad.has(it.id));

    // walls
    for (const w of plan.walls) this.paintWall(w, sel?.kind === 'wall' && sel.id === w.id);
    for (const o of plan.openings) {
      const w = plan.walls.find((x) => x.id === o.wallId);
      if (w) this.paintOpening(w, o.offset, o.width, o.kind, sel?.kind === 'opening' && sel.id === o.id);
    }
    // wall dimensions
    if (v.scale > 22)
      for (const w of plan.walls)
        this.dimension(w.a, w.b, w.thickness / 2 + 14 / v.scale, formatLength(wallLength(w), unit), C.muted!);
    // vertices
    for (const p of vertices(plan)) {
      const s = toScreen(v, p);
      c.beginPath();
      c.arc(s.x, s.y, 3.2, 0, Math.PI * 2);
      c.fillStyle = C['plan-bg']!;
      c.fill();
      c.strokeStyle = C.wall!;
      c.lineWidth = 1.4;
      c.stroke();
    }
    // room labels
    rooms.forEach((r, i) => {
      const s = toScreen(v, centroid(r.polygon));
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '600 12px system-ui, sans-serif';
      c.fillStyle = C.text!;
      c.globalAlpha = 0.8;
      c.fillText(`Room ${i + 1}`, s.x, s.y - 9);
      c.font = '500 12px ui-monospace, monospace';
      c.fillStyle = C.accent!;
      c.fillText(formatArea(r.clearArea), s.x, s.y + 8);
      c.globalAlpha = 1;
    });

    this.paintToolOverlay();
  }

  private paintGrid(): void {
    const c = this.ctx;
    const v = this.view;
    const step = gridStep(v.scale);
    const tl = toWorld(v, { x: 0, y: 0 });
    const br = toWorld(v, { x: this.w, y: this.h });
    const major = step >= 1 ? step * 5 : 1;
    for (const [s, color, lw] of [
      [step, this.colors['plan-grid']!, 1],
      [major, this.colors['plan-grid-major']!, 1],
    ] as const) {
      c.beginPath();
      for (let x = Math.floor(tl.x / s) * s; x <= br.x; x += s) {
        const sx = Math.round(v.ox + x * v.scale) + 0.5;
        c.moveTo(sx, 0);
        c.lineTo(sx, this.h);
      }
      for (let y = Math.floor(tl.y / s) * s; y <= br.y; y += s) {
        const sy = Math.round(v.oy + y * v.scale) + 0.5;
        c.moveTo(0, sy);
        c.lineTo(this.w, sy);
      }
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.stroke();
    }
  }

  private rectPath(center: Vec2, w: number, d: number, rot: number): void {
    const c = this.ctx;
    const hw = w / 2;
    const hd = d / 2;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    const pts = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([x, y]) =>
      toScreen(this.view, { x: center.x + x! * cs - y! * sn, y: center.y + x! * sn + y! * cs }),
    );
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
  }

  private paintWall(w: Wall, selected: boolean): void {
    const l = wallLength(w);
    const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
    this.rectPath(mid, l + w.thickness, w.thickness, wallAngle(w));
    this.ctx.fillStyle = selected ? this.colors['wall-sel']! : this.colors.wall!;
    this.ctx.fill();
  }

  private paintOpening(w: Wall, offset: number, width: number, kind: OpeningKind, selected: boolean): void {
    const c = this.ctx;
    const v = this.view;
    const ang = wallAngle(w);
    const centre = pointOnWall(w, offset);
    this.rectPath(centre, width, w.thickness + 2 / v.scale, ang);
    c.fillStyle = this.colors['plan-bg']!;
    c.fill();
    const dir = normalize(sub(w.b, w.a));
    const n = perp(dir);
    const a = add(centre, scale(dir, -width / 2));
    const b = add(centre, scale(dir, width / 2));
    c.strokeStyle = selected ? this.colors.accent! : this.colors.wall!;
    c.lineWidth = selected ? 2.2 : 1.4;
    if (kind === 'window') {
      for (const k of [-0.18, 0.18]) {
        const o = scale(n, k * w.thickness);
        const s1 = toScreen(v, add(a, o));
        const s2 = toScreen(v, add(b, o));
        c.beginPath();
        c.moveTo(s1.x, s1.y);
        c.lineTo(s2.x, s2.y);
        c.stroke();
      }
      for (const p of [a, b]) {
        const s1 = toScreen(v, add(p, scale(n, -w.thickness / 2)));
        const s2 = toScreen(v, add(p, scale(n, w.thickness / 2)));
        c.beginPath();
        c.moveTo(s1.x, s1.y);
        c.lineTo(s2.x, s2.y);
        c.stroke();
      }
    } else {
      // leaf hinged at a, opening towards the left-hand normal, plus the swing arc
      const hinge = add(a, scale(n, w.thickness / 2));
      const tip = add(hinge, scale(n, width));
      const sh = toScreen(v, hinge);
      const st = toScreen(v, tip);
      c.beginPath();
      c.moveTo(sh.x, sh.y);
      c.lineTo(st.x, st.y);
      c.stroke();
      c.beginPath();
      const start = Math.atan2(n.y, n.x);
      c.arc(sh.x, sh.y, width * v.scale, start, start - Math.PI / 2, true);
      c.setLineDash([4, 4]);
      c.lineWidth = 1;
      c.stroke();
      c.setLineDash([]);
    }
    if (selected && v.scale > 22)
      this.dimension(
        a,
        b,
        -(w.thickness / 2 + 14 / v.scale),
        formatLength(width, this.host.unit()),
        this.colors.accent!,
      );
  }

  private paintItem(it: Item, selected: boolean, bad: boolean): void {
    const c = this.ctx;
    const C = this.colors;
    const flat = catalogEntry(it.type)?.flat;
    this.rectPath({ x: it.x, y: it.y }, it.w, it.d, it.rot);
    c.fillStyle = it.color;
    c.globalAlpha = flat ? 0.35 : 0.82;
    c.fill();
    c.globalAlpha = 1;
    c.strokeStyle = bad ? C.danger! : selected ? C.accent! : C['item-stroke']!;
    c.lineWidth = bad || selected ? 2 : 1;
    if (bad) c.setLineDash([5, 3]);
    c.stroke();
    c.setLineDash([]);
    // back edge marker for pieces that stand against a wall
    const back = { x: Math.sin(it.rot), y: -Math.cos(it.rot) };
    const side = { x: Math.cos(it.rot), y: Math.sin(it.rot) };
    if (!flat) {
      const b0 = add({ x: it.x, y: it.y }, scale(back, it.d / 2 - Math.min(0.08, it.d * 0.2)));
      const p1 = toScreen(this.view, add(b0, scale(side, -it.w / 2 + 0.04)));
      const p2 = toScreen(this.view, add(b0, scale(side, it.w / 2 - 0.04)));
      c.beginPath();
      c.moveTo(p1.x, p1.y);
      c.lineTo(p2.x, p2.y);
      c.strokeStyle = 'rgba(0,0,0,.35)';
      c.lineWidth = 1;
      c.stroke();
    }
    const s = toScreen(this.view, { x: it.x, y: it.y });
    const minSide = Math.min(it.w, it.d) * this.view.scale;
    if (minSide > 26 && this.view.scale > 40) {
      c.font = '600 10.5px system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const name = it.label ?? catalogEntry(it.type)?.name ?? 'Model';
      const tw = c.measureText(name).width;
      if (tw < Math.max(it.w, it.d) * this.view.scale - 6) {
        c.fillStyle = 'rgba(10,10,14,.55)';
        c.fillRect(s.x - tw / 2 - 4, s.y - 8, tw + 8, 16);
        c.fillStyle = '#fff';
        c.fillText(name, s.x, s.y + 0.5);
      }
    }
    if (selected) {
      const hp = toScreen(this.view, this.handlePos(it));
      const front = toScreen(
        this.view,
        add({ x: it.x, y: it.y }, scale({ x: -Math.sin(it.rot), y: Math.cos(it.rot) }, it.d / 2)),
      );
      c.beginPath();
      c.moveTo(front.x, front.y);
      c.lineTo(hp.x, hp.y);
      c.strokeStyle = C.accent!;
      c.lineWidth = 1.5;
      c.stroke();
      c.beginPath();
      c.arc(hp.x, hp.y, 7, 0, Math.PI * 2);
      c.fillStyle = C.accent!;
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      c.stroke();
      this.dimension(
        add({ x: it.x, y: it.y }, add(scale(side, -it.w / 2), scale(back, it.d / 2))),
        add({ x: it.x, y: it.y }, add(scale(side, it.w / 2), scale(back, it.d / 2))),
        -14 / this.view.scale,
        formatLength(it.w, this.host.unit()),
        C.accent!,
      );
    }
  }

  /** A dimension label along a→b, pushed `off` metres along the left-hand normal, kept upright. */
  private dimension(a: Vec2, b: Vec2, off: number, text: string, color: string): void {
    const c = this.ctx;
    const n = normalize(perp(sub(b, a)));
    const m = add({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, scale(n, off));
    const s = toScreen(this.view, m);
    let ang = angleOf(a, b);
    if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
    const lengthPx = dist(a, b) * this.view.scale;
    c.save();
    c.translate(s.x, s.y);
    c.rotate(ang);
    c.font = '500 11px ui-monospace, SFMono-Regular, monospace';
    const tw = c.measureText(text).width;
    if (tw + 8 < lengthPx) {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = this.colors['plan-bg']!;
      c.globalAlpha = 0.85;
      c.fillRect(-tw / 2 - 3, -7, tw + 6, 14);
      c.globalAlpha = 1;
      c.fillStyle = color;
      c.fillText(text, 0, 0.5);
    }
    c.restore();
  }

  private paintToolOverlay(): void {
    const c = this.ctx;
    const C = this.colors;
    const v = this.view;
    const unit = this.host.unit();
    const tool = this.host.tool();
    if (this.drag?.kind === 'room') {
      const { from, to } = this.drag;
      const a = toScreen(v, from);
      const b = toScreen(v, to);
      c.fillStyle = C.room!;
      c.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      c.setLineDash([6, 4]);
      c.strokeStyle = C.accent!;
      c.lineWidth = 2;
      c.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      c.setLineDash([]);
      const x0 = Math.min(from.x, to.x);
      const y0 = Math.min(from.y, to.y);
      const x1 = Math.max(from.x, to.x);
      const y1 = Math.max(from.y, to.y);
      this.dimension({ x: x0, y: y0 }, { x: x1, y: y0 }, 0.25, formatLength(x1 - x0, unit), C.accent!);
      this.dimension({ x: x0, y: y1 }, { x: x0, y: y0 }, 0.25, formatLength(y1 - y0, unit), C.accent!);
      return;
    }
    if (tool === 'wall' && this.hover) {
      const h = toScreen(v, this.hover);
      if (this.chain) {
        const a = toScreen(v, this.chain.anchor);
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(h.x, h.y);
        c.strokeStyle = C.accent!;
        c.lineWidth = Math.max(3, 0.15 * v.scale);
        c.globalAlpha = 0.55;
        c.stroke();
        c.globalAlpha = 1;
        this.dimension(
          this.chain.anchor,
          this.hover,
          0.28,
          formatLength(dist(this.chain.anchor, this.hover), unit),
          C.accent!,
        );
      }
      c.beginPath();
      c.arc(h.x, h.y, this.hoverSnap === 'vertex' ? 8 : 5, 0, Math.PI * 2);
      c.strokeStyle = C.accent!;
      c.lineWidth = 2;
      c.stroke();
      if (this.hoverSnap !== 'none' && this.hoverSnap !== 'grid') {
        c.font = '600 10px system-ui, sans-serif';
        c.fillStyle = C.accent!;
        c.textAlign = 'left';
        c.fillText(this.hoverSnap, h.x + 10, h.y - 10);
      }
    }
    if ((tool === 'door' || tool === 'window') && this.hover) {
      const plan = this.host.plan();
      const hit = nearestWall(this.hover, plan.walls, Math.max(0.3, 18 / v.scale));
      if (hit) {
        const width = tool === 'door' ? 0.9 : 1.2;
        const dir = normalize(sub(hit.wall.b, hit.wall.a));
        const a = toScreen(v, add(hit.point, scale(dir, -width / 2)));
        const b = toScreen(v, add(hit.point, scale(dir, width / 2)));
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.strokeStyle = C.accent!;
        c.lineWidth = Math.max(4, hit.wall.thickness * v.scale);
        c.globalAlpha = 0.6;
        c.stroke();
        c.globalAlpha = 1;
      }
    }
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return (
    !!t &&
    (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
  );
}

/** Parse a typed wall length, using the display unit for bare numbers. */
export function parseTypedLength(s: string, unit: UnitSystem): number | null {
  const l = parseLength(s, unit);
  return l !== null && l >= 0.1 && l <= 50 ? l : null;
}
