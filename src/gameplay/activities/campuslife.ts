/**
 * Campus life: something is on most of the day. A market in the morning, a picnic at noon, a concert or a film in the evening, and a party whenever it rains.
 * Each builds a small scene and a crowd while the player is near, and has one job to help with.
 */
import type { CharacterAction } from '../../core/types';
import { GOODWILL } from '../economy/goodwill';
import { Mission } from '../engine/pursuit';
import type { Kit, Prop } from '../engine/scene';
import type { ThingKind } from '../engine/things';
import { stage, type ScriptDef } from '../engine/types';
import { dist, headingTo, type XZ } from '../places';

interface Job { name: string; blurb: string; carry: ThingKind; tint?: number; n: number; take: string; give: string; text: string; lines: string[]; done: string; reward: number }
export interface LifeEvent { id: string; name: string; /** middle of about 11 m of open ground, checked against every planted tree */ x: number; z: number; /** hours */ from: number; to: number; /** 0 or 1: every other day. Left out: every day */ odd?: 0 | 1; rain?: boolean; news: string; build(m: Mission, c: XZ): void; crowd: number; acts: CharacterAction[]; /** how the crowd stands: in a ring, or in rows in front of something */ rows?: boolean; sound: string; job: Job }
const ring = (c: XZ, n: number, r: number, a0 = 0): XZ[] => Array.from({ length: n }, (_, i) => ({ x: c.x + Math.cos(a0 + (i / n) * 6.283) * r, z: c.z + Math.sin(a0 + (i / n) * 6.283) * r }));

