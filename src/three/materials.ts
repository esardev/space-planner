/**
 * Procedural floor textures drawn on a canvas at load time (no image files): oak and walnut
 * planks, square tiles, polished concrete and carpet. Repeat is set per metre so planks keep
 * their real size on any room.
 */
import * as THREE from 'three';
import type { FloorMaterial } from '../core/plan';

/** Deterministic pseudo-random so the floor looks the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface FloorSpec {
  /** Metres covered by one texture tile. */
  size: number;
  roughness: number;
  draw: (c: CanvasRenderingContext2D, n: number) => void;
}

function planks(base: [number, number, number], seed: number): FloorSpec['draw'] {
  return (c, n) => {
    const r = rng(seed);
    const rows = 8; // 2 m tile / 8 = 25 cm boards... boards are 0.2 m wide below
    const bh = n / rows;
    for (let row = 0; row < rows; row++) {
      let x = -r() * n * 0.6;
      while (x < n) {
        const bw = n * (0.45 + r() * 0.35);
        const k = 0.86 + r() * 0.24;
        c.fillStyle = `rgb(${base[0] * k},${base[1] * k},${base[2] * k})`;
        c.fillRect(x, row * bh, bw, bh);
        // grain
        c.globalAlpha = 0.08;
        for (let i = 0; i < 6; i++) {
          c.fillStyle = r() > 0.5 ? '#000' : '#fff';
          c.fillRect(x, row * bh + r() * bh, bw, 1 + r() * 2);
        }
        c.globalAlpha = 1;
        c.fillStyle = 'rgba(0,0,0,.35)';
        c.fillRect(x, row * bh, 2, bh);
        x += bw;
      }
      c.fillStyle = 'rgba(0,0,0,.4)';
      c.fillRect(0, row * bh, n, 2);
    }
  };
}

const SPECS: Record<FloorMaterial, FloorSpec> = {
  oak: { size: 1.6, roughness: 0.55, draw: planks([196, 154, 108], 7) },
  walnut: { size: 1.6, roughness: 0.5, draw: planks([112, 78, 54], 11) },
  tile: {
    size: 1.2,
    roughness: 0.35,
    draw: (c, n) => {
      const r = rng(3);
      const k = 2;
      const t = n / k;
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k; j++) {
          const v = 222 + r() * 14;
          c.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
          c.fillRect(i * t, j * t, t, t);
        }
      c.fillStyle = '#9a958d';
      for (let i = 0; i <= k; i++) {
        c.fillRect(i * t - 2, 0, 4, n);
        c.fillRect(0, i * t - 2, n, 4);
      }
    },
  },
  concrete: {
    size: 3,
    roughness: 0.7,
    draw: (c, n) => {
      const r = rng(5);
      c.fillStyle = '#9d9b97';
      c.fillRect(0, 0, n, n);
      for (let i = 0; i < 2600; i++) {
        const v = 120 + r() * 80;
        c.fillStyle = `rgba(${v},${v},${v - 4},${0.08 + r() * 0.12})`;
        c.beginPath();
        c.arc(r() * n, r() * n, 1 + r() * 10, 0, Math.PI * 2);
        c.fill();
      }
    },
  },
  carpet: {
    size: 1,
    roughness: 0.98,
    draw: (c, n) => {
      const r = rng(9);
      c.fillStyle = '#7f8a8c';
      c.fillRect(0, 0, n, n);
      for (let i = 0; i < 9000; i++) {
        const v = 110 + r() * 50;
        c.fillStyle = `rgba(${v},${v + 8},${v + 10},.5)`;
        c.fillRect(r() * n, r() * n, 2, 2);
      }
    },
  },
};

const made = new Map<FloorMaterial, THREE.MeshStandardMaterial>();

export function floorMaterial(kind: FloorMaterial): THREE.MeshStandardMaterial {
  const hit = made.get(kind);
  if (hit) return hit;
  const spec = SPECS[kind];
  const n = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d')!;
  spec.draw(ctx, n);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // UVs of the floor are in metres; one texture tile covers spec.size metres.
  tex.repeat.set(1 / spec.size, 1 / spec.size);
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: spec.roughness, metalness: 0 });
  made.set(kind, m);
  return m;
}

/** A small swatch (data URL) for the material picker. */
export function floorSwatch(kind: FloorMaterial): string {
  const n = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  SPECS[kind].draw(canvas.getContext('2d')!, n);
  return canvas.toDataURL('image/png');
}
