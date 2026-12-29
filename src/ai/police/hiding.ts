import type { Vector3 } from 'three';
import { HIDING } from '../config';
import { doing, type Cover } from '../contract';
import type { Ctx } from '../context';
import type { People } from '../peds/people';

/**
 * Hiding in plain sight (docs/PLAY.md): a book on a bench, a tour group, a shuttle, a crowd. Each makes officers overlook the
 * player unless they come close. It has to begin while nobody is watching, and being spotted spoils it for a while.
 */
export class Hiding {
  cover: Cover | null = null;
  private next = 0; private spoilt = 0; private benches: Vector3Like[] | null = null;
  constructor(private ctx: Ctx, private people: People) {}

  /** What is left of the officers' sight. */
  get factor() { return this.cover ? HIDING[this.cover] : 1; }
  spotted() { if (this.cover && this.cover !== 'outfit') { this.cover = null; this.spoilt = this.ctx.now + HIDING.spoilt; } }

  /** `unseen`: seconds since an officer last saw the player. */
  update(dt: number, unseen: number, outfit: boolean) {
    if ((this.next -= dt) > 0) return;
    this.next = 0.25;
    const found = this.ctx.now < this.spoilt ? null : this.look();
    // staying in it is easy, getting into it takes a moment out of sight
    this.cover = found && (found === this.cover || unseen > HIDING.unseen) ? found : outfit ? 'outfit' : null;
  }
  private look(): Cover | null {
    const { ctx } = this, p = ctx.g.player, c = p.char;
    if (!c || c.down) return null;
    if (p.vehicle) return p.vehicle.spec.cls === 'bus' && p.vehicle.occupants[0] !== c && !!p.vehicle.occupants[0] ? 'shuttle' : null;
    const sp = Math.hypot(c.vel.x, c.vel.z);
    if (sp < 0.3 && (doing(c, 'study') || (doing(c, 'sit') && this.bench(c.pos)))) return 'bench';
    if (sp > HIDING.stroll) return null;
    if (this.people.tours.with(c.pos)) return 'tour';
    let n = 0;
    for (const q of this.people.peds.values()) if (q.calm && q.free && Math.hypot(q.c.pos.x - c.pos.x, q.c.pos.z - c.pos.z) < HIDING.crowdRadius) n++;
    return n >= HIDING.crowdSize ? 'crowd' : null;
  }
  private bench(p: Vector3) {
    this.benches ??= this.ctx.g.map.props.filter(q => q.kind === 'bench');
    return this.benches.some(b => Math.abs(b.x - p.x) < 2.2 && Math.abs(b.z - p.z) < 2.2);
  }
}
interface Vector3Like { x: number; z: number }
