/** Disc golf: throwing, baskets, lies, and one hole at a time for whoever sets it up. The flight itself is in disc.ts. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups, type Tag } from '../core/physics';
import { isQuiet } from '../core/quiet';
import type { Character, Game } from '../core/types';
import { Ribbon } from './build';
import { basket, DISCS, Flight, preview, type DiscKind } from './disc';
import { GOLF } from './defs';
import type { React } from './react';
import type { Shots } from './shots';

type XZ = { x: number; z: number };
export interface HoleSpec { id?: string; name?: string; tee: XZ & { heading?: number }; basket: XZ; par: number; /** out of bounds: one penalty, and the next throw comes from where it left */ out?(x: number, z: number): boolean; /** throws before the hole ends without a result, default 10 */ limit?: number }
export interface ThrowInfo { disc: string; metres: number; /** ground it stopped on */ landed: string }
export interface GolfResult { id?: string; name?: string; par: number; /** throws plus penalties */ score: number; throws: number; penalties: number; /** false after `stop()` or too many throws */ holed: boolean; /** 'Hole in one', 'Birdie', 'Par', 'Bogey' ... */ word: string; list: ThrowInfo[] }
export interface GolfHole { readonly spec: HoleSpec; readonly throws: number; readonly penalties: number; /** where the next throw comes from */ readonly lie: XZ; /** metres from the lie to the basket */ readonly left: number; readonly state: 'ready' | 'flying' | 'over'; readonly result: Promise<GolfResult>; stop(): void }
interface Air { f: Flight; prev: THREE.Vector3; by: Character; real: boolean; mode: 'air' | 'slide' | 'rest'; from: THREE.Vector3; age: number; q: THREE.Quaternion; spin: number; told: Character | null; dry: THREE.Vector3; hits: number }
interface Basket { x: number; y: number; z: number; col: RAPIER.Collider; m: THREE.Matrix4; ring: number }

const NOROT = { x: 0, y: 0, z: 0, w: 1 }, UP = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), w = new THREE.Vector3(), d = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), MASK = groups(0xffff, G.GROUND | G.STATIC | G.VEHICLE | G.PROP | G.CHARACTER), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const word = (score: number, par: number, throws: number) => (throws === 1 && score === 1 ? 'Hole in one' : score - par <= -3 ? 'Albatross' : ({ '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' } as Record<string, string>)[score - par] ?? `${score - par} over par`);
const CSS = `.fr-golf{position:fixed;left:50%;top:50%;z-index:4;pointer-events:none;opacity:0;transition:opacity .15s;color:#f7f1e3;font:500 15px/1.35 var(--sans,system-ui);text-shadow:0 1px 3px rgb(0 0 0/.8);font-variant-numeric:tabular-nums}.fr-golf.on{opacity:1}.fr-golf .bar{position:absolute;left:46px;top:-60px;width:9px;height:120px;border-radius:5px;background:rgb(24 18 15/.6);overflow:hidden}.fr-golf .bar i{position:absolute;inset:0;background:#e0a83a;transform-origin:bottom;transform:scaleY(0)}.fr-golf .tilt{position:absolute;left:-26px;top:34px;width:52px;height:5px;border-radius:3px;background:#f7f1e3;box-shadow:0 0 3px rgb(0 0 0/.6)}.fr-golf p{position:absolute;left:66px;top:-32px;margin:0;white-space:nowrap;padding:5px 11px 6px;border-radius:9px;background:rgb(24 18 15/.55)}.fr-golf p b{display:block;font-weight:600}.fr-golf .wind{display:inline-block;margin-right:5px}`;

