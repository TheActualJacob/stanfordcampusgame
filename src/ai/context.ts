import * as THREE from 'three';
import type { Character, Game, Vehicle } from '../core/types';
import './contract';
import type { RoadEdge } from '../core/mapdata';
import { thrift } from '../core/thrift';
import { rng, type Rng } from '../core/rng';
import { RoadGraph, type Mode } from './road/graph';
import { Junctions } from './road/junctions';
import { Router } from './road/router';
import { Passages } from './road/passages';
import { Obstacles } from './obstacles';
import { Zones } from './zones';
import { Zebras } from './road/zebras';
import { clamp } from './geom';

/** Everything the AI modules share. Built once per game. */
export class Ctx {
  readonly graph: RoadGraph;
  readonly junctions: Junctions;
  readonly router: Router;
  /** Which footpaths are really open. */
  readonly passages: Passages;
  readonly obstacles: Obstacles;
  readonly zones: Zones;
  readonly zebras: Zebras;
  /** Ambient randomness: not shared between clients, so it only needs to be cheap. */
  readonly rnd: Rng;
  /** Vehicles with their siren on, refreshed every frame. Traffic makes way for them. */
  readonly sirens: Vehicle[] = [];
  hearSirens() { this.sirens.length = 0; for (const v of this.g.vehicles.all) if (v.siren && !v.wrecked) this.sirens.push(v); }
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
    this.passages = new Passages(this);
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
  roadClear(x: number, z: number, seconds: number, from: THREE.Vector3, self?: Vehicle | null): boolean {
    for (const o of this.obstacles.near(x, z, 12 + seconds * 17, from)) {
      if (!o.vehicle || o.vehicle === self || o.speed < 1.2 || o.vehicle.spec.size[2] < 0.8) continue;
      const dx = x - o.x, dz = z - o.z, along = (dx * o.vx + dz * o.vz) / o.speed, side = Math.abs(dx * o.vz - dz * o.vx) / o.speed;
      if (along > -o.hl - 1 && along - o.hl < o.speed * seconds + 1.5 && side < o.hw + 4.5) return false;
    }
    return true;
  }
  /**
   * Where a vehicle standing here would join the road network: the nearest usable edge on its own level (not the road under the
   * bridge it is on, nor the bridge above it), in the direction it faces, or the opposite one with `turn`.
   */
  join(v: Vehicle, mode: Mode, mask: number, r: number, turn = false): { d: number; s: number } | null {
    const { map } = this.g, good = this.graph.good(mode), { x, y, z } = v.pos, raised = y - map.height(x, z) > 3.5;
    const usable = (e: RoadEdge) => !!(good[e.i * 2] || good[e.i * 2 + 1]);
    const level = (e: RoadEdge) => { const deck = e.bridge ? deckNear(e, x, z) : null; return deck === null ? !raised : Math.abs(deck - y) < 3.5; };
    const hit = map.nearestEdge(x, z, mask, r, e => usable(e) && level(e)) ?? map.nearestEdge(x, z, mask, r, usable);
    if (!hit) return null;
    const e = hit.edge.i * 2, along = Math.cos(hit.heading - v.heading) >= 0 !== turn, fwd = !!good[e] && (along || !good[e + 1]);
    return { d: fwd ? e : e + 1, s: fwd ? hit.s : hit.edge.len - hit.s };
  }
  /** Set by the crowd: is somebody jumping out of the way right now? Whoever directs them has to wait. */
  evading: (c: Character) => boolean = () => false;
  /** People on foot who make room for the stream of bicycles between classes. */
  riding = 0;
  /** The player drives a car where only people and bicycles belong. */
  trespassing = false;
  goodwill(amount: number, reason: string) { this.g.economy?.addGoodwill?.(amount, reason); }
  /** Scale for entity budgets. */
  get budget(): number { return thrift(this.g).crowd; }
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

/** Height of a bridge deck at its vertex closest to a point. */
function deckNear(e: RoadEdge, x: number, z: number): number | null {
  if (!e.y?.length) return null;
  let best = Infinity, y = 0;
  for (let i = 0; i < e.y.length; i++) { const d = (e.pts[i * 2] - x) ** 2 + (e.pts[i * 2 + 1] - z) ** 2; if (d < best) { best = d; y = e.y[i]; } }
  return y;
}
