/** Delivery shift: orders keep coming, carry as many as the vehicle takes, tips fall with time, streaks raise the pay. */
import { isQuiet } from '../../core/quiet';
import { rng, type Rng } from '../../core/rng';
import type { VehicleClass } from '../../core/types';
import { GOODWILL } from '../economy/goodwill';
import { deliveryPay, money, nextRating, patience } from '../economy/model';
import { hasKit, KIT_FX, kitTips } from '../economy/kit';
import type { Kit } from '../engine/scene';
import type { Mission } from '../engine/pursuit';
import { stage, type ScriptDef } from '../engine/types';
import { clockText, type Customer } from '../engine/steps';

import { playful } from '../peace';
import { dist, type Spot, type XZ } from '../places';
import type { Regular } from '../story/regulars';
import type { Regulars } from './regulars';

export const SHIFT = { length: 480, strikes: 3, waiting: 2, gap: 9, minDist: 220, maxDist: 1500 };
export const CAPACITY: Record<VehicleClass, number> = { compact: 3, sedan: 3, sports: 2, suv: 4, pickup: 5, van: 6, truck: 6, bus: 6, cart: 4, police: 3, fire: 4, bicycle: 2, ebike: 2, scooter: 1, skateboard: 1, motorcycle: 2 };
const ITEMS: [string, boolean][] = [['Burritos', false], ['Soup, no lid', true], ['Boba, eleven', true], ['A birthday cake', true], ['Pad thai', false], ['Cold brew', false], ['One lemon', false], ['A fish, alive', true], ['Group project snacks', false], ['Wedding flowers', true], ['Noodles', false], ['A single fry', false], ['Sheet music and a sandwich', false], ['Champagne flutes', true], ['Printer ink', false], ['Dumplings', false]];
const THANKS = ['You are a public service.', 'It is warm. I had forgotten warm.', 'I ordered this in a dream. It is real.', 'My roommate will pay you. I have no roommate.', 'I would stand up, but the finals.', 'Five stars. I also give the sunset five stars.', 'You look like I feel. Thank you.', 'You found the door. Nobody finds the door.', 'I told everybody you would come. Nobody believed in you. I did.', 'That is the first thing today that arrived on time. Including me.', 'I will name something after you. A folder, probably.', 'Smells like a good decision.', 'Keep the change. There is no change. Keep the thought.', 'My problem set thanks you too. It cannot speak.'];
const WHO = ['Hungry student', 'Hungrier student', 'Somebody in slippers', 'Person with a laptop', 'Roommate', 'Early diner', 'Night owl'];
const LATE = ['We ate the menu.', 'I have moved on. I have a salad now.', 'My lunch break was in the past.'];

export interface Order { id: number; item: string; fragile: boolean; from: Spot; to: Spot; dist: number; total: number; left: number; carried: boolean; cond: number; off: () => void; who?: Customer; /** somebody you know */ known?: { r: Regular; at: XZ } }
/** Where food comes from and where it goes: real cafes and named buildings on and around campus. */
export class Network {
  private froms: { x: number; z: number; name: string }[]; private tos: { x: number; z: number; name: string }[];
  constructor(private kit: Kit) {
    const m = kit.g.map, near = (p: { x: number; z: number }) => p.x > -900 && p.x < 1300 && p.z > -1000 && p.z < 1000, clean = (s: string) => s.replace(/[\u200b\u200e]/g, '').replace(/ \(.*\)/, '');
    this.froms = m.pois.filter(p => /^(cafe|fast_food|restaurant)$/.test(p.kind) && near(p) && !isQuiet(p.x, p.z, 25)).map(p => ({ x: p.x, z: p.z, name: clean(p.name) }));
    this.tos = m.buildings.filter(b => b.name && !b.part && near({ x: b.cx, z: b.cz }) && /dorm|campus|apartments|office/.test(b.use) && playful(m, { x: b.cx, z: b.cz }, 40)).map(b => ({ x: b.cx, z: b.cz, name: clean(b.name!) }));
  }
  get size() { return [this.froms.length, this.tos.length]; }
  /** A pickup within reach of `near` and a drop at a sensible distance for this rating. */
  order(r: Rng, id: number, near: { x: number; z: number }, rating: number, avoid: Spot[] = []): Order {
    const span = SHIFT.minDist + (SHIFT.maxDist - SHIFT.minDist) * (0.35 + 0.13 * rating), pool = this.froms.map(p => ({ p, d: dist(p, near) })).sort((a, b) => a.d - b.d).slice(0, 9), place = (q: { x: number; z: number; name: string }): Spot => ({ ...this.kit.places.nearRoad(q.x, q.z), name: q.name });
    let from = place(r.pick(pool).p); for (let i = 0; i < 8 && avoid.some(a => dist(a, from) < 40); i++) from = place(r.pick(pool).p);
    const far = this.tos.filter(t => { const d = dist(t, from); return d > SHIFT.minDist && d < span; }), door = () => place(r.pick(far.length ? far : this.tos)), [item, fragile] = r.pick(ITEMS), to = (() => { let q = door(); for (let i = 0; i < 9 && isQuiet(q.x, q.z, 15); i++) q = door(); return q; })(), path = this.kit.g.map.findPath(from, to, undefined, { oneway: false }), d = Math.min(4000, path?.len ?? dist(from, to) * 1.4), t = patience(d) * (hasKit(this.kit.g, 'bag') ? KIT_FX.warm : 1);
    return { id, item, fragile, from, to, dist: d, total: t, left: t, carried: false, cond: 1, off: () => {} };
  }
}

