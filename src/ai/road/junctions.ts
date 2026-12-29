import { Cls } from '../../core/mapdata';
import { hash2 } from '../../core/rng';
import { SIGNALS } from '../config';
import { wrap } from '../geom';
import { directed, isDrive, type RoadGraph } from './graph';

export type Rule = 'signal' | 'stop' | 'yield' | 'main';
export type Light = 'green' | 'yellow' | 'red';
export interface SignalPlan { /** seconds of green per phase */ green: number[]; allRed: number; cycle: number; offset: number }
/** A vehicle that has been given the junction. `pts` is its path across, `rear()` how far its tail has got along it. */
export interface Claim { owner: object; approach: number; pts: Float32Array; len: number; halfW: number; rear(): number; speed(): number; since: number; rank: number }
export interface Junction {
  id: number; nodes: number[]; x: number; z: number; r: number; kind: 'signal' | 'plain';
  /** Directed edges arriving from outside → rule and signal phase. */
  approaches: Map<number, { rule: Rule; phase: number }>;
  /** Major axis heading, used to assign phases. */
  axis: number;
  plan: SignalPlan | null; claims: Claim[];
}

/**
 * Groups road nodes into real intersections. OSM draws a big crossing as many nodes a few metres apart; treating them as one
 * junction gives one signal controller, one stop line per approach and one smooth curve through it.
 */
export class Junctions {
  readonly all: Junction[] = [];
  /** Junction index per road node, -1 if none. */
  readonly at: Int32Array;

