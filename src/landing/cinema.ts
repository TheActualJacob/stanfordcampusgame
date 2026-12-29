import * as THREE from 'three';
import type { Game } from '../core/types';

/** Slow camera moves over the live campus for HERO_MODE 'world'. Heights are metres above the ground below the point. */
interface Move { from: [number, number, number]; to: [number, number, number]; look: [number, number, number]; lookTo?: [number, number, number]; seconds: number }
/** Point on Palm Drive nearest a given z, read from the road data so the camera really is above the avenue. */
export function avenue(g: Pick<Game, 'map'>, z: number): { x: number; z: number } {
  let best = { x: 68, z: -440 }, d = Infinity; for (const e of g.map.edges) if (e.name === 'Palm Drive') for (let i = 0; i < e.pts.length; i += 2) { const q = Math.abs(e.pts[i + 1] - z); if (q < d) { d = q; best = { x: e.pts[i], z: e.pts[i + 1] }; } } return best;
}
export function moves(g: Pick<Game, 'map'>): Move[] {
  const at = (re: RegExp, x: number, z: number) => { const p = g.map.poi(re); return p ? { x: p.x, z: p.z } : { x, z }; }, quad = at(/^Main Quad$/, -44, 17), tower = at(/Hoover Tower/, 242, -27), green = g.map.areas.find(a => a.name === 'The Oval')?.bbox, oval = green ? { x: (green[0] + green[2]) / 2, z: (green[1] + green[3]) / 2 } : { x: 22, z: -283 }, far = avenue(g, -790), near = avenue(g, -560);
  return [
    { from: [tower.x + 318, 98, tower.z + 104], to: [tower.x + 292, 90, tower.z + 40], look: [tower.x - 60, 52, tower.z + 58], lookTo: [tower.x - 60, 54, tower.z + 22], seconds: 24 }, // the sun going down behind the tower and the hills
    { from: [far.x, 9, far.z], to: [near.x, 12, near.z], look: [oval.x, 9, oval.z], seconds: 20 }, // down Palm Drive towards the Oval
    { from: [oval.x - 70, 30, oval.z - 110], to: [oval.x + 40, 34, oval.z - 120], look: [quad.x, 8, quad.z - 60], lookTo: [quad.x + 20, 10, quad.z - 40], seconds: 18 }, // over the Oval to the Quad
    { from: [tower.x - 230, 44, tower.z - 190], to: [tower.x - 160, 62, tower.z - 225], look: [tower.x, 46, tower.z], seconds: 18 }, // the tower
    { from: [quad.x + 60, 105, quad.z - 330], to: [quad.x - 60, 120, quad.z - 300], look: [quad.x - 20, 20, quad.z + 420], seconds: 20 }, // over the roofs to the foothills
  ];
}
export class Cinema {
  private list: Move[]; private i = 0; private t = 0; private a = new THREE.Vector3(); private b = new THREE.Vector3(); private l = new THREE.Vector3(); private m = new THREE.Vector3();
  /** 1 while a cut is hidden, for the caller to fade the picture. */ veil = 1;
  /** The film plays at golden hour (18:15 to 18:36, back and forth), whatever time the game itself is at; `stop` gives that time back. */
  private home: number | null = null; private clock = 0;
  constructor(private g: Game) { this.list = moves(g); }
  private light(dt: number, still: boolean) { const { env, net, params } = this.g; if (net.active || params.has('tod')) return; this.home ??= env.tod; this.clock += dt; env.setTod(still ? 18.4 : 18.25 + .175 * (1 - Math.cos(this.clock * Math.PI / 150))); }
  stop() { if (this.home !== null && !this.g.net.active) this.g.env.setTod(this.home); this.home = null; this.clock = this.t = this.i = 0; }
  private world(p: [number, number, number], out: THREE.Vector3) { return out.set(p[0], this.g.map.height(p[0], p[2]) + p[1], p[2]); }
  update(dt: number, still: boolean): void {
    this.light(dt, still); const s = this.list[this.i]; this.t += dt; if (this.t >= s.seconds) { this.t = 0; this.i = (this.i + 1) % this.list.length; return this.update(0, still); }
    const u = still ? .5 : this.t / s.seconds, e = u * u * (3 - 2 * u) * .5 + u * .5, cam = this.g.camera; cam.position.copy(this.world(s.from, this.a)).lerp(this.world(s.to, this.b), e); this.world(s.look, this.l); if (s.lookTo) this.l.lerp(this.world(s.lookTo, this.m), e); cam.lookAt(this.l); cam.updateMatrixWorld();
    this.g.focus.copy(cam.position); this.veil = Math.max(0, 1 - this.t / .9, 1 - (s.seconds - this.t) / .9);
  }
}
