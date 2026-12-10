/**
 * First-person walking on the plan: the eye is a circle of radius r that cannot pass
 * through walls (except through door openings) or through furniture taller than a step.
 */
import { convexOverlap, projectOnSegment, rectCorners, type Vec2 } from './geometry';
import { isFlat } from './catalog';
import { itemPolygon } from './collision';
import { wallLength, type Plan } from './plan';

export const STEP_HEIGHT = 0.3;

export function isFree(plan: Plan, p: Vec2, r = 0.22): boolean {
  for (const w of plan.walls) {
    const pr = projectOnSegment(p, w.a, w.b);
    if (pr.distance >= w.thickness / 2 + r) continue;
    const along = pr.t * wallLength(w);
    const door = plan.openings.some(
      (o) => o.kind === 'door' && o.wallId === w.id && Math.abs(along - o.offset) <= o.width / 2 - r * 0.6,
    );
    if (!door) return false;
  }
  const me = rectCorners(p, r * 2, r * 2, 0);
  for (const it of plan.items) {
    if (isFlat(it.type) || it.h <= STEP_HEIGHT) continue;
    if (convexOverlap(me, itemPolygon(it)) > 0) return false;
  }
  return true;
}

/** Move from `from` towards `to`, sliding along obstacles axis by axis. */
export function walkStep(plan: Plan, from: Vec2, to: Vec2, r = 0.22): Vec2 {
  if (isFree(plan, to, r)) return to;
  const sx = { x: to.x, y: from.y };
  if (isFree(plan, sx, r)) return sx;
  const sy = { x: from.x, y: to.y };
  if (isFree(plan, sy, r)) return sy;
  return from;
}
