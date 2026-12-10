/**
 * Save/load. A plan file is plain JSON; a share link packs the same JSON with deflate into a
 * base64url URL fragment, so the plan never leaves the browser. Loading validates every field
 * and refuses anything that is not a plan instead of half-loading it.
 */
import {
  FLOORS,
  LIGHTS,
  LIMITS,
  clamp,
  emptyPlan,
  fitOpening,
  type Item,
  type Opening,
  type Plan,
  type Wall,
} from './plan';

export const FILE_KIND = 'space-planner/plan';

export class PlanError extends Error {
  override name = 'PlanError';
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** The JSON document written to disk. Numbers are rounded to the millimetre. */
export function toDocument(plan: Plan): Record<string, unknown> {
  return {
    kind: FILE_KIND,
    version: plan.version,
    name: plan.name,
    wallHeight: r3(plan.wallHeight),
    floor: plan.floor,
    wallColor: plan.wallColor,
    light: plan.light,
    walls: plan.walls.map((w) => ({
      id: w.id,
      a: [r3(w.a.x), r3(w.a.y)],
      b: [r3(w.b.x), r3(w.b.y)],
      t: r3(w.thickness),
    })),
    openings: plan.openings.map((o) => ({
      id: o.id,
      wall: o.wallId,
      kind: o.kind,
      at: r3(o.offset),
      w: r3(o.width),
      h: r3(o.height),
      sill: r3(o.sill),
    })),
    items: plan.items
      .filter((it) => !it.model)
      .map((it) => ({
        id: it.id,
        type: it.type,
        x: r3(it.x),
        y: r3(it.y),
        rot: it.rot,
        w: r3(it.w),
        d: r3(it.d),
        h: r3(it.h),
        color: it.color,
        ...(it.label ? { label: it.label } : {}),
      })),
  };
}

export const serializePlan = (plan: Plan): string => JSON.stringify(toDocument(plan), null, 2);

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function num(x: unknown, what: string): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new PlanError(`${what} must be a finite number`);
  return x;
}

function pt(x: unknown, what: string): { x: number; y: number } {
  if (!Array.isArray(x) || x.length !== 2) throw new PlanError(`${what} must be [x, y]`);
  return { x: num(x[0], what), y: num(x[1], what) };
}

function str(x: unknown, what: string, max = 80): string {
  if (typeof x !== 'string' || x.length === 0 || x.length > max)
    throw new PlanError(`${what} must be a short string`);
  return x;
}

const COLOR = /^#[0-9a-f]{6}$/i;
const color = (x: unknown, fallback: string) =>
  typeof x === 'string' && COLOR.test(x) ? x.toLowerCase() : fallback;

