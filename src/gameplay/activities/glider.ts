/**
 * Two things to do with the paraglider: land on a target, and carry the post. The wing, the air and the landing belong to `g.gadgets.glider`.
 * Flights start on a hill, or from the balloon on the Oval once it is there. Nothing here sends anybody up a building, and a flight that began on one does not count.
 */
import type { Landing } from '../../gadgets/glider';
import { GOODWILL } from '../economy/goodwill';
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import { stage, type ScriptDef } from '../engine/types';
import { dist, headingTo, type XZ } from '../places';

export const GLIDE = { /** metres forward for each metre down, with something to spare */ glide: 7.5, /** metres from the middle for gold, silver, bronze */ medals: [6, 16, 40], reward: [0, 160, 340, 700], /** a parcel counts within this of the door */ door: 18, post: 210, /** a flight that ends this close to the start was a stumble, not a flight */ again: 90 };
/** The launch site of the player module above Alta Road: the closest hill, with rising air 120 m ahead. */
export const HILL = { x: -900, z: 750, heading: -0.52 };
/** Sites a job accepts, by id. */ export const STARTS = /^(alta|dish|alpine|balloon)/;
/** Open ground to land on, clear of every planted tree: middle, and what people call it. */
export const LANDINGS: { at: XZ; name: string }[] = [{ at: { x: -566, z: 364 }, name: 'the meadow by the lake' }, { at: { x: 34, z: -307 }, name: 'the Oval' }, { at: { x: 308, z: -658 }, name: 'the lawn by the amphitheatre' }];
export const POST: { at: XZ; what: string; who: string; thanks: string }[] = [
  { at: { x: 500, z: 1172 }, what: 'a birthday card', who: 'the house on the hill', thanks: 'It says "To Whom". She says that is close enough.' }, { at: { x: -238, z: 766 }, what: 'a jar of honey', who: 'The Knoll', thanks: 'They hummed a thank-you. All of them. The house joined in.' }, { at: { x: -570, z: 366 }, what: 'a very small anchor', who: 'the lake', thanks: 'For when the water comes back, they said. They sounded sure.' },
];

/** Take off, fly, come down. Resolves with the landing. A stumble at the start, or a start that is not on the list, is simply done again. */
async function flight(m: Mission, goal: XZ, text: string): Promise<{ d: number; e: Landing }> {
  const { g } = m, far = m.meter('glide', 'To go'), off = m.blip(goal, { icon: 'activity', route: false, color: '#b83a4b' }), me = () => g.player.char; let up = false, good = false, high = false, down: Landing | null = null;
  m.own(g.events.on('glideStart', e => { if (e.by !== me()) return; up = true; high = false; good = STARTS.test(e.site ?? ''); if (!good) g.ui.notify('This one is just for fun. The job starts on the hill', { icon: 'glider' }); }));
  m.own(g.events.on('glideEnd', e => { if (e.by === me() && good) down = e; up = good = false; })); const show = m.every(() => { const f = g.gadgets.glider?.flight; far.set(`${Math.round(dist(m.me, goal))} m`); if (f && good && !high) high = f.height - g.map.height(goal.x, goal.z) > dist(m.me, goal) / GLIDE.glide + 25; m.objective(!up ? 'Take off from the hill' : f && good && !high ? 'Circle where the hawks are to climb' : text); });
  m.hint = { kind: 'glide', target: goal }; for (;;) { await m.until(() => down); const e = down! as Landing; down = null; const d = dist(e.pos, goal); if (dist(e.pos, HILL) < GLIDE.again && d > GLIDE.again) { g.ui.notify('That was a jog with a very large scarf. Once more', { icon: 'glider' }); continue; } show(); off(); far.done(); return { d, e }; }
}
/** The shuttle takes you back up, so nobody has to push a bicycle up a mountain three times. */
async function lift(m: Mission) { const { ui, player } = m.g; m.objective('Lorraine takes you back up'); if (m.ride) await m.leave('Get out'); m.own(() => void ui.fade(0, 300)); await m.ext(ui.fade(1, 500)); const s = m.kit.places.nearFoot(HILL.x - Math.cos(HILL.heading) * 6, HILL.z - Math.sin(HILL.heading) * 6); await m.ext(player.teleport(s.x, s.z, headingTo(s, HILL))); await m.wait(0.4); void ui.fade(0, 500); }
const up = async (m: Mission) => { if (dist(m.me, HILL) > 45) await m.goTo(HILL, 'Go up to the launch', { r: 30 }); if (m.ride) await m.leave('Get out and strap in'); };

