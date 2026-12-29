import type { Vehicle } from '../../core/types';
import { G } from '../../core/physics';
import type { Ctx } from '../context';

/**
 * Free distance from the bumper to the first wall straight ahead, or straight behind, up to `reach`; Infinity if there is none.
 * Roads are clear of walls, so drivers only ask when they are off their line or turning round.
 */
export function wallGap(ctx: Ctx, v: Vehicle, reach: number, behind = false): number {
  const sign = behind ? -1 : 1, c = Math.cos(v.heading) * sign, s = Math.sin(v.heading) * sign, hl = v.spec.size[0] / 2, hw = (v.spec.size[2] / 2) * 0.9;
  let best = Infinity;
  for (const side of [-hw, hw]) {
    from.x = v.pos.x - s * side; from.y = v.pos.y + 0.7; from.z = v.pos.z + c * side;
    dir.x = c; dir.z = s;
    const hit = ctx.g.physics.raycast(from, dir, hl + reach, G.STATIC);
    if (!hit || Math.abs(hit.normal.y) > 0.6) continue;
    best = Math.min(best, hit.dist - hl);
  }
  return Math.max(0, best);
}
const from = { x: 0, y: 0, z: 0 }, dir = { x: 1, y: 0, z: 0 };

const ahead = { gap: Infinity, side: 0 };
/** Free distance from the front bumper to anybody or anything on wheels ahead, up to `reach`, along the arc of curvature `bend` being steered. For driving where there is no lane to watch. The answer is shared: read it at once. `side` is where it is, positive to the right. */
export function bodyGap(ctx: Ctx, v: Vehicle, reach: number, bend: number): Readonly<typeof ahead> {
  const c = Math.cos(v.heading), s = Math.sin(v.heading), hl = v.spec.size[0] / 2, hw = v.spec.size[2] / 2, mid = hl + reach / 2;
  ahead.gap = Infinity; ahead.side = 0;
  for (const o of ctx.obstacles.near(v.pos.x + c * mid, v.pos.z + s * mid, mid + 2, v.pos)) {
    if (o.vehicle === v) continue;
    const rx = o.x - v.pos.x, rz = o.z - v.pos.z, along = rx * c + rz * s, side = rz * c - rx * s, k = Math.abs(o.cos * c + o.sin * s), n = Math.abs(o.cos * s - o.sin * c), gap = along - o.hl * k - o.hw * n - hl;
    if (along > 0 && gap < ahead.gap && gap < reach && Math.abs(side - (bend * along * along) / 2) < hw + o.hl * n + o.hw * k + 0.25) { ahead.gap = Math.max(0, gap); ahead.side = side; }
  }
  return ahead;
}
