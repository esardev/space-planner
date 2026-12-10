import { describe, expect, it } from 'vitest';
import * as S from '../src/core/serialize';
import { samplePlan } from '../src/core/samples';
import { emptyPlan } from '../src/core/plan';

describe('plan files', () => {
  it('round-trips the sample flat', () => {
    const p = samplePlan();
    const back = S.parsePlan(S.serializePlan(p));
    expect(back).toEqual(p);
  });

  it('drops imported models and rounds to the millimetre', () => {
    const p = samplePlan();
    p.items.push({ ...p.items[0]!, id: 'i99', type: 'model', model: 'm1' });
    p.walls[0]!.b.x = 6.00049;
    const doc = S.toDocument(p) as { items: unknown[]; walls: { b: number[] }[] };
    expect(doc.items).toHaveLength(21);
    expect(doc.walls[0]!.b[0]).toBe(6);
  });

  it('accepts a minimal document and fills defaults', () => {
    const p = S.fromDocument({
      walls: [{ id: 'a', a: [0, 0], b: [3, 0] }],
      items: [{ id: 'x', type: 'sofa', x: 1, y: 1, w: 2, d: 1, h: 1 }],
    });
    expect(p.walls[0]!.thickness).toBe(0.15);
    expect(p.items[0]).toMatchObject({ rot: 0, color: '#888888' });
    expect(p.name).toBe(emptyPlan().name);
    expect(S.fromDocument({}).walls).toEqual([]);
  });

  it('keeps labels and drops openings that no longer fit', () => {
    const p = S.fromDocument({
      walls: [{ id: 'a', a: [0, 0], b: [3, 0] }],
      openings: [
        { id: 'o1', wall: 'a', kind: 'door', at: 1, w: 0.9, h: 2.1 },
        { id: 'o2', wall: 'a', kind: 'door', at: 1.2, w: 0.9, h: 2.1 },
      ],
      items: [{ id: 'x', type: 'sofa', x: 1, y: 1, w: 2, d: 1, h: 1, label: 'Mine', color: '#ABCDEF' }],
      floor: 'tile',
      light: 'evening',
      wallColor: 'red',
      name: '  ',
    });
    expect(p.openings).toHaveLength(1);
    expect(p.items[0]).toMatchObject({ label: 'Mine', color: '#abcdef' });
    expect(p.floor).toBe('tile');
    expect(p.light).toBe('evening');
    expect(p.wallColor).toBe(emptyPlan().wallColor);
  });

  it.each([
    ['not json', 'The file is not valid JSON'],
    ['[]', 'Not a plan file'],
    ['{"kind":"other"}', 'Not a space-planner file'],
    ['{"version":2}', 'Unsupported version 2'],
    ['{"walls":{}}', 'must be lists'],
    ['{"walls":[1]}', 'Wall 1 is not an object'],
    ['{"walls":[{"id":"a","a":[0],"b":[1,1]}]}', 'Wall 1 start must be [x, y]'],
    ['{"walls":[{"id":"a","a":[0,"x"],"b":[1,1]}]}', 'finite number'],
    ['{"walls":[{"id":"","a":[0,0],"b":[1,1]}]}', 'short string'],
    ['{"walls":[{"id":"a","a":[0,0],"b":[1,1]},{"id":"a","a":[0,0],"b":[1,1]}]}', 'Duplicate id a'],
    ['{"openings":[1]}', 'Opening 1 is not an object'],
    ['{"openings":[{"id":"o","kind":"hatch"}]}', 'door or a window'],
    ['{"items":[1]}', 'Item 1 is not an object'],
    ['{"wallHeight":"tall"}', 'wallHeight'],
  ])('rejects %s', (text, msg) => {
    expect(() => S.parsePlan(text)).toThrow(msg);
  });

  it('rejects huge plans', () => {
    expect(() => S.fromDocument({ items: new Array(1001).fill({}) })).toThrow('too large');
  });

  it('builds safe file names', () => {
    expect(S.fileName({ ...emptyPlan(), name: 'Stan — Novi Sad 2' })).toBe('stan-novi-sad-2.space.json');
    expect(S.fileName({ ...emptyPlan(), name: '***' })).toBe('space.space.json');
  });
});

describe('share links', () => {
  it('round-trips through deflate + base64url', async () => {
    const token = await S.encodeShare(samplePlan());
    expect(token).toMatch(/^p1\.[A-Za-z0-9_-]+$/);
    expect(token.length).toBeLessThan(2400);
    expect(await S.decodeShare(token)).toEqual(samplePlan());
  });

  it('rejects damaged or foreign links', async () => {
    await expect(S.decodeShare('x1.abc')).rejects.toThrow('Unknown link format');
    await expect(S.decodeShare('p1.!!!')).rejects.toThrow('damaged');
    await expect(S.decodeShare('p1.AAAA')).rejects.toThrow('damaged');
  });
});