export class Golf {
  /** Inputs the throw needs for itself right now: read by the player system and the gadget wheel. */ readonly keys = { jump: false, feet: false, wheel: false, body: false };
  hole: Hole | null = null; readonly wind = { x: 0, z: 0, speed: 0 }; private air: Air[] = []; private baskets = new Set<Basket>(); private pick = 1; private own = false; private charge = -1; private windup = -1; private power = 0; private bank = 0; private line: Ribbon; private pts = Array.from({ length: 44 }, () => new THREE.Vector3()); private n = 0; private test = new Flight(); private el: HTMLElement | null = null; private ball: RAPIER.Ball | null = null; private watch: Air | null = null; private eye = new THREE.Vector3(); private look = new THREE.Vector3(); private hold = 0; private shot = false; private tee: THREE.Matrix4 | null = null; private go = new THREE.Vector3(); private offs: (() => void)[] = []; private was = 'fists'; private text = ''; private showing = false; private nag = -9; private on = false; private live = false;
  constructor(private g: Game, parent: THREE.Object3D, mat: THREE.Material, private react: React) { this.line = new Ribbon(44, mat, { c: 0xfff6e0, r: .6 }); this.line.mesh.castShadow = false; parent.add(this.line.mesh); }
  start() { this.offs.push(this.g.interact.add({ pos: this.go, r: 9e3, priority: -2, label: () => (this.far > GOLF.walk ? `Go to your disc, ${Math.round(this.far)} m` : null), use: () => void this.travel() })); }
  get kind(): DiscKind { return DISCS[this.pick]; }
  /** Metres from the player to the lie, 0 while there is nothing to walk to. */ private get far() { const h = this.hole, c = this.g.player.char; return h && h.state === 'ready' && h.throws && c && !c.vehicle && !this.shot ? Math.hypot(h.lie.x - c.pos.x, h.lie.z - c.pos.z) : 0; }
  get busy() { return this.charge >= 0 || this.windup >= 0; }

  // ── baskets and holes
  addBasket(x: number, z: number): { remove(): void } { const g = this.g, P = g.physics, y = P.groundY(x, z) ?? g.map.height(x, z), col = P.tag(P.world.createCollider(P.R.ColliderDesc.cylinder(.7, .035).setTranslation(x, y + .7, z).setCollisionGroups(groups(G.STATIC))), { kind: 'static', name: 'basket' }), b: Basket = { x, y, z, col, m: new THREE.Matrix4().compose(v.set(x, y, z), Q.setFromAxisAngle(UP, x * 7 + z), ONE), ring: 0 }; this.baskets.add(b); return { remove: () => { if (this.baskets.delete(b)) P.removeCollider(col); } }; }
  begin(s: HoleSpec): GolfHole { this.hole?.stop(); const g = this.g, h = (this.hole = new Hole(this, s, this.addBasket(s.basket.x, s.basket.z))), y = g.physics.groundY(s.tee.x, s.tee.z) ?? g.map.height(s.tee.x, s.tee.z), a = s.tee.heading ?? Math.atan2(s.basket.z - s.tee.z, s.basket.x - s.tee.x); this.tee = new THREE.Matrix4().compose(v.set(s.tee.x, y + .015, s.tee.z), new THREE.Quaternion().setFromUnitVectors(UP, g.ground.normal(s.tee.x, s.tee.z, w)).multiply(Q.setFromAxisAngle(UP, -a)), ONE); h.blips(); this.own = false; this.suggest(); this.was = g.gadgets.current; if (g.gadgets.owned.disc === undefined) g.gadgets.give('disc'); g.gadgets.select('disc'); return h; }
  /** The disc a sensible person would take for this distance. */ private suggest() { const h = this.hole; if (h && !this.own) this.pick = h.left > 62 ? 0 : h.left > 28 ? 1 : 2; }
  ended(h: Hole) { if (this.hole !== h) return; this.hole = null; this.tee = null; if (this.was !== 'disc') this.soon.push({ t: 1.6, run: () => { if (!this.hole && this.g.gadgets.current === 'disc') this.g.gadgets.select(this.was); } }); }
  /** Things to do a little later, in game time. */ readonly soon: { t: number; run(): void }[] = [];
  private async travel() { const h = this.hole; if (!h) return; const g = this.g, a = Math.atan2(h.spec.basket.z - h.lie.z, h.spec.basket.x - h.lie.x); await g.ui.fade(1, 220); await g.player.teleport(h.lie.x - Math.cos(a) * .5, h.lie.z - Math.sin(a) * .5, a); await g.ui.fade(0, 260); }

