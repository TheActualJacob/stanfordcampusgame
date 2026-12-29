/** The camera: raise it to the eye, zoom, let it focus, press the shutter. Judges what is in the picture and tells everybody with the `photo` event. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Character, Game } from '../core/types';
import { FINDER } from './defs';
import { framing, golden, light, luck, sharp, subject, total, type Framed, type Light, type Parts } from './judge';
import { type Seen, type SubjectKind, type Subjects } from './subjects';

export interface PhotoFind { kind: SubjectKind; id: string; name: string; score: number }
export interface PhotoResult { score: number; subjects: PhotoFind[]; /** the main subject's marks, each 0..1 */ parts: Parts; zoom: number; pos: THREE.Vector3; time: number }
interface Hit { s: PhotoFind; f: Framed; seen: Seen; parts: Parts; dist: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), d = new THREE.Vector3(), fw = new THREE.Vector3(), rt = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Vector3(), FAR = 2600, BLOCK = G.GROUND | G.STATIC | G.VEHICLE | G.PROP, STEPS = [1, 2, 4, 8];
const CSS = `.fr-finder{position:fixed;inset:0;z-index:4;pointer-events:none;color:#f7f1e3;font:500 15px/1.3 var(--sans,system-ui);opacity:0;transition:opacity .12s}.fr-finder.on{opacity:1}.fr-finder .iris{position:absolute;inset:0;background:#0a0706;opacity:0}.fr-finder.blink .iris{animation:fr-iris .2s ease-out}@keyframes fr-iris{0%,35%{opacity:.92}100%{opacity:0}}
.fr-finder .edge{position:absolute;inset:7vh 7vw;--l:linear-gradient(#f7f1e3,#f7f1e3);background:var(--l) 0 0/26px 2px,var(--l) 0 0/2px 26px,var(--l) 100% 0/26px 2px,var(--l) 100% 0/2px 26px,var(--l) 0 100%/26px 2px,var(--l) 0 100%/2px 26px,var(--l) 100% 100%/26px 2px,var(--l) 100% 100%/2px 26px;background-repeat:no-repeat;opacity:.75;filter:drop-shadow(0 0 2px rgb(0 0 0/.6))}
.fr-finder .mark{position:absolute;left:0;top:0;border:2px solid rgb(247 241 227/.85);border-radius:6px;box-shadow:0 0 3px rgb(0 0 0/.5);opacity:0;transition:opacity .15s,border-color .15s}.fr-finder .mark.on{opacity:1}.fr-finder .mark.set{border-color:#e0a83a}.fr-finder .mark span{position:absolute;left:0;bottom:100%;padding:0 0 4px;white-space:nowrap;text-shadow:0 1px 3px rgb(0 0 0/.8)}
.fr-finder .zoom{position:absolute;right:calc(7vw + 12px);top:50%;font-variant-numeric:tabular-nums;text-shadow:0 1px 3px rgb(0 0 0/.8)}
.fr-finder .card{position:absolute;left:50%;bottom:calc(7vh + 14px);transform:translate(-50%,8px);display:flex;gap:14px;align-items:center;width:max-content;text-align:left;max-width:min(80vw,460px);padding:9px 16px 10px;border-radius:12px;background:var(--panel,rgb(24 18 15/.82));opacity:0;transition:opacity .2s,transform .2s}.fr-finder .card.on{opacity:1;transform:translate(-50%,0)}.fr-finder .card b{font:600 30px/1 var(--serif,Georgia);font-variant-numeric:tabular-nums}.fr-finder .card p{margin:0}.fr-finder .card small{display:block;opacity:.8;font-size:13px}@media(prefers-reduced-motion:reduce){.fr-finder.blink .iris{animation:none}}`;