  constructor(private graph: RoadGraph) {
    const { map } = graph, parent = new Int32Array(map.nodes.length).map((_, i) => i);
    this.at = new Int32Array(map.nodes.length).fill(-1);
    const isJ = (i: number) => graph.degree(i) >= 3 || (map.nodes[i].control === 1 && graph.degree(i) >= 1);
    const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const box = new Map<number, [number, number, number, number]>();
    const boxOf = (i: number) => { let b = box.get(i); if (!b) { const n = map.nodes[i]; box.set(i, (b = [n.x, n.z, n.x, n.z])); } return b; };
    const candidates = map.edges.filter(e => isDrive(e.cls) && e.a !== e.b && e.len <= 30 && isJ(e.a) && isJ(e.b)).sort((p, q) => p.len - q.len);
    for (const e of candidates) {
      const A = map.nodes[e.a], B = map.nodes[e.b], sa = A.control === 1, sb = B.control === 1;
      const lone = (sa && graph.degree(e.a) === 2) || (sb && graph.degree(e.b) === 2);
      const limit = sa && sb ? 30 : sa || sb ? (lone ? 26 : 16) : 7;
      if (e.len > limit) continue;
      const ra = find(e.a), rb = find(e.b);
      if (ra === rb) continue;
      const p = boxOf(ra), q = boxOf(rb), m: [number, number, number, number] = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])];
      if (Math.hypot(m[2] - m[0], m[3] - m[1]) > (sa || sb ? 52 : 18)) continue;
      parent[rb] = ra;
      box.set(ra, m);
    }
    const byRoot = new Map<number, Junction>();
    for (const n of map.nodes) {
      if (!isJ(n.i)) continue;
      const root = find(n.i);
      let j = byRoot.get(root);
      if (!j) { j = { id: this.all.length, nodes: [], x: 0, z: 0, r: 0, kind: 'plain', approaches: new Map(), axis: 0, plan: null, claims: [] }; byRoot.set(root, j); this.all.push(j); }
      j.nodes.push(n.i);
      this.at[n.i] = j.id;
      if (n.control === 1) j.kind = 'signal';
    }
    for (const j of this.all) this.describe(j);
  }

  of(node: number): Junction | null { const i = this.at[node]; return i < 0 ? null : this.all[i]; }
  /** Edge wholly inside one junction: no stop line at its end. */
  internal(d: number): boolean { const e = this.graph.edge(d), i = this.at[e.a]; return i >= 0 && i === this.at[e.b] && e.len <= 30; }

  private describe(j: Junction) {
    const { graph } = this, { map } = graph;
    for (const i of j.nodes) { j.x += map.nodes[i].x / j.nodes.length; j.z += map.nodes[i].z / j.nodes.length; }
    for (const i of j.nodes) j.r = Math.max(j.r, Math.hypot(map.nodes[i].x - j.x, map.nodes[i].z - j.z));
    const inbound: number[] = [];
    let round = false, tagged = false;
    for (const i of j.nodes) {
      if (map.nodes[i].control === 2) tagged = true;
      for (const q of map.nodes[i].edges) {
        const e = map.edges[q];
        if (!isDrive(e.cls)) continue;
        if (e.roundabout) round = true;
        const d = directed(q, e.b === i);
        if (!this.internal(d) && graph.legal(d)) inbound.push(d);
      }
    }
    if (!inbound.length) return;
    const major = inbound.reduce((a, b) => (graph.edge(b).cls < graph.edge(a).cls ? b : a));
    const top = graph.edge(major).cls;
    j.axis = graph.headEnd[major];
    const facing = (d: number) => inbound.some(o => o !== d && Math.abs(wrap(graph.headEnd[o] - graph.headEnd[d] + Math.PI)) < 0.7);
    const allSame = inbound.every(d => graph.edge(d).cls === top);
    for (const d of inbound) {
      const e = graph.edge(d), phase = this.phaseOf(j, graph.headEnd[d]);
      let rule: Rule = 'main';
      if (j.kind === 'signal') rule = 'signal';
      else if (round) rule = e.roundabout ? 'main' : 'yield';
      else if (this.signUpstream(d)) rule = 'stop';
      else if (e.cls > top) rule = tagged ? 'stop' : 'yield';
      else if (allSame && inbound.length === 3 && !facing(d)) rule = tagged ? 'stop' : 'yield';
      else if (allSame && inbound.length >= 4) rule = tagged ? 'stop' : 'yield';
      j.approaches.set(d, { rule, phase });
    }
    if (j.kind === 'signal') {
      const second = [...j.approaches.values()].some(a => a.phase === 1), big = top <= Cls.Secondary;
      const green = [SIGNALS.greenMajor - (big ? 0 : 4), second ? SIGNALS.greenMinor : SIGNALS.pedOnly], allRed = SIGNALS.allRed + (j.r > 14 ? 1 : 0);
      const cycle = green[0] + green[1] + 2 * (SIGNALS.yellow + allRed);
      j.plan = { green, allRed, cycle, offset: (hash2(j.x, j.z) % 1000) / 1000 * cycle };
    }
  }
  private phaseOf(j: Junction, h: number) { const a = Math.abs(wrap(2 * (h - j.axis))) / 2; return a < 0.75 ? 0 : 1; }

  /** A stop sign mapped on the approach itself, just before the junction. */
  private signUpstream(d: number): boolean {
    const { graph } = this, { map } = graph;
    let len = graph.edge(d).len, node = graph.from(d);
    for (let k = 0; k < 3 && len < 28; k++) {
      if (graph.degree(node) !== 2) return false;
      if (map.nodes[node].control === 2) return true;
      const prev = map.nodes[node].edges.find(q => q !== d >> 1 && isDrive(map.edges[q].cls));
      if (prev === undefined) return false;
      d = directed(prev, map.edges[prev].b === node);
      len += map.edges[prev].len;
      node = graph.from(d);
    }
    return false;
  }

  // ── signals: pure functions of the junction and the shared clock ──
  /** Light for one phase, and the seconds until it changes. */
  light(j: Junction, phase: number, now: number, out: { light: Light; left: number } = { light: 'green', left: 1e9 }) {
    const p = j.plan;
    if (!p) { out.light = 'green'; out.left = 1e9; return out; }
    let t = (now + p.offset) % p.cycle;
    if (t < 0) t += p.cycle;
    const first = p.green[0] + SIGNALS.yellow + p.allRed;
    if (phase === 1) t = (t - first + p.cycle) % p.cycle;
    const g = p.green[phase];
    if (t < g) { out.light = 'green'; out.left = g - t; }
    else if (t < g + SIGNALS.yellow) { out.light = 'yellow'; out.left = g + SIGNALS.yellow - t; }
    else { out.light = 'red'; out.left = p.cycle - t; }
    return out;
  }
  /** Phase that controls traffic arriving at `node` along `edge`. */
  phaseFor(node: number, edge: number): { j: Junction; phase: number } | null {
    const j = this.of(node);
    if (!j?.plan) return null;
    const e = this.graph.map.edges[edge];
    if (!e || (e.a !== node && e.b !== node)) return null;
    const d = directed(edge, e.b === node), known = j.approaches.get(d);
    return { j, phase: known ? known.phase : this.phaseOf(j, this.graph.headEnd[d]) };
  }
  /** Signal junction whose lights cover a pedestrian crossing near this point, if any. */
  signalNear(x: number, z: number, r = 26): Junction | null {
    let best: Junction | null = null, bd = 1e9;
    for (const e of this.graph.map.edgeGrid.query(x - r, z - r, x + r, z + r)) for (const n of [e.a, e.b]) {
      const j = this.of(n);
      if (!j?.plan) continue;
      const q = this.graph.map.nodes[n], d = Math.hypot(q.x - x, q.z - z);
      if (d < r && d < bd) { bd = d; best = j; }
    }
    return best;
  }
  /** Can people walk across a road that runs along `heading`? True when the traffic on that road faces red for long enough. */
  walk(j: Junction, heading: number, now: number, need: number): boolean {
    const l = this.light(j, this.phaseOf(j, heading), now);
    return l.light === 'red' && l.left > need;
  }
}