  // ── throwing
  /** Once per frame while the discs are in the hand. */
  update(c: Character, dt: number, on: boolean) {
    const g = this.g, i = g.input, K = this.keys, aim = on && i.down('aim'); this.on = on; this.live = true; if (this.windup >= 0) { if ((this.windup -= dt) < 0) this.release(c); return; } if (!on || this.shot) { this.charge = -1; K.jump = K.feet = K.wheel = false; return; }
    K.jump = K.wheel = aim || this.charge >= 0; K.feet = this.charge >= 0; if (K.jump && i.pressed('jump')) { this.pick = (this.pick + 1) % DISCS.length; this.own = true; g.audio.play('ui.move', { volume: .3 }); } if (K.wheel) { const s = i.wheel || (i.pressed('nextGadget') ? 1 : i.pressed('prevGadget') ? -1 : 0); this.bank = clamp(this.bank - s * .09, -GOLF.bank, GOLF.bank); }
    if (this.charge < 0) { if (i.pressed('attack')) { const h = this.hole; if (h && Math.hypot(h.lie.x - c.pos.x, h.lie.z - c.pos.z) > GOLF.reach) { if (g.time.now - this.nag > 1.5) { this.nag = g.time.now; g.ui.notify(h.throws ? 'Throw from where your disc lies' : 'Throw from the tee', { icon: 'disc', ms: 2200 }); } return; } if (this.air.some(a => a.real && a.mode !== 'rest')) return; this.charge = 0; } }
    else { g.player.square?.(.3); this.charge += dt; this.bank = clamp(this.bank - i.moveX * 1.3 * dt, -GOLF.bank, GOLF.bank); const t = this.charge / GOLF.charge; this.power = t < 1 ? t : .5 + .5 * Math.cos((t - 1) * Math.PI); if (!i.down('attack')) { this.charge = -1; this.windup = .16; c.play('throw', { speed: 1.3 }); } }
  }
  private aimed(f: Flight, from: THREE.Vector3, power: number) { const a = this.g.player.aim, yaw = a ? Math.atan2(a.dir.z, a.dir.x) : this.g.player.char.heading, pitch = a ? Math.asin(clamp(a.dir.y, -1, 1)) : 0; return f.launch(this.kind, from, yaw, clamp(pitch, -.35, .9), power, this.bank); }
  private hand(c: Character) { const a = this.g.player.camera.yaw; return v.set(c.pos.x + Math.cos(a) * .45 + Math.sin(a) * -.25, c.pos.y + 1.25, c.pos.z + Math.sin(a) * .45 + Math.cos(a) * .25); }
  private release(c: Character) { const f = this.aimed(new Flight(), this.hand(c), this.power); this.add(f, c, true); this.bank = 0; this.keys.feet = this.keys.jump = this.keys.wheel = false; const h = this.hole; if (h) h.thrown(); this.g.input.rumble(.25, .3, 80); this.g.events.emit('gadgetFired', { id: 'disc', from: f.pos.clone(), dir: f.vel.clone().normalize(), by: c }); const est = this.reachOf(c); if (h || est > 26) { this.watch = this.air[this.air.length - 1]; this.hold = 0; } this.own = false; }
  private reachOf(c: Character) { const n = preview(this.aimed(this.test, this.hand(c), this.power), this.wind3(), (x, z) => this.g.map.height(x, z), this.pts, .2), a = this.pts[0], b = this.pts[Math.max(0, n - 1)]; return Math.hypot(b.x - a.x, b.z - a.z); }
  private add(f: Flight, by: Character, real: boolean) { if (this.air.length >= 10) this.air.shift(); this.air.push({ f, prev: f.pos.clone(), by, real, mode: 'air', from: f.pos.clone(), age: 0, q: new THREE.Quaternion(), spin: Math.random() * 6, told: null, dry: f.pos.clone(), hits: 0 }); }
  /** Another player's throw. */ remote(from: THREE.Vector3, dir: THREE.Vector3, by: Character) { const k = DISCS[1], f = new Flight(); f.launch(k, from, Math.atan2(dir.z, dir.x), Math.asin(clamp(dir.y, -1, 1)) - k.loft, .8, 0); this.add(f, by, false); }
  private w3 = new THREE.Vector3(); private wind3() { return this.w3.set(this.wind.x, 0, this.wind.z); }

