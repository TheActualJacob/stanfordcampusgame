/**
 * Driving well is a score. Drifts, jumps, slipstreams, squeezing between bollards, green lights and full stops add to a run, and every link raises the multiplier.
 * Stopping for a moment banks it. A crash, or anybody having to jump, ends it with nothing. Emits `flow` once per run.
 */
import { MASK } from '../../core/mapdata';
import type { Vehicle } from '../../core/types';
import { money } from '../economy/model';
import type { Kit } from '../engine/scene';
import { angDiff, dist, headingTo, type XZ } from '../places';

export const FLOW = { /** points per metre above `pace` */ metre: 0.12, pace: 7, air: 120, drift: 1 / 6, near: 60, slip: 30, thread: 80, green: 20, stop: 25, /** clean metres for a bonus, and the bonus */ far: 500, farBonus: 100, link: 0.25, comboMax: 4, /** shown from here */ show: 60, /** seconds of standing still that bank a run */ bank: 3, /** points per dollar, and the most one run pays */ perDollar: 12, most: 400, crash: 4 };
interface Gap { a: XZ; b: XZ }
const side = (a: XZ, b: XZ, p: XZ) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

export class Flow {
  private v: Vehicle | null = null; private score = 0; private links = 0; private label = ''; private still = 0; private clean = 0; private slip = 0; private slow = 99; private last: XZ = { x: 0, z: 0 }; private edge = -1; private t = 0; private gaps = new Map<string, Gap[]>(); private threaded = new Map<Gap, number>(); private live = { score: 0, combo: 1, label: '' };
  constructor(private kit: Kit) {
    const { g } = kit, ev = g.events, mine = (v: unknown) => !!v && v === this.v;
    ev.on('drift', e => { if (mine(e.vehicle)) this.add(Math.min(500, e.score * FLOW.drift), 'Drift'); }); ev.on('airtime', e => { if (mine(e.vehicle) && e.seconds > 0.5 && kit.footing.fair(e.vehicle)) this.add(Math.min(6, e.seconds) * FLOW.air, 'Air'); });
    ev.on('nearMiss', e => { if (mine(e.vehicle) && !g.characters.nearest(e.vehicle.pos, 5, c => !c.vehicle && c !== g.player.char)) this.add(FLOW.near, 'Just past'); });
    ev.on('impact', e => { if (e.strength > FLOW.crash && (mine(e.a?.ref) || mine(e.b?.ref))) this.end('crash'); }); ev.on('vehicleDamage', e => { if (mine(e.vehicle) && e.amount > 0.015) this.end('crash'); });
    ev.on('dodged', e => { if (mine(e.vehicle)) this.end('scare'); }); ev.on('knocked', e => { if (mine(e.by)) this.end('scare'); }); ev.on('vehicleExit', e => { if (mine(e.vehicle) && e.char === g.player.char) this.end('banked'); });
    // Pairs of bollards a vehicle can just fit between.
    const posts = g.map.props.filter(p => p.kind === 'bollard'); for (const [i, a] of posts.entries()) for (let j = i + 1; j < posts.length; j++) { const b = posts[j], d = Math.abs(a.x - b.x) < 4 && Math.abs(a.z - b.z) < 4 ? dist(a, b) : 99; if (d > 1.1 && d < 3.6) { const k = this.key((a.x + b.x) / 2, (a.z + b.z) / 2); this.gaps.set(k, [...(this.gaps.get(k) ?? []), { a, b }]); } }
  }
  start() { this.kit.g.ui.feed?.('flow', () => (this.score >= FLOW.show ? this.live : null)); }
  get now() { return { score: Math.round(this.score), combo: this.combo, label: this.label }; }
  private get combo() { return Math.min(FLOW.comboMax, 1 + this.links * FLOW.link); }
  private key(x: number, z: number) { return `${Math.floor(x / 20)},${Math.floor(z / 20)}`; }
  private add(n: number, label: string, link = true) { this.score += n * this.combo; if (label) this.label = label; if (link) this.links++; }
  private reset() { this.score = this.links = this.still = this.clean = this.slip = 0; this.label = ''; }

