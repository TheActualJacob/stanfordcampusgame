/** A lift with Lorraine to whoever is next in the story, or to a job marked on the map. For the kilometre home after a mission that ended far out. */
import type { MissionEngine } from '../engine/missions';
import type { Kit } from '../engine/scene';
import type { ScriptDef } from '../engine/types';
import { dist } from '../places';

export const LIFT = { fare: 5, /** metres from which it is worth it */ far: 450, /** game minutes on the way, per kilometre */ minutes: 4 };
export class Lift {
  private busy = false;
  constructor(private kit: Kit, private engine: MissionEngine) {}
  /** Who is waiting next in the story. */
  get next(): ScriptDef | null { return [...this.engine.defs.values()].find(d => d.kind === 'story' && this.engine.unlocked(d) && !this.engine.done(d.id)) ?? null; }
  /** Where she would take you now. */
  get places(): ScriptDef[] {
    const { g } = this.kit, w = g.ui.waypoint, me = g.player.pos, all = [...this.engine.defs.values()], marked = w ? all.find(d => !d.unlisted && this.engine.unlocked(d) && dist(d.at(), w) < 6) : null;
    const l = [this.next, marked ?? null].filter((d): d is ScriptDef => !!d); return [...new Set(l)].filter(d => dist(d.at(), me) > LIFT.far);
  }
  /** Why not now, or null. */
  get no(): string | null {
    const { g } = this.kit, c = g.player.char; if (this.engine.run) return 'Not in the middle of a job'; if (g.wanted.stars) return 'Not while campus safety is behind you';
    if (g.interiors.current || g.gadgets.glider?.flight || g.gadgets.balloon?.riding || c.swimming || c.down) return 'Come out to the road first'; if (g.economy.cash < LIFT.fare) return `It is $${LIFT.fare}. She counts it`; return this.busy ? 'She is coming' : null;
  }
  async ride(d: ScriptDef): Promise<boolean> {
    const { g, places } = this.kit, no = this.no; if (no) { g.ui.notify(no, { icon: 'bus', title: 'Lorraine' }); return false; }
    if (!g.economy.spend(LIFT.fare, 'Lift with Lorraine')) return false; this.busy = true; g.player.lock('gameplay:lift');
    try {
      await g.ui.fade(1, 450); const p = d.at(), km = dist(g.player.pos, p) / 1000, s = places.apart(p, [p], 7); if (g.player.vehicle) await g.characters.alight(g.player.char, { instant: true });
      await g.player.teleport(s.x, s.z, Math.atan2(p.z - s.z, p.x - s.x)); if (!g.net.active) g.env.setTod((g.env.tod + (km * LIFT.minutes) / 60) % 24); g.economy.stat('lifts', 1);
    } finally { g.player.unlock('gameplay:lift'); this.busy = false; void g.ui.fade(0, 600); }
    g.ui.notify('Here we are. You may put the phone away', { icon: 'bus', title: 'Lorraine' }); return true;
  }
  /** Said once, the first time a mission ends far from the next one. */
  offer() {
    const { g } = this.kit, n = this.next; if (!n || g.economy.stats.lifts || g.economy.stats.liftTold || dist(n.at(), g.player.pos) < LIFT.far) return;
    g.economy.stat('liftTold', 1); this.kit.mail.post(`This is Lorraine, with the shuttle. I go past there anyway. It is $${LIFT.fare}, under Farm Run on your phone`, { icon: 'bus', title: 'Lorraine' });
  }
}
