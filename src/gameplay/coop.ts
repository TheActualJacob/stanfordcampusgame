/**
 * Sharing races and deliveries over g.net. Nothing here runs offline. Peers are untrusted: every message is checked and clamped,
 * and a peer can never do more than offer a race, report its own progress, or trigger a small capped crew bonus.
 */
import * as THREE from 'three';
import type { Kit } from './engine/scene';
import type { MissionEngine } from './engine/missions';

export const COOP = { startDelay: 45, joinWindow: 40, crewShare: 0.15, crewMax: 60, crewEvery: 3 };
export interface RaceSession { /** seconds until the shared start */ wait(): number; gate(i: number): void; /** Report my time; returns my place among finishers so far. */ finish(t: number): number; close(): void; racers(): number }
interface Offer { race: string; startAt: number; host: string }
const finite = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export class Coop {
  private offer: Offer | null = null; private joining: Offer | null = null; private offPrompt: (() => void) | null = null; private pos = new THREE.Vector3(); private last = new Map<string, number>(); private offs: (() => void)[] = [];
  private live: { race: string; startAt: number; times: Map<string, number>; gates: Map<string, number> } | null = null;
  constructor(private kit: Kit, private engine: MissionEngine) {}
  start() {
    const { net } = this.kit.g; const on = (t: string, f: (d: Record<string, unknown>, from: string) => void) => this.offs.push(net.on(t, (d, from) => { if (net.active && from !== net.selfId) f(obj(d), from); }));
    on('gp:race:open', (d, from) => { const now = net.now(); if (typeof d.race !== 'string' || !finite(d.startAt, now + 3, now + 120) || this.engine.defs.get(d.race)?.kind !== 'race' || this.engine.run || this.busy(from, 5)) return; this.show({ race: d.race, startAt: d.startAt, host: from }); });
    on('gp:race:gate', (d, from) => { if (this.live && d.race === this.live.race && finite(d.gate, 0, 500)) this.live.gates.set(from, Math.floor(d.gate)); });
    on('gp:race:done', (d, from) => { if (!this.live || d.race !== this.live.race || !finite(d.time, 5, 3600) || this.live.times.has(from)) return; this.live.times.set(from, d.time); this.kit.g.ui.notify(`${this.name(from)} finished in ${d.time.toFixed(1)} s`, { icon: 'race' }); });
    on('gp:pay', (d, from) => { if (this.engine.run?.def.id !== 'delivery' || !finite(d.n, 1, 5000) || this.busy(from, COOP.crewEvery)) return; const n = Math.min(COOP.crewMax, Math.round(d.n * COOP.crewShare)); this.kit.g.economy.add(n, 'Crew bonus'); this.kit.g.ui.notify(`${this.name(from)} delivered. Crew bonus $${n}`, { icon: 'delivery' }); });
  }
  private busy(from: string, gap: number) { const now = this.kit.g.net.now(), t = this.last.get(from) ?? -1e9; if (now - t < gap) return true; this.last.set(from, now); return false; }
  private name(id: string) { return (this.kit.g.net.players.get(id)?.name ?? 'Someone').slice(0, 24); }
  private show(o: Offer) {
    this.hide(); this.offer = o; const def = this.engine.defs.get(o.race)!; this.kit.g.ui.notify(`${this.name(o.host)} is starting ${def.name}. Press interact to join`, { icon: 'race', ms: 9000 });
    this.offPrompt = this.kit.g.interact.add({ pos: this.pos, r: 6, when: 'any', priority: 6, label: () => (this.engine.run ? null : `Join ${def.name}`), use: () => { if (this.engine.run) return; this.joining = o; this.hide(); this.kit.g.missions.start(o.race); if (!this.engine.run) this.joining = null; } });
  }
  private hide() { this.offPrompt?.(); this.offPrompt = null; this.offer = null; }
  update() { this.pos.copy(this.kit.g.player.pos); if (this.offer && (!this.kit.g.net.active || this.kit.g.net.now() > this.offer.startAt)) this.hide(); }

  /** Called when a race script starts. Null when offline or alone, so the race runs against AI drivers. */
  open(race: string): RaceSession | null {
    const { net } = this.kit.g, j = this.joining; this.joining = null; if (!net.active || (!j && net.players.size < 2)) return null; const startAt = j?.race === race ? j.startAt : net.now() + COOP.startDelay, s = (this.live = { race, startAt, times: new Map<string, number>(), gates: new Map<string, number>() }); if (j?.race !== race) net.send('gp:race:open', { race, startAt });
    return { wait: () => startAt - net.now(), gate: i => net.send('gp:race:gate', { race, gate: i }), finish: t => { net.send('gp:race:done', { race, time: Math.round(t * 100) / 100 }); return 1 + [...s.times.values()].filter(q => q < t).length; }, racers: () => s.gates.size, close: () => { if (this.live === s) this.live = null; } };
  }
  /** Tell the crew an order was delivered. */ paid(total: number) { if (this.kit.g.net.active) this.kit.g.net.send('gp:pay', { n: total }); }
  dispose() { this.hide(); for (const f of this.offs) f(); this.offs = []; }
}
