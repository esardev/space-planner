/**
 * Units. The model is always in metres; the UI can show metres or centimetres.
 * Parsing accepts what people actually type: "3.5", "3,5 m", "350cm", "3 m 20 cm", "2400 mm", 12'6" and 4 ft.
 */

export type UnitSystem = 'm' | 'cm';

const FT = 0.3048;
const IN = 0.0254;

/** Round to the nearest millimetre so floating noise never reaches the UI or the saved file. */
export function roundMm(m: number): number {
  return Math.round(m * 1000) / 1000;
}

/**
 * Parse a length string into metres. A bare number is read in `fallback` units.
 * Returns null for anything that is not a finite, non-negative length.
 */
export function parseLength(input: string, fallback: UnitSystem = 'm'): number | null {
  const s = input.trim().toLowerCase().replace(/,/g, '.').replace(/\s+/g, ' ');
  if (!s) return null;

  // Imperial: 12'6", 12' 6", 12ft 6in, 6", 4 ft
  const imp = s.match(
    /^(?:(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot))?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches))?$/,
  );
  if (imp && (imp[1] !== undefined || imp[2] !== undefined)) {
    const v = Number(imp[1] ?? 0) * FT + Number(imp[2] ?? 0) * IN;
    return Number.isFinite(v) ? roundMm(v) : null;
  }

  // Compound metric: "3 m 20 cm", "3m20"
  const comp = s.match(/^(\d+(?:\.\d+)?)\s*m\s*(\d+(?:\.\d+)?)\s*(?:cm)?$/);
  if (comp) return roundMm(Number(comp[1]) + Number(comp[2]) / 100);

  const one = s.match(/^(-?\d+(?:\.\d+)?|-?\.\d+)\s*(mm|cm|m)?$/);
  if (!one) return null;
  const n = Number(one[1]);
  if (!Number.isFinite(n) || n < 0) return null;
  const unit = one[2] ?? fallback;
  const m = unit === 'mm' ? n / 1000 : unit === 'cm' ? n / 100 : n;
  return roundMm(m);
}

/** Format metres for display. `cm` shows whole centimetres; `m` shows two decimals (centimetre precision). */
export function formatLength(m: number, unit: UnitSystem = 'm'): string {
  if (!Number.isFinite(m)) return '—';
  if (unit === 'cm') return `${Math.round(m * 100)} cm`;
  return `${(Math.round(m * 100) / 100).toFixed(2)} m`;
}

/** Format an area in square metres with two decimals. */
export function formatArea(m2: number): string {
  if (!Number.isFinite(m2)) return '—';
  return `${(Math.round(m2 * 100) / 100).toFixed(2)} m²`;
}

/** Format an angle given in radians as whole degrees in [0, 360). */
export function formatAngle(rad: number): string {
  const d = ((Math.round((rad * 180) / Math.PI) % 360) + 360) % 360;
  return `${d}°`;
}

export const degToRad = (d: number): number => (d * Math.PI) / 180;
export const radToDeg = (r: number): number => (r * 180) / Math.PI;
