/** Counting birds with Fen. The birds, and what counts as a clear look, belong to `g.wildlife.census()`. */
import type { Mission } from '../engine/pursuit';
import type { Kit } from '../engine/scene';
import { clockText } from '../engine/steps';
import { stage, type ScriptDef } from '../engine/types';

export const CENSUS = { seconds: 240, /** birds for bronze, silver, gold */ medals: [6, 14, 26], /** a kind you have not counted yet is worth this many birds more */ kind: 2, reward: [40, 120, 240, 420] };
export const censusScore = (birds: number, kinds: number) => birds + kinds * CENSUS.kind;
export function birdCensus(kit: Kit): ScriptDef {
  const { g } = kit, run = async (m: Mission) => {
    const fen = m.person('fen', { name: 'Fen', tags: ['worker', 'staff', 'old'], seed: 'fen' }, { x: m.me.x + 1.6, z: m.me.z + 0.8 }); if (m.ride) await m.leave('Get out, quietly'); await m.meet(fen, [['Fen', 'Bird count. Four minutes. Every bird once, and only if you really saw it.'], ['Fen', 'A new kind is worth more than another crow. Do not tell the crows.'], ['Fen', 'Walk. They can hear a bicycle think.']]); m.dismiss('fen');
    const W = g.wildlife; if (!W) m.fail('The birds have the day off'); const c = W.census({ birds: true }); m.own(() => void c.stop()); const time = m.meter('time', 'Time'), n = m.meter('birds', 'Points'); let left = CENSUS.seconds, was = 0, kinds = 0; m.objective('Find birds and look at them'); m.hint = { kind: 'census' };
    await m.until(dt => { left -= dt; const s = censusScore(c.total, c.kinds), goal = CENSUS.medals.find(q => q > s) ?? CENSUS.medals[2]; time.set(clockText(left), left / CENSUS.seconds, left < 20); n.set(`${s} of ${goal}`, Math.min(1, s / goal)); if (c.total > was) { g.audio.play('collect', { volume: 0.4 }); if (c.kinds > kinds) { const id = Object.keys(c.counts).at(-1)!; g.ui.notify(`${W.kinds().find(k => k.id === id)?.name ?? 'Somebody new'}, first of the day`, { icon: 'camera' }); } was = c.total; kinds = c.kinds; } return left <= 0; });
    time.done(); n.done(); const s = censusScore(c.total, c.kinds), medal = CENSUS.medals.filter(q => s >= q).length; g.economy.stat('birds', c.total); m.data.result = { title: medal === 3 ? 'A very good count' : medal ? 'Counted' : 'A quiet day', sub: `${c.total} birds, ${c.kinds} kinds. ${medal === 3 ? 'Fen wrote it down twice' : medal ? 'Fen wrote it down' : 'They saw you first'}`, reward: CENSUS.reward[medal], medal, best: s, better: 'high' };
  };
  return { id: 'census', name: 'Head count', giver: 'Fen', kind: 'activity', needs: ['s02'], when: () => !!g.wildlife && g.env.night < 0.5, icon: 'search', blurb: 'Four minutes, every bird once. Early is best, and so is walking', at: () => kit.places.foot('cactus'), stages: [stage('Count', run)] };
}
