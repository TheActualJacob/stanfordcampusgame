/** Food truck rush: drive to a crowd, park, serve everybody before they lose patience, drive on. Three stops a shift. */
import { rng, type Rng } from '../../core/rng';
import type { Character, Vehicle } from '../../core/types';
import { tipMult } from '../economy/goodwill';
import { money } from '../economy/model';
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import type { ThingKind } from '../engine/things';
import { stage, type ScriptDef } from '../engine/types';
import { dist, headingTo, PLACES, type PlaceId, type XZ } from '../places';
import { routeLength } from '../routes';

export const TRUCK = { queues: [4, 6, 7], /** seconds one customer waits at the hatch */ patience: 26, /** walked away before the shift is over */ lost: 5, price: 11, tip: 9, medals: [7, 11, 15] };
const MENU: { name: string; kind: ThingKind; tint?: number }[] = [{ name: 'burrito', kind: 'bag' }, { name: 'soup', kind: 'bowl' }, { name: 'cold brew', kind: 'cup' }];
const ORDERS = ['One ITEM, please. It has been a morning.', 'A ITEM. No, wait. Yes. A ITEM.', 'Whatever is fastest. Is a ITEM fastest?', 'My friend had the ITEM and has not stopped talking about it.', 'A ITEM, and please do not tell my running group.', 'I would like a ITEM and to sit down.', 'ITEM. I have practised saying it.'];
const HAPPY = ['Oh, that is exactly it.', 'You should have a statue. A small one.', 'I will be back. Tomorrow. And later today.'], WRONG = ['This is not that. I will eat it, but I want you to know.', 'Interesting choice. Yours, I mean.'], GONE = ['I have photosynthesised by now.', 'My break was in the past.'];
const CROWDS: PlaceId[] = ['claw', 'huang', 'gsb', 'tresidder', 'lawSchool', 'maples', 'wilbur', 'evgr', 'visitor', 'gates', 'memhall', 'mirrielees'];
const an = (s: string, item: string) => s.replace(/\b(A|a) ITEM/g, (_, a: string) => `${a === 'A' ? 'A' : 'a'} ${item}`).replace(/^ITEM/, item[0].toUpperCase() + item.slice(1)).replace(/ITEM/g, item);

/** One stop. Three dishes on a table beside the truck, the queue in front of it. Returns how many were served and what they paid. */
async function serve(m: Mission, truck: Vehicle, n: number, r: Rng, tally: { served: number; lost: number; earned: number }, at: XZ): Promise<void> {
  const h = truck.heading, side = m.places.open(truck.pos.x - Math.sin(h) * -4, truck.pos.z + Math.cos(h) * -4) ? -1 : 1, off = (f: number, s: number): XZ => ({ x: truck.pos.x + Math.cos(h) * f - Math.sin(h) * s * side, z: truck.pos.z + Math.sin(h) * f + Math.cos(h) * s * side }), dishes = MENU.map((d, i) => ({ d, p: off((i - 1) * 2.4, 2.9) })), front = off(0, 6.4), { g } = m;
  for (const q of dishes) { m.prop('table', q.p, { heading: h }); m.prop(q.d.kind, q.p, { up: 0.8, heading: h }); } const queue: Character[] = Array.from({ length: n }, (_, i) => m.person(`eat${tally.served + tally.lost + i}:${Math.round(at.x)}`, { name: 'Customer', seed: `eat${i}${Math.round(at.x)}` }, off((i % 2) * 0.5, 6.4 + i * 1.3))); for (const c of queue) c.face(headingTo(c.pos, truck.pos));
  let hand: string | null = null, want = '', wait = TRUCK.patience, state: 'order' | 'done' = 'order', held: { hold(c: Character | null): void; remove(): void } | null = null; const patience = m.meter('patience', 'Patience'), clear = () => { held?.hold(null); held?.remove(); held = null; hand = null; };
  const next = () => { const c = queue[0]; if (!c) return; want = r.pick(MENU).name; wait = TRUCK.patience; m.banter([['Customer', an(r.pick(ORDERS), want)]]); m.objective(`Serve a ${want} (${queue.length} waiting)`); if (dist(c.pos, front) > 0.8) m.walk(c, front, { r: 0.6, onArrive: () => { c.face(headingTo(front, truck.pos)); } }); };
  const leave = (mood: 'cheer' | 'shrug' | 'annoyed', line: string) => { const c = queue.shift()!; c.play(mood); m.banter([['Customer', line]]); const key = [...m.people].find(([, q]) => q === c)?.[0]; void m.wait(1.4).then(() => { const away = m.places.nearFoot(front.x + 25, front.z + 18); m.walk(c, away); if (key) m.dismiss(key); }, () => {}); if (queue.length) next(); else state = 'done'; };
  for (const q of dishes) m.prompt(m.v3(q.p, 0.6), 1.9, () => (hand === q.d.name || state === 'done' ? null : `Take the ${q.d.name}`), () => { clear(); hand = q.d.name; const p = m.prop(q.d.kind, q.p); p.hold(g.player.char); held = p; m.sound('pickup'); });
  m.prompt(m.v3(front, 0.6), 2.6, () => (hand && queue.length ? 'Hand it over' : null), () => { const right = hand === want, part = Math.max(0, wait / TRUCK.patience), pay = Math.round((TRUCK.price + TRUCK.tip * part * tipMult(g.economy.goodwill ?? 50)) * (right ? 1 : 0.4)); clear(); tally.earned += pay; g.economy.add(pay, 'Food truck'); if (right) { tally.served++; g.economy.stat('mealsServed', 1); } m.sound(right ? 'order' : 'notify'); leave(right ? 'cheer' : 'shrug', r.pick(right ? HAPPY : WRONG)); });
  m.hint = { kind: 'use', get target() { return hand === want ? front : dishes.find(q => q.d.name === want)!.p; }, r: 2, when: 'foot' }; next();
  await m.until(dt => { if (state === 'done') return true; wait -= dt; patience.set(`${Math.ceil(wait)} s`, Math.max(0, wait / TRUCK.patience), wait < 8); if (wait <= 0) { tally.lost++; clear(); leave('annoyed', r.pick(GONE)); } return false; }); clear(); patience.done(); await m.wait(0.6);
}

