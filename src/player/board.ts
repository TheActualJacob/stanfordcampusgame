/** Getting into and out of vehicles: which one, which door, which seat, and when a door becomes a bad idea. */
import * as THREE from 'three';
import type { Character, Game, Vehicle } from '../core/types';
import { BOARD } from './tune';
import { wrap } from './math';

const q = new THREE.Vector3();
export class Board {
  busy = false; private since = 0; private held = -1; private pick: Vehicle | null = null; private leave = false; private token = 0;
  constructor(private g: Game) {}
  /** Distance from a point to the side of the vehicle's box. */
  static gap(v: Vehicle, p: THREE.Vector3) { const dx = p.x - v.pos.x, dz = p.z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading), f = dx * c + dz * s, r = -dx * s + dz * c; return Math.hypot(Math.max(0, Math.abs(f) - v.spec.size[0] / 2), Math.max(0, Math.abs(r) - v.spec.size[2] / 2)); }
  /** The vehicle the player means: near, in front of him, and in the middle of the picture. */
  best(c: Character, yaw: number): Vehicle | null {
    let b: Vehicle | null = null, s = 1e9; for (const v of this.g.vehicles.all) { if (v.wrecked || v.removed) continue; const dx = v.pos.x - c.pos.x, dz = v.pos.z - c.pos.z; if (dx * dx + dz * dz > 260 || Math.abs(v.pos.y - c.pos.y) > 2.6) continue; const d = Board.gap(v, c.pos); if (d > BOARD.reach) continue; const a = Math.atan2(dz, dx), k = d + Math.abs(wrap(a - c.heading)) * .32 + Math.abs(wrap(a - yaw)) * .28 + (Math.abs(v.speed) > 5 ? 2 : 0) + (v.remote && v.driver ? .6 : 0); if (k < s) { s = k; b = v; } } return b;
  }
  /** Free passenger seat with the closest door. */
  private spare(v: Vehicle, p: THREE.Vector3): number { let b = -1, d = 1e9; for (let i = 1; i < v.spec.seats.length; i++) if (!v.occupants[i]) { const e = v.doorPoint(i, q).distanceToSquared(p); if (e < d) { d = e; b = i; } } return b; }
  private async go(c: Character, v: Vehicle, ride: boolean) {
    const g = this.g, foreign = !!v.occupants[0] && (v.occupants[0].remote || v.occupants[0].kind === 'remote' || v.role === 'mission'); let seat = 0; if (ride || foreign) { seat = this.spare(v, c.pos); if (seat < 0) { if (foreign) { g.ui.notify('No free seat'); return; } seat = 0; } }
    const mine = ++this.token; this.busy = true; this.since = 0; if (seat === 0) { if (v.role === 'traffic' || (v.role === 'parked' && v.locked)) g.wanted.report('stealCar', c.pos); else if (v.role === 'police') g.wanted.report('stealCar', c.pos, 2); if (!v.remote || !v.occupants[0]) v.role = 'player'; }
    c.stopAction(); let ok = false; try { ok = await g.characters.board(c, v, seat, { force: seat === 0 }); } catch (e) { console.error('[player] board', e); } if (mine !== this.token) return; this.busy = false; if (ok) g.input.rumble(.2, .3, 90);
  }
  /** `reach` is false while the player may not touch anything. */
  update(c: Character, yaw: number, on: boolean, dt: number) {
    const g = this.g, i = g.input, v = c.vehicle; if (this.busy) { this.since += dt; if (this.since > BOARD.timeout || c.down) { this.token++; this.busy = false; } return; }
    if (v) { this.held = -1; const s = Math.abs(v.speed); if (on && i.pressed('enter')) { if (s > BOARD.bail) this.out(c, v, true); else this.leave = !this.leave || s < BOARD.step; } if (this.leave && (s < BOARD.step || c.seat !== 0)) this.out(c, v, false); else if (this.leave && on && i.throttle > .2) this.leave = false; return; }
    this.leave = false; if (!on || c.down || c.swimming) { this.held = -1; return; }
    if (i.pressed('enter')) { this.pick = this.best(c, yaw); if (!this.pick) return; if (this.pick.spec.seats.length < 2 || !i.down('enter')) { void this.go(c, this.pick, false); return; } this.held = 0; }
    if (this.held >= 0 && this.pick) { this.held += dt; if (!g.vehicles.all.has(this.pick)) this.held = -1; else if (this.held > BOARD.hold) { this.held = -1; void this.go(c, this.pick, true); } else if (!i.down('enter')) { this.held = -1; void this.go(c, this.pick, false); } }
  }
  /** Slowing down to get out. */ get stopping() { return this.leave; }
  private out(c: Character, v: Vehicle, bail: boolean) {
    this.leave = false; const mine = ++this.token; this.busy = true; this.since = 0; if (c.seat === 0) Object.assign(v.controls, { throttle: 0, brake: 0, steer: bail ? v.controls.steer * .4 : 0, handbrake: !bail, horn: false, boost: false }); if (bail) { this.g.fx.shake(.45); this.g.input.rumble(.8, .8, 260); }
    void this.g.characters.alight(c, bail ? { bail: true } : {}).catch(e => console.error('[player] alight', e)).then(() => { if (mine === this.token) this.busy = false; });
  }
}