/** Parse and validate a plan document (object form). Throws PlanError with a readable reason. */
export function fromDocument(doc: unknown): Plan {
  if (!isObj(doc)) throw new PlanError('Not a plan file');
  if (doc.kind !== undefined && doc.kind !== FILE_KIND) throw new PlanError('Not a space-planner file');
  if (doc.version !== undefined && doc.version !== 1)
    throw new PlanError(`Unsupported version ${String(doc.version)}`);
  const base = emptyPlan();
  const walls = doc.walls ?? [];
  const openings = doc.openings ?? [];
  const items = doc.items ?? [];
  if (!Array.isArray(walls) || !Array.isArray(openings) || !Array.isArray(items)) {
    throw new PlanError('walls, openings and items must be lists');
  }
  if (walls.length > 500 || openings.length > 500 || items.length > 1000)
    throw new PlanError('Plan is too large');

  const plan: Plan = {
    ...base,
    name: typeof doc.name === 'string' && doc.name.trim() ? doc.name.slice(0, 80) : base.name,
    wallHeight:
      doc.wallHeight === undefined
        ? base.wallHeight
        : clamp(num(doc.wallHeight, 'wallHeight'), LIMITS.minHeight, LIMITS.maxHeight),
    floor: FLOORS.includes(doc.floor as Plan['floor']) ? (doc.floor as Plan['floor']) : base.floor,
    light: LIGHTS.includes(doc.light as Plan['light']) ? (doc.light as Plan['light']) : base.light,
    wallColor: color(doc.wallColor, base.wallColor),
    walls: [],
    openings: [],
    items: [],
  };

  const ids = new Set<string>();
  const uniq = (id: string) => {
    if (ids.has(id)) throw new PlanError(`Duplicate id ${id}`);
    ids.add(id);
    return id;
  };

  plan.walls = walls.map((w, i): Wall => {
    if (!isObj(w)) throw new PlanError(`Wall ${i + 1} is not an object`);
    return {
      id: uniq(str(w.id, `Wall ${i + 1} id`, 24)),
      a: pt(w.a, `Wall ${i + 1} start`),
      b: pt(w.b, `Wall ${i + 1} end`),
      thickness: clamp(
        w.t === undefined ? 0.15 : num(w.t, `Wall ${i + 1} thickness`),
        LIMITS.minThickness,
        LIMITS.maxThickness,
      ),
    };
  });

  for (const [i, o] of openings.entries()) {
    if (!isObj(o)) throw new PlanError(`Opening ${i + 1} is not an object`);
    const kind = o.kind === 'door' || o.kind === 'window' ? o.kind : null;
    if (!kind) throw new PlanError(`Opening ${i + 1} must be a door or a window`);
    const draft: Opening = {
      id: uniq(str(o.id, `Opening ${i + 1} id`, 24)),
      wallId: str(o.wall, `Opening ${i + 1} wall`, 24),
      kind,
      offset: num(o.at, `Opening ${i + 1} position`),
      width: num(o.w, `Opening ${i + 1} width`),
      height: num(o.h, `Opening ${i + 1} height`),
      sill: o.sill === undefined ? 0 : num(o.sill, `Opening ${i + 1} sill`),
    };
    const fitted = fitOpening(plan, draft);
    if (fitted) plan.openings.push(fitted); // openings that no longer fit are dropped, not fatal
  }

  plan.items = items.map((it, i): Item => {
    if (!isObj(it)) throw new PlanError(`Item ${i + 1} is not an object`);
    const size = (x: unknown, what: string) => clamp(num(x, `Item ${i + 1} ${what}`), 0.005, 20);
    const out: Item = {
      id: uniq(str(it.id, `Item ${i + 1} id`, 24)),
      type: str(it.type, `Item ${i + 1} type`, 40),
      x: num(it.x, `Item ${i + 1} x`),
      y: num(it.y, `Item ${i + 1} y`),
      rot: it.rot === undefined ? 0 : num(it.rot, `Item ${i + 1} rotation`),
      w: size(it.w, 'width'),
      d: size(it.d, 'depth'),
      h: size(it.h, 'height'),
      color: color(it.color, '#888888'),
    };
    if (typeof it.label === 'string' && it.label.trim()) out.label = it.label.slice(0, 60);
    return out;
  });

  return plan;
}

export function parsePlan(text: string): Plan {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new PlanError('The file is not valid JSON');
  }
  return fromDocument(doc);
}

// ---- share links -------------------------------------------------------------------------

function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new PlanError('The link is damaged');
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** Pack a plan into a URL-safe string ("p1." + base64url(deflate-raw(json))). */
export async function encodeShare(plan: Plan): Promise<string> {
  const json = JSON.stringify(toDocument(plan));
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return `p1.${toBase64Url(packed)}`;
}

/** Inverse of encodeShare. Refuses anything over 1 MB unpacked (a zip bomb guard). */
export async function decodeShare(token: string): Promise<Plan> {
  if (!token.startsWith('p1.')) throw new PlanError('Unknown link format');
  let bytes: Uint8Array;
  try {
    bytes = await pipe(fromBase64Url(token.slice(3)), new DecompressionStream('deflate-raw'));
  } catch (e) {
    if (e instanceof PlanError) throw e;
    throw new PlanError('The link is damaged');
  }
  if (bytes.length > 1_000_000) throw new PlanError('Plan is too large');
  return parsePlan(new TextDecoder().decode(bytes));
}

/** A file-system friendly name: "Loft 2 — draft" → "loft-2-draft.space.json". */
export function fileName(plan: Plan): string {
  const base =
    plan.name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'space';
  return `${base}.space.json`;
}
