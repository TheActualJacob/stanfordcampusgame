import type { Character, Vehicle } from '../core/types';
import { GOODWILL } from './config';
import type { Ctx } from './context';
import { footprintGap } from './geom';
import type { Wanted } from './police/wanted';

/** How the player's driving goes down with the people around: goodwill for stopping at crossings, less of it and some trouble for scaring or touching anybody. */
export class Manners {
  private next = 0; private waited = 0; private node = -1; private thanked = new Map<number, number>(); private sore = new WeakMap<Character, number>();
  private bumped = new WeakMap<Character, number>();
  private nextWord = 0;
  /** Let somebody near this spot say what they think. False if nobody is there. */
  tellOff: ((p: Vehicle['pos']) => boolean) | null = null;
  constructor(private ctx: Ctx, private wanted: Wanted, private isOfficer: (c: Character) => boolean) {
    // the vehicles system has its own way of moving people aside: a bump is a bump, whoever notices it
    ctx.g.events.on('knocked', e => { const v = ctx.g.player.vehicle; if (v && e.char.kind !== 'player' && e.char.kind !== 'remote' && footprintGap(v, e.char.pos.x, e.char.pos.z) < 1.1) this.touched(e.char, v); });
  }

  private mine(v: Vehicle) { const p = this.ctx.g.player; return v === p.vehicle && v.occupants[0] === p.char; }
  /** Somebody had to get out of the way. */
  startled(c: Character, v: Vehicle, how: 'step' | 'dive') {
    if (!this.mine(v) || this.ctx.now - (this.sore.get(c) ?? -99) < 4) return;
    this.sore.set(c, this.ctx.now);
    this.ctx.goodwill((how === 'dive' ? -GOODWILL.dive : -GOODWILL.step) * (this.ctx.trespassing ? GOODWILL.mall : 1), 'scare');
    if (how === 'dive') this.wanted.report('recklessDriving', c.pos, 0.6);
  }
  touched(c: Character, v: Vehicle) {
    if (!this.mine(v) || this.ctx.now - (this.bumped.get(c) ?? -99) < 1.5) return;
    this.bumped.set(c, this.ctx.now);
    this.sore.set(c, this.ctx.now);
    this.ctx.goodwill(-GOODWILL.touch, 'bump');
    this.wanted.report(this.isOfficer(c) ? 'hitCop' : 'hitPed', c.pos);
  }

  /** Waiting for somebody at a crossing until they are across. */
  update(dt: number) {
    if ((this.next -= dt) > 0) return;
    const step = (this.next = 0.2), { ctx } = this, v = ctx.g.player.vehicle;
    ctx.trespassing = !!v && this.mine(v) && v.spec.size[2] > 1.2 && v.spec.cls !== 'cart' && Math.abs(v.speed) > 2 && ctx.graph.mallAt(v.pos.x, v.pos.z);
    if (ctx.trespassing && ctx.now > this.nextWord) { this.nextWord = ctx.now + ctx.jitter(GOODWILL.every[0], GOODWILL.every[1]); if (this.tellOff?.(v!.pos)) ctx.goodwill(-GOODWILL.toldOff, 'scare'); }
    if (!v || !this.mine(v)) { this.node = -1; return; }
    const speed = Math.abs(v.speed);
    if (this.node < 0) {
      if (speed > 1) return;
      this.node = this.crossing(v); this.waited = 0;
      return;
    }
    const using = this.used(this.node);
    if (using && speed < 1) { this.waited += step; return; }
    if (!using && this.waited > 0.8) { this.thanked.set(this.node, ctx.now); ctx.goodwill(GOODWILL.crossing, 'crossing'); }
    if (!using || speed > 2) this.node = -1;
  }
  private used(node: number) {
    const n = this.ctx.g.map.nodes[node];
    return this.ctx.zebras.busy(node, this.ctx.now, who => { const p = (who as Character).pos as { x: number; z: number } | undefined; return !!p && 'stamina' in who && who !== this.ctx.g.player.char && Math.hypot(p.x - n.x, p.z - n.z) < this.ctx.graph.roadHalf(node) + 2.5; });
  }
  /** The crossing in use right in front of the vehicle, or -1. */
  private crossing(v: Vehicle): number {
    const { ctx } = this, c = Math.cos(v.heading), s = Math.sin(v.heading), front = v.spec.size[0] / 2;
    for (const node of ctx.zebras.active()) {
      const n = ctx.g.map.nodes[node], dx = n.x - v.pos.x, dz = n.z - v.pos.z, f = dx * c + dz * s - front;
      if (f > 0 && f < 11 && Math.abs(dz * c - dx * s) < 7 && ctx.now - (this.thanked.get(node) ?? -99) > 25 && this.used(node)) return node;
    }
    return -1;
  }
}