export class Finder {
  /** Read by the camera rig: while `on`, the picture is what the lens sees. */ readonly view = { on: false, fov: FINDER.fov, steady: 1 };
  zoom = 1; private want = 1; focus = 0; last: PhotoResult | null = null; /** best subject in the frame right now */ main: Hit | null = null; private up = 0; private auto = 0; private cool = 0; private fire = false; private next = 0; private rate = 0; private was = new THREE.Quaternion(); private pool: Hit[] = []; private hits: Hit[] = []; private el: HTMLElement | null = null; private shown = 0; private zooming: { stop(f?: number): void } | null = null; private light: Light = { sun: 1, front: 0, night: 0, weather: 'clear', inside: false };
  constructor(private g: Game, private subjects: Subjects) {}
  /** Once per frame while the camera is in the hand. */
  update(c: Character, dt: number, can: boolean) {
    const g = this.g, i = g.input, aim = can && i.down('aim'); this.cool -= dt; this.auto -= dt; if (can && !aim && !this.view.on && i.pressed('attack')) { this.auto = 1.15; this.cool = .45; this.fire = true; } this.up = aim || (can && this.auto > 0) ? this.up + dt : 0; const on = this.up > FINDER.raise;
    if (on !== this.view.on) { this.view.on = on; if (on) { this.zoom = this.want = 1; this.focus = 0; this.next = 0; this.main = null; this.was.copy(g.camera.quaternion); } else { this.fire = false; this.quiet(); } this.iris(); } if (!on) return;
    if (i.wheel) this.want *= FINDER.wheel ** -i.wheel; else if (i.pressed('nextGadget')) this.want *= FINDER.step; else if (i.pressed('prevGadget')) this.want /= FINDER.step; if (i.pressed('jump')) this.want = STEPS.find(z => z > this.want * 1.05) ?? 1; this.want = clamp(this.want, 1, FINDER.max);
    if (aim && i.pressed('attack') && this.cool <= 0) { this.fire = true; this.cool = FINDER.gap; } this.view.steady = g.player.crouched ? .45 : Math.hypot(c.vel.x, c.vel.z) > .6 ? 1.6 : .8;
  }
  private quiet() { this.zooming?.stop(.1); this.zooming = null; }
  /** Vertical angle of view of a zoom step, degrees. */ private angle(z: number) { return Math.atan(Math.tan(FINDER.fov * Math.PI / 360) / z) * 360 / Math.PI; }
  /** After the camera has settled. */
  late(dt: number) {
    const g = this.g, V = this.view; if (!V.on) { this.draw(); return; } const old = this.zoom; this.zoom *= Math.exp(Math.log(this.want / this.zoom) * (1 - Math.exp(-dt * 9))); if (Math.abs(this.zoom / this.want - 1) < .004) this.zoom = this.want; V.fov = this.angle(this.zoom); if (Math.abs(this.zoom / old - 1) > .002) this.zooming ??= g.audio.play('camera.zoom', { volume: .3, loop: true }); else this.quiet();
    const cam = g.camera, tan = Math.tan(cam.fov * Math.PI / 360); if (dt > 0) { this.rate = 2 * Math.acos(Math.min(1, Math.abs(this.was.dot(cam.quaternion)))) / dt / (2 * tan); this.was.copy(cam.quaternion); }
    if ((this.next -= dt) <= 0) { this.next = .12; const id = this.main?.s.id, to = this.look()[0] ?? null; this.main = to; if (to && to.s.id !== id) this.focus = Math.min(this.focus, .25); } else if (this.main) this.place(this.main);
    const was = this.focus; this.focus = clamp(this.focus + (this.rate > 1.6 ? -2.2 : 1 / FINDER.focus) * dt, 0, 1); if (was < 1 && this.focus === 1 && this.main) g.audio.play('ui.move', { volume: .12, rate: 1.5 }); if (this.fire && this.up > FINDER.raise + (this.auto > 0 ? .5 : 0)) { this.fire = false; this.shoot(); } this.draw();
  }
  /** What the lens sees now, best first. */
  look(): Hit[] {
    const g = this.g, S = this.subjects, cam = g.camera, L = this.light, sun = g.env.sunDir; this.axes(); S.gather(cam.position); const fl = Math.hypot(fw.x, fw.z) || 1, sl = Math.hypot(sun.x, sun.z) || 1; L.sun = sun.y; L.front = -(fw.x * sun.x + fw.z * sun.z) / fl / sl; L.night = g.env.night; L.weather = g.env.weather; L.inside = !!g.interiors.current; const gold = L.night < .6 && L.weather === 'clear' ? golden(L.sun) : 0; this.hits.length = 0; let k = 0;
    for (let i = 0; i < S.n; i++) { const s = S.seen(i), h = (this.pool[k] ??= { s: { kind: 'thing', id: '', name: '', score: 0 }, f: { x: 0, y: 0, hx: 0, hy: 0, open: 1, rare: 0, sky: false }, seen: s, parts: { subject: 0, framing: 0, light: 0, luck: 0, sharp: 1 }, dist: 0 }); h.seen = { ...s }; if (!this.place(h) || (h.parts.subject = subject(h.f)) < .1) continue; h.f.open = this.open(h.seen); h.parts.subject = subject(h.f); if (h.parts.subject < .1) continue; h.parts.framing = framing(h.f); h.parts.light = light(L, h.f.sky); h.s = { kind: s.kind, id: s.id, name: s.name, score: 0 }; this.hits.push(h); k++; }
    for (const h of this.hits) { let others = 0; for (const o of this.hits) if (o !== h && o.s.id !== h.s.id) others++; h.parts.luck = luck(h.f.rare, others, gold); h.parts.sharp = 1; h.s.score = total(h.parts); } this.hits.sort((a, b) => b.s.score - a.s.score); return this.hits;
  }
  private axes() { const cam = this.g.camera; fw.set(0, 0, -1).applyQuaternion(cam.quaternion); rt.set(1, 0, 0).applyQuaternion(cam.quaternion); up.set(0, 1, 0).applyQuaternion(cam.quaternion); }
  /** Where a subject sits in the frame. False if it is outside. */
  private place(h: Hit): boolean {
    const cam = this.g.camera, s = h.seen, f = h.f, ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect; this.axes(); f.rare = s.rare; f.sky = s.far; f.open = 1; if (s.far && Number.isNaN(s.x)) { const a = Math.asin(clamp(fw.y, -1, 1)); f.x = f.y = 0; f.hx = f.hy = .3; f.open = clamp((a - .12) / .35, 0, 1); h.dist = FAR; return f.open > .1; }
    const r = s.ref as Character | null; if (r?.pos && !s.far) { s.x = r.pos.x; s.y = r.pos.y + s.h; s.z = r.pos.z; } d.set(s.x, s.y, s.z); if (!s.far) d.sub(cam.position); const z = d.dot(fw); if (z <= .3 && !s.far) return false; if (z <= 0) return false; const l = d.length(); h.dist = s.far ? FAR : l; f.x = d.dot(rt) / (z * tx); f.y = d.dot(up) / (z * ty); f.hx = s.w / (z * tx); f.hy = s.h / (z * ty); return Math.abs(f.x) < Math.max(1, f.hx * .8) && Math.abs(f.y) < Math.max(1, f.hy * .9);
  }
  /** Part of it that nothing stands in front of. */
  private open(s: Seen): number {
    const P = this.g.physics, from = this.g.camera.position; if (s.far) return Number.isNaN(s.x) ? clamp((Math.asin(clamp(fw.y, -1, 1)) - .12) / .35, 0, 1) : P.raycast(from, q.set(s.x, Math.max(.01, s.y), s.z).normalize(), FAR, G.GROUND | G.STATIC) ? .35 : 1;
    let n = 0; const own = s.kind === 'landmark' ? s.w * 1.4 + 8 : Math.max(.8, s.w), Y = s.kind === 'landmark' ? [0, .6, .9] : [0, .7]; for (const k of Y) { q.set(s.x, s.y + s.h * k, s.z).sub(from); const l = q.length(), h = P.raycast(from, q.divideScalar(l || 1), Math.max(.1, Math.min(FAR, l - own)), BLOCK); if (!h || (h.tag?.ref && h.tag.ref === s.ref)) n++; } return n / Y.length;
  }
  private shoot() {
    const g = this.g, cam = g.camera, hits = this.look(), best = hits[0], blur = this.rate * (g.env.night > .6 ? 1 / 12 : 1 / 50) + (best ? this.drift(best) / (g.env.night > .6 ? 12 : 90) : 0), clear = sharp(this.focus, blur), found: PhotoFind[] = []; for (const h of hits) { h.parts.sharp = clear; h.s.score = total(h.parts); if (h.s.score >= FINDER.least && found.length < 4 && !found.some(o => o.id === h.s.id)) found.push(h.s); }
    const parts: Parts = best ? { ...best.parts } : { subject: 0, framing: .3, light: light(this.light), luck: 0, sharp: clear }, score = found.length ? found[0].score : Math.min(20, total(parts)); this.last = { score, subjects: found, parts, zoom: this.zoom, pos: cam.position.clone(), time: g.time.now }; this.shown = g.time.now + 2.8; this.iris(); this.card(); g.input.rumble(.1, .4, 40); g.economy.stat('photos', 1); g.events.emit('photo', { score, subjects: found.map(s => ({ ...s })), pos: cam.position.clone() }); this.smile();
  }
  /** Frame heights a second that a subject moves by itself. */ private drift(h: Hit) { const v = (h.seen.ref as Character | null)?.vel; if (!v || h.f.sky) return 0; const along = v.dot(fw), s = Math.sqrt(Math.max(0, v.lengthSq() - along * along)); return s / (2 * h.dist * Math.tan(this.g.camera.fov * Math.PI / 360)); }
  /** Some people wave at a camera once they notice it. */
  private smile() { const g = this.g, me = g.player.char; for (const c of g.characters.all) { if (c === me || c.remote || c.down || c.vehicle || c.action || (c.kind !== 'ped' && c.kind !== 'npc')) continue; const x = c.pos.x - me.pos.x, z = c.pos.z - me.pos.z, l = Math.hypot(x, z); if (l > 9 || l < .5 || (x * fw.x + z * fw.z) / l < .9 || -(x * Math.cos(c.heading) + z * Math.sin(c.heading)) / l < .3 || Math.random() > .4) continue; c.play('wave', { hold: false }); } }

