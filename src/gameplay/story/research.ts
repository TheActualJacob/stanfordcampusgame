/**
 * Mission 5: following a man who believes that everybody follows him. Something happens every half minute: he stops, he turns round and comes straight back,
 * a guided tour crosses the road, he gets out and walks, and he looks over his shoulder. The three disguises are three different games. The long road
 * to the depot is not played: he says the address out loud, and Juno knows a shorter way.
 */
import { MASK } from '../../core/mapdata';
import type { Character, Vehicle } from '../../core/types';
import type { Mission } from '../engine/pursuit';
import type { Line } from '../engine/scene';
import { Watch } from '../engine/stealth';
import { dist, headingTo, type XZ } from '../places';
import { Polyline } from '../routes';
import { CAST } from './cast';

const WAVED = 'Tripp noticed you. He waved', LOST = 'You lost him', VAN = { color: 0x111111 }, STOPS = { back: 38, far: 110, rest: 3 };
export const RESEARCH = { /** m/s */ van: 13.5, /** seconds between "he is turning round" and the van coming back */ warn: 7, /** metres at which he sees a car on the road, and one that stands beside it */ road: 30, side: 7, /** he walks, you follow */ sight: 26, lose: 55, /** he looks back for this long */ look: 2.8, blend: 2.6 };
const road = (m: Mission, p: XZ, extra = 1.2) => !!m.places.map.onEdge(p.x, p.z, MASK.drive, extra);
/** Juno's car, the van and the man in it, where the player happens to be. */
async function cars(m: Mission, van: () => { x: number; z: number; heading: number }): Promise<{ ride: Vehicle; van: Vehicle; tripp: Character; /** from here on the van may go its own way */ free: () => void }> {
  const at = van(), k = m.kerb, back = (d: number) => m.places.nearRoad(at.x - Math.cos(at.heading) * d, at.z - Math.sin(at.heading) * d) /* after a retry both may belong in the same place */, ride = m.car('ride', 'compact', dist(k, at) > 12 ? k : dist(back(16), at) > 10 ? back(16) : back(30)), v = m.car('van', 'van', at, VAN), tripp = m.person('tripp', CAST.tripp, m.places.foot('gsb')); m.vital(ride, "Juno's car broke down, again"); const free = m.vital(v, 'He is not going anywhere in that. Neither is the plan'); if (tripp.vehicle !== v) await m.seat(tripp, v, 0); return { ride, van: v, tripp, free };
}
/** A place beside the road where a car can stand and not be looked at. */
function lay(m: Mission, near: XZ): XZ { for (let r = 14; r < 90; r += 5) for (let i = 0; i < 14; i++) { const a = i * 0.449 + r, q = { x: near.x + Math.cos(a) * r, z: near.z + Math.sin(a) * r }; if (!road(m, q, 9) && road(m, q, 24) && m.places.open(q.x, q.z, 3.5) && !m.places.map.areasAt(q.x, q.z).some(k => /water|pool|fountain|wood/.test(k.kind))) return q; } return m.places.nearFoot(near.x, near.z); }

