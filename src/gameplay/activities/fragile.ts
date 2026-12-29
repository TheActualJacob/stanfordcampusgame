/** Handle with care: one awkward thing at a time, standing on the vehicle for real. What arrives decides the pay. */
import { rng } from '../../core/rng';
import { GOODWILL } from '../economy/goodwill';
import { LOADS, type LoadKind } from '../engine/load';
import type { Mission } from '../engine/pursuit';
import type { Kit, Line } from '../engine/scene';
import { stage, type ScriptDef } from '../engine/types';
import { dist, PLACES, type PlaceId } from '../places';
import { routeLength } from '../routes';

const ORDER: LoadKind[] = ['boxes', 'soup', 'fish', 'cake', 'balloons'];
export const CARE = { base: 150, perMetre: 0.12, medals: [0.4, 0.65, 0.86] };
const TALK: Record<LoadKind, { brief: Line[]; best: string; fine: string; poor: string }> = {
  boxes: { brief: [['Dot', 'Eight boxes. The person who stacked them has a degree in something else.']], best: 'All eight, still in order. They took a photo.', fine: 'They counted the boxes. Then they counted the road.', poor: 'They asked where the rest of the tower is. It is a trail now.' },
  soup: { brief: [['Dot', 'Soup. The lids are on back order. Drive like you are carrying soup.']], best: 'Full to the brim. Somebody cried a little.', fine: 'It is more of a stew now. They like stew.', poor: 'Four warm bowls and a warm vehicle.' },
  fish: { brief: [['Dot', 'His name is Steady. It is not a description. No sudden stops, and please do not honk.']], best: 'Steady did a small loop. That is applause.', fine: 'Steady would like a moment.', poor: 'Steady is hiding behind the little castle. There is no little castle.' },
  cake: { brief: [['Dot', 'Three floors of wedding cake. The couple is calm. The cake is not.']], best: 'They cried at the cake before they cried at each other.', fine: 'They turned the good side to the camera.', poor: 'They are calling it deconstructed.' },
  balloons: { brief: [['Dot', 'Forty balloons for a surprise party. If you go too fast it will be a surprise for somebody else.']], best: 'Forty. They counted, because they are that kind of person.', fine: 'A good crowd of balloons. Some are travelling.', poor: 'They received a bag, and a view.' },
};
const DROPS: PlaceId[] = ['wilbur', 'stern', 'mirrielees', 'evgr', 'tresidder', 'roble', 'flomo', 'lawSchool', 'gsb', 'huang', 'gates', 'bing', 'visitor', 'knoll', 'elliott', 'maples'];

export function fragileRun(kit: Kit): ScriptDef {
  const P = kit.places, run = async (m: Mission) => {
    const { g } = kit, eco = g.economy, n = eco.stat('careRuns'), id = ORDER[n % ORDER.length], say = TALK[id], r = rng('care' + n), s = P.road('hq'); if (!m.ride) await m.enter(m.car('van', 'utility', s), 'Get in the cart, or bring something steadier');
    const v = m.ride!, from = { x: m.me.x, z: m.me.z }, far = DROPS.filter(q => { const d = dist(P.road(q), from); return d > 450 && d < 1300; }), to = r.pick(far), b = P.road(to), len = routeLength(g.map, from, b); m.vital(v); m.help('Watch the cargo. Gentle on the bends, gentler on the brakes'); m.banter(say.brief);
    await m.until(() => m.pace < 1); const l = m.load(v, id), clock = m.clock(60 + len / 5, 'They have stopped waiting and started a petition'); m.sound('pickup'); const who = m.customer(b, 'Somebody expectant'); await m.goTo(b, `Take ${LOADS[id].pickup} to ${PLACES[to].name}`, { by: v, r: 11, stop: true, icon: 'delivery' }); clock.stop();
    const q = l.value; if (q > 0.3) who.take(); else who.leave(); await m.wait(1.8); const pay = Math.round((CARE.base + len * CARE.perMetre) * LOADS[id].perDollar * q), medal = CARE.medals.filter(k => q >= k).length; eco.stat('careRuns', 1); if (q > 0.85) { eco.stat('fragileOrders', 1); eco.addGoodwill?.(GOODWILL.delivery * 2.5, 'It arrived in one piece'); }
    m.data.result = { title: medal === 3 ? 'Not a scratch' : medal ? 'Delivered' : 'Delivered, mostly', sub: medal === 3 ? say.best : q > 0.5 ? say.fine : say.poor, reward: pay, medal, best: Math.round(q * 100), better: 'high' };
  };
  return { id: 'fragile', name: 'Handle with care', giver: 'Dot', kind: 'side', needs: ['s02'], blurb: 'One awkward thing at a time. What arrives is what you are paid for', at: () => P.road('hq'), stages: [stage('Carry', run)] };
}