  // ── flying
  private who: Character | null = null; private skip = (c: RAPIER.Collider) => { const t = this.g.physics.tagOf(c); return !!t && t.ref !== this.who; };
  fixed(dt: number) {
    const g = this.g, W = g.env.uniforms.uWind.value; this.wind.x = W.x * GOLF.wind; this.wind.z = W.z * GOLF.wind; this.wind.speed = Math.hypot(this.wind.x, this.wind.z); for (const b of this.baskets) b.ring = Math.max(0, b.ring - dt);
    for (let i = this.soon.length - 1; i >= 0; i--) if ((this.soon[i].t -= dt) <= 0) this.soon.splice(i, 1)[0].run();
    for (let i = this.air.length - 1; i >= 0; i--) { const a = this.air[i], f = a.f; a.prev.copy(f.pos); a.age += dt; if (a.mode === 'rest') { if (a.age > 30 && !(this.hole && a.real)) this.air.splice(i, 1); continue; } a.spin += dt * (a.mode === 'air' ? 26 : 9); if (a.mode === 'air') this.fly(a, dt); else this.slide(a, dt); if (a.age > 14 && (a.mode as string) !== 'rest') this.land(a, 'ground'); }
  }
  private fly(a: Air, dt: number) {
    const g = this.g, P = g.physics, f = a.f; f.step(dt, this.wind3()); d.copy(f.pos).sub(a.prev); const l = d.length(); if (l < 1e-6) return; d.divideScalar(l); const sp = f.vel.length();
    for (const b of this.baskets) { if (Math.abs(b.x - f.pos.x) > 2 || Math.abs(b.z - f.pos.z) > 2) continue; const r = basket(a.prev, f.pos, b, sp); if (!r) continue; b.ring = .8; g.audio.play('disc.chains', { pos: v.set(b.x, b.y + 1.1, b.z).clone() }); if (r === 'in') { f.pos.set(b.x + (a.prev.x - b.x) * .3, b.y + .67, b.z + (a.prev.z - b.z) * .3); f.vel.set(0, 0, 0); f.n.set(.12, 1, .1).normalize(); g.fx.burst('confetti', v.set(b.x, b.y + 1.5, b.z), { count: a.real ? 40 : 14, scale: .7 }); this.land(a, 'basket', b); return; } if (a.hits++ < 2) f.vel.multiplyScalar(-.18).y = .5; }
    if (isQuiet(f.pos.x, f.pos.z)) { this.land(a, 'quiet'); return; } const wet = g.ground.waterAt(f.pos.x, f.pos.z); if (wet && f.pos.y < wet.y + .03) { g.fx.burst('splash', v.set(f.pos.x, wet.y, f.pos.z), { count: 12, scale: .5 }); g.audio.play('splash', { pos: f.pos.clone(), volume: .5 }); this.land(a, 'water'); return; } if (!wet && !this.hole?.spec.out?.(f.pos.x, f.pos.z)) a.dry.copy(f.pos);
    this.who = a.by; const h = P.world.castShape(a.prev, NOROT, d, (this.ball ??= new P.R.Ball(.045)), 0, l, true, P.R.QueryFilterFlags.EXCLUDE_SENSORS, MASK, undefined, undefined, this.skip); if (!h) return; const n = w.set(h.normal1.x, h.normal1.y, h.normal1.z); if (n.dot(d) > 0) n.negate(); f.pos.copy(a.prev).addScaledVector(d, Math.max(0, h.time_of_impact - .004)); const tag: Tag | undefined = P.tagOf(h.collider), vn = f.vel.dot(n);
    if (tag?.kind === 'character') { const c = tag.ref as Character; if (a.told !== c && sp > 5) { a.told = c; this.react.bump(c, f.vel, a.by); } f.vel.multiplyScalar(-.1); f.vel.y = .3; return; }
    if (n.y > .55) { f.vel.addScaledVector(n, -vn * 1.22); f.vel.multiplyScalar(.62); a.hits++; g.audio.play('hit.soft', { pos: f.pos.clone(), volume: Math.min(.5, sp * .03), rate: 1.6 }); if (-vn < 3.2 || a.hits > 3) { a.mode = 'slide'; f.vel.y = 0; } else f.n.lerp(n, .4).normalize(); return; }
    f.vel.addScaledVector(n, -vn * 1.35).multiplyScalar(.5); f.n.addScaledVector(n, .35).normalize(); a.hits++; const wood = tag?.name === 'tree'; g.audio.play(wood ? 'hit.wood' : 'hit.plastic', { pos: f.pos.clone(), volume: Math.min(.7, sp * .035), rate: 1.3 }); if (wood) g.fx.burst('leaves', v.copy(f.pos).setY(f.pos.y + 1.5), { count: 5 });
  }
  /** Skids flat, rolls a good deal further when it lands on its edge. */
  private slide(a: Air, dt: number) {
    const g = this.g, f = a.f, sp = Math.hypot(f.vel.x, f.vel.z), edge = Math.abs(f.n.y) < .5, stop = (edge ? 2 : 6.5) * dt; if (sp <= stop + .15) { this.land(a, g.ground.surfaceAt(f.pos.x, f.pos.z)); return; } const k = (sp - stop) / sp; f.vel.x *= k; f.vel.z *= k; d.set(f.vel.x / sp, 0, f.vel.z / sp); const hit = g.physics.raycast(v.copy(f.pos).setY(f.pos.y + .12), d, sp * dt + .12, G.STATIC | G.VEHICLE | G.PROP); if (hit) { f.vel.multiplyScalar(-.2); return; }
    f.pos.x += f.vel.x * dt; f.pos.z += f.vel.z * dt; const y = g.physics.groundY(f.pos.x, f.pos.z, f.pos.y + .25, .2); if (y !== null) { if (y < f.pos.y - .5) { a.mode = 'air'; f.vel.y = 0; return; } f.pos.y = y + (edge ? .1 : .015); } const wet = g.ground.waterAt(f.pos.x, f.pos.z); if (wet && f.pos.y < wet.y) { this.land(a, 'water'); return; } if (!this.hole?.spec.out?.(f.pos.x, f.pos.z)) a.dry.copy(f.pos); if (!edge) f.n.lerp(g.ground.normal(f.pos.x, f.pos.z, w), 1 - Math.exp(-14 * dt)).normalize();
  }
  private land(a: Air, on: string, b?: Basket) {
    const g = this.g, f = a.f; a.mode = 'rest'; a.age = 0; f.vel.set(0, 0, 0); if (Math.abs(f.n.y) < .8 && !b) f.n.copy(g.ground.normal(f.pos.x, f.pos.z, w)); if (!b) { const y = g.physics.groundY(f.pos.x, f.pos.z, f.pos.y + .4, .3); if (y !== null && on !== 'water') f.pos.y = y + .015; } if (!a.real) return; const metres = Math.hypot(f.pos.x - a.from.x, f.pos.z - a.from.z);
    if (this.hole && a.by === g.player.char) this.hole.landed(a.f.kind, metres, on, f.pos, a.dry); g.events.emit('disc', { by: a.by, disc: a.f.kind.id, metres, landed: on }); if (on === 'water' || on === 'quiet') this.air.splice(this.air.indexOf(a), 1); this.suggest();
  }
  /** Picks the disc up when the player gets to it. */
  private collect(c: Character) { for (let i = this.air.length - 1; i >= 0; i--) { const a = this.air[i]; if (!a.real || a.mode !== 'rest' || a.age < .6 || Math.hypot(a.f.pos.x - c.pos.x, a.f.pos.z - c.pos.z) > 1.1 || Math.abs(a.f.pos.y - c.pos.y) > 1.6) continue; this.air.splice(i, 1); if (!c.action) c.play('pickup', { speed: 1.6 }); this.g.audio.play('frisbee.catch', { pos: c.object, volume: .3 }); } }

