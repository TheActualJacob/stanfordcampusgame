/** A minute of community service: sort the recycling, stand scooters up, or water plants. Always near where the player was caught, never in a quiet place. */
import { rng } from '../../core/rng';
import { bustedFee, money } from '../economy/model';
import type { Mission } from '../engine/pursuit';
import type { Kit, Prop } from '../engine/scene';
import type { ThingKind } from '../engine/things';
import { stage, type ScriptDef } from '../engine/types';
import { playful } from '../peace';
import type { XZ } from '../places';

export const SERVICE = { seconds: 80, /** share that has to be done when the time is up */ enough: 0.5, goodwill: 6 };
type Bin = 'Cans and bottles' | 'Paper' | 'Compost';
const RUBBISH: [ThingKind, string, Bin][] = [['can', 'the can', 'Cans and bottles'], ['paper', 'the lecture notes', 'Paper'], ['peel', 'the banana peel', 'Compost'], ['bottle', 'the bottle', 'Cans and bottles'], ['cup', 'the coffee cup', 'Compost'], ['paper', 'the love letter, unsent', 'Paper']];
type Chore = (m: Mission, c: XZ, tick: () => void) => Promise<void>;

const recycling: Chore = async (m, c, tick) => {
  const at = m.around(c, RUBBISH.length + 3, 6, 15, 'bins'), names: Bin[] = ['Cans and bottles', 'Paper', 'Compost'], bins = names.map((n, i) => ({ n, p: m.prop('bin', at[i], { tint: [0x3e78b2, 0xd9b23c, 0x3f7d4e][i] }) })), items = RUBBISH.map(([k, name, bin], i) => ({ name, bin, p: m.prop(k, at[i + 3]) })); void bins;
  while (items.length) {
    const it = await m.pick(items.map(q => ({ at: q.p.pos, label: `Pick up ${q.name}`, item: q })), `Pick up the rubbish (${items.length} left)`); items.splice(items.indexOf(it), 1); it.p.hold(m.g.player.char);
    const b = await m.pick(bins.map(q => ({ at: q.p.pos, label: `Put it in "${q.n}"`, item: q, best: q.n === it.bin })), `Put ${it.name} in the right bin`); it.p.hold(null); it.p.remove(); m.sound('drop'); if (b.n !== it.bin) m.g.ui.notify(`It is ${b.n.toLowerCase()} now. It does not feel like ${b.n.toLowerCase()}`, { icon: 'note' }); tick();
  }
};
const scooters: Chore = async (m, c, tick) => {
  const list = m.around(c, 5, 5, 17, 'scooters').map((p, i) => ({ p, s: m.prop('scooter', p, { lie: true, heading: i * 1.3 }), h: i * 1.3 }));
  while (list.length) { const q = await m.pick(list.map(e => ({ at: e.s.pos, label: 'Stand it up', item: e })), `Stand the scooters up (${list.length} left)`); list.splice(list.indexOf(q), 1); q.s.put(q.p, { heading: q.h }); m.sound('pickup'); tick(); }
};
const watering: Chore = async (m, c, tick) => {
  const list = m.around(c, 5, 5, 15, 'plants').map(p => ({ p, s: m.prop('plant', p) as Prop }));
  while (list.length) { const q = await m.pick(list.map(e => ({ at: e.s.pos, label: 'Water it', item: e })), `Water the plants (${list.length} left)`); list.splice(list.indexOf(q), 1); m.g.fx.burst('splash', m.v3(q.p, 0.5), { count: 10 }); m.sound('splash'); await m.wait(1); q.s.remove(); m.prop('flowers', q.p); tick(); }
};
const JOBS: { name: string; run: Chore; n: number; thanks: string }[] = [
  { name: 'Recycling', run: recycling, n: RUBBISH.length, thanks: 'Everything is where it belongs. Even you, briefly' }, { name: 'Scooters', run: scooters, n: 5, thanks: 'The path is a path again' }, { name: 'Watering', run: watering, n: 5, thanks: 'They look better already. So do you' },
];

/** `fee` is what walking away costs. `which` picks the job, otherwise it rotates. */
export function serviceJob(kit: Kit, fee: number, which = kit.g.economy.stat('service')): ScriptDef {
  const { g, places } = kit, job = JOBS[((which % JOBS.length) + JOBS.length) % JOBS.length], me = { x: g.player.pos.x, z: g.player.pos.z }, c = playful(g.map, me, 20) ? places.nearFoot(me.x, me.z) : places.foot('claw');
  const run = async (m: Mission) => {
    let n = 0; const clock = m.clock(SERVICE.seconds, 'That was half a minute of community service', 'Service'); m.stayNear(c, 60, 'You walked out on community service', 12); if (m.ride) await m.leave('Get out and lend a hand');
    const work = job.run(m, c, () => { n++; m.sound('checkpoint'); }), enough = Math.ceil(job.n * SERVICE.enough); let all = false; void work.then(() => { all = true; }, () => {}); await m.until(() => all || (n >= enough && clock.left < 0.4)); clock.stop();
    g.economy.addGoodwill?.(SERVICE.goodwill * n / job.n, 'Community service'); g.economy.stat('service', 1); m.data.result = { title: 'Community service done', sub: job.thanks };
  };
  return { id: 'service', name: job.name, giver: 'Campus safety', kind: 'activity', unlisted: true, blurb: 'A minute of community service', at: () => c, stages: [stage('Service', run)],
    onPass: () => g.events.emit('caught', { how: 'service' }), onFail: () => { const n = Math.min(g.economy.cash, Math.max(fee, bustedFee(g.economy.cash, 1))); if (n > 0 && g.economy.spend(n, 'Fine')) g.ui.notify(`The fine was still there: ${money(n)}`, { icon: 'note' }); g.events.emit('caught', { how: 'fine' }); } };
}