export function gliderJobs(kit: Kit): ScriptDef[] {
  const { g } = kit, when = () => !!g.gadgets.glider, at = () => ({ ...kit.places.nearFoot(HILL.x, HILL.z), heading: HILL.heading, name: 'The launch' });
  const target = async (m: Mission) => {
    const n = g.economy.stat('landings') % LANDINGS.length, L = LANDINGS[n]; m.prop('target', L.at); await up(m); m.banter([['Fen', 'Point it at the valley and let go of the hill. The hill will be fine.']]); const { d, e } = await flight(m, L.at, `Land in the middle of ${L.name}`), flat = e.on !== 'roof', near = 3 - GLIDE.medals.findIndex(q => d <= q), medal = flat && near <= 3 ? Math.max(1, near - (e.clean ? 0 : 1)) : 0;
    g.economy.stat('landings', 1); if (medal === 3) g.fx.burst('confetti', m.v3(L.at, 1), { count: 40 }); m.data.result = { title: !medal ? 'You are down, and that counts too' : medal === 3 ? 'Right in the middle' : e.clean ? 'On the target' : 'On the target, in several stages', sub: `${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} from the middle of ${L.name}`, reward: GLIDE.reward[medal], medal, best: Math.round(d * 10) / 10, better: 'low', won: medal > 0 };
  };
  const post = (k: number) => async (m: Mission) => {
    const q = POST[k]; if (k && dist(m.me, HILL) > 200) await lift(m); await up(m); await m.pick([{ at: m.around(HILL, 1, 3, 8, 'post')[0], label: `Take ${q.what}`, item: 0 }], `Take ${q.what} for ${q.who}`); m.prop('mat', q.at, { heading: headingTo(q.at, HILL) }); const { d, e } = await flight(m, q.at, `Fly ${q.what} to ${q.who}`), hit = d <= GLIDE.door && e.on !== 'roof';
    if (!hit) await m.goTo(q.at, 'Close. Walk the last bit', { r: 4, by: 'foot' }); const pay = Math.round(GLIDE.post * (hit ? 1 : d < 90 ? 0.6 : 0.3)); m.data.paid = (m.data.paid ?? 0) + pay; m.data.hits = (m.data.hits ?? 0) + (hit ? 1 : 0); g.economy.addGoodwill?.(GOODWILL.delivery, 'The post came from above'); g.ui.notify(q.thanks, { icon: 'delivery', title: hit ? 'On the doormat' : 'Delivered, with a walk' }); await m.wait(1.5);
    if (k === POST.length - 1) m.data.result = { title: 'All delivered', sub: `${m.data.hits} of ${POST.length} on the doormat`, reward: m.data.paid as number, medal: Math.max(1, m.data.hits as number), best: m.data.hits as number, better: 'high' };
  };
  return [
    { id: 'glide-target', name: 'Down to earth', giver: 'The hill', kind: 'activity', needs: ['s02'], when, blurb: 'Take off from the foothills and land on a circle. The circle does not move, whatever you say afterwards', at, stages: [stage('Flight', target)] },
    { id: 'glide-post', name: 'Air mail', giver: 'Farm Run', kind: 'side', needs: ['s04'], when, icon: 'delivery', blurb: 'Three parcels, three doormats, no road', at, stages: POST.map((q, k) => stage(q.what, post(k))) },
  ];
}
