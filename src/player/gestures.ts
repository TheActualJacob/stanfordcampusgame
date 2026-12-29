/** Empty hands: wave, high-five somebody who wants to, knock on a door. Nobody is ever hit. Picking things up lives in src/gadgets/carry.ts. */
import * as THREE from 'three';
import { isQuiet } from '../core/quiet';
import type { Character, CharacterAction, Game } from '../core/types';
import { HANDS } from './tune';
import { wrap } from './math';

/** Something the empty hands could do right here. */
export interface Offer { label: string; pos: THREE.Vector3; use(): void }
/** Plays the first of these the characters system knows, once. */
export function act(c: Character, moods: readonly CharacterAction[], speed = 1): CharacterAction | null { for (const a of moods) { c.play(a, { hold: false, speed }); if (c.action === a) return a; } return null; }
const BUSY = /scared|yell|annoyed|handsup|phone|tumble|dive|enterCar|exitCar/, BEHIND = ['Office hours are over. They were never today.', 'Is that the pizza? Leave it there.', 'We are in a meeting about meetings.', 'It says pull. Push.', 'Nobody lives here. Please go away.', 'Come back in week ten.', 'Wrong door. Try all the others.', 'If this is about the printer, we know.', 'The study group moved. Nobody told us where.', 'One moment. It has been one moment since Tuesday.'];
const at = new THREE.Vector3(), hash = (c: Character) => { const x = Math.sin(c.id * 12.9898) * 43758.5453; return x - Math.floor(x); };

