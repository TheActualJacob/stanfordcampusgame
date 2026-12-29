/**
 * Reasons to go to the far west: one very long hole of disc golf against somebody on a bicycle, birds by the lake at first light, and a night of listening
 * under the big dish in the hills. The dirt race round the lake is in `races.ts`.
 */
import * as THREE from 'three';
import type { Mission } from '../engine/pursuit';
import type { Kit, Line } from '../engine/scene';
import { clockText } from '../engine/steps';
import { stage, type ScriptDef } from '../engine/types';
import { angDiff, dist, headingTo, type XZ } from '../places';
import { MASK } from '../../core/mapdata';
import { Polyline } from '../routes';
import { rng } from '../../core/rng';
import { byId, type Regulars } from './regulars';

export const LONG = { /** straight across the fairways; no planted tree near the line (searched) */ tee: { x: -768, z: 456 }, basket: { x: -1112, z: 500 }, par: 6, most: 16, /** seconds Dev needs on the path */ dev: 128, reward: [0, 140, 220, 340] };
export const DAWN = { hours: [5.1, 7.8] as const, seconds: 210, birds: 4, reward: [30, 120, 200, 320], hide: { x: -742, z: 607 } };
export const NIGHT = { hours: [20.5, 4.5] as const, at: { x: -853, z: 2131 }, /** radians */ hit: 0.075, wide: 1.5, /** seconds on the spot */ lock: 1.8, reward: 260 };
const within = (h: number, a: number, b: number) => (a < b ? h >= a && h < b : h >= a || h < b);
const who = (id: string) => { const r = byId(id)!; return { name: r.name, look: r.look, seed: r.id }; };
/** Somebody from the regulars comes along: they are not anywhere else meanwhile. */
const borrow = (m: Mission, regulars: Regulars, id: string, at: XZ & { heading?: number }) => { regulars.hold(id, true); m.own(() => regulars.hold(id, false)); return m.person(id, who(id), at); };

/** One hole from the lake to the golf shop. Dev takes the path, the disc takes the air. */
function longHole(kit: Kit, regulars: Regulars): ScriptDef {
  const { g } = kit, run = async (m: Mission) => {
    const golf = g.gadgets.golf; if (!golf) m.fail('The baskets have been taken in'); const { tee, basket } = LONG, dev = borrow(m, regulars, 'dev', { x: tee.x + 2, z: tee.z - 1.5 }); if (m.ride) await m.leave('Get out. This is a walking sport');
    await m.meet(dev, [['Dev', 'One hole. From here to the golf shop, straight across. Par six. I invented it, so nobody is better at it than me.'], ['you', 'And where are you going to be?'], ['Dev', 'On the path, on my bike. It goes all the way round. If you are there before me, I pay.'], ['Dev', 'Golfers shout "fore". Shout something nicer.']]);
    const bike = m.car('bike', 'bicycle', kit.places.nearFoot(tee.x, tee.z), { locked: true }); await m.seat(dev, bike, 0); const p = kit.places.map.findPath(tee, basket, MASK.all, { oneway: false }), line = p ? new Polyline(p.pts) : new Polyline([tee.x, tee.z, basket.x, basket.z]);
    const play = golf.start({ id: 'long-hole', name: 'The long hole', tee: { ...tee, heading: headingTo(tee, basket) }, basket, par: LONG.par, limit: LONG.most }); m.own(() => play.stop()); m.hint = { kind: 'disc', play }; m.stayNear(basket, 620, 'You left the hole. It is hard to leave a hole this long', 25);
    const ride = m.drive(bike, basket, { speed: line.len / LONG.dev, r: 9, line }), bar = m.meter('dev', 'Dev'), off = m.blip(dev, { icon: 'racer', color: '#b83a4b', label: 'Dev' }); let t = 0, beaten = false;
    const watch = m.every(dt => { t += dt; const s = line.project(bike.pos.x, bike.pos.z).s, left = Math.max(0, line.len - s); if (!beaten && (ride.arrived || left < 9)) { beaten = true; g.ui.notify('Dev is at the basket. He is waving a sandwich', { icon: 'chat', title: 'Dev' }); } bar.set(beaten ? 'is there' : `${Math.round(left / 10) * 10} m to go`, 1 - left / line.len, left < 120); m.objective(play.state === 'flying' ? 'In the air' : `${Math.max(1, Math.round(play.left))} m to the basket${play.throws ? `, after ${play.throws}` : ', straight across'}`); });
    const r = await m.ext(play.result); watch(); off(); bar.done(); const won = r.holed && !beaten, medal = !r.holed ? 0 : won ? (r.score <= LONG.par ? 3 : 2) : 1; g.economy.stat('longHole', 1); if (r.holed) g.player.char.play('cheer');
    if (won) await m.talk([['Dev', 'You were not supposed to be good at it.'], ['Dev', 'Here. And do not tell the golf course.']]); m.data.result = { title: won ? 'There first' : r.holed ? 'In the basket' : 'Pick it up', sub: r.holed ? `${r.score} on a par ${LONG.par}, in ${clockText(t)}` : 'The hole is not going anywhere', reward: LONG.reward[medal], medal, best: Math.round(t), better: 'low' };
  };
  return { id: 'longhole', name: 'The long hole', giver: 'Dev', kind: 'activity', needs: ['s04'], when: () => !!g.gadgets.golf && g.env.night < 0.5, icon: 'disc', blurb: 'One hole of disc golf, from the lake to the golf shop, straight across. Dev takes the bike and the long way', at: () => LONG.tee, stages: [stage('The long hole', run)] };
}