export const EVENTS: LifeEvent[] = [
  { id: 'market', name: 'Market morning', x: 2, z: 330, from: 8, to: 12.5, news: 'Market morning on White Plaza. Eleven kinds of tomato, one kind of queue', crowd: 9, acts: ['talk', 'pickup', 'idleLook', 'laugh'], sound: 'crowd.murmur', build: (m, c) => { for (const [i, p] of ring(c, 5, 9).entries()) { m.prop('stall', p, { heading: headingTo(p, c) + Math.PI / 2, tint: 0x8a5a34 }); m.prop(i % 2 ? 'crate' : 'flowers', p, { up: 0.965 }); } for (const [i, p] of ring(c, 5, 11.4, 0.5).entries()) m.place(['crate', 'pallet', 'planter_bowl', 'crate', 'hay_bale'][i], p, i * 1.1); },
    job: { name: 'Eleven kinds of tomato', blurb: 'Five crates are at the wrong end of the market', carry: 'crate', n: 5, take: 'Take a crate', give: 'Put it on the stall', text: 'Carry the crates to the stalls', lines: ['Careful, those ones bruise if you look at them.', 'You have the arms of a farmer. A young one.', 'Take a tomato. Take two. Please take them all.'], done: 'Everything is where it can be sold', reward: 150 } },
  { id: 'picnic', name: 'Game-day picnic', x: 861.7, z: -249.8, from: 12.5, to: 16.5, odd: 0, news: 'Game-day picnic by the pavilion. Nobody knows who is playing', crowd: 10, acts: ['sit', 'laugh', 'drink', 'cheer'], sound: 'crowd.murmur', build: (m, c) => { for (const p of ring(c, 5, 6)) m.prop('rug', p, { heading: p.x }); for (const p of ring(c, 2, 2.1)) m.place('picnic_table', p, Math.PI / 2); m.place('bbq_grill', { x: c.x, z: c.z - 7.5 }, Math.PI / 2); m.place('waste_bin', { x: c.x + 1.4, z: c.z - 7.5 }); },
    job: { name: 'Six people, six burritos', blurb: 'They ordered an hour ago. They are being brave about it', carry: 'bag', n: 6, take: 'Take a burrito', give: 'Hand it over', text: 'Hand out the burritos', lines: ['You came. We had started looking at the grass.', 'Which one is mine? It does not matter. This one is mine.', 'Sit down! There is room. There is not, but sit down.'], done: 'Six burritos, six quiet minutes', reward: 160 } },
  { id: 'fair', name: 'Club fair', x: 2, z: 330, from: 12.5, to: 16.5, odd: 1, news: 'Club fair on White Plaza. There is a club for that. There is also a club against it', crowd: 11, acts: ['talk', 'point', 'laugh', 'clap'], sound: 'crowd.murmur', build: (m, c) => { const T = ['Napping\nSociety', 'Extreme\nIroning', 'Cloud\nSpotters', 'Unfinished\nNovels', 'Soup']; for (const [i, p] of ring(c, 5, 9).entries()) { m.prop('table', p, { heading: headingTo(p, c) + Math.PI / 2 }); const q = { x: c.x + (p.x - c.x) * 1.15, z: c.z + (p.z - c.z) * 1.15 }; m.prop('board', q, { heading: headingTo(q, c), text: T[i] }); const t = { x: c.x + (p.x - c.x) * 1.42, z: c.z + (p.z - c.z) * 1.42 }; m.place('tent', t, headingTo(t, c)); } },
    job: { name: 'One flyer each', blurb: 'The Napping Society has six flyers left and nobody awake', carry: 'note', tint: 0x9ed0dd, n: 6, take: 'Take a flyer', give: 'Offer a flyer', text: 'Hand out the flyers', lines: ['Is there a meeting? Oh, you sleep through it. I see.', 'I am in nine clubs. This one sounds restful.', 'It is blank on the back. I like that.'], done: 'Membership has doubled. They will hear about it when they wake up', reward: 150 } },
  { id: 'dance', name: 'Dance lesson', x: -327.6, z: -85.2, from: 17, to: 20.5, odd: 0, news: 'Free dance lesson by the engineering quad. Step one is turning up', crowd: 10, acts: ['dance', 'dance', 'laugh', 'dance'], sound: 'crowd.murmur', build: (m, c) => { m.prop('table', { x: c.x + 8, z: c.z }, { heading: Math.PI / 2 }); for (const p of ring(c, 6, 8.5)) m.place('cone', p); },
    job: { name: 'Left foot, other left foot', blurb: 'Six beginners need a cup of courage. It is lemonade', carry: 'cup', tint: 0xf2e27a, n: 6, take: 'Take a lemonade', give: 'Hand it over', text: 'Hand out the lemonade', lines: ['I have two left feet and they have met.', 'One, two, three, sorry. One, two, sorry.', 'I think I just did it. Did you see? Nobody saw.'], done: 'Everybody danced. Some of them on purpose', reward: 160 } },
  { id: 'concert', name: 'Concert on the lawn', x: 314, z: -588, from: 17, to: 20.5, odd: 1, news: 'Concert on the grass at seven. The band has rehearsed one of the songs', crowd: 12, acts: ['dance', 'cheer', 'clap', 'dance'], rows: true, sound: 'crowd.sport', build: (m, c) => { m.prop('stage', { x: c.x, z: c.z - 9 }, { heading: Math.PI / 2 }); for (const x of [-2, 0, 2]) m.person('band' + x, { name: 'The band', seed: 'band' + x }, { x: c.x + x, z: c.z - 6.2, heading: Math.PI / 2 }).play('dance', { hold: true }); },
    job: { name: 'Front row', blurb: 'The front row has been dancing for two hours and has not had water for three', carry: 'bottle', n: 6, take: 'Take a bottle', give: 'Hand it over', text: 'Bring the front row some water', lines: ['WHAT? Oh. THANK YOU!', 'You are the best band. No. The best person.', 'I have lost a shoe and I have never been happier.'], done: 'The front row can feel its feet again', reward: 170 } },
  { id: 'film', name: 'Film night', x: 34, z: -307, from: 20.5, to: 24, odd: 0, news: 'Film night on the Oval. It is the one with the horse', crowd: 11, acts: ['sit', 'sit', 'laugh', 'sit'], rows: true, sound: 'crowd.murmur', build: (m, c) => { m.prop('screen', { x: c.x, z: c.z - 11 }, { heading: Math.PI / 2 }); for (const p of ring(c, 6, 5)) m.prop('rug', p, { heading: p.z }); },
    job: { name: 'Quietly, with popcorn', blurb: 'Popcorn for six, during the sad part', carry: 'cup', tint: 0xf2c53d, n: 6, take: 'Take some popcorn', give: 'Pass it along', text: 'Hand out popcorn without standing in front of the horse', lines: ['Shh. Thank you. Shh.', 'Does the horse make it? Do not tell me. Does it?', 'You are in front of the horse.'], done: 'The horse made it. So did the popcorn', reward: 170 } },
  { id: 'stars', name: 'Stargazing', x: 10, z: -223, from: 20.5, to: 24, odd: 1, news: 'Stargazing on the Oval. Bring a blanket and lower your voice', crowd: 8, acts: ['point', 'sit', 'idleLook', 'sit'], sound: 'crowd.murmur', build: (m, c) => { for (const p of ring(c, 5, 5)) m.prop('rug', p, { heading: p.x }); },
    job: { name: 'Cold, with a view', blurb: 'Six people are looking up and shivering', carry: 'scarf', n: 6, take: 'Take a scarf', give: 'Hand it over', text: 'Hand out the scarves', lines: ['That one is a planet. Or a plane. It is a plane.', 'Thank you. The universe is lovely, but it is not heated.', 'Lie down for a minute. It gets bigger.'], done: 'Warm necks, all pointing up', reward: 160 } },
  { id: 'rain', name: 'Rain party', x: -126.5, z: 367.3, from: 0, to: 24, rain: true, news: 'It is raining, so there is a party at Tresidder. That is the whole rule', crowd: 10, acts: ['dance', 'laugh', 'dance', 'cheer'], sound: 'crowd.murmur', build: (m, c) => { for (const p of ring(c, 4, 6)) m.prop('umbrella', p); },
    job: { name: 'Umbrella diplomacy', blurb: 'Six people are pretending they like it', carry: 'umbrella', n: 6, take: 'Take an umbrella', give: 'Offer the umbrella', text: 'Hand out umbrellas', lines: ['I was enjoying it. I was. Give me that.', 'We could share. We should have shared an hour ago.', 'My notes are soup.'], done: 'Six dry people and one wet hero', reward: 170 } },
];
export const LIFE = { near: 150, gone: 210 };

