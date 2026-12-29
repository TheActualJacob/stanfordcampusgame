/**
 * Tour guide: a cart full of visitors, four stops, one question at each. The questions are about what was really passed on the way:
 * the last building on the left, the street, how many fountains. So look around while driving.
 */
import { rng, type Rng } from '../../core/rng';
import { MASK, type Building } from '../../core/mapdata';
import { GOODWILL, tipMult } from '../economy/goodwill';
import { comfort } from '../engine/care';
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import { stage, type ScriptDef } from '../engine/types';
import { playful } from '../peace';
import { angDiff, dist, headingTo, PLACES, type PlaceId, type XZ } from '../places';
import { routeLength } from '../routes';

export const TOUR = { stops: 4, base: 110, right: 85, /** how near a building counts as passed */ near: 48 };
const SIGHTS: PlaceId[] = ['oval', 'hoover', 'claw', 'huang', 'cantor', 'memhall', 'lawSchool', 'roble', 'knoll', 'bing', 'gsb', 'maples', 'gates', 'tresidder', 'visitor', 'windhover', 'evgr', 'stern'];
const GUESTS = ['Visiting parent', 'Prospective student', 'Somebody’s aunt', 'Retired engineer', 'Person with a map', 'Travel writer'];
const CHAT = ['Is that a palm tree? Is that also a palm tree?', 'My guidebook has a different campus in it.', 'Do people live here, or do they only cycle?', 'I would have studied so hard here. I would have started next week.', 'Slow down, I am taking it in. All right. It is in.', 'Is every building this colour, or is it the light?', 'I counted eleven fountains. My partner counted nine. We are not speaking.', 'Which one is the library? All of them?', 'My feet have seen enough. The rest of me would like more.'];
const YES = ['Exactly! I wrote that down.', 'You really know this place.', 'That is what the book says too. I was testing you.', 'I knew it. I did not say it, but I knew it.', 'Correct. Do I get to ask harder ones?', 'You did not even look it up.'], NO = ['Hm. That is not what I saw.', 'The guidebook disagrees. Politely.', 'I will ask the other guide.', 'My cousin studied here. My cousin would laugh.', 'You said that very confidently.'];
export interface Question { ask: string; options: string[]; right: number }
const clean = (s: string) => s.replace(/ \(.*\)/, '').replace(/[\u200b\u200e]/g, '');

/** Notes what goes by. */
class Log {
  streets: string[] = []; fountains = new Set<string>(); passed: { name: string; side: 'left' | 'right'; at: number }[] = []; private named: Building[]; private water: XZ[]; private metres = 0; private last: XZ | null = null; private t = 0;
  constructor(private kit: Kit) { this.named = kit.g.map.buildings.filter(b => b.name && !b.part && b.area > 250 && playful(kit.g.map, { x: b.cx, z: b.cz }, 50)); this.water = kit.g.map.areas.filter(a => a.kind === 'fountain').map(a => ({ x: (a.bbox[0] + a.bbox[2]) / 2, z: (a.bbox[1] + a.bbox[3]) / 2 })); }
  tick(dt: number, p: XZ, heading: number) {
    if ((this.t += dt) < 0.4) return; this.t = 0; if (this.last) this.metres += dist(this.last, p); this.last = { x: p.x, z: p.z }; const { map } = this.kit.g, e = map.onEdge(p.x, p.z, MASK.street, 1), s = e?.edge.name; if (s && this.streets[this.streets.length - 1] !== s) this.streets.push(s);
    for (const f of this.water) if (dist(f, p) < 38) this.fountains.add(`${f.x},${f.z}`); let b: Building | null = null, bd = TOUR.near; for (const q of this.named) { const d = Math.max(Math.abs(q.cx - p.x), Math.abs(q.cz - p.z)) > 140 ? 1e9 : dist({ x: q.cx, z: q.cz }, p) - Math.sqrt(q.area) / 2; if (d < bd) { bd = d; b = q; } }
    const name = b && clean(b.name!); if (name && this.passed[this.passed.length - 1]?.name !== name) this.passed.push({ name, side: angDiff(heading, headingTo(p, { x: b!.cx, z: b!.cz })) < 0 ? 'left' : 'right', at: this.metres });
  }
  names(r: Rng, n: number, not: string[]): string[] { const out: string[] = []; for (let i = 0; i < 80 && out.length < n; i++) { const q = clean(r.pick(this.named).name!); if (!not.includes(q) && !out.includes(q)) out.push(q); } return out; }
}
const shuffle = (r: Rng, right: string, wrong: string[]): Pick<Question, 'options' | 'right'> => { const options = [right, ...wrong].map(o => ({ o, k: r() })).sort((a, b) => a.k - b.k).map(q => q.o); return { options, right: options.indexOf(right) }; };

