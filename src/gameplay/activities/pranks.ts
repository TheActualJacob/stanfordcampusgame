/**
 * Harmless pranks. Every one has three parts: set it up, stand back while people enjoy it, and tidy it away again for a bonus. Nobody is the butt of any of them.
 * The checklist is in the phone (`ui.feed('pranks')`), and shows which ones were tidied.
 */
import { GOODWILL } from '../economy/goodwill';
import type { Mission } from '../engine/pursuit';
import type { Kit, Line, Prop } from '../engine/scene';
import type { ThingKind } from '../engine/things';
import { stage, type ScriptDef } from '../engine/types';
import { playful } from '../peace';
import { dist, headingTo, type Places, type XZ } from '../places';
import type { Finds } from './finds';

export const PRANKS = { /** seconds to stand back */ enjoy: 12, /** seconds to tidy up, or this much longer than it took to set up */ tidy: 120, longer: 1.4, /** share of the reward on top for tidying */ bonus: 0.6 };
/** Puts everything out and returns how to clear it away. */
type SetUp = (m: Mission, at: XZ) => Promise<() => Promise<void>>;
interface Prank { id: string; name: string; hint: string; blurb: string; reward: number; needs: string[]; at(P: Places): XZ; run: SetUp; intro: Line[]; reaction: Line[] }

/** Put one of these at each spot, by hand; tidying collects them again. */
const spread = async (m: Mission, spots: XZ[], kind: ThingKind, label: string, text: string, o: { up?: number; gather?: string; tint?: (i: number) => number; sound?: string; text?: (i: number) => string; heading?: (p: XZ) => number } = {}): Promise<() => Promise<void>> => {
  const left = spots.map((p, i) => ({ p, i })), out: { p: XZ; prop: Prop }[] = [];
  while (left.length) { const q = await m.pick(left.map(e => ({ at: e.p, label, item: e })), `${text} (${left.length} left)`, { r: 3 }); left.splice(left.indexOf(q), 1); out.push({ p: q.p, prop: m.prop(kind, q.p, { up: o.up, tint: o.tint?.(q.i), text: o.text?.(q.i), heading: o.heading?.(q.p) ?? q.i * 1.7 }) }); m.sound(o.sound ?? 'pickup'); }
  return async () => { while (out.length) { const q = await m.pick(out.map(e => ({ at: e.p, label: o.gather ?? 'Pick it up', item: e })), `Tidy up (${out.length} left)`, { r: 3 }); out.splice(out.indexOf(q), 1); q.prop.remove(); m.sound('pickup'); } };
};
const ringOf = (c: XZ, n: number, r: number): XZ[] => Array.from({ length: n }, (_, i) => ({ x: c.x + Math.cos((i / n) * Math.PI * 2) * r, z: c.z + Math.sin((i / n) * Math.PI * 2) * r }));