  // ── drawing the finder itself
  private build() { if (this.el || typeof document === 'undefined' || !document.body) return; const s = document.createElement('style'); s.textContent = CSS; const e = (this.el = document.createElement('div')); e.className = 'fr-finder'; e.setAttribute('aria-hidden', 'true'); e.innerHTML = '<div class="edge"></div><div class="mark"><span></span></div><div class="zoom"></div><div class="card"><b></b><p></p></div><div class="iris"></div>'; e.prepend(s); document.body.append(e); }
  /** Black for a moment: the shutter, and the change from eye to lens. */ private iris() { this.build(); const e = this.el; if (!e) return; e.classList.remove('blink'); void e.offsetWidth; e.classList.add('blink'); }
  private card() { const e = this.el?.querySelector('.card'), r = this.last; if (!e || !r) return; const s = r.subjects[0], P = r.parts, low = ([[s?.kind === 'sky' ? 'Find a clearer view of the sky' : 'Come closer, or get nothing in the way', P.subject], ['Give it room, or try a third of the way across', P.framing], ['Look for better light', P.light], ['Hold still until it focuses', (P.sharp - .5) * 1.6]] as [string, number][]).sort((a, b) => a[1] - b[1])[0]; e.querySelector('b')!.textContent = String(r.score); const p = e.querySelector('p')!; p.textContent = s ? s.name : 'Nothing in particular'; const t = document.createElement('small'); t.textContent = r.score >= 75 ? 'That one goes on the wall' : low[1] < .62 ? low[0] : r.subjects.length > 1 ? `Also: ${r.subjects.slice(1, 3).map(q => q.name).join(', ')}` : 'A keeper'; p.append(t); }
  private text = ''; private state = '';
  private draw() {
    const e = this.el; if (!e) return; const on = this.view.on, key = `${on}|${this.g.time.now < this.shown}|${this.focus === 1}|${this.main?.s.name ?? ''}`; if (key !== this.state) { this.state = key; e.classList.toggle('on', on); e.querySelector('.card')!.classList.toggle('on', on && this.g.time.now < this.shown); const m = e.querySelector('.mark')!; m.classList.toggle('on', on && !!this.main); m.classList.toggle('set', this.focus === 1); m.querySelector('span')!.textContent = this.main?.s.name ?? ''; } if (!on) return;
    const z = `${this.zoom.toFixed(1)}x`; if (z !== this.text) { this.text = z; e.querySelector('.zoom')!.textContent = z; } const m = this.main; if (!m) return; const W = innerWidth, H = innerHeight, k = 1 + (1 - this.focus) * .22, f = m.f, hx = clamp(f.sky ? .12 : f.hx, .03, .8) * k, hy = clamp(f.sky ? .2 : f.hy, .05, .78) * k, x0 = clamp((f.x - hx) / 2 + .5, .08, .9), x1 = clamp((f.x + hx) / 2 + .5, .1, .92), y0 = clamp(.5 - (f.y + hy) / 2, .11, .88), y1 = clamp(.5 - (f.y - hy) / 2, .12, .92), s = (e.querySelector('.mark') as HTMLElement).style; s.transform = `translate(${(x0 * W).toFixed(1)}px,${(y0 * H).toFixed(1)}px)`; s.width = `${Math.max(18, (x1 - x0) * W).toFixed(1)}px`; s.height = `${Math.max(18, (y1 - y0) * H).toFixed(1)}px`;
  }
  /** Lens cap on: put away, or somebody else needs the picture. */ off() { if (this.view.on) { this.view.on = false; this.iris(); } this.up = this.auto = 0; this.fire = false; this.quiet(); this.draw(); }
  dispose() { this.off(); this.el?.remove(); this.el = null; }
}