export class CampusLife {
  now: LifeEvent | null = null; private m: Mission | null = null; private day = 0; private last = -1; private t = 0; private hum: { stop(fade?: number): void } | null = null; private told = '';
  constructor(private kit: Kit) {}
  spot(e: LifeEvent): XZ { return { x: e.x, z: e.z }; }
  /** What is on at this hour. Rain wins. */
  at(hour: number, rain: boolean, day = this.day): LifeEvent | null { return EVENTS.find(e => (rain ? !!e.rain : !e.rain && hour >= e.from && hour < e.to && (e.odd === undefined || e.odd === day % 2))) ?? null; }
  update(dt: number) {
    this.m?.update(dt); if ((this.t += dt) < 0.5) return; this.t = 0; const { env, player } = this.kit.g; if (this.last >= 0 && env.tod < this.last - 12) this.day++; this.last = env.tod;
    const e = this.at(env.tod, env.weather === 'rain'); if (e !== this.now) { this.stop(); this.now = e; if (e) { this.kit.state.touch(); const key = e.id + this.day; if (this.kit.state.d.done.s01 && this.told !== key && dist(player.pos, this.spot(e)) < 900) { this.told = key; this.kit.mail.post(e.news, { icon: 'activity', title: e.name }); } } } if (!e) return;
    const d = dist(player.pos, this.spot(e)); if (!this.m && d < LIFE.near) this.begin(e); else if (this.m && d > LIFE.gone) this.stop();
  }
  private begin(e: LifeEvent) {
    const m = (this.m = new Mission(this.kit)), c = this.spot(e); m.background = 'life:'; m.blip(c, { icon: 'activity', label: e.name, color: '#dda0cf', edge: false }); e.build(m, c); const places = e.rows ? Array.from({ length: e.crowd }, (_, i) => ({ x: c.x - 4.5 + (i % 4) * 3 + (i % 2) * 0.6, z: c.z - 1 + Math.floor(i / 4) * 2.4 })) : m.around(c, e.crowd, 3, 9, 'life' + e.id), look = e.rows ? { x: c.x, z: c.z - 9 } : c;
    for (const [i, p] of places.entries()) { const q = m.person('fan' + i, { name: 'Guest', seed: e.id + i }, p); const h = headingTo(p, look), act = e.acts[i % e.acts.length]; q.face(h); q.play(act, { hold: true }); if (act === 'sit') m.prop('stool', { x: p.x - Math.cos(h) * 0.32, z: p.z - Math.sin(h) * 0.32 }); } const at = m.v3(c, 1.5); this.hum = this.kit.g.audio.play(e.sound, { pos: at, loop: true, volume: 0.7 });
  }
  stop() { this.hum?.stop(1); this.hum = null; this.m?.close(); this.m = null; }