/** Sitting still by the lake while it gets light. Fen asks for one bird after the other: always one that is there. */
function firstLight(kit: Kit): ScriptDef {
  const { g } = kit, run = async (m: Mission) => {
    const W = g.wildlife; if (!W) m.fail('The birds have the day off'); const { hide } = DAWN, fen = m.person('fen', { name: 'Fen', tags: ['worker', 'staff', 'old'], seed: 'fen' }, { x: hide.x + 1.5, z: hide.z + 0.8 }); if (m.ride) await m.leave('Leave that here. Walk');
    await m.meet(fen, [['Fen', 'You came. Nobody comes. They all say "wake me", and then they are rude about it.'], ['Fen', 'I say a bird, you find it. Look at it properly, and let it be.'], ['Fen', 'No running. The whole lake can hear your shoes.']]); m.stayNear(hide, 170, 'You left the lake. It is getting light without you', 15);
    const c = W.census({ birds: true, r: 90 }), all = W.kinds().filter(k => k.bird), known = new Map(all.map(k => [k.id, k])), done: string[] = [], time = m.meter('time', 'Sunrise in'), n = m.meter('birds', 'Birds'); m.own(() => void c.stop()); let left = DAWN.seconds, ask: string | null = null, had = 0, rest = 0, shy = 0; m.hint = { kind: 'census' };
    const next = () => { const near = W.near(hide, 160).filter(s => known.has(s.kind) && !done.includes(s.kind)), k = near.sort((a, b) => (known.get(b.kind)?.rare ?? 0) - (known.get(a.kind)?.rare ?? 0))[0]?.kind ?? null; if (k === ask) return; ask = k; had = k ? (c.counts[k] ?? 0) : 0; if (k) { const q = known.get(k)!; m.objective(`Find: ${q.name.toLowerCase()}`); void g.ui.subtitle('Fen', `(whispering) ${q.name}. ${q.hint}.`, 4200); } else m.objective('Wait. Somebody will come'); };
    await m.until(dt => {
      left -= dt; rest -= dt; time.set(clockText(left), left / DAWN.seconds, left < 20); n.set(`${done.length} of ${DAWN.birds}`, done.length / DAWN.birds); const v = g.player.char.vel; if (!m.ride && Math.hypot(v.x, v.z) > 4.6 && (shy -= dt) < 0) { shy = 12; W.startle(m.me.x, m.me.z, 45); kit.voice.tell('Fen', ['Shoes.', 'Slower.', 'They all heard that.', 'Walk. Please.'], 1500); }
      if (ask && (c.counts[ask] ?? 0) > had) { done.push(ask); g.audio.play('collect', { volume: 0.5 }); g.ui.notify(`${known.get(ask)!.name}, seen properly`, { icon: 'camera', title: `${done.length} of ${DAWN.birds}` }); ask = null; rest = 2; } if (rest <= 0 && (!ask || !W.near(hide, 200).some(s => s.kind === ask))) { rest = 3; next(); } return left <= 0 || done.length >= DAWN.birds;
    });
    time.done(); n.done(); m.objective('Go back to Fen and sit down'); await m.goTo(fen, 'Go back to Fen and sit down', { r: 3.5, by: 'foot' }); g.economy.stat('dawns', 1); g.economy.stat('birds', done.length);
    await m.cutscene(async () => { const e = { x: hide.x - 5, z: hide.z + 1.5 }; g.player.char.teleport(m.v3(hide), 0); m.seated(g.player.char, 'sit', hide, 0); const by = { x: hide.x, z: hide.z + 1.5 }; fen.teleport(m.v3(by), 0); m.seated(fen, 'sit', by, 0); m.shot(e, { x: hide.x + 40, z: hide.z }, { up: 1.5, lookUp: 3.2, fov: 50 }); await m.wait(1.5); await m.talk([['Fen', 'There. That is the whole show.'], ['you', 'Does it do this every day?'], ['Fen', 'Every day. And they built the seats facing the other way.']]); }); g.player.char.stopAction(); fen.stopAction();
    const medal = done.length >= DAWN.birds ? 3 : done.length >= 3 ? 2 : done.length >= 1 ? 1 : 0; m.data.result = { title: medal === 3 ? 'Everybody was there' : medal ? 'First light' : 'They slept in', sub: done.length ? `Seen: ${done.map(k => known.get(k)!.name.toLowerCase()).join(', ')}` : 'It was a good sunrise anyway', reward: DAWN.reward[medal], medal, best: done.length, better: 'high' };
  };
  return { id: 'dawn', name: 'First light', giver: 'Fen', kind: 'activity', needs: ['s02'], when: () => !!g.wildlife && within(g.env.tod, ...DAWN.hours), icon: 'search', blurb: 'Birds by the lake, before the sun is over the hills. Only from five to eight in the morning', at: () => DAWN.hide, stages: [stage('First light', run)] };
}

