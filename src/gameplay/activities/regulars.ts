/**
 * People who order again. One of them writes now and then; you fetch the thing, bring it, and hear how their story goes on. In between they turn up around
 * campus by the hour, order during shifts, remember how the last delivery went, and tell you about each other. The people themselves are in story/regulars.ts.
 */
import * as THREE from 'three';
import { MASK } from '../../core/mapdata';
import { rng, type Rng } from '../../core/rng';
import type { Character } from '../../core/types';
import { GOODWILL } from '../economy/goodwill';
import { hasKit, KIT_FX, kitTips } from '../economy/kit';
import { Mission } from '../engine/pursuit';
import type { Kit, Line, Person } from '../engine/scene';
import type { MissionEngine } from '../engine/missions';
import { stage, type ScriptDef } from '../engine/types';
import { playful } from '../peace';
import { dist, headingTo, type PlaceId, type XZ } from '../places';
import { routeLength } from '../routes';
import type { Mood } from '../state';
import { EXTRAS, REGULARS, type Beat, type Haunt, type Regular } from '../story/regulars';

export const CALLING = { /** seconds of free time before somebody writes: after the first mission, after a mission, after a delivery */ first: 20, mission: 30, again: 70, pay: 34, perMetre: 0.055, tip: 0.7, /** seconds per metre of route, and on top */ patience: [0.19, 70] as const, /** how close somebody has to be to be there */ near: 105, gone: 140, /** share of the orders in a shift that come from people you know */ shift: 0.35 };
const within = (h: number, [a, b]: readonly [number, number]) => (a < b ? h >= a && h < b : h >= a || h < b);
export const byId = (id: string) => REGULARS.find(r => r.id === id);

export class Regulars {
  private wait = CALLING.first; private t = 0; private scene: Mission; private here = new Map<string, () => void>(); private spots = new Map<string, XZ>(); private busy = new Set<string>(); private comet: THREE.Mesh | null = null;
  constructor(private kit: Kit, private engine: MissionEngine) {
    this.scene = this.stageFor(); kit.g.events.on('missionEnd', e => { const d = engine.defs.get(e.id); this.wait = Math.max(this.wait, e.id === 'regular' ? CALLING.again : d?.kind === 'story' ? CALLING.mission : 12); });
  }
  private stageFor() { const m = new Mission(this.kit); m.background = 'reg:'; return m; }
  private get d() { return this.kit.state.d.people; }

  // ── who and where ──
  known(id: string) { return this.d.known.includes(id); }
  /** Deliveries made to somebody. */ count(id: string) { return this.d.n[id] ?? 0; }
  finished(r: Regular) { return this.count(r.id) >= r.beats.length; }
  mood(id: string): Mood | null { return this.d.last[id] ?? null; }
  person(id: string): Person & { name: string } { const r = byId(id), e = EXTRAS[id]; return r ? { name: r.name, look: r.look, seed: r.id } : { name: e?.name ?? id, look: e?.look, seed: id }; }
  /** Where they stand at a place: open ground a few steps from the path, never in the road, a tree or somebody's story. */
  spot(id: string, place: PlaceId): XZ {
    const key = id + ':' + place, old = this.spots.get(key); if (old) return old; const { places: P, g, sight } = this.kit, m = g.map, c = P.foot(place), r = rng('stand:' + key), h = m.height(c.x, c.z); let best: XZ = c;
    for (let i = 0; i < 160; i++) { const a = r() * Math.PI * 2, d = 6 + r() * (i > 100 ? 40 : i > 45 ? 16 : 7), p = { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d }; if (!P.open(p.x, p.z, 1.6) || m.onEdge(p.x, p.z, MASK.street, 0.8) || m.onEdge(p.x, p.z, MASK.drive, 0.8) || Math.abs(m.height(p.x, p.z) - h) > 1.6 || m.areasAt(p.x, p.z).some(q => /water|pool|fountain|flowerbed/.test(q.kind)) || !playful(m, p, 10) || !sight.free(p, 1.1) || [...this.spots.values()].some(q => dist(q, p) < 3)) continue; best = p; break; }
    if (sight.ready || typeof document === 'undefined') this.spots.set(key, best); return best;
  }
  /** Where somebody is at this hour: at one of their places, or at home. */
  whereabouts(r: Regular, h = this.kit.g.env.tod): { at: XZ; haunt: Haunt | null } { const q = this.count(r.id) ? r.haunts.find(e => within(h, e.hours)) ?? null : null; return { at: this.spot(r.id, q?.at ?? r.home), haunt: q }; }
  meet(id: string, quiet = false) { const r = byId(id); if (!r || this.known(id)) return; this.d.known.push(id); this.kit.state.touch(); if (!quiet) this.kit.mail.post(r.what, { icon: 'person', title: `You know about ${r.name} now` }); }

