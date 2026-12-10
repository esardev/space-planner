import { describe, expect, it } from 'vitest';
import { isFree, walkStep } from '../src/core/walk';
import { addItem, addOpening, addRectRoom, emptyPlan } from '../src/core/plan';

let plan = addRectRoom(emptyPlan(), 4, 3);
plan = addOpening(plan, 'w2', 'door', 1.5).plan; // right wall, centred at y = 1.5
plan = addItem(plan, { type: 'sofa', x: 1, y: 1, rot: 0, w: 1, d: 1, h: 0.8, color: '#000000' }).plan;
plan = addItem(plan, { type: 'rug', x: 3, y: 2.4, rot: 0, w: 1, d: 0.6, h: 0.01, color: '#000000' }).plan;

describe('walking', () => {
  it('is free in the middle of the room and on a rug', () => {
    expect(isFree(plan, { x: 2.5, y: 1.5 })).toBe(true);
    expect(isFree(plan, { x: 3, y: 2.4 })).toBe(true);
  });
  it('is blocked by walls and tall furniture', () => {
    expect(isFree(plan, { x: 2, y: 0.1 })).toBe(false);
    expect(isFree(plan, { x: 1, y: 1 })).toBe(false);
  });
  it('passes through a door', () => {
    expect(isFree(plan, { x: 4, y: 1.5 })).toBe(true);
    expect(isFree(plan, { x: 4, y: 0.6 })).toBe(false);
  });
  it('slides along a wall', () => {
    expect(walkStep(plan, { x: 2, y: 0.4 }, { x: 2.2, y: 0.1 })).toEqual({ x: 2.2, y: 0.4 });
    expect(walkStep(plan, { x: 2.5, y: 2.6 }, { x: 2.5, y: 2.9 })).toEqual({ x: 2.5, y: 2.6 });
    expect(walkStep(plan, { x: 0.4, y: 2.6 }, { x: 0.1, y: 2.6 })).toEqual({ x: 0.4, y: 2.6 });
    expect(walkStep(plan, { x: 2.5, y: 1.5 }, { x: 2.6, y: 1.6 })).toEqual({ x: 2.6, y: 1.6 });
    expect(walkStep(plan, { x: 3.5, y: 0.4 }, { x: 3.9, y: 0.1 })).toEqual({ x: 3.5, y: 0.4 });
  });
  it('slides along y when x is blocked', () => {
    expect(walkStep(plan, { x: 3.6, y: 0.8 }, { x: 3.9, y: 0.9 })).toEqual({ x: 3.6, y: 0.9 });
  });
});
