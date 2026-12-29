import * as THREE from 'three';
import type { Game } from '../core/types';

/** Slow camera moves over the live campus for HERO_MODE 'world'. Heights are metres above the ground below the point. */
interface Move { from: [number, number, number]; to: [number, number, number]; look: [number, number, number]; lookTo?: [number, number, number]; seconds: number }
export function moves(g: Pick<Game, 'map'>): Move[] {
  const at = (re: RegExp, x: number, z: number) => { const p = g.map.poi(re); return p ? { x: p.x, z: p.z } : { x, z }; }, quad = at(/^Main Quad$/, -44, 17), tower = at(/Hoover Tower/, 242, -27), oval = { x: -62, z: -330 };
  return [
    { from: [oval.x - 6, 7, oval.z - 330], to: [oval.x - 6, 9, oval.z - 250], look: [oval.x + 4, 9, quad.z], seconds: 18 }, // down Palm Drive to the Oval
    { from: [oval.x - 95, 26, oval.z + 60], to: [oval.x + 10, 30, oval.z + 40], look: [quad.x, 8, quad.z - 60], lookTo: [quad.x + 20, 10, quad.z - 40], seconds: 18 }, // across the Oval to the Quad
    { from: [tower.x - 210, 34, tower.z - 170], to: [tower.x - 150, 52, tower.z - 205], look: [tower.x, 46, tower.z], seconds: 18 }, // the tower
    { from: [quad.x + 40, 95, quad.z - 330], to: [quad.x - 60, 110, quad.z - 300], look: [quad.x - 20, 20, quad.z + 420], seconds: 20 }, // over the roofs to the foothills
  ];
}
export class Cinema {
  private list: Move[]; private i = 0; private t = 0; private a = new THREE.Vector3(); private b = new THREE.Vector3(); private l = new THREE.Vector3(); private m = new THREE.Vector3();
  /** 1 while a cut is hidden, for the caller to fade the picture. */ veil = 1;
  constructor(private g: Game) { this.list = moves(g); }
  private world(p: [number, number, number], out: THREE.Vector3) { return out.set(p[0], this.g.map.height(p[0], p[2]) + p[1], p[2]); }
  update(dt: number, still: boolean): void {
    const s = this.list[this.i]; this.t += dt; if (this.t >= s.seconds) { this.t = 0; this.i = (this.i + 1) % this.list.length; return this.update(0, still); }
    const u = still ? .5 : this.t / s.seconds, e = u * u * (3 - 2 * u) * .5 + u * .5, cam = this.g.camera; cam.position.copy(this.world(s.from, this.a)).lerp(this.world(s.to, this.b), e); this.world(s.look, this.l); if (s.lookTo) this.l.lerp(this.world(s.lookTo, this.m), e); cam.lookAt(this.l); cam.updateMatrixWorld();
    this.g.focus.copy(cam.position); this.veil = Math.max(0, 1 - this.t / .9, 1 - (s.seconds - this.t) / .9);
  }
}