const HEARD: Line[][] = [
  [['Ines', 'That is a pizza place in Fremont. They want to know if you are still there.'], ['you', 'Am I?'], ['Ines', 'Turn on. We are looking for something older.']],
  [['Ines', 'Slow, and very regular. That is the lighthouse in the Crab. A star that spins thirty times a second.'], ['you', 'It sounds like a printer.'], ['Ines', 'Everything out there sounds like a printer. That is how you know it is real.']],
  [['Ines', 'Do not breathe. That is hydrogen. All of it. The whole arm of the galaxy, saying one word.'], ['you', 'What is the word?'], ['Ines', 'We think it is "still".']],
];
/** Three voices in the sky. The view is the aerial: turn, and listen for the clicks to come closer together. */
function listening(kit: Kit, regulars: Regulars): ScriptDef {
  const { g } = kit, run = async (m: Mission) => {
    const at = NIGHT.at, ines = borrow(m, regulars, 'ines', { x: at.x + 1.6, z: at.z + 1 }); if (m.ride) await m.leave('Turn the lights off and come over');
    await m.meet(ines, [['Ines', 'You came all the way up. In the dark. Without being asked twice.'], ['Ines', 'The big one is asleep tonight. We use this. It is an umbrella with foil in it. It works, which embarrasses everybody.'], ['Ines', 'Three voices are up there. Turn slowly. When the clicks run together, hold still.']]); m.prop('rug', { x: at.x - 1.5, z: at.z + 1.7 });
    // the aerial stands beside the player and turns with the view
    const dish = m.prop('umbrella', m.me), up = new THREE.Vector3(0, 1, 0), to = new THREE.Vector3(), aim = m.every(() => { const y = g.player.camera.yaw, p = g.player.pos; dish.object.position.set(p.x + Math.cos(y) * 0.5 + Math.sin(y) * 1.5, p.y + 0.55, p.z + Math.sin(y) * 0.5 - Math.cos(y) * 1.5); dish.object.quaternion.setFromUnitVectors(up, to.set(Math.cos(y) * 0.72, 0.69, Math.sin(y) * 0.72).normalize()); dish.object.scale.setScalar(0.62); }); const r = rng(`night:${g.economy.stats.day ?? 0}`), bar = m.meter('signal', 'Signal'), first = g.player.camera.yaw; m.own(m.stayNear(at, 30, 'You walked off with the aerial', 12)); let yaw = first;
    for (const [i, lines] of HEARD.entries()) {
      yaw += (1.1 + r() * 1.6) * (r() < 0.5 ? -1 : 1); const target = yaw; let hold = 0, click = 0; m.objective(`Turn and listen. Voice ${i + 1} of ${HEARD.length}`); m.hint = { kind: 'listen', yaw: target };
      await m.until(dt => { const d = Math.abs(angDiff(g.player.camera.yaw, target)), k = Math.max(0, 1 - d / NIGHT.wide); bar.set(d < NIGHT.hit ? 'hold still' : k > 0.75 ? 'close' : k > 0.35 ? 'something' : 'noise', d < NIGHT.hit ? 1 : k * 0.9); if ((click -= dt) <= 0) { click = 0.07 + (1 - k) * (1 - k) * 1.1; g.audio.play('ui.tick', { volume: 0.15 + k * 0.35, rate: 0.8 + k * 0.7 }); } hold = d < NIGHT.hit ? hold + dt : 0; return hold > NIGHT.lock; });
      m.sound('checkpoint'); await m.talk(lines);
    }
    bar.done(); aim(); dish.remove(); g.economy.stat('nights', 1); m.objective(null);
    await m.cutscene(async () => { const me = g.player.char, a = { x: at.x - 1.5, z: at.z + 1.2 }, b = { x: at.x - 1.5, z: at.z + 2.2 }; me.teleport(m.v3(a), Math.PI); m.seated(me, 'sit', a, Math.PI); ines.teleport(m.v3(b), Math.PI); m.seated(ines, 'sit', b, Math.PI); m.shot({ x: at.x + 4.4, z: at.z + 3.1 }, { x: at.x - 22, z: at.z - 6 }, { up: 1.25, lookUp: 9.5, fov: 66 }); await m.wait(1.5); await m.talk([['Ines', 'Now nothing. That is the best part. Nobody ever stays for the nothing.'], ['you', '...'], ['Ines', 'Good. Very good. You are a natural.']]); }); g.player.char.stopAction(); ines.stopAction();
    const home = await m.choose('Ines is driving back down. Come along?', ['Ride back to campus', 'Stay up here']); if (home === 0) { m.own(() => void g.ui.fade(0, 200)); await m.ext(g.ui.fade(1, 500)); const q = kit.places.foot('lagunita'); await m.ext(g.player.teleport(q.x, q.z, q.heading)); await m.ext(g.ui.fade(0, 600)); }
    m.data.result = { title: 'Three voices', sub: 'And one long silence, which was free', reward: NIGHT.reward, medal: 3 };
  };
  return { id: 'dishnight', name: 'A night at the Dish', giver: 'Ines', kind: 'activity', needs: ['s04'], when: () => within(g.env.tod, ...NIGHT.hours), icon: 'search', blurb: 'Up in the hills, under the big dish, after dark. Bring nothing. Turn off your lights', at: () => NIGHT.at, stages: [stage('Listening', run)] };
}
export const west = (kit: Kit, regulars: Regulars): ScriptDef[] => [longHole(kit, regulars), firstLight(kit), listening(kit, regulars)];
