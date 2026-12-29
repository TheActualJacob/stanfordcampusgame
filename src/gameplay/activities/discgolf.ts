/** Eighteen holes of disc golf on and around the Oval. Throws, baskets, lies and penalties belong to `g.gadgets.golf`; this is the course, the card and what a round is worth. */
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
export const COURSE: Hole[] = HOLES.map(([a, b, c, d, name]) => { const tee = { x: a, z: b }, basket = { x: c, z: d }, metres = Math.round(dist(tee, basket)); return { tee, basket, metres, par: metres <= 46 ? 2 : metres <= 95 ? 3 : 4, name }; });
export const GOLF = { /** throws before you pick up and move on */ most: 9, /** score over par for gold, silver and bronze, per eighteen holes */ medals: [0, 9, 24], reward: [0, 200, 420, 800] };
export const toPar = (d: number) => (d === 0 ? 'level par' : d < 0 ? `${-d} under par` : `${d} over par`);
/** "3 m/s from the west". The game's north is -z. */
export const windText = (w: { x: number; z: number; speed: number }) => (w.speed < 0.6 ? 'No wind' : `${Math.round(w.speed)} m/s from the ${['west', 'northwest', 'north', 'northeast', 'east', 'southeast', 'south', 'southwest'][((Math.round(Math.atan2(w.z, w.x) / (Math.PI / 4)) % 8) + 8) % 8]}`);
interface Card { n: number; throws: (number | null)[] }

export function discGolf(kit: Kit): ScriptDef {
  const { g } = kit, view = { course: 'The Oval Eighteen', hole: 0, holes: COURSE.map(h => ({ par: h.par, metres: h.metres, pos: h.tee })), players: [{ name: 'You', throws: [] as (number | null)[] }], wind: undefined as string | undefined, best: undefined as number | undefined };
  const hole = (k: number) => async (m: Mission) => {
    const card = (m.data.card ??= { n: 18, throws: Array(18).fill(null) }) as Card, golf = g.gadgets.golf; if (!golf) m.fail('The baskets have been taken in'); if (k >= card.n) return; if (k === 0 && !m.data.asked) { m.data.asked = 1; if (await m.choose('How long a round?', ['Eighteen holes', 'Nine holes']) === 1) { card.n = 9; card.throws.length = 9; } }
    const h = COURSE[k], best = g.economy.stats.golfBest; view.holes = COURSE.slice(0, card.n).map(q => ({ par: q.par, metres: q.metres, pos: q.tee })); view.players[0] = { name: m.you, throws: card.throws }; view.hole = k; view.best = card.n === 18 && best ? best : undefined; const off = g.ui.feed?.('golf', () => { view.wind = windText(golf.wind); return view; }); if (off) m.own(off);
    m.stayNear(h.basket, h.metres + 170, 'You wandered off the course. The disc is still flying, in a way', 30); await m.goTo(h.tee, `Hole ${k + 1}, ${h.name}: walk to the tee`, { r: 3, by: 'foot', icon: 'activity' });
    const play = golf.start({ id: 'hole-' + (k + 1), name: `Hole ${k + 1}, ${h.name}`, tee: { ...h.tee, heading: headingTo(h.tee, h.basket) }, basket: h.basket, par: h.par, limit: GOLF.most }); m.own(() => play.stop()); m.hint = { kind: 'disc', play }; m.every(() => m.objective(play.state === 'flying' ? 'In the air' : play.throws ? `${Math.max(1, Math.round(play.left))} m to go, after ${play.throws}` : `Throw. ${h.metres} m, par ${h.par}`));
    const r = await m.ext(play.result); card.throws[k] = r.score; g.economy.stat('golfHoles', 1); if (r.holed && r.throws === 1) g.economy.stat('aces', 1); g.ui.notify(r.holed ? `${r.score} on a par ${h.par}` : 'Pick it up. The hole is not going anywhere', { icon: 'disc', title: r.holed ? `${r.word}, hole ${k + 1}` : `Hole ${k + 1}` }); if (r.holed && r.score < h.par) g.player.char.play('cheer'); await m.wait(1.2);
    if (k === card.n - 1) { const total = card.throws.reduce<number>((a, b) => a + (b ?? 0), 0), par = COURSE.slice(0, card.n).reduce((a, q) => a + q.par, 0), d = total - par, scale = card.n / 18, medal = 3 - GOLF.medals.findIndex(q => d <= q * scale), won = medal <= 3; if (card.n === 18 && (!best || total < best)) { g.economy.stats.golfBest = total; kit.state.touch(); } g.economy.stat('golfRounds', 1); view.hole = -1; m.data.result = { title: 'Card signed', sub: `${total} throws, ${toPar(d)}`, reward: Math.round(GOLF.reward[won ? medal : 0] * scale), medal: won ? medal : 0, best: card.n === 18 ? total : undefined, better: 'low' }; }
  };
  return { id: 'discgolf', name: 'Disc golf', giver: 'The first tee', kind: 'activity', needs: ['s02'], when: () => !!g.gadgets.golf, icon: 'disc', blurb: 'Eighteen holes round the Oval. Quiet, please. The disc cannot hear you, but the others can', at: () => COURSE[0].tee, stages: COURSE.map((h, k) => stage(`Hole ${k + 1}`, hole(k))) };
}
