import { Cls } from '../../core/mapdata';
import type { Ctx } from '../context';
import { wrap } from '../geom';
import { maskOf, type Mode } from '../road/graph';
import type { RouteSource } from '../road/path';

/** Endless plausible route: mostly straight on, mostly on bigger roads, never into a dead end. */
export class Wander implements RouteSource {
  private buf: number[] = [];
  constructor(private ctx: Ctx, private mode: Mode) {}
  next(last: number): number {
    const { graph, rnd } = this.ctx, good = graph.good(this.mode), list = graph.successors(last, maskOf(this.mode), this.buf), from = graph.edge(last);
    let sum = 0;
    const w = list.map(d => {
      if (!good[d]) return 0;
      const e = graph.edge(d), turn = wrap(graph.headStart[d] - graph.headEnd[last]), a = Math.abs(turn);
      let k = a < 0.5 ? 5 : a < 1.9 ? (turn > 0 ? 1.5 : 1.1) : 0.12;
      if (this.mode === 'car') {
        if (e.cls >= Cls.Service) k *= from.cls >= Cls.Service ? 0.5 : 0.05;
        else if (e.cls > from.cls) k *= 0.55;
        if (from.cls >= Cls.Service && e.cls < Cls.Service) k *= 6;
        if (e.w < 5 && !e.oneway) k *= 0.15;
      } else {
        if (e.cls === Cls.Cycleway) k *= 3;
        if (e.cls === Cls.Secondary) k *= 0.15;
        if (e.cls === Cls.Crossing) k *= from.cls === Cls.Crossing || from.cls === Cls.Cycleway ? 1.5 : 0.05;
        if (e.cls === Cls.Pedestrian) k *= 0.5;
        if (e.cls === Cls.Service) k *= 0.4;
      }
      if (e.private) k *= 0.1;
      sum += k;
      return k;
    });
    if (!sum) return -1;
    let r = rnd() * sum;
    for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0 && w[i] > 0) return list[i];
    return -1;
  }
}