  // ── somebody writes ──
  get now(): { r: Regular; b: Beat; k: number } | null { const r = this.d.next ? byId(this.d.next) : undefined, k = r ? this.count(r.id) : 0; return r && r.beats[k] ? { r, b: r.beats[k], k } : null; }
  /** Who writes next: the one who has waited longest, of those who are awake. */
  private pick(): Regular | null { const h = this.kit.g.env.tod, l = REGULARS.filter(r => this.known(r.id) && !this.finished(r) && (!r.beats[this.count(r.id)].hours || within(h, r.beats[this.count(r.id)].hours!))); return l.sort((a, b) => (this.d.turn[a.id] ?? 0) - (this.d.turn[b.id] ?? 0))[0] ?? null; }
  private write() { const r = this.pick(); if (!r) { this.wait = 30; return; } this.d.next = r.id; this.d.turn[r.id] = Math.max(0, ...Object.values(this.d.turn)) + 1; this.kit.state.touch(); this.kit.mail.post(r.beats[this.count(r.id)].ask, { icon: 'chat', title: r.name }); }

  update(dt: number) {
    this.scene.update(dt); this.sky(); if ((this.t += dt) < 0.5) return; const step = this.t; this.t = 0; const { g, state } = this.kit, free = !this.engine.run && !this.engine.hold && !this.kit.mail.party && !g.wanted.stars && !g.player.locked && this.kit.titleT <= 0;
    for (const r of REGULARS) if (r.from && state.d.done[r.from] && !this.known(r.id)) this.meet(r.id, true);
    if (free && this.d.known.length && !this.now && (this.wait -= step) <= 0) { this.write(); this.wait = CALLING.again; }
    this.around();
  }
  /** Put people where they are at this hour, while the player is near. */
  private around() {
    const { g } = this.kit, me = g.player.pos, on = !g.interiors.current; for (const r of REGULARS) {
      const have = this.here.get(r.id), w = on && this.known(r.id) && !this.busy.has(r.id) ? this.whereabouts(r) : null, d = w ? dist(w.at, me) : 1e9; if (have) { const c = this.scene.people.get(r.id); if (!w || !c || dist(c.pos, me) > CALLING.gone || (dist(c.pos, w.at) > 6 && dist(c.pos, me) > 45)) { have(); this.here.delete(r.id); } continue; }
      if (w && d < CALLING.near && this.here.size < 4) this.here.set(r.id, this.appear(r, w.at, w.haunt));
    }
  }
  private appear(r: Regular, at: XZ, haunt: Haunt | null): () => void {
    const m = this.scene, { g, places } = this.kit, face = headingTo(at, places.foot(haunt?.at ?? r.home)), c = m.person(r.id, this.person(r.id), { ...at, heading: face }), act = haunt?.act ?? r.habit, offs: (() => void)[] = []; if (act === 'study' || act === 'sit') { const seat = m.seated(c, act, at, face); offs.push(() => seat.remove()); } else c.play(act, { hold: true }); const two = r.second && !haunt ? m.person(r.id + '2', { name: r.second.name, look: r.second.look, seed: r.second.name }, { x: at.x + Math.cos(face + 1.6) * 1.5, z: at.z + Math.sin(face + 1.6) * 1.5, heading: face + 0.6 }) : null; two?.play('idleLook', { hold: true });
    let k = 0; const p = c.pos.clone().setY(c.pos.y + 0.6), say = () => {
      const day = `${(g.env as { day?: number }).day ?? 0}.${Math.floor(g.env.tod / 8)}`, first = this.d.greeted[r.id] !== day, mood = this.mood(r.id), pool = [...(haunt ? [haunt.line] : []), ...(mood && !k ? [r[mood]] : []), ...r.small]; k++; c.face(headingTo(c.pos, g.player.pos)); const said = this.kit.voice.tell(r.name, pool); c.play(said && !(first && k === 1) ? 'talk' : 'wave');
      if (first) { this.d.greeted[r.id] = day; this.kit.state.touch(); g.economy.addGoodwill?.(1, `You stopped to say hello`); g.economy.stat('hellos', 1); }
    };
    offs.push(g.interact.add({ pos: p, r: 2.8, priority: 0, label: () => (this.engine.run || this.kit.mail.party || g.player.vehicle ? null : `Say hello to ${r.name}`), use: say }));
    if (r.id === 'mabel' && this.finished(r) && haunt?.at === 'claw') offs.push(this.stand(m, at));
    return () => { for (const f of offs) f(); m.dropPerson(r.id); if (two) m.dropPerson(r.id + '2'); };
  }
  /** Mabel's stand, once it is open: one free cup of something cold, for as long as she is there. */
  private stand(m: Mission, at: XZ): () => void { const { g } = this.kit, q = { x: at.x + 1.7, z: at.z + 0.4 }, props = [m.prop('table', q), m.prop('cup', q, { up: 0.8, tint: 0xf2e27a }), m.prop('board', { x: at.x + 2.9, z: at.z + 0.4 }, { text: 'Lemonade, a nickel' })], off = g.interact.add({ pos: m.v3(q, 0.5), r: 2.2, priority: 1, label: () => (g.player.vehicle || this.kit.mail.party ? null : 'A cup of lemonade'), use: () => { const c = g.player.char; c.play('drink'); c.health = Math.min(100, c.health + 20); c.stamina = 1; g.audio.play('pickup', { volume: 0.5 }); this.kit.voice.tell('Mabel', ['It is a nickel. I have never once asked for it.', 'Another one? I like you. Drink slowly, it bites.', 'That is my last clean cup. It was my last clean cup an hour ago too.'], 3000); } }); return () => { off(); for (const p of props) p.remove(); }; }