export function foodTruck(kit: Kit): ScriptDef {
  const { g, places: P } = kit, run = (k: number) => async (m: Mission) => {
    const seed = (m.data.seed ??= g.economy.stat('truckShifts')) as number, r = rng(`truck${seed}:${k}`), tally = (m.data.tally ??= { served: 0, lost: 0, earned: 0 }) as { served: number; lost: number; earned: number }, been = (m.data.been ??= []) as PlaceId[], s = P.road('stern'), truck = m.car('truck', 'van', k ? m.kerb : s, { color: 0xf2c53d }); m.vital(truck, 'The truck broke down. The soup is fine');
    if (k === 0) m.banter([['Dot', 'Three stops. They are already hungry. Some of them are already in line, and they do not know what for.']]); await m.enter(truck, k ? 'Get back in the truck' : 'Get in the food truck'); m.guard('custom', 'Word got around. The queue has gone to the other truck', () => tally.lost >= TRUCK.lost, tally); const cash = m.meter('till', 'Till'); m.every(() => cash.set(money(tally.earned)));
    const opts = CROWDS.filter(id => !been.includes(id)).map(id => ({ id, d: dist(P.road(id), m.me) })).filter(q => q.d > 220).sort((a, b) => a.d - b.d).slice(0, 4), id = r.pick(opts).id, at = P.road(id); been.push(id); const clock = m.clock(45 + routeLength(g.map, m.me, at) / 7, 'They found a vending machine'); await m.goTo(at, `Drive to the crowd at ${PLACES[id].name}`, { by: truck, r: 10, stop: true, icon: 'food' }); clock.stop();
    await m.leave('Park, get out and open the hatch'); await m.wait(0.3); await serve(m, truck, TRUCK.queues[k], r, tally, at);
    if (k === TRUCK.queues.length - 1) { g.economy.stat('truckShifts', 1); if (tally.served > 11) g.economy.addGoodwill?.(2, 'Everybody got lunch'); const medal = TRUCK.medals.filter(q => tally.served >= q).length; m.data.result = { title: medal === 3 ? 'Sold out' : 'Hatch closed', sub: `${tally.served} meals, ${money(tally.earned)} in the till`, reward: Math.round(tally.served * 14), medal, best: tally.served, better: 'high', won: medal > 0 }; }
  };
  return { id: 'foodtruck', name: 'Food truck rush', giver: 'Dot', kind: 'side', needs: ['s03'], icon: 'food', blurb: 'Drive, park, serve, drive. The queue is hungry and has opinions', at: () => P.road('stern'), stages: TRUCK.queues.map((_, k) => stage(`Stop ${k + 1}`, run(k))) };
}
