/** Eighteen holes of disc golf on and around the Oval. The flight comes from `g.player.disc`; this is the course, the rules and the card. */
import * as THREE from 'three';
import type { DiscApi } from '../contract';
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import { stage, type ScriptDef } from '../engine/types';
import { dist, headingTo, type XZ } from '../places';

/** tee x z, basket x z. Found by a search over the map and every planted tree: lawns only, at most one trunk near a line, no quiet places, short walks, back where it began. */
const HOLES: [number, number, number, number, string][] = [
  [21, -319, 30, -265, 'Office Hours'], [21, -283, 3, -202, 'Syllabus Week'], [12, -220, 57, -220, 'Drop Deadline'], [57, -238, 39, -346, 'Long Reading List'], [48, -355, 30, -427, 'Peer Pressure'], [12, -427, -78, -382, 'Straight A'],
  [-87, -391, -96, -328, 'Pop Quiz'], [-96, -346, -132, -220, 'The Dissertation'], [-123, -229, -78, -292, 'Museum Voice'], [-87, -301, -51, -364, 'Guest Lecture'], [-42, -355, -96, -256, 'Prerequisite'], [-87, -265, -96, -202, 'Free Lunch'],
  [-78, -202, -195, -202, 'Group Project'], [-204, -193, -123, -175, 'Extra Credit'], [-105, -175, -51, -166, 'Grade Curve'], [-69, -166, 84, -166, 'All-Nighter'], [66, -175, 102, -274, 'Late Submission'], [75, -283, 57, -382, 'Commencement'],
];
export interface Hole { tee: XZ; basket: XZ; metres: number; par: number; name: string }
export const COURSE: Hole[] = HOLES.map(([a, b, c, d, name]) => { const tee = { x: a, z: b }, basket = { x: c, z: d }, metres = Math.round(dist(tee, basket)); return { tee, basket, metres, par: metres < 100 ? 3 : metres < 142 ? 4 : 5, name }; });
export const GOLF = { /** in the basket if the disc lies this close */ tap: 1.1, /** throws before you pick up and move on */ most: 9, /** how close to your disc you have to stand */ lie: 3, /** throws over par for gold, silver and bronze, per eighteen holes */ medals: [0, 9, 24], reward: [0, 200, 420, 800] };
const WORDS: [number, string][] = [[-3, 'Albatross'], [-2, 'Eagle'], [-1, 'Birdie'], [0, 'Par'], [1, 'Bogey'], [2, 'Double bogey']];
export const scoreWord = (n: number, par: number) => (n === 1 ? 'Ace' : WORDS.find(w => w[0] === n - par)?.[1] ?? (n < par ? 'Albatross' : `${n - par} over`));
export const toPar = (d: number) => (d === 0 ? 'level par' : d < 0 ? `${-d} under par` : `${d} over par`);
interface Card { n: number; throws: (number | null)[] }

