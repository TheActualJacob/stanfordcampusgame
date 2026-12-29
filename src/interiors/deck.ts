/**
 * The observation deck: the belfry of the real tower, in the real world, 65 m above the street. A viewpoint and nothing else. Every arch is closed with bars from
 * the parapet to the top of the opening, the bars are solid, and so is the open terrace outside, so nobody can climb, step or be pulled out (docs/PLAY.md, rule 8).
 */
import * as THREE from 'three';
import type { Game } from '../core/types';
import { G, groups } from '../core/physics';
import { material, type MaterialName } from '../materials/index';
import { ART } from './kit/atlas';
import { Mesh, SURF } from './kit/mesh';
import type { V3 } from './plan';

/** Campus grid of the landmarks (src/world/landmarks/frame.ts): turned 15°, origin in the inner court. */
const TURN = .2611040895, OX = -49.869, OZ = 1.555, CU = 276.35, CV = -88.8, FLOOR = 92.69, TOP = 100.3, R8 = 6.75, W = Math.PI / 2, OCT = Math.PI / 4;
export const toWorld = (u: number, v: number): [number, number] => { const c = Math.cos(TURN), s = Math.sin(TURN); u += CU; v += CV; return [OX + u * c - v * s, OZ + u * s + v * c]; };
/** Where the lift lets people out, facing the hills and the evening. */
export const ARRIVE = (() => { const [x, z] = toWorld(-2.55, 0); return { x, y: FLOOR, z, heading: Math.PI + TURN }; })();
/** Telescopes: arch (0 east, 2 south, 4 west, 6 north; the turrets stand before the others) and place along it. */
export const SCOPES: [number, number][] = [[4, -1.12], [4, 1.12], [6, -.75], [2, .75], [0, -.75]]; const SPRING = 3.75 + .03, BAR = .024;

export class Deck {
  private root = new THREE.Group(); private built = false; private off: (() => void)[] = []; private view: { k: number; q: number; yaw: number; pitch: number; zoom: number; left: number; home: number } | null = null; private glass: HTMLElement | null = null; private label: HTMLElement | null = null; private clock: HTMLElement | null = null; private wait = 0; private near = 0;
  constructor(private g: Game, private down: () => Promise<void>) { this.root.name = 'observation deck'; this.root.position.set(OX, 0, OZ); this.root.rotation.y = -TURN; this.root.visible = false; }
  get up() { const p = this.g.player.char?.pos; return !!p && p.y > 85 && Math.hypot(p.x - ARRIVE.x, p.z - ARRIVE.z) < 14; }

