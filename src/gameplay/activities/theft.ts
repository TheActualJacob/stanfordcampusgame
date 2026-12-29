/** Bike recovery: somebody has taken somebody's bike. Catch them, then bring it back to its owner. */
import { GOODWILL } from '../economy/goodwill';
import { rng } from '../../core/rng';
import type { Kit } from '../engine/scene';
import type { Mission } from '../engine/pursuit';
import { stage, type ScriptDef } from '../engine/types';
import type { PlaceId } from '../places';

const SCENES: { from: PlaceId; route: PlaceId[]; owner: string; spec: string; thanks: string }[] = [
  { from: 'huang', route: ['gates', 'oval', 'memhall', 'hoover', 'quad'], owner: 'Robotics student', spec: 'ebike', thanks: 'It has a tracker. The tracker was also stolen.' },
  { from: 'tresidder', route: ['roble', 'knoll', 'flomo', 'hq', 'claw'], owner: 'Cellist', spec: 'bicycle', thanks: 'You found it. The cello is still in the basket. The cello!' },
  { from: 'evgr', route: ['evPub', 'maples', 'gsb', 'stern', 'mirrielees'], owner: 'Doctoral student', spec: 'bicycle', thanks: 'I had already written three pages about losing it.' },
  { from: 'cantor', route: ['visitor', 'memhall', 'oval', 'gates'], owner: 'Museum guard', spec: 'scooter', thanks: 'I guard things for a living. Tell nobody.' },
  { from: 'gsb', route: ['maples', 'evPub', 'wilbur', 'stern', 'hoover'], owner: 'Future consultant', spec: 'ebike', thanks: 'I would like to recommend that you were quicker. But thank you.' },
];
export function bikeRecovery(kit: Kit): ScriptDef {
  const P = kit.places, pick = () => { const n = kit.g.economy.stat('bikesRecovered'); return { s: SCENES[n % SCENES.length], r: rng('theft' + n), n }; };
  return {
    id: 'theft', name: 'Bike recovery', giver: 'Sgt. Ruddock', kind: 'side', needs: ['s04'], reward: 180, blurb: 'Thirty-nine a week, and one of them has a nice owner', at: () => P.road('safety'),
    stages: [
      stage('The call', async (m: Mission) => { const { s } = pick(); if (!m.ride) { const eb = m.car('ride', 'ebike', P.road('safety')); await m.enter(eb, 'Take the e-bike, or anything faster'); } m.banter([['Sgt. Ruddock', `${s.owner}, one ${s.spec === 'scooter' ? 'scooter' : 'bike'}, last seen leaving without them.`]]); await m.goTo(P.road(s.from), 'Get to the scene', { r: 40 }); }),
      stage('The chase', async (m: Mission) => {
        const { s, n } = pick(), at = P.road(s.from), bike = m.car('loot', s.spec, at), thief = m.person('thief', { name: 'Bike thief', seed: 'thief' + n }, at); await m.seat(thief, bike, 0); await m.chase(bike, { route: s.route.map(q => P.road(q)), speed: Math.min(bike.spec.topSpeed * 0.8, 8 + Math.min(4, n * 0.3)), text: 'Catch the bike thief', reason: 'The thief got away, ringing the bell', near: 10, hold: 4.5 });
        await m.ext(m.g.characters.alight(thief, { instant: true })); m.walk(thief, P.road(s.route[0]), { run: true }); m.dismiss('thief'); m.banter([['Bike thief', 'It was unlocked in spirit!']]);
      }),
      stage('Return', async (m: Mission) => {
        const { s, n } = pick(), at = P.road(s.from), bike = m.car('loot', s.spec, m.kerb); m.vital(bike, 'It is not a bike any more'); m.clock(m.allow([at], 4.5, 150), 'The owner bought a new one'); await m.enter(bike, 'Get on the recovered bike'); const f = P.nearFoot(at.x + 4, at.z + 4); m.person('owner', { name: s.owner, seed: s.owner + n }, f); await m.goTo(at, `Take it back to the ${s.owner.toLowerCase()}`, { by: bike, r: 9, stop: true }); m.g.economy.stat('bikesRecovered', 1); m.g.economy.addGoodwill?.(GOODWILL.returned, 'You brought it back'); const o = m.people.get('owner'); o?.play('cheer'); await m.talk([[s.owner, s.thanks]]); m.data.result = { title: 'Bike recovered', reward: 180 + Math.min(420, n * 35), medal: m.time < 200 ? 3 : m.time < 320 ? 2 : 1 };
      }),
    ],
  };
}
