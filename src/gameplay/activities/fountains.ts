/** Fountain hopping: every fountain on campus in one afternoon, in the right order, without drying off in between. */
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import { stage, type ScriptDef } from '../engine/types';
import { clockText } from '../engine/steps';
import { dist } from '../places';
import { routeLength } from '../routes';
import type { Finds, Fountain } from './finds';

export const HOP = { /** m/s a dripping person averages, on foot or on a bike */ pace: 4, /** seconds on top, per leg */ slack: 35, /** gold and silver as a share of all the drying time */ gold: 0.37, silver: 0.52, reward: [350, 550, 900] };
/** Campus fountains as a round trip, nearest next, starting at White Plaza. */
export function hopOrder(kit: Kit, all: Fountain[]): Fountain[] { const left = all.filter(f => Math.abs(f.at.x) < 700 && Math.abs(f.at.z) < 700), out: Fountain[] = []; let at = kit.places.foot('claw') as { x: number; z: number }; while (left.length) { left.sort((a, b) => dist(a.at, at) - dist(b.at, at)); const f = left.shift()!; out.push(f); at = f.at; } return out; }

export function fountainHop(kit: Kit, finds: Finds): ScriptDef {
  const list = hopOrder(kit, finds.fountains), P = kit.places, run = async (m: Mission) => {
    const { g } = kit, legs = list.map((f, i) => HOP.slack + routeLength(g.map, i ? list[i - 1].edge : P.foot('claw'), f.edge) / HOP.pace), all = legs.reduce((a, b) => a + b, 0), wet = m.meter('wet', 'Dripping'); let left = legs[0], full = legs[0], i = 0, drip = 0; finds.dry();
    m.guard('timer', 'You have dried off. That is not allowed', () => left <= 0, { get left() { return left; }, set left(v: number) { left = v; } }); m.banter([['Tradition', 'All of them, in order. You may cycle in between. You may not towel.']]);
    m.every(dt => { left -= dt; wet.set(clockText(left), Math.max(0, left / full), left < 12); if (i && (drip -= dt) < 0) { drip = 0.9; if (!m.ride) g.fx.burst('splash', m.v3(m.me, 0.4), { count: 3, scale: 0.3 }); } });
    let off = m.blip(list[0].at, { icon: 'fountain', route: true, label: list[0].name, color: '#8fb8d4' });
    m.own(finds.onDip(f => { if (f !== list[i]) { if (!list.slice(0, i).includes(f)) g.ui.notify('Lovely, but not this one yet', { icon: 'fountain' }); return; } off(); m.sound('checkpoint'); if (++i < list.length) { left = full = legs[i]; off = m.blip(list[i].at, { icon: 'fountain', route: true, label: list[i].name, color: '#8fb8d4' }); } }));
    m.hint = { kind: 'goto', get target() { return list[Math.min(i, list.length - 1)].at; }, r: 1, by: 'foot' };
    await m.until(() => { if (i < list.length) m.nudge(m.ride && dist(m.me, list[i].at) < 30 ? 'Get off and hop in' : `Hop into ${list[i].name.replace(/^The /, 'the ')} (${i + 1} of ${list.length})`); return i >= list.length; });
    const t = m.time, medal = t < all * HOP.gold ? 3 : t < all * HOP.silver ? 2 : 1; m.data.result = { title: 'Properly soaked', sub: `${list.length} fountains in ${clockText(t)}`, reward: HOP.reward[medal - 1], medal, best: Math.round(t), better: 'low' };
  };
  return { id: 'fountains', name: 'Fountain hopping', giver: 'Tradition', kind: 'activity', needs: ['s01'], icon: 'fountain', blurb: `${list.length} fountains in one afternoon, in the right order, dripping. Nobody remembers why, which is what makes it a tradition`, at: () => { const p = P.foot('claw'); return P.nearFoot(p.x + 14, p.z + 10); }, stages: [stage('Hop', run)] };
}
