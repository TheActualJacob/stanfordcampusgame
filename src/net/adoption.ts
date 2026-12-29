/** Life after adoption: vehicles and people taken over from a player who left get something to do and are cleaned up later. */
import { MASK } from '../core/mapdata';
import type { Character } from '../core/types';
import { OWNERSHIP } from './config';
import type { Context } from './context';
import { asCharacter, asVehicle, type Entity } from './entities';

export class Adoption {
  private started = new Map<Entity, { stop(): void }>();
  constructor(private c: Context) {}

  /** Once per second. */
  slow() {
    const { entities, g } = this.c, now = this.c.now(), list: { e: Entity; d: number }[] = [];
    for (const [e, job] of this.started) if (!e.adoptedAt || !entities.mine.has(e)) { if (!entities.mine.has(e) || e.usedAt) job.stop(); this.started.delete(e); }
    for (const e of entities.mine) {
      if (!e.adoptedAt || !e.ref || e.usedAt > e.adoptedAt || (e.kind === 'v' && asVehicle(e).data.netImportant)) continue;
      if (e.netId.startsWith('pg:')) { this.remove(e); continue; } // belonged to a party game of a player who left
      const at = e.ref.pos, inside = e.kind === 'v' ? asVehicle(e).occupants : []; if (inside.some(o => o && (o.remote || o === g.player.char))) continue;
      const d = this.c.nearest(at.x, at.z).d; if (d > OWNERSHIP.sweepRadius && !(e.kind === 'c' && asCharacter(e).vehicle)) { this.remove(e); continue; }
      list.push({ e, d }); if (now - e.adoptedAt > 1500 && !this.started.has(e)) this.start(e);
    }
    // Too many leftovers: the farthest go first, but nothing vanishes in plain sight.
    list.sort((a, b) => b.d - a.d); for (let i = 0; i < list.length - OWNERSHIP.maxAdopted; i++) if (list[i].d > 70) this.remove(list[i].e);
  }
  /** Traffic drives on, people walk on. The ai system may have picked them up by itself already; then we stay out of it. */
  private start(e: Entity) {
    const { g } = this.c, p = e.ref!.pos, a = Math.random() * Math.PI * 2;
    if (e.kind === 'v') {
      const v = asVehicle(e), k = v.controls; if (k.throttle || k.brake || k.steer || !v.driver || v.driver.remote || v.wrecked || v.role === 'parked') return; const r = 500 + Math.random() * 400, hit = g.map.nearestEdge(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, MASK.street, 250);
      if (hit) this.started.set(e, g.ai.driveTo(v, { x: hit.x, z: hit.z }));
    } else {
      const c = asCharacter(e); if (c.vehicle || c.dead || Math.hypot(c.vel.x, c.vel.z) > .2) return; const hit = g.map.nearestEdge(p.x + Math.cos(a) * 70, p.z + Math.sin(a) * 70, MASK.foot, 60);
      if (hit) this.started.set(e, g.ai.walkTo(c, { x: hit.x, z: hit.z }));
    }
  }
  private remove(e: Entity) {
    const people = e.kind === 'v' && e.ref ? asVehicle(e).occupants.filter((o): o is Character => !!o && !o.remote && o !== this.c.me) : [];
    this.started.get(e)?.stop(); this.started.delete(e); this.c.entities.removeOwn(e); for (const o of people) { const x = this.c.entities.of(o); if (x?.adoptedAt) this.c.entities.removeOwn(x); }
  }
}
