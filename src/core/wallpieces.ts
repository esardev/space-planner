/**
 * Cut a wall into solid boxes around its doors and windows, so the 3D wall is built from a
 * handful of boxes instead of CSG. Coordinates are along the wall (from its start) and up.
 */
import type { Opening } from './plan';

export interface Piece {
  /** Start and end along the wall, metres. */
  from: number;
  to: number;
  /** Bottom and top height, metres. */
  bottom: number;
  top: number;
}

/**
 * Solid pieces of a wall of `length` × `height` with the given openings removed.
 * `extend` lengthens both ends (half the thickness) so corners close without a gap.
 */
export function wallPieces(
  length: number,
  height: number,
  openings: readonly Opening[],
  extend = 0,
): Piece[] {
  const holes = openings
    .map((o) => ({
      from: o.offset - o.width / 2,
      to: o.offset + o.width / 2,
      bottom: o.sill,
      top: o.sill + o.height,
    }))
    .filter((h) => h.to > 0 && h.from < length)
    .sort((a, b) => a.from - b.from);
  const out: Piece[] = [];
  let x = extend > 0 ? -extend : 0;
  for (const h of holes) {
    const from = Math.max(h.from, x);
    if (from > x + 1e-6) out.push({ from: x, to: from, bottom: 0, top: height });
    if (h.bottom > 1e-6) out.push({ from, to: h.to, bottom: 0, top: h.bottom });
    if (h.top < height - 1e-6) out.push({ from, to: h.to, bottom: h.top, top: height });
    x = Math.max(x, h.to);
  }
  if (length + extend > x + 1e-6) out.push({ from: x, to: length + extend, bottom: 0, top: height });
  return out;
}

/** Total solid face area of the pieces (one side), m². Used for paint estimates. */
export const piecesArea = (pieces: readonly Piece[]): number =>
  pieces.reduce((s, p) => s + (p.to - p.from) * (p.top - p.bottom), 0);