function pranks(kit: Kit, finds: Finds): Prank[] {
  const map = kit.g.map, art = (name: RegExp) => map.pois.find(p => name.test(p.name)), pond = finds.fountains.find(f => dist(f.at, kit.places.raw('claw')) < 40) ?? finds.fountains[0];
  /** Everyday objects near a point, well apart. */
  const things = (kind: RegExp, c: XZ, n: number): XZ[] => { const out: XZ[] = []; for (const p of map.props.filter(q => kind.test(q.kind) && dist(q, c) < 420 && playful(map, q)).sort((a, b) => dist(a, c) - dist(b, c))) if (out.length < n && out.every(q => dist(q, p) > 14)) out.push({ x: p.x, z: p.z }); return out; };
  /** Where such objects stand closest together on campus. */
  const cluster = (kind: RegExp): XZ => { const l = map.props.filter(q => kind.test(q.kind) && Math.abs(q.x) < 900 && Math.abs(q.z) < 800 && playful(map, q, 60)); let best: XZ = l[0], n = -1; for (const a of l) { const k = l.filter(b => dist(a, b) < 170).length; if (k > n) { n = k; best = a; } } return best; };
  const bins = cluster(/waste_basket|recycling/), statues = [/^The Falcon$/, /^Big Ram Skull/, /^Reclining Figure$/].map(art).filter(p => !!p).map(p => ({ x: p!.x, z: p!.z }));
  return [
    { id: 'p-ducks', name: 'Duck pond', hint: 'White Plaza has a fountain and no ducks', blurb: 'Eighteen rubber ducks and one fountain. You can see where this is going, and so can they', reward: 140, needs: ['s02'], at: P => { const p = P.foot('claw'); return P.nearFoot(p.x - 16, p.z - 8); }, intro: [['Moss', 'Eighteen ducks. Set them down gently. They have been in a box since the last time.']], reaction: [['Passer-by', 'They are all facing the same way. Why are they all facing the same way?']],
      run: async m => { const c = pond.at, r = Math.max(2.2, Math.min(6, dist(pond.edge, c) - 1)); return spread(m, ringOf(c, 6, r), 'duck', 'Set three ducks afloat', 'Release the ducks', { up: 0.45, gather: 'Collect the ducks', sound: 'duck.squeak' }); } },
    { id: 'p-notes', name: 'Reply all', hint: 'A cart, a hundred sticky notes, and a free quarter of an hour', blurb: 'One hundred sticky notes on one golf cart. Every note says "Hello"', reward: 160, needs: ['s02'], at: P => P.foot('lawSchool'), intro: [['Juno', 'One hundred notes, forty centimetres apart. I did the arithmetic. I regret the arithmetic.']], reaction: [['Passer-by', 'It says hello. This one also says hello. I feel very greeted.']],
      run: async (m, at) => {
        const s = m.places.nearRoad(at.x, at.z), cart = m.car('cart', 'golfcart', s, { locked: true }), notes: Prop[] = [], [L, H, W] = cart.spec.size, h = cart.heading, wall = (i: number) => { const u = ((i * 37) % 100) / 100 - 0.5, y = 0.35 + ((i * 53) % 100) / 100 * (H - 0.7), sd = i % 4, f = sd < 2 ? u * L * 0.8 : (sd === 2 ? 0.5 : -0.5) * L * 0.92, w = sd < 2 ? (sd ? 0.5 : -0.5) * W * 0.98 : u * W * 0.7; return { p: { x: s.x + Math.cos(h) * f - Math.sin(h) * w, z: s.z + Math.sin(h) * f + Math.cos(h) * w }, y, a: h + (sd < 2 ? Math.PI / 2 : 0) }; };
        const at2 = { x: s.x, z: s.z }; await m.mash(at2, 'Stick ten notes', 10, n => `Cover the cart (${n * 10} notes left)`, i => { for (let k = 0; k < 10; k++) { const q = wall(i * 10 + k); notes.push(m.prop('note', q.p, { up: q.y, heading: q.a, tint: [0xf2c53d, 0xf08ba4, 0x9ed0dd, 0xa3c76d][k % 4] })); } m.sound('note.stick'); }, 3.6);
        return async () => m.mash(at2, 'Peel off ten notes', 10, n => `Peel them off again (${n * 10} left)`, () => { for (const p of notes.splice(0, 10)) p.remove(); m.sound('note.stick'); }, 3.6);
      } },
    { id: 'p-scarves', name: 'Cold shoulders', hint: 'Three statues have been outside all winter', blurb: 'Three statues have been standing outside all winter without a scarf', reward: 180, needs: ['s03'], at: P => P.foot('bookstore'), intro: [['Dot', 'My aunt knits. She is out of nephews. These are for the statues.']], reaction: [['Passer-by', 'It suits him. I think he knows.']],
      run: async m => { const spots = statues.map(p => ({ s: p, p: m.places.nearFoot(p.x, p.z) })), left = [...spots], on: { p: XZ; prop: Prop }[] = []; while (left.length) { const q = await m.pick(left.map(e => ({ at: e.p, label: 'Put a scarf on it', item: e })), `Find the cold statues (${left.length} left)`, { r: 3.5 }); left.splice(left.indexOf(q), 1); on.push({ p: q.p, prop: m.prop('scarf', q.s, { up: 1.75, tint: [0xb83a4b, 0x3f7d4e, 0x3e78b2][left.length] }) }); m.sound('pickup'); }
        return async () => { while (on.length) { const q = await m.pick(on.map(e => ({ at: e.p, label: 'Take the scarf', item: e })), `Collect the scarves (${on.length} left)`, { r: 3.5 }); on.splice(on.indexOf(q), 1); q.prop.remove(); m.sound('pickup'); } }; } },
    { id: 'p-eyes', name: 'Everything is watching', hint: 'Bins work hard and nobody looks them in the eye', blurb: 'Googly eyes on six bins. They have seen so much', reward: 150, needs: ['s03'], at: P => P.nearFoot(bins.x, bins.z), intro: [['Moss', 'Six pairs of eyes. The bins on this campus see everything and say nothing. Let them at least see.']], reaction: [['Passer-by', 'I recycled better. I felt I had to.']],
      run: async m => { const spots = things(/waste_basket|recycling/, bins, 6); return spread(m, spots, 'eyes', 'Stick the eyes on', 'Give the bins some eyes', { up: 0.75, gather: 'Take the eyes off', sound: 'note.stick', heading: p => headingTo(p, m.places.nearFoot(p.x, p.z)) }); } },
    { id: 'p-art', name: 'Untitled (bench)', hint: 'Anything is art with a label next to it', blurb: 'Five museum labels next to five perfectly ordinary things', reward: 170, needs: ['s05'], at: P => P.foot('cantor'), intro: [['Juno', 'I printed five labels. Put them next to things. Do not explain. That is the whole field.']], reaction: [['Passer-by', 'I do not get it. Which means I get it.']],
      run: async (m, at) => { const L = ['Untitled (bench)\nWood, waiting', 'Study in Beige\nOn loan', 'The Bin, Again\nMixed media', 'Please touch\nNobody will', 'Absence of a Bike\nSteel, air'], spots = things(/bench|waste_basket|bicycle_parking|drinking_water|post_box/, at, 5).map(p => { const s = m.places.nearFoot(p.x, p.z), a = headingTo(p, s); return { x: p.x + Math.cos(a) * 1.3, z: p.z + Math.sin(a) * 1.3 }; }); return spread(m, spots, 'sign', 'Put up a label', 'Open the exhibition', { gather: 'Take the label down', text: i => L[i % L.length], heading: p => headingTo(p, m.places.nearFoot(p.x, p.z)) }); } },
    { id: 'p-flock', name: 'A flock', hint: 'The big lawn at the end of the palms looks empty', blurb: 'Twelve plastic flamingos would like to live on the Oval until this evening', reward: 190, needs: ['s06'], at: P => P.foot('lawn'), intro: [['Lorraine', 'Twelve flamingos. I am not asking where you got them. They came with my bus.']], reaction: [['Passer-by', 'They migrated. Good for them.']],
      run: async m => spread(m, m.around(m.places.raw('lawn'), 12, 3, 17, 'flock'), 'flamingo', 'Plant a flamingo', 'Let the flock settle', { gather: 'Pull it out' }) },
    { id: 'p-gnome', name: 'Gnome alone', hint: 'A gnome from the co-op garden has never been anywhere', blurb: 'The gnome from the co-op garden has never been anywhere. Take him, take pictures, bring him home', reward: 320, needs: ['s06'], at: P => { const h = P.foot('hq'); return P.nearFoot(h.x - 12, h.z + 8); }, intro: [['Dot', 'His name is Gerald. He has looked at the same hedge since 2009. Show him something.']], reaction: [['Passer-by', 'Is he travelling alone?']],
      run: async (m, at) => {
        const sights = (['claw', 'hoover', 'memhall', 'oval'] as const).map(id => m.places.foot(id)), g = m.prop('gnome', at); await m.pick([{ at, label: 'Take Gerald along', item: 0 }], 'Pick up the gnome'); g.hold(m.g.player.char);
        for (const [i, s] of sights.entries()) { await m.goTo(s, `Show Gerald ${s.name.replace(/^The /, 'the ')} (${i + 1} of ${sights.length})`, { r: 7 }); if (m.ride) await m.leave('Get out and put him down'); const p = m.around(s, 1, 1.5, 4, 'gnome')[0]; await m.pick([{ at: p, label: 'Put him down', item: 0 }], 'Find him a good spot', { r: 3.5 }); g.hold(null); g.put(p, { heading: headingTo(p, m.me) }); await m.photo(p, 'Take his picture', { r: 9 }); await m.pick([{ at: p, label: 'Take Gerald along', item: 0 }], 'Pick him up again', { r: 3.5 }); g.hold(m.g.player.char); }
        return async () => { await m.goTo(at, 'Bring Gerald home to his hedge', { r: 7 }); if (m.ride) await m.leave('Get out and put him back'); await m.pick([{ at, label: 'Put him back', item: 0 }], 'Put him back where he stood', { r: 3 }); g.hold(null); g.put(at); };
      } },
    { id: 'p-balloons', name: 'Full tank', hint: "Tripp's parking space is always free. His car is not always full", blurb: "Eight bunches of balloons tied to Tripp's parked car. It says congratulations. It does not say for what", reward: 210, needs: ['s09'], at: P => P.foot('gsb'), intro: [['Juno', 'He will assume it is for him. It is, in a way. The card says "Well done, whoever parks here".']], reaction: [['Tripp', '(from a window) Finally! Somebody noticed!']],
      run: async (m, at) => { const s = m.places.nearRoad(at.x, at.z), car = m.car('car', 'sports', s, { color: 0xe0a83a, locked: true }), [L, , W] = car.spec.size, h = car.heading, spots = Array.from({ length: 8 }, (_, i) => { const f = (Math.floor(i / 2) / 3 - 0.5) * L * 0.8, w = (i % 2 ? 1 : -1) * (W / 2 + 0.35); return { x: s.x + Math.cos(h) * f - Math.sin(h) * w, z: s.z + Math.sin(h) * f + Math.cos(h) * w }; }); return spread(m, spots, 'balloon', 'Tie a bunch', 'Decorate the car', { up: 1.9, gather: 'Untie it', tint: i => [0xb83a4b, 0xf2c53d, 0x3e78b2, 0x3f7d4e][i % 4], sound: 'note.stick' }); } },
  ];
}