  start() {
    this.walls(); const { g } = this, at = (u: number, v: number) => { const [x, z] = toWorld(u, v); return new THREE.Vector3(x, FLOOR, z); } /* on the floor: reach is measured from the feet */, free = () => !this.view && !g.player.locked;
    this.off.push(g.interact.add({ pos: at(-1.5, 0), r: 1.5, priority: 4, label: () => (free() ? 'Take the lift down' : null), use: () => void this.down() }), g.interact.add({ pos: at(1.75, 0), r: 1.2, priority: 3, label: () => (free() ? 'Pull the bell rope' : null), use: () => this.ring() }));
    for (const [i, [k, q]] of SCOPES.entries()) { const a = k * OCT; this.off.push(g.interact.add({ pos: at(Math.cos(a) * 4.95 - Math.sin(a) * q, Math.sin(a) * 4.95 + Math.cos(a) * q), r: 1.05, priority: 4, label: () => (free() ? 'Look through the telescope ($1)' : null), use: () => this.look(i) })); }
  }
  /** Floor, parapet, piers, bars and an unseen wall behind them. Bars stop the camera too; the unseen wall stops people but lets photographs see the view. */
  private walls() {
    const P = this.g.physics, R = P.R, box = (u: number, y: number, v: number, hx: number, hy: number, hz: number, a: number, member: number) => { const [x, z] = toWorld(u, v), r = -(a + TURN) / 2; P.tag(P.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(r), z: 0, w: Math.cos(r) }).setFriction(.9).setCollisionGroups(groups(member))), { kind: 'static', name: 'observation deck', surface: 'concrete' }); };
    for (const t of [0, OCT]) box(0, FLOOR - .3, 0, 6.5, .3, 6.5 * Math.tan(OCT / 2) + 1.2, t, G.STATIC), box(0, FLOOR - .3, 0, 6.5 * Math.tan(OCT / 2) + 1.2, .3, 6.5, t, G.STATIC); box(0, TOP + .2, 0, 7, .3, 7, 0, G.STATIC); box(0, FLOOR + 1.5, 0, 1.12, 1.5, 1.12, 0, G.STATIC); box(0, FLOOR + 1.5, 0, 1.12, 1.5, 1.12, OCT, G.STATIC);
    for (let k = 0; k < 8; k++) { const a = k * OCT, c = Math.cos(a), s = Math.sin(a), mid = (FLOOR + TOP) / 2, hy = (TOP - FLOOR) / 2; box(c * 6.4, mid, s * 6.4, .2, hy + .3, 2.85, a, G.PROP); box(c * 6.45, FLOOR + .55, s * 6.45, .2, .58, 2.7, a, G.STATIC); for (let i = -1; i <= 1; i++) box(c * 6.32 - s * i * .8, mid, s * 6.32 + c * i * .8, .03, hy, .03, a, G.STATIC); const q = a + OCT / 2, r = 6.45 / Math.cos(OCT / 2); box(Math.cos(q) * r, mid, Math.sin(q) * r, .5, hy, 1.0, q, G.STATIC); }
    // the terrace round the belfry is filled up: nobody can stand on it, whichever way they came
    for (const [u, v, hu, hv] of [[8.35, 0, .98, 9.33], [-8.35, 0, .98, 9.33], [0, 8.35, 7.36, .98], [0, -8.35, 7.36, .98]] as const) box(u, 90.8 + 4.9, v, hu, 4.9, hv, 0, G.PROP);
  }

  /** The visible part, made when somebody first comes up. */
  private build() {
    this.built = true; const m = new Mesh(7), bz = () => m.use('metal', 0x7a5632, .4, 1), Y = FLOOR; m.push(CU, 0, CV);
    m.use('stone', 0xd8c7a2, .85); { const r = 6.35 / Math.cos(OCT / 2), n = 8, pts = Array.from({ length: n }, (_, i): [number, number] => [Math.cos(OCT / 2 + i * OCT) * r, Math.sin(OCT / 2 + i * OCT) * r]); for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], N = 6; m.net(N, N, (p, q) => { const t = q / N, s = p / N, x = (a[0] + (b[0] - a[0]) * s) * t, z = (a[1] + (b[1] - a[1]) * s) * t; return m.v(x, Y, z, 0, 1, 0, x, z); }); } }
    // compass round the lift, true to the world: north is up on every map
    m.use('art', 0xffffff, .5); { const n = 48, r1 = 2.55, [u0, v0, u1, v1] = ART.compass, id: number[] = []; for (const r of [1.3, r1]) for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, w = a + TURN; id.push(m.v(Math.cos(a) * r, Y + .006, Math.sin(a) * r, 0, 1, 0, (u0 + u1) / 2 + Math.cos(w) * (u1 - u0) * .475 * r / r1, (v0 + v1) / 2 - Math.sin(w) * (v1 - v0) * .475 * r / r1)); } for (let i = 0; i < n; i++) m.quad(id[i], id[i + 1], id[n + 2 + i], id[n + 1 + i]); }
    // lift house: eight-sided, stone below a bronze cap, doors to the west
    m.use('stone', 0xe0cfa8, .85); m.lathe(0, Y, 0, [[1.32, 0], [1.32, .22], [1.22, .26], [1.22, 2.55], [1.3, 2.62], [1.34, 2.78], [1.2, 2.84]], 8, { a0: OCT / 2, a1: OCT / 2 + Math.PI * 2 }); m.use('metal', 0x5f7f6a, .55, .4); m.lathe(0, Y + 2.84, 0, [[1.2, 0], [.8, .34], [.2, .52], [.05, .7], [0, .72]], 8, { a0: OCT / 2, a1: OCT / 2 + Math.PI * 2 });
    m.push(-1.13, Y, 0, -W); bz(); m.box(-.5, 0, 0, -.42, 2.2, .06, { r: .008 }).box(.42, 0, 0, .5, 2.2, .06, { r: .008 }).box(-.5, 2.12, 0, .5, 2.24, .07, { r: .01 }); for (const s of [-1, 1]) { bz(); m.box(s > 0 ? .004 : -.42, .01, .005, s > 0 ? .42 : -.004, 2.12, .035, { r: .004 }); m.box(s * .21 - .15, .14, .03, s * .21 + .15, 2.0, .044, { r: .008 }); } m.use('metal', 0xd9b36a, .25, 1); m.box(.6, 1.05, .06, .68, 1.2, .075, { r: .004 }); m.pop();
    // rope of the small bell on the far side
    m.push(1.45, Y, 0); m.use('cloth', 0xc9b48a, .9); m.tube([[0, 4.3, 0], [.01, 2.4, 0], [0, 1.0, .01]], .014, 7); m.use('cloth', 0x7a2f3a, .9); m.tube([[0, 1.5, 0], [0, 1.05, .01]], .026, 9); m.lathe(0, .92, .01, [[.0, 0], [.04, .03], [.03, .1], [.012, .14]], 10); m.pop();
    for (let k = 0; k < 8; k++) {
      const a = k * OCT, half = 1.62; m.push(Math.cos(a) * 6.32, 0, Math.sin(a) * 6.32, -a - W); // x along the arch, z outwards is -z
      m.use('metal', 0x3a3128, .5, .6); const n = 24; for (let i = 1; i < n; i++) { const x = -half + 2 * half * i / n; const top = 92.72 + SPRING + Math.sqrt(Math.max(0, 1.7 ** 2 - x * x)); m.box(x - BAR / 2, 93.72, -BAR / 2, x + BAR / 2, top, BAR / 2, { cell: 20, no: 'ud' }); } for (const y of [93.95, 95.1, 96.47]) m.box(-half, y - .022, -.02, half, y + .022, .02, { cell: 20 }); m.tube(Array.from({ length: 15 }, (_, i): V3 => { const q = Math.PI * i / 14; return [Math.cos(q) * 1.66, 92.72 + SPRING + Math.sin(q) * 1.66, 0]; }), .03, 5);
      m.use('stone', 0xd8c7a2, .85); m.box(-half - .1, 93.70, -.06, half + .1, 93.80, .34, { r: .02, cell: 1 }); m.pop();
      for (const [j, q] of SCOPES) if (j === k) this.scope(m, a, q); if (k === 4) this.table(m, a, 0, 'poster_view'); else if (k % 2 === 0) this.table(m, a, k === 6 ? .8 : k === 2 ? -.8 : .8, k === 2 ? 'photo_quad' : k === 6 ? 'photo_oval' : 'photo_hills');
    }
    // boarded ceiling with eight beams; the bells hang below it
    m.use('wood', 0x8a6238, .6); { const y = 99.7, r = 6.6 / Math.cos(OCT / 2); for (let i = 0; i < 8; i++) { const p = OCT / 2 + i * OCT, q = p + OCT, c = m.v(0, y, 0, 0, -1, 0, 0, 0), d = m.v(Math.cos(p) * r, y, Math.sin(p) * r, 0, -1, 0, Math.cos(p) * r, Math.sin(p) * r), e = m.v(Math.cos(q) * r, y, Math.sin(q) * r, 0, -1, 0, Math.cos(q) * r, Math.sin(q) * r); m.tri(c, d, e); m.use('wood', 0x6b4426, .5); m.push(0, 0, 0, -p); m.box(.1, y - .3, -.12, r - .3, y, .12, { cell: 9, no: 'u' }); m.pop(); m.use('wood', 0x8a6238, .6); } m.use('metal', 0x7a5632, .4, 1); for (const [x, z] of [[0, 0], [2.6, 1.2], [-2.4, 1.6], [.4, -2.8]]) m.bar([x, 98.9, z], [x, y, z], .05, 8); }
    m.finish(); this.root.add(...split(this.g, m)); this.g.scene.add(this.root);
  }
  /** Coin telescope on a pillar, looking out through its arch. */
  private scope(m: Mesh, a: number, q: number) {
    m.push(Math.cos(a) * 5.72 - Math.sin(a) * q, FLOOR, Math.sin(a) * 5.72 + Math.cos(a) * q, -a); m.use('metal', 0x4f6f68, .5, .3); m.lathe(0, 0, 0, [[.2, 0], [.2, .04], [.1, .1], [.075, .2], [.07, 1.0], [.1, 1.05], [.1, 1.12]], 18); m.use('metal', 0xb9bbbd, .3, 1); m.cyl(0, 1.12, 0, .06, .06, 14); m.push(0, 1.34, 0, 0, 0, .0); m.use('metal', 0x4f6f68, .42, .3); m.surf(20, 12, (u, v): V3 => { const q = u * Math.PI * 2, t = v * 2 - 1, e = Math.pow(Math.max(0, 1 - Math.abs(t) ** 5), .5); return [t * .26, Math.sin(q) * .13 * e * (1 - .12 * t), Math.cos(q) * .17 * e]; }, { size: [.8, .5] });
    for (const s of [-1, 1]) { m.use('metal', 0x4f6f68, .42, .3); m.push(.2, .01, s * .07, 0, 0, -W); m.lathe(0, 0, 0, [[.062, 0], [.062, .13], [.07, .135], [.07, .155], [.056, .155]], 16); m.use('plain', 0x16222a, .08); m.lathe(0, .12, 0, [[.056, 0], [0, .012]], 16); m.pop(); m.use('plain', 0x1c1c1e, .6); m.push(-.21, .03, s * .034, 0, 0, W); m.lathe(0, 0, 0, [[.026, 0], [.03, .09], [.02, .092]], 12); m.pop(); m.use('metal', 0xb9bbbd, .3, 1); m.tube([[-.05, -.06, s * .15], [-.1, -.1, s * .24], [-.18, -.09, s * .27]], .012, 7); } m.pop();
    m.use('metal', 0xd9b36a, .3, 1); m.box(-.1, 1.0, -.045, -.085, 1.1, .045, { r: .003 }); m.push(-.088, .82, 0, -W); m.use('art', 0xffffff, .4); m.rect([-.1, -.045, 0], [.2, 0, 0], [0, .09, 0], { uv: ART.scope_plate, cell: 1 }); m.pop(); m.pop();
  }
  /** Sloping bronze table with a picture of what lies ahead. */
  private table(m: Mesh, a: number, q: number, art: string) { m.push(Math.cos(a) * 5.6 - Math.sin(a) * q, FLOOR, Math.sin(a) * 5.6 + Math.cos(a) * q, -a - W); m.use('stone', 0xe0cfa8, .85); m.box(-.5, 0, -.12, .5, .82, .12, { r: .03, seg: 2 }); m.push(0, .9, 0, 0, .5); m.use('metal', 0x7a5632, .4, 1); m.box(-.62, -.03, -.24, .62, .02, .24, { r: .012 }); m.use('art', 0xffffff, .45); const wide = art.startsWith('photo') ? .3 : .55; m.rect([-wide, .0215, .2], [wide * 2, 0, 0], [0, 0, -.4], { uv: ART[art], cell: .5 }); m.pop().pop(); }

  private ring() { const { g } = this; g.audio.play('bells', { volume: 1, bus: 'ambience' }); g.player.char.play('pickup'); g.fx.shake(.08); }

  // ── telescope
  private look(i: number) {
    const { g } = this, [k, q] = SCOPES[i]; if (g.economy.cash >= 1 && !g.economy.spend(1, 'Telescope')) return; const h = k * OCT + TURN; this.view = { k, q, yaw: h, pitch: -.06, zoom: 14, left: 120, home: h }; this.wait = .4; g.player.lock('interiors:scope'); g.player.char.move(0, 0); g.player.char.face(h); g.audio.play('click', { volume: .6 }); this.overlay(true); this.aim(); g.economy.stat('telescope', 1);
  }
  private aim() { const v = this.view!, a = v.k * OCT, [x, z] = toWorld(Math.cos(a) * 6.95 - Math.sin(a) * v.q, Math.sin(a) * 6.95 + Math.cos(a) * v.q), pos = new THREE.Vector3(x, FLOOR + 1.62, z), c = Math.cos(v.pitch); this.g.player.camera.shot({ pos, look: pos.clone().add(new THREE.Vector3(Math.cos(v.yaw) * c, Math.sin(v.pitch), Math.sin(v.yaw) * c)), fov: v.zoom }); }
  private overlay(on: boolean) {
    if (typeof document === 'undefined') return; if (!on) { this.glass?.remove(); this.glass = null; return; } const el = (css: string, text = '') => { const d = document.createElement('div'); d.style.cssText = css; d.textContent = text; return d; };
    this.glass = el('position:fixed;inset:0;pointer-events:none;z-index:4;background:radial-gradient(circle at 50% 50%,transparent 0,transparent 46.5vh,rgba(8,8,10,.55) 47.4vh,#060607 49.5vh)'); this.label = el('position:absolute;left:50%;bottom:7vh;transform:translateX(-50%);color:#f3ead8;font:600 18px/1.3 "Source Sans 3 Variable",system-ui,sans-serif;text-align:center;padding:6px 14px;border-radius:6px;text-shadow:0 1px 6px #000'); this.clock = el('position:absolute;left:50%;top:6vh;transform:translateX(-50%);padding:8px 14px;border-radius:6px;background:rgba(20,16,14,.78);white-space:nowrap;color:#f3ead8;font:600 14px/1 "Source Sans 3 Variable",system-ui,sans-serif;letter-spacing:.02em'); this.glass.append(this.label, this.clock); document.body.append(this.glass);
  }
  private name = ''; private check = 0;
  update(dt: number) {
    const { g } = this, p = g.player.char?.pos; if (!p) return; if ((this.near -= dt) <= 0) { this.near = .5; const up = p.y > 70 && Math.hypot(p.x - ARRIVE.x, p.z - ARRIVE.z) < 60; if (up && !this.built && typeof (g.renderer as any)?.getContext === 'function') this.build(); this.root.visible = up; }
    const v = this.view; if (!v) return; const i = g.input; v.left -= dt; this.wait -= dt; const k = v.zoom * .012; v.yaw += i.lookX * k; v.pitch -= i.lookY * k; v.yaw += i.moveX * dt * k * 6; v.pitch += i.moveY * dt * k * 5; const d = Math.atan2(Math.sin(v.yaw - v.home), Math.cos(v.yaw - v.home)); v.yaw = v.home + Math.max(-.85, Math.min(.85, d)); v.pitch = Math.max(-.62, Math.min(.5, v.pitch)); if (i.wheel) v.zoom = Math.max(2.2, Math.min(26, v.zoom * (i.wheel > 0 ? 1.14 : .88))); if (i.pressed('jump')) v.zoom = v.zoom > 12 ? 7 : v.zoom > 5 ? 3 : 20;
    this.aim(); if ((this.check -= dt) <= 0) { this.check = .15; this.name = this.sight(); if (this.label) this.label.textContent = this.name; if (this.clock) this.clock.textContent = `${Math.floor(v.left / 60)}:${String(Math.max(0, Math.floor(v.left % 60))).padStart(2, '0')}   scroll or space to zoom, E to step back`; } if (v.left <= 0 || this.wait < 0 && (i.pressed('interact') || i.pressed('ui_back'))) this.stop();
  }
  /** Name of the landmark nearest to the middle of the picture. */
  private sight(): string { const { g } = this, v = this.view!, eye = g.camera.position; let best = '', score = Math.max(.02, v.zoom * Math.PI / 180 * .16); for (const q of g.landmarks.places) { const dx = q.x - eye.x, dz = q.z - eye.z, d = Math.hypot(dx, dz); if (d < 60) continue; const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dz, dx) - v.yaw), Math.cos(Math.atan2(dz, dx) - v.yaw))), tilt = Math.abs(Math.atan2(g.map.height(q.x, q.z) + 8 - eye.y, d) - v.pitch), s = off + tilt * .6; if (s < score) { score = s; best = `${q.name}, ${d < 950 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'}`; } } return best; }
  private stop() { this.view = null; this.overlay(false); this.g.player.camera.shot(null); this.g.player.unlock('interiors:scope'); this.g.ui.help(null); }
  dispose() { if (this.view) this.stop(); for (const f of this.off) f(); this.root.removeFromParent(); this.root.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}