  // ── the delivery ──
  /** During a shift: an order from somebody you know, if somebody is due. */
  guest(r: Rng): { r: Regular; item: string; at: XZ } | null { if (r() > CALLING.shift) return null; const l = REGULARS.filter(q => this.known(q.id) && this.count(q.id) > 0 && !this.busy.has(q.id) && dist(this.kit.places.foot(q.home), this.kit.g.player.pos) < 1300); if (!l.length) return null; const q = r.pick(l); return { r: q, item: r.pick(q.fav), at: this.spot(q.id, q.home) }; }
  /** Busy people are not standing around somewhere else at the same time. */
  hold(id: string, on: boolean) { if (on) { this.busy.add(id); this.here.get(id)?.(); this.here.delete(id); } else this.busy.delete(id); }
  /** How a delivery went, for the next time they see you. */
  remember(id: string, mood: Mood) { this.d.last[id] = mood; this.kit.state.touch(); }

  script(): ScriptDef {
    const self = this, { g, places: P } = this.kit, idle = P.apart(P.foot('hq'), P.feet, 14), none = () => idle; let door: { key: string; at: XZ } | null = null;
    const from = (): XZ => { const n = this.now; if (!n) return none(); const key = n.r.id + n.k; if (door?.key !== key) door = { key, at: P.apart(P.foot(n.b.from), P.feet, 6) }; return door.at; };
    const run = async (m: Mission) => {
      const n = self.now; if (!n) m.fail('Nobody is waiting'); const { r, b, k } = n, eco = g.economy, target = b.who ?? r.id, place = b.to ?? (b.who ? byId(b.who)?.home ?? r.home : r.home), cast = [...new Set([target, ...(b.with ?? [])])]; for (const id of cast) { self.hold(id, true); m.own(() => self.hold(id, false)); }
      m.sound('pickup'); g.ui.notify(`${b.item[0].toUpperCase()}${b.item.slice(1)}, for ${self.person(target).name}`, { icon: 'delivery', title: 'Picked up' }); if (b.load && !m.ride) await m.enter(m.car('cart', 'utility', P.road(b.from)), 'Take the cart. This one is heavy'); const load = b.load ? (await m.until(() => m.pace < 1), m.load(m.ride!, b.load)) : null;
      const at = self.spot(target, place), len = routeLength(g.map, m.me, at), full = (CALLING.patience[1] + len * CALLING.patience[0]) * (hasKit(g, 'bag') ? KIT_FX.warm : 1); let left = full; const warm = m.meter('warm', 'In good time'); m.every(dt => { if (m.inScene) return; left -= dt; warm.set(left > 0 ? `${Math.ceil(left)} s` : 'a bit late', Math.max(0, left / full), left < 15); });
      // everybody who is there, long before the player sees them
      const people = new Map<string, Character>(), add = (id: string, p: XZ, i: number) => { const q = self.person(id), h = headingTo(p, P.foot(place)), c = m.person('reg-' + id, q, { ...p, heading: h }); people.set(q.name, c); const habit = byId(id)?.habit ?? 'idleLook'; if (habit === 'study' || habit === 'sit') m.seated(c, habit, p, h); else c.play(habit, { hold: true }); const two = byId(id)?.second; if (two) { const e = m.person('reg-' + id + '2', { name: two.name, look: two.look, seed: two.name }, { x: p.x + Math.cos(h + 1.5) * 1.4, z: p.z + Math.sin(h + 1.5) * 1.4, heading: h }); people.set(two.name, e); } void i; };
      cast.forEach((id, i) => add(id, i ? { x: at.x + Math.cos(i * 1.9 + 1) * 1.9, z: at.z + Math.sin(i * 1.9 + 1) * 1.9 } : at, i)); if (b.comet) self.light(true, m);
      const name = self.person(target).name, first = b.lines.find(l => l[0] !== 'you' && people.has(l[0]))?.[0] ?? name, face = people.get(first) ?? people.get(name)!; await m.goTo(at, `Bring ${b.item} to ${name}`, { r: load ? 11 : 9, by: 'any', stop: !!load, icon: 'delivery' }); for (const c of people.values()) c.play('wave'); if (m.ride) await m.leave(`Get out and bring it to ${name}`); await m.goTo(() => face.pos, `Hand it to ${first}`, { r: 3.2, by: 'foot', icon: 'delivery' });
      const cond = load ? load.value : 1, mood: Mood = cond < 0.65 ? 'hurt' : left < 0 ? 'late' : 'good'; warm.done(); const old = self.mood(r.id), lines: Line[] = [...(k > 0 && old && target === r.id ? [[r.name, r[old]] as const] : []), ...b.lines]; if (b.sound) m.sound(b.sound, face.pos); if (b.prop) { const it = m.prop(b.prop, m.me); it.hold(face); }
      await m.meet(face, lines); self.remember(r.id, mood); self.d.n[r.id] = k + 1; self.d.next = null; eco.stat('regularOrders', 1); eco.stat('orders', 1); eco.addGoodwill?.(GOODWILL.delivery * 2, `${r.name} was glad to see you`);
      const last = k + 1 >= r.beats.length, base = Math.round((CALLING.pay + len * CALLING.perMetre) * (1 + k * 0.15)), tip = Math.round(base * CALLING.tip * Math.max(0, left / full) * cond * kitTips(g)); if (last) { eco.own('gift:' + r.id); g.fx.burst('stars', m.v3(m.me, 1.6), { count: 24 }); } if (b.meets) self.meet(b.meets); self.kit.state.commit();
      m.data.result = { title: last ? r.gift.name : r.name, sub: last ? `From ${r.name}. It is on your shelf` : { good: 'Right on time', late: 'A little late, and forgiven', hurt: 'It had a rough ride' }[mood], reward: base + tip + (last ? 150 : 0), medal: mood === 'good' ? 3 : mood === 'late' ? 2 : 1 };
    };
    return { id: 'regular', get name() { const n = self.now; return n ? `${n.r.name}: ${n.b.item}` : 'Somebody you know'; }, get giver() { return self.now?.r.name ?? 'Farm Run'; }, get blurb() { return self.now?.b.ask ?? 'Nobody has written yet'; }, kind: 'delivery', icon: 'person', needs: ['s01'], when: () => !!self.now, moves: true, at: from, stages: [stage('Bring it', run)] };
  }

