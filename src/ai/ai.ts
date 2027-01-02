import type { Vector3 } from 'three';
import type { AiApi, Game, System } from '../core/types';
import { Conduct } from './conduct';
import { Ctx } from './context';
import { Manners } from './manners';
import { Evade } from './peds/evade';
import { People } from './peds/people';
import { FOOT_MASK } from './peds/walker';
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
  readonly conduct: Conduct;
  readonly tasks: Tasks;
  readonly evade: Evade;
  readonly manners: Manners;
  /** Milliseconds spent in the last frame, and a running average. */
  lastCost = 0;
  cost = 0;
  private spent = 0; private tick = 0;

  constructor(private g: Game) {
    const ctx = (this.ctx = new Ctx(g));
    this.traffic = new Traffic(ctx);
    this.parking = new Parking(ctx, v => this.traffic.strays.set(v, ctx.now));
    this.people = new People(ctx);
    this.conduct = new Conduct(ctx);
    this.tasks = new Tasks(ctx, v => this.traffic.forget(v), c => this.people.let(c));
    this.traffic.onPerson = (c, scared) => this.people.take(c, scared);
    this.traffic.onWave = c => this.people.peds.get(c)?.settle('wave', 2.5);
    this.manners = new Manners(ctx, this.conduct);
    this.manners.tellOff = p => { const q = this.people.around(p, 10).find(q => q.calm && !q.lead); q?.complain(p.x, p.z, 2.4); return !!q; };
    this.evade = new Evade(ctx, {
      startled: (c, v, how, seconds) => { this.people.peds.get(c)?.startled(v, how, seconds); this.manners.startled(c, v, how); },
      clear: (c, v, how) => this.people.peds.get(c)?.shaken(v, how),
      touched: (c, v) => this.manners.touched(c, v),
      rider: (v, by, eta, to, hop) => this.traffic.cars.get(v)?.threatened(by, eta, to, hop),
    });
    ctx.evading = c => this.evade.busy(c);

    const { junctions } = ctx;
    let density = { traffic: 1, peds: 1 };
    const api: AiApi = {
      // a plain number counts for both: a wrong value here must not end up as no limit at all
      get density() { return density; }, set density(d: { traffic: number; peds: number }) { density = typeof (d as unknown) === 'number' ? { traffic: Number(d), peds: Number(d) } : d; },
      enabled: true,
      clearArea: (p: Vector3, r: number) => { this.traffic.clear(p.x, p.z, r); this.parking.clear(p.x, p.z, r); this.people.clear(p.x, p.z, r); },
      driveTo: this.tasks.driveTo, walkTo: this.tasks.walkTo,
      askOut: v => this.traffic.askOut(v),
      signal: (node, edge) => { const q = junctions.phaseFor(node, edge); return q ? junctions.light(q.j, q.phase, g.net.now()).light : 'green'; },
    };
    g.ai = api;
    g.conduct = this.conduct;
  }
  init() { this.ctx.graph.good('car'); this.ctx.graph.good('bike'); }

  fixed(dt: number) {
    const t = performance.now();
    this.ctx.now += dt;
    if (this.tick++ % 2 === 0) this.ctx.obstacles.rebuild();
    this.traffic.fixed(dt);
    this.tasks.fixed(dt);
    this.evade.fixed(dt);
    this.spent += performance.now() - t;
  }
  update(dt: number) {
    const t = performance.now();
    if (dt > 0) {
      this.ctx.updateView();
      this.ctx.hearSirens();
      this.ctx.passages.tick(FOOT_MASK);
      this.traffic.update(dt);
      this.parking.update();
      this.people.update(dt);
      this.conduct.update(dt);
      this.tasks.update(dt);
      this.evade.update(dt);
      this.manners.update(dt);
    }
    this.lastCost = this.spent + performance.now() - t;
    this.spent = 0;
    this.cost += (this.lastCost - this.cost) * 0.03;
  }
}