  /** One job per event: carry things from a table to people. */
  jobs(): ScriptDef[] {
    const { g } = this.kit; return EVENTS.map((e): ScriptDef => {
      const c = this.spot(e), j = e.job, run = async (m: Mission) => {
        if (m.ride) await m.leave('Get out and lend a hand'); const table = m.around(c, 1, 13, 17, 'table' + e.id)[0]; m.prop('table', table); const pile: Prop[] = Array.from({ length: Math.min(4, j.n) }, (_, i) => m.prop(j.carry, { x: table.x - 0.55 + i * 0.36, z: table.z }, { up: 0.8, tint: j.tint })), to = m.around(c, j.n, 4, 10, 'give' + e.id).map((p, i) => { if (j.carry === 'crate') { m.prop('table', p, { heading: i }); return { p, who: null }; } const who = m.person('need' + i, { name: 'Guest', seed: 'need' + e.id + i }, p); who.play('wave', { hold: true }); return { p, who }; });
        for (let left = j.n; left > 0; left--) { await m.pick([{ at: table, label: j.take, item: 0 }], `${j.text} (${left} left)`); const it = m.prop(j.carry, table, { tint: j.tint }); if (left <= pile.length) pile.pop()?.remove(); it.hold(g.player.char); const q = await m.pick(to.map(t => ({ at: t.p, label: j.give, item: t })), `${j.text} (${left} left)`); it.hold(null); if (q.who) { it.remove(); q.who.stopAction(); q.who.play('cheer'); } else it.put(q.p, { up: 0.8 }); to.splice(to.indexOf(q), 1); m.sound('checkpoint'); if (left % 2 === 0) m.banter([[q.who ? 'Guest' : 'Stallholder', j.lines[(j.n - left) % j.lines.length]]]); }
        g.economy.stat('lifeJobs', 1); g.economy.addGoodwill?.(GOODWILL.tidy, `You helped at ${e.name.toLowerCase()}`); const medal = m.time < 25 * j.n ? 3 : m.time < 45 * j.n ? 2 : 1; m.data.result = { title: 'Lovely', sub: j.done, reward: j.reward + medal * 25, medal, best: Math.round(m.time), better: 'low' };
      };
      return { id: 'life-' + e.id, name: j.name, giver: e.name, kind: 'activity', needs: ['s01'], when: () => this.now === e, blurb: j.blurb, at: () => c, stages: [stage('Help', run)] };
    });
  }
}
