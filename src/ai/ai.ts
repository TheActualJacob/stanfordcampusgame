import * as THREE from 'three';
import type { AiApi, Game, System } from '../core/types';
import { Ctx } from './context';
import { Traffic } from './traffic/traffic';

export class Ai implements System {
  id = 'ai';
  readonly ctx: Ctx;
  readonly traffic: Traffic;
  /** Smoothed milliseconds per frame, for the budget test and the fps overlay. */
  cost = 0;
  lastCost = 0;
  private spent = 0; private tick = 0;

  constructor(private g: Game) {
    this.ctx = new Ctx(g);
    this.traffic = new Traffic(this.ctx);
    const { junctions } = this.ctx;
    const api: AiApi = {
      density: { traffic: 1, peds: 1 }, enabled: true,
      clearArea: (p: THREE.Vector3, r: number) => { this.traffic.clear(p.x, p.z, r); },
      driveTo: () => ({ stop() {} }), walkTo: () => ({ stop() {} }),
      signal: (node, edge) => { const q = junctions.phaseFor(node, edge); return q ? junctions.light(q.j, q.phase, g.net.now()).light : 'green'; },
    };
    g.ai = api;
  }
  init() { this.ctx.graph.good('car'); this.ctx.graph.good('bike'); }
  fixed(dt: number) {
    const t = performance.now();
    this.ctx.now += dt;
    if (this.tick++ % 2 === 0) this.ctx.obstacles.rebuild();
    this.traffic.fixed(dt);
    this.spent += performance.now() - t;
  }
  update(dt: number) {
    const t = performance.now();
    this.ctx.updateView();
    if (dt > 0) this.traffic.update(dt);
    this.spent += performance.now() - t;
    this.cost += (this.spent - this.cost) * 0.03;
    this.lastCost = this.spent;
    this.spent = 0;
  }
}