/** He stops for no reason, and comes back for his sunglasses. */
export async function behind(m: Mission): Promise<void> {
  /* a road with traffic both ways, a little past the junction: the way back leads past the player and straight on to the next place */ const P = m.places, on = P.map.findPath(P.road('gsb'), P.road('oaks'), MASK.drive), q = on && on.len > 700 ? new Polyline(on.pts).at(665) : P.road('visitor'), stop = { x: q.x, z: q.z }, { van } = await cars(m, () => m.ahead(stop, 55)), text = 'Follow the van. Not too close';
  await m.tail(van, { route: [stop], speed: RESEARCH.van, near: 15, far: 150, text, spotted: WAVED, lost: 'You lost the van', lines: [['Tripp', '(on speaker) No, the couriers are not employees. They are a feeling we have about the pavement.'], ['Juno', 'He has the windows down. He wants to be overheard. That is free research.']] });
  // he stops
  const w = new Watch(m, { label: 'Suspicion', onFull() {}, reason: WAVED, ref: van }), at = () => ({ x: van.pos.x - Math.cos(van.heading) * 45, z: van.pos.z - Math.sin(van.heading) * 45 }); let still = 0; m.banter([['Tripp', '(on speaker) I have arrived. No, not at the place. At a place. I needed to have arrived.'], ['Juno', 'Stop. Not next to him. Look like somebody who cannot find a parking space.']]);
  m.objective('He has stopped. Stop behind him, with some air between you'); m.hint = { kind: 'goto', target: P.nearRoad(at().x, at().z), r: 10, by: 'any' }; const off = m.blip(van, { icon: 'target', color: '#b83a4b' }); let gone = 0; const lost = m.guard('lost', 'You lost the van', dt => { gone = dist(m.me, van.pos) > 260 ? gone + dt : 0; return gone > 12; }, van);
  await m.until(dt => { const d = dist(m.me, van.pos); if (d < 13) w.add(0.4); still = m.pace < 1.5 && d > 16 && d < STOPS.far ? still + dt : 0; return still > STOPS.rest; });
  // and turns round
  const hide = lay(m, m.me), mark = m.blip(hide, { icon: 'objective', label: 'Out of sight' }); m.banter([['Tripp', '(on speaker) My sunglasses. I left my sunglasses. I cannot do this without my sunglasses.'], ['Juno', 'He is coming back. Towards you. Get off the road. OFF the road.']]); m.objective('He is turning round. Get off this road and stand still'); m.sound('alert'); m.hint = { kind: 'goto', target: hide, r: 5, by: 'any' }; await m.wait(RESEARCH.warn);
  const from = { x: van.pos.x, z: van.pos.z }, /* on the lane beside the one he came on */ home = P.map.findPath(stop, P.road('memhall'), MASK.drive), whole = home && new Polyline(home.pts), n = whole ? Math.min(270, whole.len) : 0, line = whole ? new Polyline(Array.from({ length: Math.ceil(n / 5) + 1 }, (_, i) => whole.at(Math.min(n, i * 5))).flatMap(k => [k.x, k.z])) : undefined, turn = line ? line.at(line.len) : P.road('memhall'); let near = 1e9, past = 0; const d = m.drive(van, { x: turn.x, z: turn.z }, { speed: RESEARCH.van, r: 16, roll: true, line });
  await m.until(dt => { const q = dist(m.me, van.pos), out = m.pace < 3 && !road(m, m.me); near = Math.min(near, q); if (q < (out ? RESEARCH.side : RESEARCH.road)) w.add(0.5); if (dist(van.pos, from) > 60 && (q > near + 45 || q > 170)) past += dt; return past > 0.6 || d.arrived; });
  mark(); m.banter([['Tripp', '(on speaker) They were on my head.'], ['Juno', 'And now he does not want to turn round again, because people might see. After him.']]); m.objective(text); m.hint = { kind: 'tail', target: van, near: 15, far: 150 }; await m.until(() => { if (dist(m.me, van.pos) < 15) w.add(0.3); return d.arrived; }); lost(); off(); w.stop(); d.stop(false);
}
/** On to the auditorium, with a guided tour in the way. */
export async function tour(m: Mission): Promise<void> {
  const P = m.places, end = P.road('memhall'), { van } = await cars(m, () => m.ahead(end, 45)), way = P.map.findPath(van.pos, end, MASK.drive), l = way && new Polyline(way.pts), c = l?.at(Math.min(320, l.len * 0.5)) ?? end, cross = { x: c.x, z: c.z }; m.dismissAll('walker');
  await m.tail(van, { route: [cross], speed: RESEARCH.van + 1, near: 15, far: 150, text: 'Follow the van. Not too close', spotted: WAVED, lost: 'You lost the van', lines: [['Tripp', '(on speaker) Once the curb contract is signed, every path on campus is a Hastily path. Bikes, carts, feet. Especially feet.'], ['Juno', 'Write that down. Actually, do not. Drive.']] });
  // a guided tour, all of it, one after the other
  const w = new Watch(m, { label: 'Suspicion', onFull() {}, reason: WAVED, ref: van }), h = van.heading, n = { x: -Math.sin(h), z: Math.cos(h) }, line = (i: number, s: number) => ({ x: van.pos.x + Math.cos(h) * (8 + (i % 2) * 1.3) + n.x * s, z: van.pos.z + Math.sin(h) * (8 + (i % 2) * 1.3) + n.z * s }), all = Array.from({ length: 9 }, (_, i) => m.person('walker' + i, i ? { name: 'Visitor', seed: 'tour' + i, tags: ['tourist'] } : { name: 'Guide', look: 'cardinal-tee', seed: 'tour-guide' }, { ...line(i, -8 - i * 1.5), heading: Math.atan2(n.z, n.x) })), off = m.blip(van, { icon: 'target', color: '#b83a4b' });
  for (const [i, c] of all.entries()) m.walk(c, line(i, 11 + i * 0.8), { straight: true }); m.banter([['Tripp', '(on speaker) I am stuck behind people. They have legs. There is no end to them.'], ['Guide', 'And this is a road! It was built for cars.'], ['Juno', 'Do not roll up behind him now. He is bored, and bored men look in mirrors.']]);
  m.objective('A tour is crossing. Keep your distance'); m.hint = { kind: 'goto', target: P.nearRoad(van.pos.x - Math.cos(h) * STOPS.back, van.pos.z - Math.sin(h) * STOPS.back), r: 9, by: 'any' }; let t = 0; await m.until(dt => { t += dt; if (dist(m.me, van.pos) < 14) w.add(0.45); return t > 13 || (t > 6 && all.every(c => (c.pos.x - van.pos.x) * n.x + (c.pos.z - van.pos.z) * n.z > 4)); }); off(); w.stop();
  await m.tail(van, { route: [end], speed: RESEARCH.van + 1, near: 15, far: 150, text: 'Follow the van. Not too close', spotted: WAVED, lost: 'You lost the van', lines: [['Tripp', '(on speaker) I had a dream in which nobody was walking. It was so quiet. Everybody was at home, waiting for me.'], ['Juno', 'I have written that down word for word. For the trial.'], ['Juno', 'He is stopping at the auditorium. He has never seen a play. He has been in several.']] }); m.dismissAll('walker');
}