/** Outdoors the pieces use the shared stone and metal of the landmarks instead of the room material. */
function split(g: Game, m: Mesh): THREE.Mesh[] {
  const name = (s: number, p: number): MaterialName | 'art' => (s === SURF.art ? 'art' : s === SURF.metal ? (p > 150 ? 'bronze' : 'metal_painted') : s === SURF.stone || s === SURF.marble ? 'sandstone_trim' : s === SURF.wood ? 'wood_light' : 'fabric'), base: Record<string, number> = { bronze: 0x6b4d30, metal_painted: 0x4a4f52, sandstone_trim: 0xcbb795, fabric: 0x7a2a24, wood_light: 0xa8845a }, by = new Map<string, { P: number[]; N: number[]; U: number[]; C: number[]; I: number[]; at: Map<number, number> }>(), c = new THREE.Color(), b = new THREE.Color();
  for (let i = 0; i < m.I.length; i += 3) { const k = name(m.A[m.I[i] * 4], m.A[m.I[i] * 4 + 1]); let q = by.get(k); if (!q) by.set(k, (q = { P: [], N: [], U: [], C: [], I: [], at: new Map() })); for (let j = 0; j < 3; j++) { const v = m.I[i + j]; let n = q.at.get(v); if (n === undefined) { n = q.P.length / 3; q.at.set(v, n); q.P.push(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]); q.N.push(m.N[v * 3], m.N[v * 3 + 1], m.N[v * 3 + 2]); q.U.push(m.U[v * 2], m.U[v * 2 + 1]); c.setRGB(m.C[v * 4] / 255, m.C[v * 4 + 1] / 255, m.C[v * 4 + 2] / 255, THREE.SRGBColorSpace); if (base[k]) { b.set(base[k]); c.setRGB(Math.min(2, c.r / b.r), Math.min(2, c.g / b.g), Math.min(2, c.b / b.b)); } q.C.push(c.r, c.g, c.b); } q.I.push(n); } }
  return [...by].map(([k, q]) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(q.P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(q.N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(q.U, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(q.C, 3)); geo.setIndex(q.I); const mat = k === 'art' ? new THREE.MeshStandardMaterial({ map: g.assets.tex('assets/interiors/atlas.webp', { srgb: true, repeat: false }), roughness: .6, vertexColors: true }) : material(g, k as MaterialName, { vertexColors: true, weather: .4 }), mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'deck ' + k; return mesh; });
}
