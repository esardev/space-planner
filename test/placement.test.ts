import { describe, expect, it } from 'vitest';
import { newItemFromCatalog, snapToWall } from '../src/core/placement';
import { addRectRoom, emptyPlan } from '../src/core/plan';

const plan = addRectRoom(emptyPlan(), 4, 3);

describe('snapToWall', () => {
  it('pushes a piece flush to the top wall, facing into the room', () => {
    const s = snapToWall({ x: 2, y: 0.6, w: 2, d: 0.9 }, plan.walls)!;
    expect(s.wallId).toBe('w1');
    expect(s.y).toBeCloseTo(0.075 + 0.45);
    expect(s.rot).toBeCloseTo(0);
  });

  it('turns a piece to face away from the right wall', () => {
    const s = snapToWall({ x: 3.4, y: 1.5, w: 1, d: 0.5 }, plan.walls)!;
    expect(s.wallId).toBe('w2');
    expect(s.x).toBeCloseTo(4 - 0.075 - 0.25);
    expect(s.rot).toBeCloseTo(Math.PI / 2);
  });

  it('keeps the piece inside the wall length and ignores far walls', () => {
    const s = snapToWall({ x: 0.2, y: 2.6, w: 2, d: 0.6 }, plan.walls)!;
    expect(s.wallId).toBe('w3');
    expect(s.x).toBeCloseTo(1);
    expect(s.rot).toBeCloseTo(Math.PI);
    expect(snapToWall({ x: 2, y: 1.5, w: 1, d: 0.5 }, plan.walls)).toBeNull();
    expect(snapToWall({ x: 2, y: 0.5, w: 9, d: 0.5 }, plan.walls)).toBeNull();
  });
});

describe('newItemFromCatalog', () => {
  it('places in the room centre by default', () => {
    const it = newItemFromCatalog(plan, 'coffee-table')!;
    expect(it).toMatchObject({ x: 2, y: 1.5, rot: 0, w: 1.1 });
  });
  it('snaps wall pieces when dropped near a wall', () => {
    const it = newItemFromCatalog(plan, 'wardrobe', { x: 2, y: 0.5 })!;
    expect(it.y).toBeCloseTo(0.075 + 0.3);
  });
  it('keeps a wall piece where dropped when no wall is near', () => {
    expect(newItemFromCatalog(plan, 'wardrobe')).toMatchObject({ x: 2, y: 1.5 });
  });
  it('uses the origin without rooms and refuses unknown types', () => {
    expect(newItemFromCatalog(emptyPlan(), 'chair')).toMatchObject({ x: 0, y: 0 });
    expect(newItemFromCatalog(plan, 'spaceship')).toBeNull();
  });
});
