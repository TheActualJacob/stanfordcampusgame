/** Flies the real paraglider through a glider job: takes off, circles in the lift over the hill, glides to the target and spirals down onto it. */
import type { Rig } from './gameplay.bot'; import { HILL } from '../src/gameplay/activities/glider'; import { angDiff, dist, headingTo } from '../src/gameplay/places';
const d0 = dist; import { BALLOON } from '../src/gadgets/defs'; const GATE = BALLOON.gate;
export function pilot(t: Rig, o: { sloppy?: number } = {}) {
  const { g, input } = t, lift = { x: HILL.x + Math.cos(HILL.heading) * 120, z: HILL.z + Math.sin(HILL.heading) * 120 }; let away = false, down = false, wait = 0;
  /** True while it has something to do. */ return (): boolean => {
    const h = t.gp.engine.run?.m.hint as any, f = g.gadgets.glider?.flight; input.moveX = 0; input.moveY = 0; if (h?.kind !== 'glide') { away = down = false; return false; } const me = g.player.char.pos, goal = { x: h.target.x + (o.sloppy ?? 0), z: h.target.z };
    if (!f && h.start === 'balloon') { const B = g.gadgets.balloon!; down = false; away = true; if (!B.riding) { if (B.mode === 'rest' && (wait -= 0.05) <= 0) { if (dist(me, B.at) > 3) t.tp({ x: B.at.x + 2, z: B.at.z }); else { input.tap('interact'); wait = 3; } } return true; } wait = 1; if (B.height > (d0(me, goal) > 400 ? 140 : 74)) { g.player.camera.yaw = GATE; input.moveY = 1; if (g.time.frame % 20 === 0) input.tap('interact'); } return true; }
    if (!f) { away = down = false; if ((wait -= 0.05) > 0) return true; if (dist(me, HILL) > 1.2) t.tp(HILL); else { input.tap('interact'); wait = 5; } return true; }
    const head = g.player.char.heading, d = dist(me, goal), up = me.y - g.map.height(goal.x, goal.z), ring = (c: { x: number; z: number }, r: number) => { const a = headingTo(c, me), off = dist(me, c) - r; return a + Math.PI / 2 + Math.max(-1.3, Math.min(1.3, off / 22)); };
    if (!away && up > d / 7.5 + 32) away = true; let want: number; if (!away) want = ring(lift, 30); else { if (!down && d < 90 && up > d / 8 + 3) want = ring(goal, 38); else { if (d < 130) down = true; want = headingTo(me, goal); } if (down && up > d / 6 + 8) { down = false; want = ring(goal, 38); } }
    input.moveX = Math.max(-1, Math.min(1, angDiff(head, want) * 1.6)); if (away && !down && d < 90 && up > 55) { input.moveX = 1; input.moveY = 1; } // a tight spiral loses height fast
    if (away && down && f.clearance < 2.6) input.moveY = -1; return true;
  };
}