export function discGolf(kit: Kit): ScriptDef {
  const { g } = kit, view = { course: 'The Oval Eighteen', hole: 0, holes: COURSE.map(h => ({ par: h.par, metres: h.metres, pos: h.tee })), players: [{ name: 'You', throws: [] as (number | null)[] }], wind: undefined as string | undefined, best: undefined as number | undefined };
  const hole = (k: number) => async (m: Mission) => {
    const card = (m.data.card ??= { n: 18, throws: Array(18).fill(null) }) as Card, disc = g.player.disc as DiscApi; m.own(() => disc.ready(null)); if (k >= card.n) return; if (k === 0 && card.throws[0] === null && !m.data.asked) { m.data.asked = 1; if (await m.choose('How long a round?', ['Eighteen holes', 'Nine holes']) === 1) { card.n = 9; card.throws.length = 9; } }
    const h = COURSE[k], best = g.economy.stats.golfBest; view.holes = COURSE.slice(0, card.n).map(q => ({ par: q.par, metres: q.metres, pos: q.tee })); view.players[0] = { name: m.you, throws: card.throws }; view.hole = k; view.best = card.n === 18 && best ? best : undefined; const off = g.ui.feed?.('golf', () => { view.wind = disc.wind; return view; }); if (off) m.own(off);
    const heading = headingTo(h.tee, h.basket), goal = m.v3(h.basket, 1); m.prop('tee', h.tee, { heading, text: undefined }); m.prop('basket', h.basket); m.blip(h.basket, { icon: 'activity', label: `Basket ${k + 1}`, color: '#a3c76d' }); m.stayNear(h.basket, h.metres + 170, 'You wandered off the course. The disc is still flying, in a way', 30);
    let lie: XZ = h.tee, n = 0, done = false; const throws = m.meter('throws', `Hole ${k + 1}, par ${h.par}`);
    while (!done) {
      throws.set(n ? `${n} thrown` : `${h.metres} m`, undefined, n >= h.par); await m.goTo(lie, n ? `Walk to your disc, ${Math.round(dist(lie, h.basket))} m to go` : `Hole ${k + 1}, ${h.name}: walk to the tee`, { r: GOLF.lie, by: 'foot', icon: 'activity' });
      disc.ready({ basket: goal, heading: headingTo(lie, h.basket) }); m.objective(n ? `Throw again, ${Math.round(dist(lie, h.basket))} m` : `Throw. ${h.metres} m, par ${h.par}`); let rest: { pos: THREE.Vector3; basket: boolean } | null = null, flying = false; const offs = [m.own(disc.onThrow(() => { flying = true; })), m.own(disc.onRest(e => { rest = e; }))]; m.hint = { kind: 'disc', target: h.basket };
      await m.until(() => rest || (!flying && dist(m.me, lie) > GOLF.lie + 3)); for (const f of offs) f(); if (!rest) { disc.ready(null); continue; } const e = rest as { pos: THREE.Vector3; basket: boolean }; n++; done = e.basket || dist(e.pos, h.basket) < GOLF.tap; lie = { x: e.pos.x, z: e.pos.z }; if (done) m.sound('disc.chains', goal);
      if (!done && n >= GOLF.most) { g.ui.notify('Pick it up. The hole is not going anywhere', { icon: 'activity' }); break; }
    }
    card.throws[k] = n; disc.ready(null); g.economy.stat('golfHoles', 1); if (n === 1) g.economy.stat('aces', 1); g.ui.notify(`${n} ${n === 1 ? 'throw' : 'throws'} on a par ${h.par}`, { icon: 'activity', title: `${scoreWord(n, h.par)}, hole ${k + 1}` }); if (n < h.par) { g.fx.burst('confetti', goal, { count: 24 }); g.player.char.play('cheer'); }
    if (k === card.n - 1) { const total = card.throws.reduce<number>((a, b) => a + (b ?? 0), 0), par = COURSE.slice(0, card.n).reduce((a, q) => a + q.par, 0), d = total - par, scale = card.n / 18, medal = 3 - GOLF.medals.findIndex(q => d <= q * scale), won = medal <= 3; if (card.n === 18 && (!best || total < best)) { g.economy.stats.golfBest = total; kit.state.touch(); } g.economy.stat('golfRounds', 1); view.hole = -1; m.data.result = { title: 'Card signed', sub: `${total} throws, ${toPar(d)}`, reward: Math.round(GOLF.reward[won ? medal : 0] * scale), medal: won ? medal : 0, best: card.n === 18 ? total : undefined, better: 'low' }; }
  };
  return { id: 'discgolf', name: 'Disc golf', giver: 'The first tee', kind: 'activity', needs: ['s02'], when: () => !!g.player.disc, blurb: 'Eighteen holes round the Oval. Quiet, please. The disc cannot hear you, but the others can', at: () => COURSE[0].tee, stages: COURSE.map((h, k) => stage(`Hole ${k + 1}`, hole(k))) };
}
