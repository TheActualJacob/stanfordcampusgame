import * as THREE from 'three';
import type { Game, Vehicle } from '../core/types';
import { rng, type Rng } from '../core/rng';
import { RoadGraph } from './road/graph';
import { Junctions } from './road/junctions';
import { Router } from './road/router';
import { Obstacles } from './obstacles';
import { Zones } from './zones';
import { Zebras } from './road/zebras';
import { clamp } from './geom';

/** Everything the AI modules share. Built once per game. */
export class Ctx {
  readonly graph: RoadGraph;
  readonly junctions: Junctions;
  readonly router: Router;
  readonly obstacles: Obstacles;
  readonly zones: Zones;
  readonly zebras: Zebras;
  /** Ambient randomness: not shared between clients, so it only needs to be cheap. */
  readonly rnd: Rng;
  /** Vehicles with their siren on, refreshed every frame. */
  readonly sirens: Vehicle[] = [];
  /** Seconds of simulated time. */
  now = 0;
  private dir = new THREE.Vector3();
  private cone = -1;
  /** Where the player last was outdoors: interiors are built far away from the street they belong to. */
  private outside = new THREE.Vector3();

  constructor(readonly g: Game) {
    this.graph = new RoadGraph(g.map);
    this.junctions = new Junctions(this.graph);
    this.router = new Router(this.graph);
    this.obstacles = new Obstacles(g);
    this.zones = new Zones(g);
    this.zebras = new Zebras();
    this.rnd = rng('ai:' + g.net.selfId);
  }

  /** The local player's position (their vehicle when driving), or the streaming focus before they exist. */
  get focus(): THREE.Vector3 { return this.g.interiors.current ? this.outside : this.g.player.char ? this.g.player.pos : this.g.focus; }

  /** Distance to the closest human player, local or remote. */
  playerDistance(x: number, z: number): number {
    const f = this.focus;
    let d = Math.hypot(f.x - x, f.z - z);
    if (this.g.net.active) for (const p of this.g.net.players.values()) if (p.char) d = Math.min(d, Math.hypot(p.char.pos.x - x, p.char.pos.z - z));
    return d;
  }

  /** Refresh the cached view cone. Once per frame. */
  updateView() {
    if (!this.g.interiors.current) this.outside.copy(this.focus);
    const c = this.g.camera;
    c.getWorldDirection(this.dir);
    const half = Math.atan(Math.tan((c.fov * Math.PI) / 360) * c.aspect);
    this.cone = Math.cos(Math.min(1.5, half + 0.16));
  }
  /** Could the local camera see something at this spot? Cheap cone test first, then an occlusion ray. */
  visible(x: number, y: number, z: number, range: number): boolean {
    const c = this.g.camera.position, dx = x - c.x, dy = y + 1.2 - c.y, dz = z - c.z, d = Math.hypot(dx, dy, dz);
    if (d > range) return false;
    if (d < 6) return true;
    const h = Math.hypot(this.dir.x, this.dir.z) || 1;
    if ((dx * this.dir.x + dz * this.dir.z) / (h * Math.hypot(dx, dz)) < this.cone) return false;
    return this.clearSight(c.x, c.y, c.z, x, y + 1.2, z);
  }
  /** True if no terrain or building blocks the segment. */
  clearSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    if (d < 0.5) return true;
    return !this.g.physics.raycast({ x: ax, y: ay, z: az }, { x: dx / d, y: dy / d, z: dz / d }, d - 0.3, 3 /* ground | static */);
  }
  /** Will the carriageway around a point stay free of moving vehicles for the next `seconds`? For people and cyclists about to cross. */
  roadClear(x: number, z: number, seconds: number, self?: Vehicle | null): boolean {
    for (const o of this.obstacles.near(x, z, 12 + seconds * 17)) {
      if (!o.vehicle || o.vehicle === self || o.speed < 1.2 || o.vehicle.spec.size[2] < 0.8) continue;
      const dx = x - o.x, dz = z - o.z, along = (dx * o.vx + dz * o.vz) / o.speed, side = Math.abs(dx * o.vz - dz * o.vx) / o.speed;
      if (along > -o.hl - 1 && along - o.hl < o.speed * seconds + 1.5 && side < o.hw + 4.5) return false;
    }
    return true;
  }
  /** Scale for entity budgets. */
  get budget(): number { const q = this.g.settings.quality; return q === 'low' ? 0.6 : q === 'medium' ? 0.8 : 1; }
  pick<T>(items: readonly T[], weight: (t: T) => number): T | null {
    let sum = 0;
    for (const i of items) sum += weight(i);
    if (sum <= 0) return null;
    let r = this.rnd() * sum;
    for (const i of items) if ((r -= weight(i)) <= 0) return i;
    return items[items.length - 1];
  }
  jitter(a: number, b: number) { return a + (b - a) * this.rnd(); }
  clampToWorld(v: number) { return clamp(v, -2600, 2500); }
}
