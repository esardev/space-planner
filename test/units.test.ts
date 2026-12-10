import { describe, expect, it } from 'vitest';
import {
  degToRad,
  formatAngle,
  formatArea,
  formatLength,
  parseLength,
  radToDeg,
  roundMm,
} from '../src/core/units';

describe('parseLength', () => {
  it.each([
    ['3.5', 3.5],
    ['3,5', 3.5],
    ['3.5 m', 3.5],
    ['350cm', 3.5],
    ['350 cm', 3.5],
    ['2400 mm', 2.4],
    ['3 m 20 cm', 3.2],
    ['3m20', 3.2],
    ['.5', 0.5],
    ['12\'6"', 3.81],
    ['4 ft', 1.219],
    ['6"', 0.152],
    ['1ft 6in', 0.457],
  ])('%s → %f m', (s, m) => {
    expect(parseLength(s)).toBeCloseTo(m, 3);
  });

  it('reads a bare number in the fallback unit', () => {
    expect(parseLength('250', 'cm')).toBe(2.5);
    expect(parseLength('2.5', 'm')).toBe(2.5);
  });

  it.each(['', '   ', 'abc', '-1', '3 parsecs', '1..2', '-1 m'])('rejects %j', (s) => {
    expect(parseLength(s)).toBeNull();
  });
});

describe('formatting', () => {
  it('formats lengths', () => {
    expect(formatLength(3.456)).toBe('3.46 m');
    expect(formatLength(3.456, 'cm')).toBe('346 cm');
    expect(formatLength(NaN)).toBe('—');
  });
  it('formats areas and angles', () => {
    expect(formatArea(12.345)).toBe('12.35 m²');
    expect(formatArea(Infinity)).toBe('—');
    expect(formatAngle(Math.PI / 2)).toBe('90°');
    expect(formatAngle(-Math.PI / 2)).toBe('270°');
  });
  it('converts degrees and rounds to millimetres', () => {
    expect(degToRad(180)).toBeCloseTo(Math.PI);
    expect(radToDeg(Math.PI)).toBeCloseTo(180);
    expect(roundMm(1.23456)).toBe(1.235);
  });
});