function question(kit: Kit, log: Log, r: Rng, n: number, heading: number, at: XZ): Question {
  const all: (() => Question | null)[] = [
    () => { const q = log.passed[log.passed.length - 2]; return q ? { ask: `What was that building on the ${q.side}, just before this one?`, ...shuffle(r, q.name, log.names(r, 2, log.passed.map(p => p.name))) } : null; },
    () => { const s = log.streets[log.streets.length - 1], other = [...new Set(kit.g.map.edges.filter(e => e.name && dist({ x: e.pts[0], z: e.pts[1] }, at) < 900).map(e => e.name!))].filter(q => !log.streets.includes(q)); return s && other.length > 2 ? { ask: 'What is this street called?', ...shuffle(r, s, [r.pick(other), r.pick(other)].filter((q, i, l) => l.indexOf(q) === i)) } : null; },
    () => { const f = log.fountains.size, w = [f + 1, f > 0 ? f - 1 : f + 2]; return { ask: 'How many fountains have we passed so far?', ...shuffle(r, String(f), w.map(String)) }; },
    () => { const seen = log.passed.slice(-6).map(p => p.name); if (seen.length < 3) return null; const no = log.names(r, 1, log.passed.map(p => p.name))[0]; return { ask: 'Which of these did we not pass?', ...shuffle(r, no, seen.slice(0, 2)) }; },
    () => { const a = angDiff(heading, headingTo(at, kit.places.raw('hoover'))), dir = Math.abs(a) < 0.8 ? 'Straight ahead' : Math.abs(a) > 2.35 ? 'Behind us' : a < 0 ? 'To the left' : 'To the right'; return { ask: 'Where is the tower from here?', ...shuffle(r, dir, ['Straight ahead', 'Behind us', 'To the left', 'To the right'].filter(d => d !== dir).slice(0, 2)) }; },
  ]; for (let i = 0; i < all.length; i++) { const q = all[(n + i) % all.length](); if (q && q.options.length > 1) return q; } return all[4]()!;
}

export function tourGuide(kit: Kit): ScriptDef {
  const { g, places: P } = kit, run = async (m: Mission) => {
    const n = g.economy.stat('tours'), r = rng('tour' + n), s = P.road('visitor'), cart = m.car('cart', 'golfcart', s, { color: 0xf4ead6 }), log = new Log(kit), seats = Math.min(3, cart.spec.seats.length - 1), who = [...GUESTS].sort(() => r() - 0.5).slice(0, seats); m.vital(cart, 'The tour is now a walking tour'); await m.enter(cart, 'Get in the tour cart');
    for (const [i, name] of who.entries()) await m.seat(m.person('guest' + i, { name, seed: name + n }, s), cart, i + 1); const ease = comfort(m, 'The visitors have decided to walk, backwards, like the professionals'); m.help('Keep your eyes open. They will ask'); m.banter([[who[0], 'We have done the reading. We have questions.']]);
    const live = m.every(dt => { if (m.ride === cart) log.tick(dt, m.me, cart.heading); }), been: PlaceId[] = []; let right = 0; const score = m.meter('answers', 'Answers');
    for (let k = 0; k < TOUR.stops; k++) {
      const near = SIGHTS.filter(id => !been.includes(id)).map(id => ({ id, d: dist(P.road(id), m.me) })).filter(q => q.d > 260).sort((a, b) => a.d - b.d).slice(0, 4), id = r.pick(near).id, at = P.road(id); been.push(id); score.set(`${right} of ${k}`); const clock = m.clock(60 + routeLength(g.map, m.me, at) / 5, 'Their bus left. They were on it, in spirit');
      const chat = kit.voice.take('guests', CHAT, () => r()); if (chat) void m.wait(9).then(() => m.banter([[r.pick(who), chat]]), () => {}); await m.goTo(at, `Show them ${PLACES[id].name.replace(/^The /, 'the ')} (${k + 1} of ${TOUR.stops})`, { by: cart, r: 11, stop: true, icon: 'camera' }); clock.stop(); for (let i = 0; i < seats; i++) m.people.get('guest' + i)?.play('photo');
      const q = question(kit, log, r, k + n, cart.heading, m.me); m.data.quiz = q; const a = await m.choose(`${who[k % who.length]}: ${q.ask}`, q.options), ok = a === q.right; if (ok) right++; g.economy.stat(ok ? 'tourRight' : 'tourWrong', 1); m.sound(ok ? 'checkpoint' : 'notify'); { const said = kit.voice.take('guests', ok ? YES : NO, () => r()) ?? ''; if (said || !ok) m.banter([[who[k % who.length], ok ? said : `${said} It was "${q.options[q.right]}".`.trim()]]); } score.set(`${right} of ${k + 1}`); await m.wait(1);
    }
    live(); for (let i = 0; i < seats; i++) { const p = m.people.get('guest' + i); if (p?.vehicle) await m.ext(g.characters.alight(p, { instant: true })); p?.play(right > 2 ? 'clap' : 'wave'); m.dismiss('guest' + i); } g.economy.stat('tours', 1); if (right > 2) g.economy.addGoodwill?.(GOODWILL.delivery * 3, 'A very good tour');
    const pay = Math.round((TOUR.base + right * TOUR.right) * (0.5 + 0.5 * ease.value) * (0.5 + 0.5 * tipMult(g.economy.goodwill ?? 50))); m.data.result = { title: right === TOUR.stops ? 'Five stars' : 'Tour over', sub: `${right} of ${TOUR.stops} questions right`, reward: pay, medal: right === TOUR.stops && ease.value > 0.6 ? 3 : right >= 3 ? 2 : right >= 1 ? 1 : 0, best: right, better: 'high' };
  };
  return { id: 'tour', name: 'Tour guide', giver: 'The visitor center', kind: 'side', needs: ['s04'], icon: 'camera', blurb: 'Drive visitors around and answer their questions. They are about what you just drove past', at: () => P.road('visitor'), stages: [stage('Tour', run)] };
}
