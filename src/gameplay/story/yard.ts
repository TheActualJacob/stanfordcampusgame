/**
 * The impound yard of mission 3: a fenced corner behind the workshops, with a gate, a desk, a lot of confiscated scooters and two officers. There are three
 * ways to the cart: ask nicely (the right answers came over the radio on the way), go in under Fen's leaves, or be quiet while the officers look elsewhere.
 */
import type { Mission } from '../engine/pursuit';
import { Watch, type GuardDef } from '../engine/stealth';
import { dist, type XZ } from '../places';
import { CAST } from './cast';

/** Open ground west of the storage shed, east of the service road. */
export const YARD = { x0: 1039, z0: -62, x1: 1066, z1: -34, /** middle of the gate, in the west side */ gate: { x: 1039, z: -47 }, /** a gap between two panels at the back */ gap: { x: 1066, z: -58.5 }, cart: { x: 1060.5, z: -40.5, heading: Math.PI }, inside: { x: 1055, z: -44 }, /** out of sight, on the road to the co-op */ away: 48, road: { x: 1076, z: 13 } };
const Q: { ask: string; say: string[]; right: number }[] = [
  { ask: 'Can I help you?', say: ['I am here for the golf cart', 'I am from facilities', 'Is this the queue?'], right: 1 }, { ask: 'Facilities. With what form?', say: ['An Abandoned Conveyance Release', 'The yellow one', 'A verbal one'], right: 0 }, { ask: 'And the mood of the vehicle?', say: ['Electric', 'Angry, but at itself', 'Wistful'], right: 2 },
];
const GOAL = 'Get the cart out. Ask at the gate, hide in the leaves, or be quiet';
export type Way = 'polite' | 'leaves' | 'quiet' | 'loud';
/** Fence, gate, desk, and everything that was ever parked in the wrong place. */
function dress(m: Mission) {
  const place = (kind: string, x: number, z: number, h = 0) => m.place(kind, { x, z }, h), { x0, z0, x1, z1, gate, gap } = YARD, W = 3, clear = (x: number, z: number) => Math.hypot(x - gate.x, z - gate.z) > 3.4 && Math.hypot(x - gap.x, z - gap.z) > 1.7;
  for (let x = x0 + W / 2; x < x1; x += W) for (const z of [z0, z1]) if (clear(x, z)) place('fence', x, z, 0); for (let z = z0 + W / 2; z < z1; z += W) for (const x of [x0, x1]) if (clear(x, z)) place('fence', x, z, Math.PI / 2);
  place('tent', gate.x + 4.2, gate.z - 5.2, Math.PI); place('chair', gate.x + 3.4, gate.z - 3.6, 0.4); place('sandwich_board', gate.x - 1.4, gate.z - 3.6, Math.PI); place('cone', gate.x, gate.z + 3.2); place('cone', gate.x, gate.z - 3.1); place('dumpster', 1051, -53, 0.2); place('crate', 1050.6, -39.6); place('crate', 1051.6, -39.3, 0.5); place('crate', 1051, -39.5 - 1); place('pallet', 1057.5, -54.4, 0.3); place('portable_toilet', 1063.6, -53.2, Math.PI); place('bin_cart', 1062.4, -58.6); place('bin_cart', 1061.6, -59.1);
  for (let i = 0; i < 8; i++) place('scooter', 1045 + i * 0.75, -60.4, 1.4 + (i % 3) * 0.12); for (let i = 0; i < 6; i++) place(['bike_city', 'bike_mtb', 'bike_road'][i % 3], 1042.6, -41.2 + i * 0.8, 0.1); place('vending_machine', 1035.6, -37.2, 0);
}
const DUNN: GuardDef = { key: 'dunn', who: CAST.dunn, rounds: [[{ x: 1046, z: -50 }, { x: 1046, z: -37 }, { x: 1057, z: -37 }, { x: 1057, z: -49 }], [{ x: 1054, z: -47 }, { x: 1062.5, z: -47 }, { x: 1062.5, z: -37 }, { x: 1048, z: -44 }], [{ x: 1044, z: -56 }, { x: 1055, z: -57.5 }, { x: 1057, z: -47 }]] };
const PELL: GuardDef = { key: 'pell', who: CAST.pell, rounds: [[{ x: 1041.6, z: -45 }, { x: 1041.6, z: -49.6 }], [{ x: 1041.6, z: -47 }, { x: 1047, z: -46 }], [{ x: 1036.4, z: -47 }, { x: 1036.4, z: -40 }, { x: 1036.4, z: -52 }]] };
const TALK: Parameters<typeof talk>[0] = [
  [['Officer Dunn', 'Do you ever think about where they all go?'], ['Officer Pell', 'The scooters? They do not go anywhere. That is the problem with them.']],
  [['Officer Pell', 'My sister asked what I do. I said I guard forty scooters.'], ['Officer Dunn', 'It is thirty-nine.'], ['Officer Pell', 'It was forty.']],
  [['Officer Dunn', 'The cart smells of soup.'], ['Officer Pell', 'Everything smells of soup this year.']],
  [['Officer Pell', 'You walk the other way round today.'], ['Officer Dunn', 'I wanted to see something new.'], ['Officer Pell', 'And?'], ['Officer Dunn', 'It is the same fence.']],
];
const talk = (l: [string, string][][]) => l;

