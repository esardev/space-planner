/**
 * Parametric low-poly furniture. Each builder makes a group of boxes/cylinders sized to the
 * item's real width (x), depth (z) and height (y), standing on y = 0, front facing +z.
 * No external models, so every piece scales cleanly when you change its dimensions.
 */
import * as THREE from 'three';
import type { Item } from '../core/plan';

type Mats = {
  main: THREE.Material;
  dark: THREE.Material;
  wood: THREE.Material;
  metal: THREE.Material;
  soft: THREE.Material;
};

const cache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(
  color: string,
  roughness = 0.75,
  metalness = 0,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {},
) {
  const key = `${color}|${roughness}|${metalness}|${JSON.stringify(extra)}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    cache.set(key, m);
  }
  return m;
}

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
const sphGeo = new THREE.SphereGeometry(0.5, 20, 14);

function box(
  g: THREE.Group,
  m: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
) {
  const mesh = new THREE.Mesh(boxGeo, m);
  mesh.scale.set(Math.max(w, 1e-3), Math.max(h, 1e-3), Math.max(d, 1e-3));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

function cyl(g: THREE.Group, m: THREE.Material, r: number, h: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(cylGeo, m);
  mesh.scale.set(r * 2, h, r * 2);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

function sphere(g: THREE.Group, m: THREE.Material, r: number, x: number, y: number, z: number, sy = 1) {
  const mesh = new THREE.Mesh(sphGeo, m);
  mesh.scale.set(r * 2, r * 2 * sy, r * 2);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

/** Four legs inset from the corners. */
function legs(g: THREE.Group, m: THREE.Material, w: number, d: number, h: number, t = 0.04, inset = 0.05) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) box(g, m, t, h, t, sx * (w / 2 - inset), 0, sz * (d / 2 - inset));
}

type Builder = (g: THREE.Group, w: number, d: number, h: number, m: Mats) => void;

const B: Record<string, Builder> = {
  sofa(g, w, d, h, m) {
    const seatH = h * 0.5;
    const arm = Math.min(0.22, w * 0.12);
    box(g, m.dark, w, 0.08, d, 0, 0, 0);
    box(g, m.main, w - 2 * arm, seatH - 0.08, d * 0.78, 0, 0.08, d * 0.1);
    box(g, m.main, w, h - 0.08, d * 0.24, 0, 0.08, -d / 2 + d * 0.12);
    for (const s of [-1, 1]) box(g, m.main, arm, h * 0.72, d, s * (w / 2 - arm / 2), 0.08, 0);
    const n = w > 1.6 ? 3 : 2;
    const cw = (w - 2 * arm) / n;
    for (let i = 0; i < n; i++)
      box(g, m.soft, cw - 0.03, 0.1, d * 0.66, -w / 2 + arm + cw * (i + 0.5), seatH, d * 0.14);
  },
  armchair(g, w, d, h, m) {
    B.sofa!(g, w, d, h, m);
  },
  'coffee-table'(g, w, d, h, m) {
    box(g, m.wood, w, 0.04, d, 0, h - 0.04, 0);
    box(g, m.wood, w - 0.1, 0.02, d - 0.1, 0, h * 0.25, 0);
    legs(g, m.metal, w, d, h - 0.04, 0.03, 0.04);
  },
  'tv-unit'(g, w, d, h, m) {
    box(g, m.main, w, h - 0.06, d, 0, 0.06, 0);
    legs(g, m.metal, w, d, 0.06, 0.03, 0.08);
    for (const s of [-1, 0, 1])
      box(g, m.wood, w / 3 - 0.03, h * 0.6, 0.01, (s * w) / 3, 0.06 + h * 0.15, d / 2);
    // the TV itself
    box(g, mat('#111114', 0.3, 0.2), Math.min(1.45, w * 0.8), 0.04, 0.08, 0, h, -d * 0.1);
    box(
      g,
      mat('#0b0d12', 0.15, 0.1, { emissive: new THREE.Color('#1b2a44'), emissiveIntensity: 0.6 }),
      Math.min(1.45, w * 0.8),
      0.82,
      0.04,
      0,
      h + 0.04,
      -d * 0.1,
    );
  },
  bookshelf(g, w, d, h, m) {
    const t = 0.025;
    for (const s of [-1, 1]) box(g, m.main, t, h, d, s * (w / 2 - t / 2), 0, 0);
    box(g, m.main, w, h, t, 0, 0, -d / 2 + t / 2);
    const shelves = Math.max(3, Math.round(h / 0.38));
    const colors = ['#8c3b3b', '#2f5d7c', '#c7a24a', '#3d6b4f', '#5a4a7a', '#d9d2c5'];
    for (let i = 0; i <= shelves; i++) {
      const y = (i * (h - t)) / shelves;
      box(g, m.main, w - 2 * t, t, d - t, 0, y, t / 2);
      if (i === shelves) continue;
      let x = -w / 2 + t + 0.02;
      let k = i;
      while (x < w / 2 - t - 0.06) {
        const bw = 0.025 + ((k * 7) % 5) * 0.008;
        const bh = (h / shelves) * (0.55 + ((k * 3) % 4) * 0.08);
        box(g, mat(colors[k % colors.length]!), bw, bh, d * 0.7, x + bw / 2, y + t, 0.02);
        x += bw + 0.004;
        k++;
      }
    }
  },
  rug(g, w, d, h, m) {
    const t = Math.max(h, 0.008);
    box(g, m.main, w, t, d, 0, 0.002, 0);
    const inner = new THREE.Color((m.main as THREE.MeshStandardMaterial).color).lerp(
      new THREE.Color('#f0e6d6'),
      0.45,
    );
    box(g, mat(`#${inner.getHexString()}`, 0.95), w * 0.82, t + 0.001, d * 0.75, 0, 0.002, 0);
  },
  'bed-double'(g, w, d, h, m) {
    box(g, m.wood, w, 0.3, d, 0, 0, 0);
    box(g, m.main, w - 0.06, 0.22, d - 0.08, 0, 0.3, 0.02);
    box(g, m.wood, w + 0.04, h, 0.08, 0, 0, -d / 2 + 0.04);
    box(g, mat('#7a8ea3', 0.9), w - 0.04, 0.06, d * 0.62, 0, 0.5, d * 0.17);
    const pillows = w > 1.2 ? 2 : 1;
    for (let i = 0; i < pillows; i++) {
      const pw = (w - 0.2) / pillows;
      box(g, m.soft, pw - 0.06, 0.12, 0.4, -w / 2 + 0.1 + pw * (i + 0.5), 0.52, -d / 2 + 0.32);
    }
  },
  'bed-single'(g, w, d, h, m) {
    B['bed-double']!(g, w, d, h, m);
  },
  wardrobe(g, w, d, h, m) {
    box(g, m.main, w, h - 0.05, d, 0, 0.05, 0);
    box(g, m.dark, w - 0.02, 0.05, d - 0.04, 0, 0, 0);
    const doors = Math.max(2, Math.round(w / 0.5));
    for (let i = 1; i < doors; i++)
      box(g, m.dark, 0.006, h - 0.15, 0.01, -w / 2 + (w * i) / doors, 0.1, d / 2);
    for (let i = 0; i < doors; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / doors + (i % 2 ? -1 : 1) * (w / doors) * 0.35;
      box(g, m.metal, 0.015, 0.25, 0.025, x, h * 0.45, d / 2 + 0.01);
    }
  },
  nightstand(g, w, d, h, m) {
    box(g, m.main, w, h - 0.08, d, 0, 0.08, 0);
    legs(g, m.metal, w, d, 0.08, 0.025, 0.04);
    box(g, m.dark, w - 0.04, 0.004, 0.01, 0, h * 0.55, d / 2);
    cyl(g, m.metal, 0.06, 0.25, w * 0.15, h, -d * 0.1);
    sphere(
      g,
      mat('#fff4dc', 0.6, 0, { emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0.4 }),
      0.1,
      w * 0.15,
      h + 0.32,
      -d * 0.1,
      0.8,
    );
  },
  'dining-table'(g, w, d, h, m) {
    box(g, m.wood, w, 0.045, d, 0, h - 0.045, 0);
    legs(g, m.dark, w, d, h - 0.045, 0.05, 0.08);
  },
  chair(g, w, d, h, m) {
    const seat = 0.46;
    box(g, m.main, w, 0.05, d, 0, seat - 0.05, 0);
    legs(g, m.dark, w, d, seat - 0.05, 0.03, 0.04);
    box(g, m.main, w, h - seat, 0.04, 0, seat, -d / 2 + 0.02);
  },
  desk(g, w, d, h, m) {
    box(g, m.main, w, 0.035, d, 0, h - 0.035, 0);
    for (const s of [-1, 1]) box(g, m.dark, 0.04, h - 0.035, d - 0.06, s * (w / 2 - 0.04), 0, 0);
    box(g, mat('#1a1c22', 0.3, 0.2), 0.6, 0.36, 0.03, 0, h + 0.12, -d * 0.25);
    box(g, m.metal, 0.06, 0.12, 0.06, 0, h, -d * 0.25);
    box(g, mat('#232530', 0.5), 0.42, 0.015, 0.14, 0, h, d * 0.12);
  },
  'office-chair'(g, w, d, h, m) {
    cyl(g, m.metal, w * 0.42, 0.05, 0, 0, 0);
    cyl(g, m.metal, 0.03, 0.4, 0, 0.05, 0);
    box(g, m.main, w * 0.85, 0.08, d * 0.8, 0, 0.45, 0.02);
    box(g, m.main, w * 0.8, h - 0.6, 0.06, 0, 0.6, -d * 0.36);
  },
  'kitchen-run'(g, w, d, h, m) {
    box(g, m.main, w, h - 0.1, d - 0.04, 0, 0.1, -0.02);
    box(g, m.dark, w, 0.1, d - 0.1, 0, 0, -0.05);
    box(g, mat('#2a2b2f', 0.35, 0.1), w + 0.02, 0.04, d, 0, h - 0.04, 0);
    const doors = Math.max(2, Math.round(w / 0.6));
    for (let i = 1; i < doors; i++)
      box(g, m.dark, 0.006, h - 0.2, 0.01, -w / 2 + (w * i) / doors, 0.12, d / 2 - 0.035);
    // sink and hob
    box(g, mat('#b9bec4', 0.25, 0.8), 0.5, 0.01, 0.4, -w * 0.22, h, 0);
    box(g, mat('#121214', 0.2, 0.3), 0.6, 0.01, 0.5, w * 0.24, h, 0);
    cyl(g, mat('#b9bec4', 0.25, 0.8), 0.015, 0.3, -w * 0.22, h, -d * 0.35);
    // wall cabinets
    box(g, m.main, w, 0.7, 0.35, 0, h + 0.62, -d / 2 + 0.175);
  },
  fridge(g, w, d, h, m) {
    box(g, m.main, w, h, d, 0, 0, 0);
    box(g, m.dark, w - 0.01, 0.006, 0.01, 0, h * 0.62, d / 2);
    box(g, m.metal, 0.02, 0.4, 0.03, w * 0.38, h * 0.68, d / 2 + 0.01);
    box(g, m.metal, 0.02, 0.5, 0.03, w * 0.38, h * 0.25, d / 2 + 0.01);
  },
  island(g, w, d, h, m) {
    box(g, m.main, w - 0.1, h - 0.04, d - 0.1, 0, 0, 0);
    box(g, mat('#e8e4dc', 0.3), w, 0.04, d, 0, h - 0.04, 0);
  },
  bathtub(g, w, d, h, m) {
    box(g, m.main, w, h, d, 0, 0, 0);
    box(
      g,
      mat('#cfe3ea', 0.15, 0, { transparent: true, opacity: 0.85 }),
      w - 0.14,
      0.01,
      d - 0.14,
      0,
      h - 0.12,
      0,
    );
    cyl(g, m.metal, 0.02, 0.2, -w / 2 + 0.12, h, -d / 2 + 0.1);
  },
  shower(g, w, d, h, m) {
    box(g, m.main, w, 0.06, d, 0, 0, 0);
    const glass = mat('#bfe0ea', 0.05, 0, { transparent: true, opacity: 0.25 });
    box(g, glass, w, h - 0.06, 0.01, 0, 0.06, d / 2);
    box(g, glass, 0.01, h - 0.06, d, -w / 2, 0.06, 0);
    cyl(g, m.metal, 0.012, h - 0.2, w / 2 - 0.08, 0.06, -d / 2 + 0.08);
    cyl(g, m.metal, 0.1, 0.015, w / 2 - 0.2, h - 0.2, -d / 2 + 0.2);
  },
  toilet(g, w, d, h, m) {
    box(g, m.main, w * 0.95, h - 0.38, 0.18, 0, 0.38, -d / 2 + 0.09);
    cyl(g, m.main, w / 2, 0.4, 0, 0, d * 0.08);
    box(g, m.main, w * 0.9, 0.03, d * 0.6, 0, 0.4, d * 0.08);
  },
  basin(g, w, d, h, m) {
    box(g, m.wood, w, h - 0.15, d, 0, 0, 0);
    box(g, m.main, w + 0.02, 0.15, d + 0.02, 0, h - 0.15, 0);
    box(g, mat('#cfd8dc', 0.15, 0.6), w * 0.8, 0.6, 0.02, 0, h + 0.2, -d / 2 + 0.01);
    cyl(g, m.metal, 0.015, 0.2, 0, h, -d / 2 + 0.06);
  },
  plant(g, w, _d, h, m) {
    cyl(g, mat('#c9b8a0', 0.9), w * 0.28, h * 0.25, 0, 0, 0);
    const leaf = m.main;
    const r = w * 0.45;
    sphere(g, leaf, r, 0, h * 0.25 + r * 0.9, 0, 1.1);
    sphere(g, leaf, r * 0.75, r * 0.4, h * 0.25 + r * 1.6, r * 0.2, 1.2);
    sphere(g, leaf, r * 0.65, -r * 0.35, h * 0.25 + r * 1.9, -r * 0.2, 1.2);
    sphere(g, leaf, r * 0.55, 0, Math.max(h - r * 0.5, h * 0.25 + r * 2.2), 0, 1.3);
  },
  'floor-lamp'(g, w, _d, h, m) {
    cyl(g, m.dark, w * 0.35, 0.03, 0, 0, 0);
    cyl(g, m.metal, 0.015, h - 0.3, 0, 0.03, 0);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.3, w * 0.45, 0.32, 24, 1, true),
      mat('#f5e7c8', 0.8, 0, {
        side: THREE.DoubleSide,
        emissive: new THREE.Color('#ffcf8a'),
        emissiveIntensity: 0.35,
      }),
    );
    shade.position.set(0, h - 0.16, 0);
    shade.castShadow = true;
    shade.userData.lampShade = true;
    g.add(shade);
    g.userData.lightAt = new THREE.Vector3(0, h - 0.2, 0);
  },
};

/** Build a group for an item. Unknown types become a labelled neutral block. */
export function buildFurniture(item: Item): THREE.Group {
  const g = new THREE.Group();
  const main = mat(item.color, 0.7);
  const dark = mat(`#${new THREE.Color(item.color).multiplyScalar(0.45).getHexString()}`, 0.6);
  const m: Mats = {
    main,
    dark,
    wood: mat('#9a7350', 0.6),
    metal: mat('#9aa0a6', 0.35, 0.8),
    soft: mat(`#${new THREE.Color(item.color).lerp(new THREE.Color('#ffffff'), 0.25).getHexString()}`, 0.9),
  };
  const build = B[item.type];
  if (build) build(g, item.w, item.d, item.h, m);
  else box(g, main, item.w, item.h, item.d, 0, 0, 0);
  g.name = item.id;
  return g;
}

export const furnitureTypes = (): string[] => Object.keys(B);
