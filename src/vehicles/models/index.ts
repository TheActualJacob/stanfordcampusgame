/** Real vehicle models: transform nodes that the fleet renderer draws. Files are requested as soon as this module loads. */
import * as THREE from 'three';
import type { VehicleSpec } from '../../core/types';
import type { ModelInput, VehicleModel } from '../model';
import type { Rig } from '../tuning';
import { assetsReady, Fleet, fleetOf, setAssets, SLOT, topOf, type FleetModel } from './fleet';
import { loadFleet, type Asset, type Hinge } from './load';

const IDS = ['sedan', 'compact', 'ev', 'suv', 'pickup', 'sports', 'van', 'icecream', 'shuttle', 'firetruck', 'cruiser', 'golfcart', 'utility', 'bicycle', 'ebike', 'scooter', 'skateboard', 'motorcycle'];
let state: 'none' | 'loading' | 'ready' | 'failed' = 'none'; const waiting = new Set<FleetVehicle>();
/** A page with a document can draw; the Node harness gets boxes. */
const browser = typeof document !== 'undefined' && typeof fetch !== 'undefined' && typeof createImageBitmap !== 'undefined' && !(globalThis as any).process?.versions?.node;
export const usable = () => state === 'loading' || state === 'ready';
export const modelsReady: Promise<boolean> = browser ? ((state = 'loading'), loadFleet(IDS).then(a => { setAssets(a); state = 'ready'; for (const v of waiting) v.attach(); waiting.clear(); return true; }, e => { console.warn('[vehicles] real models did not load, using boxes', e); state = 'failed'; for (const v of waiting) v.giveUp(); waiting.clear(); return false; })) : Promise.resolve(false);

const hash = (n: number) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }, HSL = { h: 0, s: 0, l: 0 }, ZERO = new Float32Array(5), Q = new THREE.Quaternion(), AX = new THREE.Vector3(), V = new THREE.Vector3(), MM = new THREE.Matrix4(), RR = new THREE.Matrix4();
let serial = 0; const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
class Root extends THREE.Group { model: FleetVehicle | null = null; private at = new Float64Array(7);
  /** Parked vehicles cost nothing here: no walk while neither the root nor a part moved and nobody else hangs on it. */
  private same() { const p = this.position, q = this.quaternion, a = this.at; if (a[0] === p.x && a[1] === p.y && a[2] === p.z && a[3] === q.x && a[4] === q.y && a[5] === q.z && a[6] === q.w) return true; a[0] = p.x; a[1] = p.y; a[2] = p.z; a[3] = q.x; a[4] = q.y; a[5] = q.z; a[6] = q.w; return false; }
  override updateMatrixWorld(force?: boolean) {
    const m = this.model, same = this.same(); if (same && !force && m && m.fleet && !m.moved && !m.dirty && this.parent === m.fleet.top && this.children.length === m.owns) return; if (m) m.moved = false; super.updateMatrixWorld(force);  if (m?.ready) { const top = this.parent === null ? null : topOf(this); if (top && (top as THREE.Scene).isScene) (m.fleet?.top === top ? m.fleet : fleetOf(top)).touch(m); } } }