/** Get to the cart and away with it. Sets `m.data.way`. */
export async function yard(m: Mission): Promise<void> {
  const { g } = m; dress(m); m.fetched('ride'); /* Juno takes her car home, it would stand in the way out */ const cart = m.car('cart', 'golfcart', YARD.cart); let way = 'quiet' as Way, seen = false, polite = false; m.vital(cart, 'The evidence broke down');
  const loud = () => { if (seen) return; seen = true; m.banter([['Officer Pell', 'Hey. Hey! That cart is evidence!']]); m.sound('whistle'); };
  const watch = new Watch(m, { guards: [PELL, DUNN], talk: { at: { x: 1044.5, z: -46.5 }, lines: TALK, every: 24 }, onFull: loud }), [pell] = watch.guards, offs: (() => void)[] = []; m.own(() => watch.stop());
  m.help('Crouching makes you harder to see. Officers who talk look at each other', 7000); const aim = (text: string) => { m.objective(text); m.hint = { kind: 'enter', vehicle: cart }; }; aim(GOAL);
  // politely
  let asked = false; offs.push(m.prompt(pell.c.pos, 2.8, () => (asked || seen || m.ride ? null : 'Ask Officer Pell'), () => { asked = true; void ask(); })); offs.push(m.blip(pell.c, { icon: 'person', label: 'Ask at the gate', scale: 0.8, edge: false }));
  const ask = async () => { const was = watch.scale; watch.scale = 0; let ok = 0; try { for (const q of Q) { void g.ui.subtitle('Officer Pell', q.ask, 2600); pell.glance(m.me); if ((await m.choose(`Officer Pell: "${q.ask}"`, q.say)) === q.right) ok++; } } finally { watch.scale = was; } if (ok === Q.length) { polite = true; way = 'polite'; watch.stop(); m.banter([['Officer Pell', 'Wistful. Finally. Somebody who fills in the mood.'], ['Officer Pell', 'It is the white one at the back. Dunn! Let them through!'], ['Officer Dunn', 'She was no trouble. Tell her that.']]); aim('Take the cart. They are waving'); for (const w of watch.guards) w.c.play('wave'); } else { watch.jolt(0.25 * (Q.length - ok)); m.banter([['Officer Pell', ok ? 'That is nearly right. I will have to look that up. It takes four to six weeks.' : 'No. No to all of that.']]); aim(GOAL); } };
  // under the leaves
  const fenAt: XZ = { x: 1034.2, z: -30 }, leafy = m.car('leaves', 'utility', { ...fenAt, heading: -Math.PI / 2 }, { locked: true }), fen = m.person('fen', CAST.fen, { x: fenAt.x - 1.9, z: fenAt.z, heading: 0 }), bags = [0, 1, 2, 3, 4].map(() => m.prop('leaves', fenAt)); fen.play('idleLook', { hold: true });
  /** The leaves lie on the bed, wherever the cart is. */
  const pile = (p: XZ, h: number) => { for (const [i, [x, y, z]] of ([[-0.62, 0.74, 0.28], [-0.7, 0.74, -0.26], [-1.12, 0.74, 0.3], [-1.2, 0.74, -0.22], [-0.9, 1.08, 0.02]] as const).entries()) { const o = bags[i].object; o.position.set(p.x + x * Math.cos(h) - z * Math.sin(h), m.ground(p.x, p.z) + y, p.z + x * Math.sin(h) + z * Math.cos(h)); o.rotation.y = -h + x * 3; } }, park = (p: XZ, h: number) => { leafy.teleport(m.v3(p, 0.2), h); leafy.vel.set(0, 0, 0); pile(p, h); }; pile(fenAt, leafy.heading);
  let hid = false; offs.push(m.blip(fenAt, { icon: 'objective', label: "Fen's leaves", scale: 0.8, edge: false }), m.prompt(m.v3(fenAt, 0.4), 3, () => (hid || seen || polite || m.ride ? null : 'Get under the leaves'), () => { hid = true; void hide(); }));
  const hide = async () => {
    const [p, d] = watch.guards, was = watch.scale, gate = { x: YARD.gate.x - 2.6, z: YARD.gate.z }, aside = { x: YARD.gate.x - 4.6, z: YARD.gate.z - 9.5 }, stand = (q: XZ, h: number, s: number) => { fen.teleport(m.v3({ x: q.x + Math.cos(h) * 1.7 - Math.sin(h) * 1.1, z: q.z + Math.sin(h) * 1.7 + Math.cos(h) * 1.1 }), h - Math.PI / 2); p.stay({ x: q.x + Math.cos(h) * 0.4 + Math.sin(h) * 1.7, z: q.z + Math.sin(h) * 0.4 - Math.cos(h) * 1.7 }, h + Math.PI / 2, s); d.stay({ x: q.x - Math.cos(h) * 0.8 + Math.sin(h) * 1.6, z: q.z - Math.sin(h) * 0.8 - Math.cos(h) * 1.6 }, h + Math.PI / 2, s); };
    watch.scale = 0; m.own(() => void g.ui.fade(0, 200)); await m.ext(g.ui.fade(1, 350)); way = 'leaves'; g.player.char.teleport(m.v3(YARD.inside), Math.PI); park(gate, 0); stand(gate, 0, 60);
    // nothing is said while the screen is black: text lies under the black
    await m.cutscene(async () => { m.shot({ x: gate.x + 5.4, z: gate.z - 4.4 }, { x: gate.x - 0.4, z: gate.z - 0.2 }, { up: 1.75, lookUp: 1.15, fov: 40 }); await m.ext(g.ui.fade(0, 350)); await m.talk([['Officer Dunn', 'What is in the back?'], ['Fen', 'Leaves.'], ['Officer Dunn', 'Just leaves?'], ['Fen', 'They fall. I pick them up. That is the whole job.'], ['Officer Dunn', 'The leaves have a shoe.'], ['Fen', 'It is autumn.']]); });
    park(aside, Math.PI / 2); stand(aside, Math.PI / 2, 45); watch.scale = was; watch.value = 0; aim('They are outside with Fen. Take the cart'); m.banter([['Fen', 'Now, leaves. Leaves are interesting. Do you have a minute?'], ['Officer Pell', 'We have nothing but minutes.']]);
  };
  // noises
  const car = m.car('alarm', 'sedan', { x: 1046.5, z: -56.8, heading: 0.05 }, { color: 0x5b4632, locked: true }), noisy = (at: XZ, r: number, label: string, act: () => void) => { let rest = 0; offs.push(m.every(dt => { rest -= dt; }), m.prompt(m.v3(at, 0.5), 2.6, () => (rest > 0 || polite || seen || m.ride ? null : label), () => { rest = 25; act(); watch.noise(at, r); })); };
  noisy({ x: 1046.5, z: -55.2 }, 60, 'Set off its alarm', () => { let t = 9, on = false; m.sound('alarm.car', car.pos); const off = m.every(dt => { t -= dt; on = Math.floor(t * 2.5) % 2 === 0; car.controls.horn = on && t > 0; if (t <= 0) off(); }); }); noisy({ x: 1034.4, z: -37.2 }, 34, 'Press every button', () => { m.sound('click'); m.sound('cargo.fall', m.v3({ x: 1035, z: -37.2 })); });
  await m.until(() => m.ride === cart); for (const f of offs) f(); if (seen) way = 'loud'; m.objective(polite ? 'Drive out. Wave back' : 'Drive out, before anybody counts'); const exit = m.places.nearRoad(YARD.road.x, YARD.road.z), off = m.blip(exit, { route: true }); m.hint = { kind: 'goto', target: exit, r: 8, by: cart };
  await m.until(() => dist(m.me, YARD.gate) > YARD.away || seen || (polite && dist(m.me, YARD.gate) > 25)); off(); watch.stop(); if (seen) way = 'loud'; m.data.way = way; m.data.loud = seen; for (const w of ['pell', 'dunn', 'fen']) m.dismiss(w);
  if (seen) { m.banter([['Officer Pell', 'Fine. Take it. But the form has to be stamped today, and the stamp is not here.'], ['Dot', 'I can hear whistles. Are those your whistles?']]); await m.rush({ text: 'Get the form stamped at PLACE before the desk closes', reason: 'The desk closed. It opens again in four to six weeks' }); } else m.banter(way === 'polite' ? [['Officer Pell', 'Drive safely! It is wistful!']] : [['Officer Dunn', 'Did we have a cart?'], ['Officer Pell', 'We have never had a cart.']]);
}
/** What Dot says about it afterwards. */
export const HOME: Record<Way, string> = { polite: 'You filled in the form? There IS a form?', leaves: 'There is a leaf in your ear. I am not going to ask.', quiet: 'Nobody saw you? I am proud, and slightly worried.', loud: 'I heard you from here. With the window shut.' };