export function prankScripts(kit: Kit, finds: Finds): ScriptDef[] {
  const { g, state } = kit; return pranks(kit, finds).map((p): ScriptDef => {
    const at = p.at(kit.places), run = async (m: Mission) => {
      m.banter(p.intro); if (m.ride) await m.leave('Get out and look casual'); const t0 = m.time, tidy = await p.run(m, at), time = Math.max(PRANKS.tidy, (m.time - t0) * PRANKS.longer), c = { x: m.me.x, z: m.me.z }; m.sound('checkpoint'); m.onlookers(c, 4); m.sound('crowd.laugh', m.v3(c)); m.banter(p.reaction); await m.hold(PRANKS.enjoy, 'Stand back and look innocent');
      let left = time, over: boolean | null = null; const t = m.meter('tidy', 'Tidy up'); void tidy().then(() => { over = true; }, () => {}); await m.until(dt => { left -= dt; t.set(`${Math.ceil(left)} s`, left / time, left < 20); return over || left <= 0; }); const clean = over === true, list = state.found('tidied');
      g.economy.stat('pranks', 1); if (clean) { g.economy.stat('pranksTidied', 1); if (!list.includes(p.id)) list.push(p.id); g.economy.addGoodwill?.(GOODWILL.tidy, 'You tidied up after yourself'); } else g.economy.addGoodwill?.(-1.5, 'Somebody else is tidying that up');
      m.data.result = { title: clean ? 'Spotless' : 'They will be finding those for weeks', sub: clean ? 'Everybody laughed, and nothing is left' : 'Tidy up next time for a bonus', reward: Math.round(p.reward * (clean ? 1 + PRANKS.bonus : 1)), medal: clean ? 3 : 1 };
    };
    return { id: p.id, name: p.name, giver: 'A bad idea', kind: 'activity', group: 'pranks', icon: 'activity', needs: p.needs, blurb: p.blurb, at: () => at, stages: [stage('Prank', run)] };
  });
}
/** The checklist for the phone. Pranks that are not open yet only show their hint. */
export function prankFeed(kit: Kit, scripts: ScriptDef[], open: (d: ScriptDef) => boolean, hints: Map<string, string>) {
  const { g, state } = kit, items = scripts.map(d => ({ id: d.id, name: d.name, hint: hints.get(d.id), done: false, tidied: false, pos: undefined as XZ | undefined })), view = { items };
  g.ui.feed?.('pranks', () => { let any = false; for (const [i, d] of scripts.entries()) { const q = items[i], on = open(d); any ||= on; q.done = !!state.d.done[d.id]; q.tidied = state.found('tidied').includes(d.id); q.pos = on ? d.at() : undefined; } return any ? view : null; });
}
export const prankHints = (kit: Kit, finds: Finds) => new Map(pranks(kit, finds).map(p => [p.id, p.hint]));
