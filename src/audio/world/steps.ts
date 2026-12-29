/** Footsteps. Uses `footstep` events when the characters system sends them, and works them out from movement until it does. */
import type { Character, Game } from '../../core/types';
import type { Stage } from '../engine/stage';
import { SOUNDS } from '../sfx/catalogue';

const HARD = new Set(['asphalt', 'concrete', 'brick', 'gravel']), REACH = 26;
/** Sound id for a surface name; unknown surfaces sound like concrete. */
export function stepId(surface: string, run: boolean): string { const s = String(surface || 'concrete').toLowerCase(), base = Object.hasOwn(SOUNDS, 'step.' + s) ? s : 'concrete', id = `step.${base}${run ? '.run' : ''}`; return Object.hasOwn(SOUNDS, id) ? id : `step.${base}`; }
/** Metres between footfalls at a speed in m/s. */
export const stride = (speed: number) => .42 + .27 * speed;

export class Steps {
  private told = false; private gone = new WeakMap<Character, number>(); private swim = 0; private off: () => void;
  constructor(private g: Game, private st: Stage) { this.off = g.events.on('footstep', e => { this.told = true; this.step(e.char, e.surface, e.run); }); }
  private step(c: Character, surface: string, run: boolean) {
    const L = this.st.listener, own = c === this.g.player.char; if (!own && Math.hypot(c.pos.x - L.x, c.pos.z - L.z) > REACH) return; const v = own ? .85 : .6; this.st.play(stepId(surface, run), { pos: c.pos, volume: v * (.88 + Math.random() * .12) }); if (this.g.env.wet > .45 && HARD.has(surface)) this.st.play('step.water', { pos: c.pos, volume: v * .3 * this.g.env.wet });
  }
  update(dt: number) {
    const me = this.g.player.char; if (me?.swimming && Math.hypot(me.vel.x, me.vel.z) > .4) { if ((this.swim -= dt) <= 0) { this.swim = 1.05; this.st.play('swim', { pos: me.pos }); } } else this.swim = 0; if (this.told || dt <= 0) return;
    const L = this.st.listener; for (const c of this.g.characters.all) {
      if (c.vehicle || c.down || !c.grounded || c.swimming) continue; const dx = c.pos.x - L.x, dz = c.pos.z - L.z; if (dx * dx + dz * dz > REACH * REACH) continue; const sp = Math.hypot(c.vel.x, c.vel.z); if (sp < .35) { this.gone.set(c, .3); continue; }
      const s = stride(Math.min(sp, 8)); let d = (this.gone.get(c) ?? 0) + sp * dt; if (d >= s) { d = Math.min(d - s, s * .5); let k = 'concrete'; try { k = this.g.ground.surfaceAt(c.pos.x, c.pos.z, c.pos.y); } catch { /* not ready */ } this.step(c, k, sp > 3); } this.gone.set(c, d);
    }
  }
  dispose() { this.off(); }
}
