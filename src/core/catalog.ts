/**
 * Furniture catalog. Every piece is a parametric low-poly mesh built in code
 * (src/three/furniture.ts) from these real-world default sizes, in metres.
 */

export type Category = 'living' | 'bedroom' | 'dining' | 'work' | 'kitchen' | 'bath' | 'decor';

export interface CatalogEntry {
  type: string;
  name: string;
  category: Category;
  w: number;
  d: number;
  h: number;
  color: string;
  /** Flat pieces (rugs) may lie under other furniture without a warning. */
  flat?: boolean;
  /** Pieces that are meant to stand against a wall (snap to it when dropped close). */
  wallMounted?: boolean;
}

export const CATALOG: readonly CatalogEntry[] = [
  {
    type: 'sofa',
    name: 'Sofa',
    category: 'living',
    w: 2.1,
    d: 0.92,
    h: 0.82,
    color: '#5b6b7f',
    wallMounted: true,
  },
  { type: 'armchair', name: 'Armchair', category: 'living', w: 0.85, d: 0.85, h: 0.8, color: '#b0825a' },
  {
    type: 'coffee-table',
    name: 'Coffee table',
    category: 'living',
    w: 1.1,
    d: 0.6,
    h: 0.42,
    color: '#8a6a4a',
  },
  {
    type: 'tv-unit',
    name: 'TV unit',
    category: 'living',
    w: 1.8,
    d: 0.42,
    h: 0.5,
    color: '#2b2b30',
    wallMounted: true,
  },
  {
    type: 'bookshelf',
    name: 'Bookshelf',
    category: 'living',
    w: 0.9,
    d: 0.32,
    h: 1.9,
    color: '#c9a77c',
    wallMounted: true,
  },
  { type: 'rug', name: 'Rug', category: 'decor', w: 2.0, d: 1.4, h: 0.01, color: '#a4473b', flat: true },
  {
    type: 'bed-double',
    name: 'Double bed',
    category: 'bedroom',
    w: 1.6,
    d: 2.05,
    h: 0.95,
    color: '#d9d2c5',
    wallMounted: true,
  },
  {
    type: 'bed-single',
    name: 'Single bed',
    category: 'bedroom',
    w: 0.9,
    d: 2.0,
    h: 0.9,
    color: '#d9d2c5',
    wallMounted: true,
  },
  {
    type: 'wardrobe',
    name: 'Wardrobe',
    category: 'bedroom',
    w: 1.5,
    d: 0.6,
    h: 2.2,
    color: '#ece6dc',
    wallMounted: true,
  },
  { type: 'nightstand', name: 'Nightstand', category: 'bedroom', w: 0.45, d: 0.4, h: 0.5, color: '#8a6a4a' },
  {
    type: 'dining-table',
    name: 'Dining table',
    category: 'dining',
    w: 1.6,
    d: 0.9,
    h: 0.75,
    color: '#9b7650',
  },
  { type: 'chair', name: 'Chair', category: 'dining', w: 0.45, d: 0.5, h: 0.85, color: '#3c3c42' },
  {
    type: 'desk',
    name: 'Desk',
    category: 'work',
    w: 1.4,
    d: 0.7,
    h: 0.74,
    color: '#d8cbb6',
    wallMounted: true,
  },
  { type: 'office-chair', name: 'Office chair', category: 'work', w: 0.6, d: 0.6, h: 1.1, color: '#2f3640' },
  {
    type: 'kitchen-run',
    name: 'Kitchen run',
    category: 'kitchen',
    w: 2.4,
    d: 0.62,
    h: 0.9,
    color: '#f1efea',
    wallMounted: true,
  },
  {
    type: 'fridge',
    name: 'Fridge',
    category: 'kitchen',
    w: 0.6,
    d: 0.65,
    h: 1.85,
    color: '#cfd3d8',
    wallMounted: true,
  },
  { type: 'island', name: 'Kitchen island', category: 'kitchen', w: 1.8, d: 0.9, h: 0.92, color: '#3d4a44' },
  {
    type: 'bathtub',
    name: 'Bathtub',
    category: 'bath',
    w: 1.7,
    d: 0.75,
    h: 0.58,
    color: '#f6f6f4',
    wallMounted: true,
  },
  {
    type: 'shower',
    name: 'Shower tray',
    category: 'bath',
    w: 0.9,
    d: 0.9,
    h: 2.0,
    color: '#dfe7ea',
    wallMounted: true,
  },
  {
    type: 'toilet',
    name: 'Toilet',
    category: 'bath',
    w: 0.38,
    d: 0.65,
    h: 0.78,
    color: '#f6f6f4',
    wallMounted: true,
  },
  {
    type: 'basin',
    name: 'Basin unit',
    category: 'bath',
    w: 0.8,
    d: 0.48,
    h: 0.85,
    color: '#f6f6f4',
    wallMounted: true,
  },
  { type: 'plant', name: 'Plant', category: 'decor', w: 0.5, d: 0.5, h: 1.3, color: '#3f7d4e' },
  { type: 'floor-lamp', name: 'Floor lamp', category: 'decor', w: 0.4, d: 0.4, h: 1.65, color: '#d9b26a' },
];

export const CATEGORIES: readonly { id: Category; name: string }[] = [
  { id: 'living', name: 'Living' },
  { id: 'bedroom', name: 'Bedroom' },
  { id: 'dining', name: 'Dining' },
  { id: 'work', name: 'Work' },
  { id: 'kitchen', name: 'Kitchen' },
  { id: 'bath', name: 'Bath' },
  { id: 'decor', name: 'Decor' },
];

const BY_TYPE = new Map(CATALOG.map((e) => [e.type, e]));

export function catalogEntry(type: string): CatalogEntry | undefined {
  return BY_TYPE.get(type);
}

export function isFlat(type: string): boolean {
  return BY_TYPE.get(type)?.flat === true;
}