export class Gestures {
  /** Heading while the hands are busy. */ h = 0; private next = 0; private spot: Offer | null = null; private cool = 0; private five: { o: Character; t: number; step: number; done: boolean } | null = null; private raps: { t: number; n: number; pos: THREE.Vector3; key: string } | null = null; private last = { key: '', n: 0 }; private soon: { t: number; run(): void }[] = []; private met = new WeakMap<Character, number>(); private thanked = -99;
  constructor(private g: Game) {}
  get busy() { return !!this.five || !!this.raps; }
  /** Would this person like a high five right now? Friends always do. */
  willing(o: Character, c: Character): boolean {
    if (o.down || o.dead || o.vehicle || o.swimming || BUSY.test(o.action ?? '') || Math.hypot(o.vel.x, o.vel.z) > 2.4) return false; if (o.kind === 'remote' || o.kind === 'player') return true; if (this.g.time.now - (this.met.get(o) ?? -999) < HANDS.again) return false;
    if (Math.abs(wrap(Math.atan2(c.pos.z - o.pos.z, c.pos.x - o.pos.x) - o.heading)) > 1.9) return false; if (o.kind === 'cop') return this.g.wanted.stars === 0 && hash(o) < .35; return hash(o) < .4 + (this.g.economy.goodwill ?? 50) / 100 * .5;
  }
  private ahead(c: Character, yaw: number, r: number, cone: number, ok: (o: Character) => boolean): Character | null { let best: Character | null = null, s = 1e9; for (const o of this.g.characters.all) { if (o === c || Math.abs(o.pos.y - c.pos.y) > 1.1) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d > r) continue; const q = d + Math.abs(wrap(Math.atan2(dz, dx) - yaw)); if (q - d > cone || q >= s || !ok(o)) continue; s = q; best = o; } return best; }
  /** What is within reach. Looked up a few times a second. */
  offer(c: Character, yaw: number, on: boolean): Offer | null {
    if (!on || this.busy || this.cool > .3 || c.vehicle || c.down || c.swimming || isQuiet(c.pos.x, c.pos.z)) return (this.spot = null); const now = this.g.time.now; if (now < this.next) return this.spot; this.next = now + .12; this.spot = null;
    const o = this.ahead(c, yaw, HANDS.five, 1.1, q => this.willing(q, c)); if (o) return (this.spot = { label: 'High five', pos: o.pos, use: () => this.highFive(c, o) }); const thing = this.g.gadgets.within?.(c, yaw); if (thing) return (this.spot = thing);
    const sp = Math.hypot(c.vel.x, c.vel.z); if (sp < 2.5 && !this.g.interiors.current) for (const d of this.g.buildings?.doorsNear(c.pos.x, c.pos.z, HANDS.door) ?? []) { if (d.kind === 'garage' || Math.abs(d.y - c.pos.y) > 1.2 || Math.cos(d.heading + Math.PI - yaw) < .55) continue; const p = new THREE.Vector3(d.x, d.y + 1.4, d.z); return (this.spot = { label: 'Knock', pos: p, use: () => this.knock(c, p, d.heading + Math.PI) }); } return null;
  }
  highFive(c: Character, o: Character) { if (this.busy) return; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, d = Math.hypot(dx, dz); this.h = Math.atan2(dz, dx); this.five = { o, t: 0, step: Math.max(0, d - .8), done: false }; act(c, ['highfive', 'wave'], 1); if (!o.remote) act(o, ['highfive', 'wave'], 1); }
  private knock(c: Character, pos: THREE.Vector3, h: number) { if (this.busy) return; this.h = h; const key = `${pos.x.toFixed(1)},${pos.z.toFixed(1)}`; this.raps = { t: .22, n: 0, pos, key }; act(c, ['point']); }
  /** The use button with nothing better to do. Returns what happened, for tests. */
  wave(c: Character, yaw: number): string {
    if (this.cool > 0 || this.busy) return ''; this.cool = HANDS.gap; act(c, ['wave']); if (Math.hypot(c.vel.x, c.vel.z) < .5) this.h = yaw; let who = '';
    for (const o of this.g.characters.all) { if (o === c || o.remote || o.down || o.dead || o.vehicle || BUSY.test(o.action ?? '')) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d > HANDS.wave || Math.abs(wrap(Math.atan2(dz, dx) - yaw)) > 1 || Math.abs(wrap(Math.atan2(-dz, -dx) - o.heading)) > 1.5) continue; const r = (hash(o) * 7.3 + this.g.time.now * .37) % 1; if (r < .62) { who = 'wave'; this.soon.push({ t: .35 + r, run: () => { if (this.g.characters.all.has(o) && !BUSY.test(o.action ?? '')) act(o, ['wave']); } }); } else if (d < 2.5) { who ||= 'shrug'; this.soon.push({ t: .5, run: () => { if (this.g.characters.all.has(o)) act(o, ['shrug']); } }); } } return who || 'alone';
  }
  /** Returns the speed of the step towards a high five, or 0. */
  update(c: Character, dt: number): number {
    this.cool -= dt; for (let i = this.soon.length - 1; i >= 0; i--) if ((this.soon[i].t -= dt) <= 0) { const s = this.soon[i]; this.soon.splice(i, 1); s.run(); }
    const r = this.raps; if (r) { if (c.down || c.vehicle || Math.hypot(c.pos.x - r.pos.x, c.pos.z - r.pos.z) > HANDS.door + 1) { this.raps = null; return 0; } if ((r.t -= dt) <= 0) { if (r.n < 3) { this.g.audio.play('hit.wood', { pos: r.pos, volume: .55, rate: 1.25 + r.n * .04 }); r.n++; r.t = r.n < 3 ? .17 : .25; } else { this.raps = null; this.cool = .5; this.answer(r.pos, r.key); } } return 0; }
    const f = this.five; if (!f) return 0; f.t += dt; const o = f.o; if (c.down || c.vehicle || !this.g.characters.all.has(o)) { this.five = null; return 0; } this.h = Math.atan2(o.pos.z - c.pos.z, o.pos.x - c.pos.x); if (!f.done && f.t >= HANDS.clap) { f.done = true; if (Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) < 1.5) this.clap(c, o); } if (f.t > HANDS.clap + .25) { this.five = null; this.cool = .35; }
    if (f.step <= .02 || f.t > HANDS.clap) return 0; const v = Math.min(3, f.step / Math.max(dt, HANDS.clap - f.t)); f.step -= v * dt; return v;
  }
  private clap(c: Character, o: Character) {
    const g = this.g, now = g.time.now; at.copy(c.pos).lerp(o.pos, .5); at.y += 1.72; g.fx.burst('stars', at, { count: 5, scale: .7 }); g.audio.play('hit.soft', { pos: at.clone(), volume: .9, rate: 1.9 }); g.input.rumble(.3, .5, 70); if (o.kind === 'remote') return; this.met.set(o, now); this.soon.push({ t: .55, run: () => { if (g.characters.all.has(o) && !BUSY.test(o.action ?? '')) act(o, ['cheer', 'laugh'], 1); } }); this.soon.push({ t: 2, run: () => { if (g.characters.all.has(o) && o.action === 'cheer') o.stopAction(); } });
    if (now - this.thanked > HANDS.thanks) { this.thanked = now; g.economy.addGoodwill?.(1, 'High five'); }
  }
  /** Somebody may be in. They are never glad about it. */
  private answer(pos: THREE.Vector3, key: string) { const g = this.g; if (g.missions.active) return; this.last = this.last.key === key ? { key, n: this.last.n + 1 } : { key, n: 1 }; const n = this.last.n, r = Math.random(); if (n === 1 && r < .35) return; const line = n >= 4 ? 'We heard you the first three times.' : BEHIND[Math.floor((r * 997 + n * 3.1) % BEHIND.length)]; this.soon.push({ t: 1.1, run: () => { g.audio.play(n >= 4 ? 'voice.angry' : 'voice.talk', { pos: pos.clone(), volume: .5, rate: .92 }); void g.ui.subtitle('Behind the door', line, 2600); } }); }
}
