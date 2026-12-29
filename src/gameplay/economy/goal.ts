/**
 * What the player is saving for. One thing at a time, with a price, a picture and a place where it is sold: the first is a bike of your own, and anything with a
 * price tag can take its place. The bar shows when money comes in; the phone always has it.
 */
import type { Kit } from '../engine/scene';
import type { MissionEngine } from '../engine/missions';
import type { XZ } from '../places';
import { KIT } from './kit';
import { money } from './model';
import { PROPERTIES } from './property';

export const FIRST_GOAL = 'veh:ebike';
export const GOAL = { /** seconds the bar stays up after money came in */ show: 7, /** free roaming with one of the first goals: always up */ always: 2, /** seconds after a purchase until the next question */ next: 6 };
export interface Goal { id: string; name: string; price: number; icon: string; /** where it is sold, null = in the phone */ at: XZ | null; shop: string; /** file name of its picture, if there is one */ pic?: string }
const TWO = /^(bicycle|ebike|scooter|skateboard)$/;

export class Goals {
  private t = 0; private up = false; private told = ''; private ask = 0; private wait = 0;
  constructor(private kit: Kit, private engine: MissionEngine) {
    kit.goals = this; kit.g.events.on('cash', e => { if (e.delta > 0 && e.reason !== 'set') this.t = GOAL.show; });
  }
  private get d() { return this.kit.state.d; }
  /** Everything one can save for, by id: veh:, home:, gad:, look:, kit:. Null if it does not exist or is already yours. */
  find(id: string): Goal | null {
    const { g, places } = this.kit, [k, n] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
    if (k === 'veh') { const s = g.vehicles.specs[n]; if (!s?.price) return null; const two = TWO.test(s.cls); return { id, name: s.name, price: s.price, icon: 'vehicle', at: places.foot(two ? 'bikeShop' : 'dealer'), shop: two ? 'the campus bike shop' : 'the car lot', pic: n }; }
    if (k === 'home') { const p = PROPERTIES.find(q => q.id === n); return p && p.price && !g.economy.owned.has(id) ? { id, name: p.name, price: p.price, icon: p.kind === 'home' ? 'home' : 'venture', at: this.kit.front?.(p.id) ?? places.foot(p.place), shop: 'the door', pic: p.kind === 'home' ? 'home-' + n : undefined } : null; }
    if (k === 'gad') { const q = g.gadgets.defs.find(e => e.id === n); return q && q.price && !(n in g.gadgets.owned) ? { id, name: q.name, price: q.price, icon: 'gadget', at: places.foot('prl'), shop: 'the machine shop' } : null; }
    if (k === 'look') { const l = g.characters.looks.find(e => e.id === n); return l?.price && !g.economy.owned.has(id) ? { id, name: l.name, price: l.price, icon: 'clothes', at: places.foot('bookstore'), shop: 'the bookstore' } : null; }
    if (k === 'kit') { const q = KIT.find(e => e.id === n); return q && !g.economy.owned.has(id) ? { id, name: q.name, price: q.price, icon: q.icon, at: null, shop: 'Farm Run' } : null; }
    return null;
  }
  get now(): Goal | null { return this.d.goal ? this.find(this.d.goal) : null; }
  /** 0..1 */ get share() { const q = this.now; return q ? Math.min(1, this.kit.g.economy.cash / q.price) : 0; }
  set(id: string | null, quiet = false) { this.d.goal = id; this.told = ''; this.kit.state.touch(); const q = this.now; if (!q || quiet) return; const left = q.price - this.kit.g.economy.cash; this.t = GOAL.show; this.kit.g.ui.notify(left > 0 ? `${money(left)} to go. The bar is in your phone` : `You can have it now, at ${q.shop}`, { icon: q.icon, title: `Saving for: ${q.name}` }); }
  /** Three things worth wanting next: something to drive, somewhere to live, something to play with, about an hour or less away. */
  suggest(): Goal[] {
    const { g } = this.kit, c = g.economy.cash, aim = Math.max(1400, c * 1.6), have = new Set(this.d.garage.map(q => q.spec)), near = (l: (Goal | null)[]) => l.filter((q): q is Goal => !!q && q.price > c * 0.7 && q.id !== this.d.goal).sort((a, b) => Math.abs(Math.log(a.price / aim)) - Math.abs(Math.log(b.price / aim)))[0];
    return [near(Object.keys(g.vehicles.specs).filter(s => !have.has(s) && g.vehicles.specs[s].cls !== 'police').map(s => this.find('veh:' + s))), near(PROPERTIES.map(p => this.find('home:' + p.id))), near(g.gadgets.defs.map(q => this.find('gad:' + q.id)))].filter((q): q is Goal => !!q);
  }
  /** Called by every shop. */
  bought(id: string) {
    const { g } = this.kit; if (id !== this.d.goal) return; const first = !g.economy.stat('goalsReached'), v = id.startsWith('veh:'); g.economy.stat('goalsReached', 1); this.d.goal = null; this.kit.state.commit(); g.fx.burst('confetti', g.player.pos.clone().setY(g.player.pos.y + 1.4), { count: 50 });
    g.ui.big(first ? 'Yours' : 'Done', first && v ? 'Nobody can ask for it back' : 'It was worth the wait', 'pass'); if (first) this.kit.mail.post(v ? 'You bought your own. So you are staying, then. I will take the poster down' : 'You bought something nice. Good. I was worried you were sensible', { icon: 'chat', title: 'Dot' }); this.ask = GOAL.next;
  }
  /** The next question, once the player is free. Leaving it open is an answer too. */
  private async next() { const l = this.suggest(); if (!l.length) return; const i = await this.kit.g.ui.choice('What are you saving for next?', [...l.map(q => `${q.name}, ${money(q.price)}`), 'Nothing. I like money']); if (l[i]) this.set(l[i].id); }
  route() { const q = this.now; if (q?.at) this.kit.g.ui.setWaypoint({ x: q.at.x, z: q.at.z }); }
  private bar(on: boolean) { const { g } = this.kit, q = this.now; if (!on || !q) { if (this.up) g.ui.stat('gp:goal', null); this.up = false; return; } this.up = true; const c = g.economy.cash; g.ui.stat('gp:goal', { label: q.name, value: c >= q.price ? 'You can afford it' : `${money(c)} of ${money(q.price)}`, bar: this.share }); }

  update(dt: number) {
    const { g } = this.kit, free = !this.engine.run && !this.engine.hold && !this.kit.mail.party && !g.interiors.current && !g.wanted.stars; this.t = Math.max(0, this.t - dt); const q = this.now; if (this.d.goal && !q) { this.d.goal = null; this.kit.state.touch(); }
    if ((this.wait -= dt) <= 0) { this.wait = 0.25; this.bar(!!q && !this.kit.mail.party && (free ? this.t > 0 || g.economy.stat('goalsReached') < GOAL.always : this.t > 0 && !g.player.locked)); }
    if (free && q && g.economy.cash >= q.price && this.told !== q.id) { this.told = q.id; g.audio.play('collect'); this.kit.mail.post(`${q.name}: you can afford it. It is at ${q.shop}, and the way is in your phone`, { icon: q.icon, title: 'You made it' }); }
    if (this.ask > 0 && free && !g.player.locked && (this.ask -= dt) <= 0) void this.next();
  }
}