  // ── picture
  late(dt: number, held: boolean) {
    const g = this.g, c = g.player.char, aim = held && this.on && !this.shot && (!!g.player.aim?.active || this.charge >= 0); if (c && !c.vehicle && g.time.frame % 6 === 0) this.collect(c); this.follow(dt);
    if (aim && c && this.windup < 0) { this.n = preview(this.aimed(this.test, this.hand(c), this.charge >= 0 ? this.power : GOLF.guess), this.wind3(), (x, z) => g.map.height(x, z), this.pts, .1); const show = Math.max(2, Math.round(this.n * GOLF.hint)), eye = g.camera.position; for (let i = 0; i < 44; i++) { const k = Math.min(i + 1, show - 1), p = this.pts[k], q = this.pts[Math.min(k + 1, this.n - 1)], r = this.pts[Math.max(0, k - 1)]; d.copy(q).sub(r); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); this.line.set(i, p, d, i >= show ? 0 : .006 * (1 - .7 * i / show), eye); } this.line.show(true); } else this.line.show(false); this.panel(aim);
  }
  /** Rides behind the disc, then rests on where it ended. */
  private follow(dt: number) {
    const a = this.watch, g = this.g, i = g.input; if (!a) return; const f = a.f; if (!this.shot) { if (a.age < .22) return; this.shot = true; g.player.lock('golf'); this.eye.copy(g.camera.position); this.look.copy(f.pos); this.start0 = true; } if (a.mode === 'rest') this.hold += dt; const done = this.hold > (a.f.pos.y > 0 && this.hole ? 1.5 : 1.1) || (a.age > .5 && (i.pressed('jump') || i.pressed('attack') || i.pressed('interact')));
    if (done || g.state !== 'playing' || !g.characters.all.has(a.by)) { this.watch = null; this.shot = false; g.player.unlock('golf'); g.player.camera.shot(null); return; }
    const sp = Math.hypot(f.vel.x, f.vel.z), k = 1 - Math.exp(-dt * (a.mode === 'air' ? 10 : 4)); if (sp > 2) { v.set(f.pos.x - f.vel.x / sp * 2.3, f.pos.y + .62, f.pos.z - f.vel.z / sp * 2.3); const lead = w.copy(f.pos).addScaledVector(f.vel, .18); this.look.lerp(lead, 1 - Math.exp(-dt * 9)); } else { v.copy(this.eye).sub(f.pos).setY(0); const l = v.length() || 1; v.multiplyScalar(3 / l).add(f.pos).setY(f.pos.y + 1.35); this.look.lerp(f.pos, 1 - Math.exp(-dt * 6)); }
    this.eye.lerp(v, this.start0 ? 1 : k); /* never on the other side of a trunk, or in one */ d.copy(this.eye).sub(f.pos); const l = d.length(), h = g.physics.raycast(f.pos, d.divideScalar(l || 1), l + .35, G.GROUND | G.STATIC); if (h) this.eye.copy(f.pos).addScaledVector(d, Math.max(.35, h.dist - .35)); const y = g.map.height(this.eye.x, this.eye.z) + .4; if (this.eye.y < y) this.eye.y = y; g.player.camera.shot({ pos: this.eye, look: this.look, fov: 58, blend: this.start0 ? .45 : 0 }); this.start0 = false;
  }
  private start0 = false;
  draw(s: Shots) {
    const a = this.g.time.alpha, f = this.g.focus; for (const o of this.air) { const F = o.f; v.lerpVectors(o.prev, F.pos, o.mode === 'rest' ? 1 : a); Q.setFromUnitVectors(UP, F.n).multiply(o.q.setFromAxisAngle(UP, -o.spin)); s.put('golfdisc', M.compose(v, Q, ONE), F.kind.color); }
    for (const b of this.baskets) if (Math.abs(b.x - f.x) + Math.abs(b.z - f.z) < 260) { if (b.ring > 0) { const k = b.ring * .035; Q.setFromEuler(E.set(Math.sin(b.ring * 38) * k, 0, Math.cos(b.ring * 31) * k)); M.copy(b.m).multiply(T.makeRotationFromQuaternion(Q)); s.put('basket', M, 0xffffff); } else s.put('basket', b.m, 0xffffff); } if (this.tee) s.put('tee', this.tee, 0xffffff);
  }
  private panel(on: boolean) {
    if (!this.el) { if (!on || typeof document === 'undefined' || !document.body) return; const e = (this.el = document.createElement('div')), s = document.createElement('style'); s.textContent = CSS; e.className = 'fr-golf'; e.setAttribute('aria-hidden', 'true'); e.innerHTML = '<div class="bar"><i></i></div><div class="tilt"></div><p><b></b><span></span><span class="wind">\u2191</span><span></span></p>'; e.prepend(s); document.body.append(e); }
    const e = this.el; if (on !== this.showing) { this.showing = on; e.classList.toggle('on', on); } if (!on) return; (e.querySelector('.bar i') as HTMLElement).style.transform = `scaleY(${(this.charge >= 0 ? this.power : 0).toFixed(3)})`; (e.querySelector('.tilt') as HTMLElement).style.transform = `rotate(${(-this.bank * 57.3).toFixed(1)}deg)`; const h = this.hole, sp = this.wind.speed, rel = wrap(Math.atan2(this.wind.z, this.wind.x) - this.g.player.camera.yaw); (e.querySelector('.wind') as HTMLElement).style.transform = `rotate(${(rel * 57.3).toFixed(0)}deg)`; const t = `${this.kind.name}|${h ? `${Math.round(h.left)} m to the basket` : ''}|${sp.toFixed(0)}`; if (t === this.text) return; this.text = t; const s = e.querySelectorAll('span'); e.querySelector('b')!.textContent = this.kind.name; s[0].textContent = h ? `${Math.round(h.left)} m to the basket, wind ` : 'Wind '; s[2].textContent = `${sp.toFixed(0)} m/s`;
  }
  /** Put away. The keys are shared with the kite, so only once. */ off() { if (!this.live) return; this.live = false; this.charge = -1; this.windup = -1; this.on = false; this.keys.jump = this.keys.feet = this.keys.wheel = false; }
  dispose() { for (const f of this.offs) f(); this.hole?.stop(); this.el?.remove(); if (this.shot) this.g.player.unlock('golf'); }
}
const E = new THREE.Euler(), T = new THREE.Matrix4();