const WEAR = ['A flag on a stick. You are a tour guide', "Fen's spare overalls. You are the grounds crew", 'A Hastily jacket. You are one of his'], ASK: { ask: string; say: string[]; right: number }[] = [
  { ask: 'You! What do we say to customers?', say: ['Your food is a journey', 'Sorry', 'Here is your food'], right: 0 }, { ask: 'Good. And if the food is cold?', say: ['We warm it up', 'It is resting', 'Sorry'], right: 1 } ];
/** Where he walks: up between the buildings, and back to his van. */
export const FORECOURT: readonly XZ[] = [{ x: 249, z: -138 }, { x: 239, z: -167 }, { x: 243.5, z: -146 }, { x: 257, z: -124 }];
const CALL: Line[][] = [
  [['Tripp', '(on the phone) No, I am walking. I am being seen walking. It is for the shareholders.']],
  [['Tripp', '(on the phone) Gates, yes. On the footpaths. Small ones. Tasteful.'], ['Juno', 'Did he say gates?']],
  [['Tripp', '(on the phone) Stock Farm. The long building behind the garage. The code is my birthday. Everybody knows my birthday.'], ['Juno', 'I know his birthday. I hate that I know it.']],
];
/** Up the forecourt of the auditorium and back, twenty steps behind him. */
export async function onFoot(m: Mission): Promise<void> {
  const { g } = m, P = m.places, end = P.road('memhall'), me = g.player.char, { ride, van, tripp, free } = await cars(m, () => end); if (m.ride) await m.leave('He is parking. Get out, quietly'); await m.unseat(tripp); const way = FORECOURT; tripp.play('phone', { hold: true });
  for (const [i, p] of way.flatMap((q, k) => m.around(q, 3, 1.5, 6, 'by' + k)).entries()) { const b = m.person('by' + i, { name: 'Passer-by', seed: 'plaza' + i }, { ...p, heading: i * 2.1 }); b.play((['phone', 'talk', 'idleLook', 'study'] as const)[i % 4], { hold: true }); }
  const pick = await m.choose('Juno: "He has had that hoodie in his mirror for ten minutes. There is a box of lost property on the back seat."', WEAR), was = me.look, visitors: Character[] = []; m.data.wear = pick;
  const flag = pick === 0 ? m.prop('flag', m.me) : null; flag?.hold(me);
  if (pick === 0) { for (let i = 0; i < 5; i++) visitors.push(m.person('guest' + i, { name: 'Visitor', seed: 'guest' + i, tags: ['tourist'] }, { x: m.me.x - 1.5 - i * 0.7, z: m.me.z + (i % 2 ? 1.2 : -1.2) })); } else { me.setLook(pick === 1 ? 'gardener-green' : 'teal-windbreaker'); m.own(() => { if (me.look === 'gardener-green' || me.look === 'teal-windbreaker') me.setLook(was); }); }
  m.help(['Walk, and your visitors hide you. Run, and they fall behind', 'Whoever stands still in overalls is furniture. Do not move while he looks', 'He takes you for one of his. He will want to talk'][pick], 8000);
  if (pick === 0) m.chatter([[['Visitor', 'Is this the real fountain?'], ['you', 'It is the most real one we have.']], [['Visitor', 'Who is that man on the phone?'], ['you', 'Part of the tour. Do not feed him.']]], 14);
  // walking, and being looked at
  const w = new Watch(m, { label: 'Suspicion', onFull() {}, reason: WAVED, ref: tripp }), off = m.blip(tripp, { icon: 'target', color: '#b83a4b' }), others = () => [...m.cast('by'), ...visitors]; let looking = false, spot: Character | null = null, /** where to stand still */ halt: XZ | null = null, /** he has turned and walks towards the player */ coming = false, talking = false, gone = 0, near = false, late = 0; const lost = m.guard('lost', LOST, dt => { const d = dist(m.me, tripp.pos); late += dt; near ||= d < 30 || late > 30; /* the car may stand a long way off */ gone = near && d > RESEARCH.lose ? gone + dt : 0; m.nudge(gone > 1 ? 'You are losing him' : null); return gone > 9; }, tripp);
  m.objective('Follow Tripp on foot. When he looks round, be somebody else'); m.hint = { kind: 'goto', get target() { if (halt && pick === 1) return halt; if ((looking || coming) && spot) return spot; const cost = (c: Character) => Math.abs(dist(c.pos, tripp.pos) - 13) + (Math.cos(headingTo(tripp.pos, c.pos) - tripp.heading) > 0 ? 25 : 0); return (spot = others().reduce((a, b) => (cost(b) < cost(a) ? b : a))); }, r: 2.4, by: 'foot' };
  const FOLLOW = 'Follow Tripp on foot. When he looks round, be somebody else', ahead = () => Math.cos(headingTo(tripp.pos, m.me) - tripp.heading);
  let step = 0; const trail = m.every(dt => {
    if (coming && !looking && (ahead() < -0.2 || dist(m.me, tripp.pos) > 34)) { coming = false; halt = null; m.objective(FOLLOW); }
    if ((step -= dt) < 0) { step = 0.4; for (const [i, v] of visitors.entries()) { const h = me.heading + Math.PI, q = { x: m.me.x + Math.cos(h) * (1.3 + i * 0.55) + Math.sin(h) * (i % 2 ? 0.8 : -0.8), z: m.me.z + Math.sin(h) * (1.3 + i * 0.55) - Math.cos(h) * (i % 2 ? 0.8 : -0.8) }; if (dist(v.pos, q) > 1.1) m.walk(v, q, { straight: true, r: 0.7, run: dist(v.pos, q) > 4 }); } }
    if (talking) return; const d = dist(m.me, tripp.pos), pace = Math.hypot(me.vel.x, me.vel.z); if (pick === 2) return; if (d < 3.2 && pace > 0.6) w.add(0.5); /* standing still while he walks past is not close, it is scenery */ if (!w.sees(tripp.pos, tripp.heading, RESEARCH.sight, looking ? 1.15 : 0.6)) return;
    if (pick === 1) return void (pace > 0.6 && w.add(0.5)); const among = others().filter(o => dist(o.pos, m.me) < RESEARCH.blend).length; if (!among) w.add(0.42);
  });
  for (const [i, q] of way.entries()) {
    const go = m.walk(tripp, q, { straight: true, r: 1.4 }); if (CALL[i]) m.banter(CALL[i]); if (i && dist(m.me, tripp.pos) < 34 && Math.cos(headingTo(tripp.pos, m.me) - headingTo(tripp.pos, q)) > 0.3) { coming = true; halt = { x: m.me.x, z: m.me.z }; m.objective(['He is coming back. Stay with your visitors and let him pass', 'He is coming back. Do not move until he is past you', 'He is coming back. Look like one of his'][pick]); } let t = 0; await m.until(dt => (t += dt) > 40 || go.arrived); go.stop(); if (i === way.length - 1) break;
    // he stops, and then he looks
    tripp.play('idleLook'); m.objective('He is stopping'); halt = { x: m.me.x, z: m.me.z }; await m.wait(1.2); looking = true; const h = tripp.heading + Math.PI; tripp.face(h); m.objective('He is looking round'); let s = 0; await m.until(dt => { s += dt; tripp.face(h + Math.sin(s * 2.1) * 0.7); return s > RESEARCH.look; });
    if (pick === 2 && ASK[i]) { talking = true; const k = ASK[i]; tripp.face(headingTo(tripp.pos, m.me)); void g.ui.subtitle('Tripp', k.ask, 2600); const ok = (await m.choose(`Tripp: "${k.ask}"`, k.say)) === k.right; if (ok) m.banter([['Tripp', i ? 'Resting! I am writing that down. What is your name? No, do not tell me.' : 'A journey. Exactly. You get it.']]); else { w.jolt(0.55); m.banter([['Tripp', 'Hm. You sound like a person.']]); } talking = false; }
    looking = false; halt = null; tripp.face(null); tripp.play('phone', { hold: true }); m.objective(FOLLOW);
  }
  trail(); lost(); off(); w.stop(); free(); m.nudge(null); tripp.stopAction(); tripp.face(null); for (const v of visitors) v.play('wave'); if (visitors.length) m.banter([['Visitor', 'Is that the end of the tour?'], ['you', 'It is wherever you want it to be.'], ['Visitor', 'Five stars.']]);
  void m.seat(tripp, van, 0).then(() => m.drive(van, P.road('memhall'), { speed: 12, roll: true })).catch(() => {});
  // Juno knows a shorter way
  await m.goTo(ride, 'You have heard enough. Get in, Juno is driving', { r: 4 }); m.sound('door'); await m.ext(g.ui.fade(1, 450)); m.own(() => void g.ui.fade(0, 200)); m.dismissAll('by'); m.dismissAll('guest'); flag?.remove(); if (pick) me.setLook(was); m.letGo('van'); m.dismiss('tripp');
  const there = P.road('warehouse'), kerb = P.nearRoad(there.x - Math.cos(there.heading) * 60, there.z - Math.sin(there.heading) * 60); ride.teleport(m.v3(kerb, 0.3), kerb.heading); me.teleport(m.v3({ x: kerb.x - Math.sin(kerb.heading) * 2.2, z: kerb.z + Math.cos(kerb.heading) * 2.2 }, 0.1), kerb.heading); await m.wait(0.6);
}

