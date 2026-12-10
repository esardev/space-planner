/**
 * Undo/redo over immutable snapshots. Consecutive pushes with the same group key
 * (a drag, typing into one field) merge into a single undo step.
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastGroup: string | null = null;

  constructor(
    private current: T,
    private readonly limit = 200,
  ) {}

  get present(): T {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get size(): { past: number; future: number } {
    return { past: this.past.length, future: this.future.length };
  }

  /** Record a new state. Returns false (and records nothing) if it is the same object. */
  push(next: T, group?: string): boolean {
    if (next === this.current) return false;
    if (group && group === this.lastGroup && this.past.length > 0) {
      this.current = next;
      this.future = [];
      return true;
    }
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.current = next;
    this.future = [];
    this.lastGroup = group ?? null;
    return true;
  }

  /** End the current group so the next push starts a new undo step. */
  seal(): void {
    this.lastGroup = null;
  }

  undo(): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(this.current);
    this.current = prev;
    this.lastGroup = null;
    return prev;
  }

  redo(): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.current);
    this.current = next;
    this.lastGroup = null;
    return next;
  }

  /** Replace everything (new file, load from URL). */
  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.current = state;
    this.lastGroup = null;
  }
}
