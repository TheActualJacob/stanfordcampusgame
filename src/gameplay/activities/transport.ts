/** Passenger work: the shuttle timetable and the golf-cart taxi. */
import { rng } from '../../core/rng';
import { GOODWILL } from '../economy/goodwill';
import { money, shuttleFare, taxiFare } from '../economy/model';
import { comfort } from '../engine/care';
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import { stage, type ScriptDef } from '../engine/types';
import { dist, PLACES, type PlaceId } from '../places';
import { routeLength } from '../routes';
import { FARES } from './passengers';

export const LINES: { id: string; name: string; blurb: string; stops: PlaceId[] }[] = [
  { id: 'shuttle-p', name: 'Shuttle: P line', blurb: 'Campus to the train station and back, with everybody who missed the last one', stops: ['oval', 'hoover', 'stadium', 'townCountry', 'caltrain', 'cantor', 'oval'] },
  { id: 'shuttle-x', name: 'Shuttle: X line', blurb: 'The loop. It goes round. People find that comforting', stops: ['tresidder', 'roble', 'huang', 'hospital', 'cantor', 'memhall', 'evgr', 'wilbur', 'tresidder'] },
];
export function shuttleRun(kit: Kit, line: (typeof LINES)[0]): ScriptDef {
  const P = kit.places, run = async (m: Mission) => {
    const { g } = kit, eco = g.economy, r = rng(`${line.id}:${eco.stat('passengers')}`), bus = m.car('bus', 'shuttle', P.road(line.stops[0])); await m.enter(bus, 'Get in the shuttle'); m.vital(bus, 'The shuttle broke down. Lorraine is reading the form aloud'); const ease = comfort(m, 'The passengers have formed a union and left'), aboard: { key: string; from: number }[] = []; let total = 0, riders = 0, n = 0, lateBy = 0; const pay = m.meter('fares', 'Fares');
    for (let i = 0; i < line.stops.length; i++) {
      const id = line.stops[i], s = P.road(id), name = PLACES[id].name, here: string[] = []; if (i < line.stops.length - 1) for (let k = 0, want = 1 + r.int(3); k < want; k++) { const key = 'pax' + n++, a = s.heading + Math.PI / 2; m.person(key, { name: 'Passenger', seed: key + line.id }, P.nearFoot(s.x + Math.cos(a) * 5 + k * 1.1, s.z + Math.sin(a) * 5 + k * 0.4)); here.push(key); }
      const len = i ? routeLength(kit.g.map, P.road(line.stops[i - 1]), s) : dist(m.me, s), due = 25 + len / 9.5, c = m.meter('due', 'Due'); let t = due; const tick = m.every(dt => { t -= dt; c.set(t > 0 ? `in ${Math.ceil(t)} s` : `${Math.ceil(-t)} s late`, Math.max(0, t / due), t < 10); }), late = m.guard('timer', 'The passengers walked. They got there first', () => t < -150, { get left() { return t + 150; }, set left(v: number) { t = v - 150; } });
      await m.goTo(s, i === line.stops.length - 1 ? `Finish at ${name}` : `Drive to ${name}`, { by: bus, r: 13, stop: true, icon: 'bus' }); tick(); late(); c.done(); lateBy += Math.max(0, -t); m.sound('door');
      const leaving = i === line.stops.length - 1 ? [...aboard] : aboard.filter(q => i - q.from >= 2 || r.chance(0.4)); for (const q of leaving) { aboard.splice(aboard.indexOf(q), 1); const d = routeLength(kit.g.map, P.road(line.stops[q.from]), s), f = Math.round(shuttleFare(d, ease.value) * (t > -5 ? 1.25 : 1)); total += f; riders++; eco.add(f, 'Shuttle fare'); eco.stat('passengers', 1); if (ease.value > 0.8) eco.addGoodwill?.(GOODWILL.passenger, 'A smooth ride'); const p = m.people.get(q.key); if (p?.vehicle) await m.ext(g.characters.alight(p, { instant: true })); m.dismiss(q.key); }
      for (const key of here) { const seat = bus.spec.seats.findIndex((_, k) => k > 0 && !bus.occupants[k]), p = m.people.get(key); if (seat < 0 || !p) { m.dismiss(key); continue; } await m.seat(p, bus, seat); aboard.push({ key, from: i }); } pay.set(money(total)); await m.wait(0.8);
    }
    const q = ease.value * Math.max(0, 1 - lateBy / 120); m.data.result = { title: 'Line complete', sub: `${riders} passengers, ${money(total)} in fares`, reward: Math.round(total * 0.35 * q), medal: q > 0.85 ? 3 : q > 0.6 ? 2 : 1, best: total, better: 'high' };
  };
  return { id: line.id, name: line.name, giver: 'Lorraine', kind: 'side', needs: ['s05'], blurb: line.blurb, at: () => P.road(line.stops[0]), stages: [stage('Service', run)] };
}