/** Three photographs, and he is home early. */
export async function depot(m: Mission): Promise<void> {
  const { g } = m, P = m.places, w = P.road('warehouse'), a = (d: number, s: number) => P.nearRoad(w.x + Math.cos(w.heading + s) * d, w.z + Math.sin(w.heading + s) * d), fleet = [a(18, 0.3), a(30, 0.8), a(42, 0)].map((s, i) => m.car('ev' + i, i === 1 ? 'scooter' : 'utility', s, { locked: true, color: 0x111111 })); void g.ui.fade(0, 500);
  m.banter([['Juno', 'Seven minutes. He will take fifteen, he likes the view of himself in the lake.'], ['Juno', 'And that is not a warehouse. That is a fleet. Photograph it.']]); await m.photo(fleet[0], 'Photograph the hidden fleet (3 left)'); await m.photo(fleet[1], 'Photograph the hidden fleet (2 left)');
  // the van is back
  const last = fleet[2], q = last.pos, side = (s: number, d: number) => ({ x: q.x + Math.cos(last.heading + s) * d, z: q.z + Math.sin(last.heading + s) * d }), watch = new Watch(m, { label: 'Suspicion', guards: [{ key: 'tripp', who: CAST.tripp, cop: false, sight: 15, rounds: [[side(1.6, 4), side(0.4, 6), side(-1.5, 4.5)], [side(3, 6), side(1.6, 4)]] }], onFull() {}, reason: WAVED }); m.sound('door'); m.banter([['Juno', 'He is here. How is he here? He never drives fast.'], ['Tripp', 'Hello, fleet. Did you miss me?'], ['Juno', 'He talks to them. Wait until he turns his back. Then take the last one.']]);
  await m.photo(last, 'One left. Not while he is looking', { r: 22 }); watch.stop(); await m.talk([['Juno', 'Toll gates. They are building toll gates for footpaths.'], ['Dot', 'You cannot charge people to walk.'], ['Juno', 'You can if you own the word "walk". They have filed for it.']]);
}