  private end(how: 'banked' | 'crash' | 'scare') {
    const v = this.v, { g, state } = this.kit, n = Math.round(this.score); this.reset(); if (!v || n < FLOW.show) return; g.events.emit('flow', { vehicle: v, score: n, ended: how }); if (how !== 'banked') return;
    const cash = Math.min(FLOW.most, Math.round(n / FLOW.perDollar)), best = n > (state.d.stats.flowBest ?? 0); if (best) { state.d.stats.flowBest = n; state.touch(); } g.economy.stat('flowBanked', n); if (cash >= 5) g.economy.add(cash, 'Good driving'); if (cash >= 25) g.ui.notify(`${n.toLocaleString('en-US')} points${best ? ', your best yet' : ''}`, { icon: 'flow', title: `Good driving, ${money(cash)}` });
  }

  update(dt: number) {
    const { g } = this.kit, v = g.player.vehicle?.driver === g.player.char ? g.player.vehicle : null; if (v !== this.v) { if (this.v) this.end('banked'); this.reset(); this.v = v; if (v) { this.last = { x: v.pos.x, z: v.pos.z }; this.edge = -1; } } if (!v) return;
    const sp = Math.abs(v.speed), d = dist(v.pos, this.last), from = this.last; this.last = { x: v.pos.x, z: v.pos.z }; if (d > 8) { this.edge = -1; return; } // moved by a script
    if (sp > FLOW.pace && v.grounded) { this.add(d * FLOW.metre, '', false); if ((this.clean += d) > FLOW.far) { this.clean = 0; this.add(FLOW.farBonus, 'Clean run'); } }
    this.still = sp < 1.5 ? this.still + dt : 0; if (this.still > FLOW.bank && this.score >= FLOW.show) return this.end('banked');
    if (sp > 4) for (const q of this.gaps.get(this.key(v.pos.x, v.pos.z)) ?? []) { if (side(q.a, q.b, from) * side(q.a, q.b, v.pos) >= 0 || side(from, v.pos, q.a) * side(from, v.pos, q.b) >= 0 || (this.threaded.get(q) ?? 0) > g.time.now) continue; this.threaded.set(q, g.time.now + 30); this.add(FLOW.thread, 'Threaded'); }
    if ((this.t += dt) < 0.1) { this.show(); return; } const step = this.t; this.t = 0; this.draft(v, sp, step); this.junction(v, sp); this.show();
  }
  private show() { this.live.score = Math.round(this.score); this.live.combo = this.combo; this.live.label = this.label; }
  /** Tucked in behind something at speed. */
  private draft(v: Vehicle, sp: number, dt: number) {
    const q = sp > 10 ? this.kit.g.vehicles.nearest(v.pos, 16, o => o !== v && o.speed > 9 && Math.abs(angDiff(v.heading, headingTo(v.pos, o.pos))) < 0.17 && Math.abs(angDiff(v.heading, o.heading)) < 0.35) : null;
    if (!q) { this.slip = 0; return; } const was = Math.floor(this.slip); this.slip += dt; if (Math.floor(this.slip) > was && this.slip > 1.5) this.add(FLOW.slip, 'Slipstream', this.slip < 2.6);
  }
  /** Crossing on green, or after a full stop at a stop sign. */
  private junction(v: Vehicle, sp: number) {
    const { map, ai } = this.kit.g, h = map.onEdge(v.pos.x, v.pos.z, MASK.street, 1); this.slow = Math.min(this.slow, sp); if (!h || h.edge.i === this.edge) return; const old = map.edges[this.edge], e = h.edge; this.edge = e.i;
    const n = old && [old.a, old.b].find(k => k === e.a || k === e.b), node = n === undefined ? null : map.nodes[n]; if (node && old && dist(node, v.pos) < 25) { if (node.control === 1 && sp > 4 && ai.signal(node.i, old.i) === 'green') this.add(FLOW.green, 'On green'); else if (node.control === 2 && this.slow < 1.3) this.add(FLOW.stop, 'Full stop'); } this.slow = sp;
  }
}
