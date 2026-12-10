import { describe, expect, it } from 'vitest';
import { History } from '../src/core/history';

describe('History', () => {
  it('undoes and redoes', () => {
    const h = new History(0);
    h.push(1);
    h.push(2);
    expect(h.present).toBe(2);
    expect(h.undo()).toBe(1);
    expect(h.undo()).toBe(0);
    expect(h.undo()).toBeNull();
    expect(h.redo()).toBe(1);
    expect(h.canRedo).toBe(true);
    h.push(5);
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBeNull();
    expect(h.size).toEqual({ past: 2, future: 0 });
  });

  it('ignores identical states', () => {
    const s = { a: 1 };
    const h = new History(s);
    expect(h.push(s)).toBe(false);
    expect(h.canUndo).toBe(false);
  });

  it('merges a group into one step and seals it', () => {
    const h = new History(0);
    h.push(1, 'drag');
    h.push(2, 'drag');
    h.push(3, 'drag');
    expect(h.size.past).toBe(1);
    h.seal();
    h.push(4, 'drag');
    expect(h.size.past).toBe(2);
    expect(h.undo()).toBe(3);
    expect(h.undo()).toBe(0);
  });

  it('caps its length and resets', () => {
    const h = new History(0, 3);
    for (let i = 1; i <= 10; i++) h.push(i);
    expect(h.size.past).toBe(3);
    h.reset(42);
    expect(h.present).toBe(42);
    expect(h.canUndo).toBe(false);
  });
});