export class FleetVehicle implements VehicleModel, FleetModel {
  readonly root = new Root(); readonly body = new THREE.Group(); readonly wheels: { hub: THREE.Object3D; spin: THREE.Object3D }[] = []; readonly doors: (THREE.Object3D | null)[]; readonly steering: THREE.Object3D | null;
  asset!: Asset; ready = false; row = 0; fleet: Fleet | null = null; readonly nodes: (THREE.Object3D | null)[] = Array(20).fill(null); readonly flipped: boolean[] = Array(20).fill(false); readonly radius: number; readonly height: number; dirty = true; level = 0; dist = 0; readonly lampState = new Float32Array(5); readonly color = new THREE.Color(); readonly half: THREE.Vector3; readonly beam: boolean;
  private paint: number; private metal = 0; private dirt: number; private seed: number; private plate: number; private broken = false; private seen = -1; private panels = new Float32Array(5); private glass = new Float32Array(4); private doorT: number[]; private doorV: number[]; private two: boolean; private flaps: { node: THREE.Object3D; h: Hinge; kind: string }[] = []; private ajar: number[] = [0, 0, 0, 0]; private doorSeat: number[] = []; private lastSteer = 9; private was = new Float32Array(5); private fallback: VehicleModel | null = null; private time = 0; private last: ModelInput | null = null; private flex = 0; moved = true; still = true; owns = 0; grounded = 1; readonly foot: number[]; private wear = 0; missing = 0; private pose = new Float32Array(12); private crank: THREE.Group | null = null; private stand: THREE.Group | null = null; private standHinge: Hinge = { group: 'door1', at: [0, 0, 0], axis: [0, 0, 1], open: -1.4 }; private folded = -1; private turn = -1;
  constructor(readonly spec: VehicleSpec, readonly rig: Rig, color: number) {
    const [l, h, w] = spec.size, T = rig.tune; this.two = T.kind !== 'car'; this.half = new THREE.Vector3(l / 2, h, w / 2); this.radius = Math.hypot(l, h, w) / 2 + .25; this.height = h; this.beam = spec.id !== 'skateboard'; this.foot = [T.axle[0], T.axle[1], T.kind === 'car' ? T.track : 0, T.radius, T.tyre ?? .06]; this.root.add(this.body); this.root.model = this; this.paint = color; this.seed = hash(++serial * 7919 + Math.round(color) * 13); const work = /service|emergency/.test(spec.tags.join()); this.plate = work ? 28 + Math.floor(hash(serial * 31) * 4) : Math.floor(hash(serial * 31 + 5) * 28); this.dirt = (work ? .25 : .12) + Math.pow(hash(serial * 97 + 3), 2.2) * (spec.tags.includes('offroad') ? 1.05 : .75);
    const spots = T.kind === 'car' ? [0, 1, 2, 3].map(i => [T.axle[i >> 1], i & 1 ? T.track : -T.track]) : T.axle.map(x => [x, 0]); for (const [x, z] of spots) { const hub = new THREE.Group(), spin = new THREE.Group(); hub.position.set(x, T.radius, z); hub.add(spin); this.root.add(hub); this.wheels.push({ hub, spin }); }
    const closed = T.kind === 'car' && spec.cls !== 'cart' && spec.cls !== 'bus' && spec.id !== 'icecream'; this.doors = spec.seats.map(() => (closed ? new THREE.Group() : null)); for (const d of this.doors) if (d) this.body.add(d); this.doorT = spec.seats.map(() => 0); this.doorV = spec.seats.map(() => 0); this.steering = spec.id === 'skateboard' ? null : new THREE.Group(); if (this.steering) { this.steering.matrixAutoUpdate = false; this.body.add(this.steering); } this.setColor(color);
    if (state === 'ready') this.attach(); else waiting.add(this);
  }
  /** Files are in: hook the nodes up. */
  attach() {
    const a = assetsReady()?.vehicles.get(this.spec.id); if (!a) { this.giveUp(); return; } this.asset = a; const n = this.nodes; n[SLOT.body] = this.body; this.wheels.forEach((w, i) => { n[SLOT.wheel + i] = w.spin; n[SLOT.cal + i] = w.hub; this.flipped[SLOT.wheel + i] = this.flipped[SLOT.cal + i] = !this.two && !(i & 1); });
    this.doors.forEach((d, i) => { const h = a.doors[i]; if (!d || i > 3) return; if (h) { n[SLOT.door + i] = d; d.matrixAutoUpdate = false; this.swing(d, h, 0); this.doorSeat.push(i); } });
    if (this.steering && a.steer) n[SLOT.steer] = this.steering; for (const k of ['hood', 'trunk', 'bumperF', 'bumperR'] as const) { const h = a.flaps[k]; if (!h) continue; const g = new THREE.Group(); g.matrixAutoUpdate = false; this.body.add(g); n[SLOT[k]] = g; this.flaps.push({ node: g, h, kind: k }); } if (this.two && a.extra?.crank) { const g = new THREE.Group(); g.matrixAutoUpdate = false; this.body.add(g); n[SLOT.door] = this.crank = g; this.pedal(0); }
    if (this.two && a.extra?.stand) { const g = new THREE.Group(); g.matrixAutoUpdate = false; this.body.add(g); n[SLOT.door + 1] = this.stand = g; this.standHinge.at = a.extra.stand as [number, number, number]; this.folded = -1; this.swing(g, this.standHinge, 0); }
    if (a.extra?.livery) this.setColor(this.paint); this.ready = true; this.seen = -1; this.steer(0); this.owns = this.root.children.length; this.moved = true;
  }
  giveUp() { void import('./simple').then(({ simpleModel }) => { const f = (this.fallback = simpleModel(this.spec, this.rig, this.paint)); this.root.add(f.root); if (this.last) f.update(this.last, 0); }); }
  /** Put a hinged piece at `t` of its travel. */
  private swing(o: THREE.Object3D, h: Hinge, t: number, droop = 0) { AX.set(...h.axis).normalize(); Q.setFromAxisAngle(AX, h.open * t); V.set(...h.at); RR.makeRotationFromQuaternion(Q); MM.makeTranslation(V.x, V.y - droop, V.z).multiply(RR); o.matrix.copy(MM).multiply(RR.makeTranslation(-V.x, -V.y, -V.z)); o.matrixWorldNeedsUpdate = this.moved = true; }
  private steer(a: number) {
    if (a === this.lastSteer) return; this.lastSteer = a; this.moved = true; const s = this.asset.steer, o = this.steering; if (!s || !o) return; AX.set(...s.axis).normalize(); Q.setFromAxisAngle(AX, s.direct ? -a : a * -9); V.set(...s.pivot); RR.makeRotationFromQuaternion(Q); o.matrix.makeTranslation(V.x, V.y, V.z).multiply(RR).multiply(MM.makeTranslation(-V.x, -V.y, -V.z)); o.matrixWorldNeedsUpdate = true;
  }
  /** Pedals: the right one points forward at 0, down at a quarter turn. */
  private pedal(t: number) { if (t === this.turn || !this.crank) return; this.turn = t; const c = this.asset.extra.crank as number[]; this.crank.matrix.makeTranslation(c[0], c[1], 0).multiply(RR.makeRotationZ(-t * Math.PI * 2)).multiply(MM.makeTranslation(-c[0], -c[1], 0)); this.crank.matrixWorldNeedsUpdate = this.moved = true; }
  setColor(c: number) {
    this.paint = c; c = this.asset?.extra?.livery ?? c; // a vehicle with a fixed livery keeps it
    this.color.setHex(c); this.color.getHSL(HSL); this.dirty = true; const l = HSL.l; // light solids stay solid, most others are metallic; bright colours sometimes
    const work = /service|emergency/.test(this.spec.tags.join()); this.metal = work ? 0 : l > .72 ? (this.seed > .6 ? .25 : 0) : HSL.s > .62 ? (this.seed > .45 ? .45 : 0) : .35 + .3 * this.seed; if (l < .05) this.metal *= .6; const m = Math.max(this.color.r, this.color.g, this.color.b); if (m > .75) this.color.multiplyScalar(.75 / m); this.fallback?.setColor(c);
  }
  setDoor(i: number, o: number) { if (i in this.doorT) this.doorT[i] = clamp01(o); this.fallback?.setDoor(i, o); }
  update(v: ModelInput, dt: number) {
    this.last = v; if (this.fallback) { this.fallback.update(v, dt); return; } const T = this.rig.tune, p = v.parts; this.time += dt;
    for (let i = 0; i < this.wheels.length; i++) { const w = v.wheels[i], h = this.wheels[i].hub, s = this.wheels[i].spin, y = T.radius + w.y - (p.wheels[i].flat ? T.radius * .13 : 0), b = p.wheels[i].bent; h.position.y = y; h.rotation.y = -w.steer; h.rotation.x = b * (i & 1 ? .16 : -.16) + (b > .3 ? Math.sin(w.roll) * b * .05 : 0); s.rotation.z = -w.roll; }
    const q0 = this.pose; let turned = false, calm = true; for (let i = 0; i < this.wheels.length; i++) { const w = v.wheels[i], r = w.roll % 6.2832, b = p.wheels[i]; if (Math.abs(q0[i * 3] - r) > 1e-4) { turned = true; q0[i * 3] = r; } if (Math.abs(q0[i * 3 + 1] - w.y) > 5e-4 || Math.abs(q0[i * 3 + 2] - w.steer) > 5e-4) { this.moved = true; q0[i * 3 + 1] = w.y; q0[i * 3 + 2] = w.steer; } if (Math.abs(w.steer) > .03 || b.flat || b.bent > .05) calm = false; } if (turned) this.moved = true; this.still = !turned && calm; /* wheels of a car that was put to sleep where it was placed, or that is driven by another player, are never tested */ const q = this.root.quaternion, up = 1 - 2 * (q.x * q.x + q.z * q.z), idle = v.asleep || v.remote; let on = 0; for (let i = 0; i < this.wheels.length; i++) if (idle || v.wheels[i].onGround !== false) on++; const want = up < .87 ? (up > -.2 && this.two ? .35 : 0) : on / Math.max(1, this.wheels.length); this.grounded += (want - this.grounded) * Math.min(1, dt * 12); if (dt === 0) this.grounded = want;
    if (!this.ready) return; if (this.two && this.asset.steer) this.fork(v); this.steer(v.steerAngle); if (this.crank) this.pedal((v.stride ?? 0) % 1);
    if (this.stand) { const to = v.driver ? 1 : 0, was = this.folded; if (was !== to) { this.folded = was < 0 ? to : was + Math.max(-dt * 4, Math.min(dt * 4, to - was)); this.swing(this.stand, this.standHinge, this.folded); } }
    if (p.version !== this.seen || this.broken !== v.wrecked) { this.seen = p.version; this.broken = v.wrecked; const q = p.panels, g = p.glass, a = this.panels, b = this.glass, w = v.wrecked && !this.two ? 1 : 0; this.wear = w; a[0] = Math.max(q.front, w * .42); a[1] = Math.max(q.rear, w * .16); a[2] = Math.max(q.left, w * (.12 + .2 * hash(this.seed * 7777 | 0))); a[3] = Math.max(q.right, w * (.12 + .2 * hash(this.seed * 5555 | 0))); a[4] = q.top; this.shed(p.wheels, w > 0); b[0] = g.front; b[1] = g.rear; b[2] = g.left; b[3] = g.right; this.lampState[4] = +p.lamps.fl + 2 * +p.lamps.fr + 4 * +p.lamps.rl + 8 * +p.lamps.rr; this.dirty = true; this.hang(); }
    const l = v.lights, s = this.lampState, bits = +l.left + 2 * +l.right + 4 * +(l.siren === 1) + 8 * +(l.siren === 2) + 16 * +(l.head || l.brake || l.siren > 0); const f = Math.min(1, dt * 14); s[0] += (+l.head - s[0]) * f; s[1] += (+l.brake - s[1]) * Math.min(1, dt * 22); s[2] += (+l.reverse - s[2]) * f; for (let i = 0; i < 3; i++) if (s[i] < .004) s[i] = 0; else if (s[i] > .996) s[i] = 1; s[3] = bits; for (let i = 0; i < 5; i++) if (this.was[i] !== s[i]) { this.was[i] = s[i]; this.dirty = true; }
    for (const i of this.doorSeat) { const t = Math.max(this.doorT[i], this.ajar[i]), d = this.doorV[i]; if (d === t) continue; const k = this.doorT[i] > d ? 3.1 : 4.2; this.doorV[i] = d + Math.max(-dt * k, Math.min(dt * k, t - d)); const e = this.doorV[i]; this.swing(this.doors[i]!, this.asset.doors[i]!, e * e * (3 - 2 * e), this.ajar[i] * .06); }
    if (this.flex > 0 && v.focusDist < 60) { const sp = Math.min(1, Math.abs(v.wheels[0]?.roll % 6.28 ? 1 : 0)); if (sp) this.hang(Math.sin(this.time * 23) * .012 * this.flex); }
  }
  /** Wheels that came off. The physics may say which; a broken-down car without such a mark loses a front one and sags onto that corner. */
  private shed(wheels: readonly object[], down: boolean) {
    let bits = 0; wheels.forEach((w, i) => { const q = w as { lost?: boolean; off?: boolean; gone?: boolean }; if (q.lost || q.off || q.gone) bits |= 1 << i; }); let roll = 0, pitch = 0;
    if (!bits && down && this.wheels.length === 4 && this.asset.wheelAt.every(Boolean)) { const i = hash(this.seed * 3333 | 0) < .5 ? 0 : 1, T = this.rig.tune, drop = Math.min(.2, T.radius * .42); bits = 1 << i; roll = (i ? 1 : -1) * drop * .55 / T.track; pitch = -drop * .45 / T.axle[0]; }
    this.missing = bits; this.body.rotation.set(roll, 0, pitch); this.moved = true;
  }
  /** Loose panels after hard hits. */
  private hang(shake = 0) {
    const p = this.panels, pop = (x: number, from: number) => clamp01((x - from) / (1 - from)); this.flex = 0; for (const f of this.flaps) { let t = 0, droop = 0; if (f.kind === 'hood') t = Math.max(pop(p[0], .42) * .42, this.wear * .62); else if (f.kind === 'trunk') t = pop(p[1], .42) * .5; else if (f.kind === 'bumperF') { t = Math.max(pop(p[0], .55) * .9, this.wear * .55); droop = t * .1; } else if (f.kind === 'bumperR') { t = pop(p[1], .55) * .9; droop = t * .1; } if (t > 0) this.flex = 1; this.swing(f.node, f.h, t + (t > 0 ? shake : 0), droop); }
    if (!shake) for (const i of this.doorSeat) { const side = this.spec.seats[i].side < 0 ? p[2] : p[3]; this.ajar[i] = pop(side, .62) * (.16 + .12 * hash(i + Math.floor(this.seed * 999))); }
  }
  /** Raked steering: the front wheel follows the fork. */
  private fork(v: ModelInput) { const s = this.asset.steer!, h = this.wheels[0].hub; if (!s.direct) return; AX.set(...s.axis).normalize(); Q.setFromAxisAngle(AX, -v.steerAngle); V.set(this.rig.tune.axle[0] - s.pivot[0], h.position.y - s.pivot[1], -s.pivot[2]).applyQuaternion(Q); h.position.set(V.x + s.pivot[0], V.y + s.pivot[1], V.z + s.pivot[2]); h.quaternion.copy(Q); }
  write(to: Float32Array, o: number) {
    const c = this.color, L = this.lampState, p = this.panels, g = this.glass; to[o] = c.r; to[o + 1] = c.g; to[o + 2] = c.b; to[o + 3] = this.seed; to[o + 4] = this.wear; to[o + 5] = Math.min(1, this.dirt + this.wear * .45); to[o + 6] = this.plate; to[o + 7] = this.metal; to[o + 8] = L[0]; to[o + 9] = L[1]; to[o + 10] = L[2]; to[o + 11] = L[3];
    to[o + 12] = p[0]; to[o + 13] = p[1]; to[o + 14] = p[2]; to[o + 15] = p[3]; to[o + 16] = p[4]; to[o + 17] = g[0]; to[o + 18] = g[1]; to[o + 19] = g[2]; to[o + 20] = g[3]; to[o + 21] = L[4]; to[o + 22] = 0; to[o + 23] = 0; to[o + 24] = this.half.x; to[o + 25] = this.half.y; to[o + 26] = this.half.z; to[o + 27] = 0;
  }
  dispose() { waiting.delete(this); this.fleet?.drop(this); this.fallback?.dispose(); this.root.clear(); this.root.model = null; }
}
void ZERO;