class Hole implements GolfHole {
  throws = 0; penalties = 0; state: 'ready' | 'flying' | 'over' = 'ready'; lie: XZ; readonly result: Promise<GolfResult>; private done!: (r: GolfResult) => void; private list: ThrowInfo[] = []; private marks: { remove(): void; update?(p: { pos: XZ }): void }[] = [];
  constructor(private golf: Golf, readonly spec: HoleSpec, private stand: { remove(): void }) { this.lie = { x: spec.tee.x, z: spec.tee.z }; this.result = new Promise(r => { this.done = r; }); }
  get left() { return Math.hypot(this.spec.basket.x - this.lie.x, this.spec.basket.z - this.lie.z); }
  blips() { const ui = this.golf['g'].ui, b = this.spec.basket; this.marks = [ui.blip({ id: 'golf:basket', pos: { x: b.x, z: b.z }, icon: 'golf', label: this.spec.name ?? 'Basket', edge: true }), ui.blip({ id: 'golf:lie', pos: { ...this.lie }, icon: 'disc', label: 'Your disc', edge: true })]; }
  thrown() { this.throws++; this.state = 'flying'; }
  landed(k: DiscKind, metres: number, on: string, at: THREE.Vector3, dry: THREE.Vector3) {
    const g = this.golf['g']; this.list.push({ disc: k.id, metres: Math.round(metres * 10) / 10, landed: on }); this.state = 'ready'; if (on === 'basket') { this.finish(true); return; } const out = on === 'water' || on === 'quiet' || !!this.spec.out?.(at.x, at.z); if (out) { this.penalties++; g.ui.notify(on === 'water' ? 'In the water. One penalty' : on === 'quiet' ? 'A quiet place. The disc comes back, with one penalty' : 'Out of bounds. One penalty', { icon: 'disc', ms: 2600 }); this.lie = { x: dry.x, z: dry.z }; } else this.lie = { x: at.x, z: at.z }; this.marks[1]?.update?.({ pos: { ...this.lie } }); if (this.throws + this.penalties >= (this.spec.limit ?? 10)) this.finish(false);
  }
  stop() { if (this.state !== 'over') this.finish(false); }
  private finish(holed: boolean) { this.state = 'over'; for (const m of this.marks) m.remove(); const s = this.throws + this.penalties, r: GolfResult = { id: this.spec.id, name: this.spec.name, par: this.spec.par, score: s, throws: this.throws, penalties: this.penalties, holed, word: holed ? word(s, this.spec.par, this.throws) : 'No result', list: this.list }; this.golf.ended(this); this.golf.soon.push({ t: 6, run: () => this.stand.remove() }); this.golf['g'].events.emit('golfHole', r); this.done(r); }
}