export function deliveryShift(kit: Kit, net: Network, paid?: (total: number) => void, regulars?: Regulars): ScriptDef {
  const run = async (m: Mission) => {
    const { g, state } = kit, eco = g.economy, r = rng(`shift:${Math.floor(g.time.now * 60)}:${eco.stat('orders')}`); let left = SHIFT.length, next = 0, ids = 0, strikes = 0, streak = 0, best = 0, count = 0, earned = 0, over = false; const orders: Order[] = [], board = m.meter('shift', 'Shift'), tally = m.meter('orders', 'Earned'), frag = m.cargo(() => m.ride, 'Fragile', null); let lastFrag = 1;
    const cap = () => (m.ride ? CAPACITY[m.ride.spec.cls] ?? 3 : 1), carried = () => orders.filter(o => o.carried), point = (o: Order) => { o.off(); o.off = m.blip(o.carried ? o.to : o.from, { icon: o.carried ? 'drop' : 'pickup', color: o.carried ? '#e0a83a' : '#8fb8d4', label: o.carried ? `${o.item} to ${o.to.name}` : `${o.item} at ${o.from.name}` }); }, drop = (o: Order, ok = false) => { if (ok) o.who?.take(); else o.who?.leave(); if (o.known) { regulars!.remember(o.known.r.id, !ok || o.left < o.total * 0.12 ? 'late' : 'good'); const id = o.known.r.id; m.own(() => regulars!.hold(id, false)); } o.off(); orders.splice(orders.indexOf(o), 1); };
    const strike = (o: Order, why: string) => { drop(o); streak = 0; strikes++; state.d.rating = nextRating(state.d.rating, 0); g.ui.notify(`${o.item}: ${why}`, { icon: 'delivery', title: `Strike ${strikes} of ${SHIFT.strikes}` }); };
    const nearest = () => { const c = carried(), full = c.length >= cap(), list = [...c, ...(full ? [] : orders.filter(o => !o.carried))]; let b: Order | null = null, bd = 1e9; for (const o of list) { const d = dist(m.me, o.carried ? o.to : o.from) * (o.carried ? 1 : 1.25); if (d < bd) { bd = d; b = o; } } return b; };
    m.guard('timer', 'Three strikes. The app has unassigned you from yourself', () => strikes >= SHIFT.strikes, { orders }); m.hint = { kind: 'goto', get target() { const o = nearest(); return o ? (o.carried ? o.to : o.from) : undefined; }, r: 9, by: 'any' };
    const hq = kit.places.foot('hq'); m.prompt(m.v3(hq, 0.2), 4, () => (orders.some(o => o.carried) ? null : 'Clock out'), () => { over = true; }, 'any');
    await m.until(dt => {
      left -= dt; next -= dt; const waiting = orders.filter(o => !o.carried).length; if (left > 40 && (waiting === 0 || (next <= 0 && waiting < SHIFT.waiting))) { const o = net.order(r, ++ids, m.me, state.d.rating, orders.map(q => q.from)), guest = regulars?.guest(r); if (guest && !orders.some(q => q.known)) { const to = { ...kit.places.nearRoad(guest.at.x, guest.at.z), name: guest.r.name }, d = dist(o.from, to); if (d > SHIFT.minDist) { const k = Math.min(4000, g.map.findPath(o.from, to, undefined, { oneway: false })?.len ?? d * 1.4) / o.dist; o.to = to; o.dist *= k; o.total = o.left = patience(o.dist) * (o.total / patience(o.dist / k)); o.item = guest.item; o.fragile = false; o.known = guest; regulars!.hold(guest.r.id, true); } } orders.push(o); point(o); next = SHIFT.gap + r() * 14; m.sound('order'); }
      const wear = Math.max(0, lastFrag - frag.value); lastFrag = frag.value;
      for (const o of [...orders]) {
        if (!o.carried) { if (dist(m.me, o.from) < 9 && m.pace < 5 && carried().length < cap()) { o.carried = true; o.who = o.known ? m.customer(o.to, o.known.r.name, o.known.at, o.known.r.look) : m.customer(o.to, r.pick(WHO)); if (o.fragile) { frag.value = lastFrag = 1; } point(o); m.sound('pickup'); g.ui.notify(`${o.item} for ${o.to.name}`, { icon: 'delivery', title: o.fragile ? 'Fragile' : 'Picked up' }); } continue; }
        o.left -= dt; if (o.fragile && wear) o.cond = Math.max(0, o.cond - wear); if (o.cond <= 0) { strike(o, 'delivered itself across the dashboard'); continue; } if (o.left <= 0) { strike(o, r.pick(LATE)); continue; }
        if (dist(m.me, o.to) < 9 && m.pace < 5) {
          const p = deliveryPay({ dist: o.dist, rating: state.d.rating, fragile: o.fragile, streak, left: o.left / o.total, condition: o.fragile ? o.cond : 1, goodwill: eco.goodwill }); const more = Math.round(p.tip * (kitTips(g) - 1)); p.tip += more; p.total += more; drop(o, true); streak++; best = Math.max(best, streak); count++; earned += p.total; eco.add(p.total, 'Delivery'); eco.stat('orders', 1); if (o.left / o.total > 0.3 && o.cond > 0.85) eco.addGoodwill?.(GOODWILL.delivery, 'Delivered in good shape'); eco.stat('tips', p.tip); if (o.fragile && o.cond > 0.9) eco.stat('fragileOrders', 1); state.d.rating = nextRating(state.d.rating, 0.5 + 0.5 * (o.left / o.total)); paid?.(p.total); m.sound('deliver');
          const pal = o.known?.r; if (pal) { eco.stat('regularOrders', 1); const line = kit.voice.pick(pal.name, pal.small, () => r()); if (line) m.banter([[pal.name, line]]); }
          g.ui.notify(pal ? `${pal.name} says hello` : `"${kit.voice.take('customers', THANKS, () => r()) ?? 'Thank you.'}"`, { icon: 'cash', title: `${money(p.total)}${p.tip ? `, ${money(p.tip)} tip` : ''}${streak > 1 ? `, streak ${streak}` : ''}` });
        }
      }
      if (!orders.some(o => o.carried && o.fragile)) frag.value = lastFrag = 1; board.set(clockText(left), Math.max(0, left / SHIFT.length), left < 30); tally.set(money(earned), undefined); const o = nearest(); m.nudge(o ? (o.carried ? `Deliver ${o.item.toLowerCase()} to ${o.to.name} (${clockText(o.left)})` : `Pick up ${o.item.toLowerCase()} at ${o.from.name}`) : 'Waiting for an order');
      return over || (left <= 0 && !orders.some(q => q.carried)) || left < -90;
    });
    if (count >= 3 && !strikes) eco.stat('cleanShifts', 1); m.data.result = { title: 'Shift over', sub: `${count} orders, ${money(earned)}, best streak ${best}`, reward: count >= 3 ? Math.round(earned * 0.1) : 0, medal: count >= 9 ? 3 : count >= 6 ? 2 : count >= 3 ? 1 : 0, best: earned, better: 'high', won: count > 0 };
  };
  return { id: 'delivery', name: 'Delivery shift', giver: 'Farm Run', kind: 'delivery', needs: ['s01'], blurb: 'Eight minutes of orders. Three strikes and you are off.', at: () => kit.places.road('hq'), stages: [stage('Shift', run)] };
}