  // ── the comet ──
  private light(on: boolean, m?: Mission) {
    if (!on) { this.comet?.removeFromParent(); this.comet?.geometry.dispose(); (this.comet?.material as THREE.MeshBasicMaterial | undefined)?.map?.dispose(); (this.comet?.material as THREE.Material | undefined)?.dispose(); this.comet = null; return; } if (this.comet) return;
    const W = 128, H = 32, px = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x / W, v = (y - H / 2 + 0.5) / (H / 2), head = Math.exp(-(((u - 0.93) * 26) ** 2 + (v * 3.2) ** 2)), wide = 0.08 + (0.93 - u) * 0.75, tail = u < 0.93 ? Math.exp(-((v / wide) ** 2) * 2) * u ** 1.8 * 0.55 : 0, a = Math.min(1, head * 1.5 + tail), i = (y * W + x) * 4; px[i] = 235; px[i + 1] = 240; px[i + 2] = 255; px[i + 3] = a * 255; }
    const map = new THREE.DataTexture(px, W, H); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true; this.comet = new THREE.Mesh(new THREE.PlaneGeometry(260, 65), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); this.comet.name = 'comet'; this.comet.frustumCulled = false; this.kit.g.scene.add(this.comet); m?.own(() => this.light(false));
  }
  /** Far away: it keeps its place in the sky, over the ridge to the southwest. */
  private sky() { const o = this.comet; if (!o) return; const c = this.kit.g.camera.position, a = 2.5, e = 0.42, D = 900; o.position.set(c.x + Math.cos(a) * Math.cos(e) * D, c.y + Math.sin(e) * D, c.z + Math.sin(a) * Math.cos(e) * D); o.lookAt(c); o.rotateZ(-0.5); }
  dispose() { this.light(false); this.scene.close(); this.here.clear(); }
}