const HAILS: PlaceId[] = ['tresidder', 'claw', 'hoover', 'quad', 'huang', 'cantor', 'memhall', 'stern', 'wilbur', 'roble', 'gsb', 'maples', 'lawSchool', 'flomo', 'mirrielees', 'evgr', 'bing', 'visitor', 'gates', 'knoll'];
export function golfTaxi(kit: Kit): ScriptDef {
  const P = kit.places, run = async (m: Mission) => {
    const { g } = kit, eco = g.economy, r = rng(`taxi:${eco.stat('fares')}`), cart = m.car('cart', 'golfcart', P.road('claw')); await m.enter(cart, 'Get in the golf cart'); m.vital(cart, 'The cart is a bench now'); let total = 0; const people = [...FARES].sort(() => r() - 0.5).slice(0, 4);
    for (const [i, f] of people.entries()) {
      const near = HAILS.map(id => ({ id, d: dist(P.road(id), m.me) })).filter(q => q.d > 60).sort((a, b) => a.d - b.d), a = P.road(near[r.int(5)].id), far = HAILS.filter(id => { const d = dist(P.road(id), a); return d > 350 && d < 1100; }), to = r.pick(far), b = P.road(to), key = 'fare' + i, c = m.person(key, { name: f.who, seed: f.who }, P.nearFoot(a.x + 3, a.z + 3)); c.play('wave', { hold: true });
      const wait = m.clock(75 + routeLength(g.map, m.me, a) / 6, `${f.who} walked`, 'Pickup'); await m.goTo(a, `Pick up the ${f.who.toLowerCase()} (${i + 1} of ${people.length})`, { by: cart, r: 9, stop: true, icon: 'person' }); wait.stop(); await m.seat(c, cart, 1);
      const len = routeLength(g.map, a, b), ride = m.clock(40 + len / 6.2, `The ${f.who.toLowerCase()} got out at a crossing`, 'Ride'), mood = comfort(m, `The ${f.who.toLowerCase()} got out while moving`, 'Mood'); m.banter(f.lines.map(l => [f.who, l] as const)); await m.goTo(b, `Take the ${f.who.toLowerCase()} to ${PLACES[to].name}`, { by: cart, r: 9, stop: true });
      const pay = taxiFare(len, mood.value, ride.left / ride.total, eco.goodwill); if (mood.value > 0.8) eco.addGoodwill?.(GOODWILL.passenger * 2, 'A smooth ride'); total += pay.fare + pay.tip; eco.add(pay.fare + pay.tip, 'Taxi fare'); eco.stat('fares', 1); ride.stop(); mood.stop(); await m.ext(g.characters.alight(c, { instant: true })); m.dismiss(key); m.banter([[f.who, f.end]]); g.ui.notify(`${money(pay.fare)}, ${money(pay.tip)} tip`, { icon: 'cash' });
    }
    m.data.result = { title: 'Taxi round done', sub: `4 fares, ${money(total)}`, reward: Math.round(total * 0.2), medal: total > 700 ? 3 : total > 520 ? 2 : 1, best: total, better: 'high' };
  };
  return { id: 'taxi', name: 'Golf-cart taxi', giver: 'Farm Run', kind: 'side', needs: ['s03'], blurb: 'Four fares who need to be somewhere and would like to talk about it', at: () => P.road('claw'), stages: [stage('Round', run)] };
}
