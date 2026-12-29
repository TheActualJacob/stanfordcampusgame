import type { Vector3 } from 'three';
import type { AiApi, Game, System, WantedApi } from '../core/types';
import { Ctx } from './context';
import { People } from './peds/people';
import { Crimes } from './police/crimes';
import { Dispatch } from './police/dispatch';
import { Wanted } from './police/wanted';
import { Tasks } from './tasks';
import { Parking } from './traffic/parking';
import { Traffic } from './traffic/traffic';

/** Owns every AI subsystem, wires them together and runs them in order. */
export class Ai implements System {
  id = 'ai';
  readonly ctx: Ctx;
  readonly traffic: Traffic;
  readonly parking: Parking;
  readonly people: People;
  readonly wanted: Wanted;
  readonly dispatch: Dispatch;
  readonly tasks: Tasks;
  private crimes: Crimes;
  /** Milliseconds spent in the last frame, and a running average. */
  lastCost = 0;
  cost = 0;
  private spent = 0; private tick = 0;

  constructor(private g: Game) {
    const ctx = (this.ctx = new Ctx(g));
    this.traffic = new Traffic(ctx);
    this.parking = new Parking(ctx, v => this.traffic.strays.set(v, ctx.now));
    this.people = new People(ctx);
    this.wanted = new Wanted(ctx, this.people, this.traffic);
    this.dispatch = new Dispatch(ctx, this.wanted);
    this.crimes = new Crimes(ctx, this.wanted, this.dispatch.isOfficer, this.dispatch.isUnit);
    this.tasks = new Tasks(ctx, v => this.traffic.forget(v), c => this.people.let(c));
    this.traffic.onPerson = (c, scared) => this.people.take(c, scared);
    this.people.onStruck = (c, v) => { if (v === g.player.vehicle) this.wanted.report(this.dispatch.isOfficer(c) ? 'hitCop' : 'hitPed', c.pos); };

    const { junctions } = ctx;
    const api: AiApi = {
      density: { traffic: 1, peds: 1 }, enabled: true,
      clearArea: (p: Vector3, r: number) => { this.traffic.clear(p.x, p.z, r); this.parking.clear(p.x, p.z, r); this.people.clear(p.x, p.z, r); if (!this.wanted.stars) this.dispatch.clear(p.x, p.z, r); },
      driveTo: this.tasks.driveTo, walkTo: this.tasks.walkTo,
      signal: (node, edge) => { const q = junctions.phaseFor(node, edge); return q ? junctions.light(q.j, q.phase, g.net.now()).light : 'green'; },
    };
    g.ai = api;
    g.wanted = this.wanted as WantedApi;
  }
  init() { this.ctx.graph.good('car'); this.ctx.graph.good('bike'); }

  fixed(dt: number) {
    const t = performance.now();
    this.ctx.now += dt;
    if (this.tick++ % 2 === 0) this.ctx.obstacles.rebuild();
    this.traffic.fixed(dt);
    this.dispatch.fixed(dt);
    this.tasks.fixed(dt);
    this.spent += performance.now() - t;
  }
  update(dt: number) {
    const t = performance.now();
    if (dt > 0) {
      this.ctx.updateView();
      this.traffic.update(dt);
      this.parking.update();
      this.people.update(dt);
      this.crimes.update(dt);
      this.wanted.update(dt);
      this.dispatch.update(dt);
      this.tasks.update(dt);
    }
    this.lastCost = this.spent + performance.now() - t;
    this.spent = 0;
    this.cost += (this.lastCost - this.cost) * 0.03;
  }
}
