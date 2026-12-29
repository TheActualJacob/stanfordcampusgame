/** Two things to do with the paraglider: land on a target, and carry the post. The flying itself comes from `g.player.glider`. */
import type { GliderApi } from '../contract';
import { GOODWILL } from '../economy/goodwill';
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import { stage, type ScriptDef } from '../engine/types';
import { playful } from '../peace';
import { dist, headingTo, type Spot, type XZ } from '../places';

export const GLIDE = { /** metres from the middle for gold, silver, bronze */ medals: [5, 14, 32], reward: [0, 160, 340, 700], /** a parcel counts within this of the door */ door: 16, post: 210 };
/** Open ground to land on, clear of every planted tree: middle, and what people call it. */
const LANDINGS: { at: XZ; name: string }[] = [{ at: { x: -566, z: 364 }, name: 'the meadow by the lake' }, { at: { x: 34, z: -307 }, name: 'the Oval' }, { at: { x: 308, z: -658 }, name: 'the lawn by the amphitheatre' }];
const POST: { at: XZ; what: string; who: string; thanks: string }[] = [
  { at: { x: 500, z: 1172 }, what: 'a birthday card', who: 'the house on the hill', thanks: 'It says "To Whom". She says that is close enough.' }, { at: { x: -238, z: 766 }, what: 'a jar of honey', who: 'The Knoll', thanks: 'They hummed a thank-you. All of them. The house joined in.' }, { at: { x: -570, z: 366 }, what: 'a very small anchor', who: 'the lake', thanks: 'For when the water comes back, they said. They sounded sure.' },
];
const tops = new WeakMap<object, Spot>();
/** The highest spot with a path to it: up behind the campus. */
export function launchSite(kit: Kit): Spot { let s = tops.get(kit.places); if (s) return s; const { map } = kit.g; let best = kit.places.foot('dish'), h = map.height(best.x, best.z); for (let x = 200; x < 1500; x += 60) for (let z = 1300; z < 2300; z += 60) { if (!map.inWorld(x, z, 120)) continue; const y = map.height(x, z); if (y > h + 2 && playful(map, { x, z }, 40)) { const p = kit.places.nearFoot(x, z), q = map.height(p.x, p.z); if (q > h && dist(p, { x, z }) < 60) { h = q; best = p; } } } s = { ...best, name: 'The launch' }; tops.set(kit.places, s); return s; }

/** Take off, fly, come down. Resolves with where the feet touched the ground. */
async function flight(m: Mission, wing: GliderApi, goal: XZ, text: string): Promise<XZ> {
  const far = m.meter('glide', 'To go'); m.objective(text); m.hint = { kind: 'glide', target: goal }; let up = false; const off = m.blip(goal, { icon: 'activity', route: false, color: '#b83a4b' }); await m.until(() => { far.set(`${Math.round(dist(m.me, goal))} m`); if (wing.active) up = true; return up && !wing.active && m.g.player.char.grounded && !m.ride; }); off(); far.done(); return { x: m.me.x, z: m.me.z };
}
export function gliderJobs(kit: Kit): ScriptDef[] {
  const { g } = kit, when = () => !!g.player.glider, at = () => launchSite(kit), lend = (m: Mission) => { const w = g.player.glider!; w.lend?.(true); m.own(() => w.lend?.(false)); return w; };
  const target = async (m: Mission) => {
    const n = g.economy.stat('landings') % LANDINGS.length, L = LANDINGS[n], wing = lend(m); m.prop('target', L.at); m.banter([['Fen', 'Point it at the valley and let go of the hill. The hill will be fine.']]); const p = await flight(m, wing, L.at, `Take off and land in the middle of ${L.name}`), d = dist(p, L.at), medal = 3 - GLIDE.medals.findIndex(q => d <= q), ok = medal <= 3;
    g.economy.stat('landings', 1); if (ok && medal === 3) g.fx.burst('confetti', m.v3(L.at, 1), { count: 40 }); m.data.result = { title: !ok ? 'You are down, and that counts too' : medal === 3 ? 'Right in the middle' : 'On the target', sub: `${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} from the middle of ${L.name}`, reward: GLIDE.reward[ok ? medal : 0], medal: ok ? medal : 0, best: Math.round(d * 10) / 10, better: 'low', won: ok };
  };
  const post = (k: number) => async (m: Mission) => {
    const q = POST[k], wing = lend(m), s = launchSite(kit); if (dist(m.me, s) > 60) await m.goTo(s, `Back up the hill for the next parcel (${k + 1} of ${POST.length})`, { r: 25 }); if (m.ride) await m.leave('Get out and strap in'); await m.pick([{ at: m.around(s, 1, 2, 7, 'post')[0], label: `Take ${q.what}`, item: 0 }], `Take ${q.what} for ${q.who}`); m.prop('mat', q.at, { heading: headingTo(q.at, s) }); const p = await flight(m, wing, q.at, `Fly ${q.what} to ${q.who}`), d = dist(p, q.at);
    if (d > GLIDE.door) await m.goTo(q.at, 'Close. Walk the last bit', { r: 4, by: 'foot' }); const pay = Math.round(GLIDE.post * (d <= GLIDE.door ? 1 : d < 80 ? 0.6 : 0.3)); m.data.paid = (m.data.paid ?? 0) + pay; m.data.hits = (m.data.hits ?? 0) + (d <= GLIDE.door ? 1 : 0); g.economy.addGoodwill?.(GOODWILL.delivery, 'The post came from above'); g.ui.notify(q.thanks, { icon: 'delivery', title: d <= GLIDE.door ? 'On the doormat' : 'Delivered, with a walk' });
    if (k === POST.length - 1) m.data.result = { title: 'All delivered', sub: `${m.data.hits} of ${POST.length} on the doormat`, reward: m.data.paid as number, medal: Math.max(1, m.data.hits as number), best: m.data.hits as number, better: 'high' };
  };
  return [
    { id: 'glide-target', name: 'Down to earth', giver: 'The hill', kind: 'activity', needs: ['s02'], when, blurb: 'Take off from the foothills and land on a circle. The circle does not move, whatever you say afterwards', at, stages: [stage('Flight', target)] },
    { id: 'glide-post', name: 'Air mail', giver: 'Farm Run', kind: 'side', needs: ['s04'], when, icon: 'delivery', blurb: 'Three parcels, three doormats, no road', at, stages: POST.map((q, k) => stage(q.what, post(k))) },
  ];
}
