/** Several complete headless games in one process, connected by the in-memory transport. Shared by the net tests. */
import * as THREE from 'three';
import { headless, type Headless } from './harness';
import vehicles from './net-world/vehicles'; import characters from './net-world/characters'; import player from './net-world/player';
import realVehicles from '../src/vehicles/index'; import realCharacters from '../src/characters/index'; import realPlayer from '../src/player/index';
import { createNet } from '../src/net/net'; import { MemoryNetwork, type MemoryTransport, type NetworkConditions } from '../src/net/transport/memory';
import type { Game, SystemFactory, Vehicle } from '../src/core/types';

/** The net tests run on frozen copies of simple vehicles and characters, so they test the network and nothing else. NET_REAL=1 runs all of them on the installed systems instead. */
export const SIMPLE: SystemFactory[] = [vehicles, characters, player], INSTALLED: SystemFactory[] = [realVehicles, realCharacters, realPlayer], WORLD = process.env.NET_REAL ? INSTALLED : SIMPLE;
export const FRAME = 1000 / 60;
export interface Peer { t: Headless; g: Game; name: string; net: ReturnType<typeof createNet>; transport: MemoryTransport; notes: string[]; /** false = tab frozen: no frames */ awake: boolean }
export interface Party {
  network: MemoryNetwork; peers: Peer[]; code: string;
  add(name: string, at: [number, number, number?], join?: boolean): Promise<Peer>;
  run(seconds: number, each?: (t: number) => boolean | void): Promise<number>;
  /** Every networked entity: who simulates it and who shows it. */ census(): Map<string, { owners: string[]; shown: string[] }>;
}
export const BAD_NETWORK: NetworkConditions = { latency: 120, jitter: 40, loss: .05 };

export async function party(n: number, o: { conditions?: NetworkConditions; at?: (i: number) => [number, number, number?]; seed?: number; extra?: SystemFactory[]; world?: SystemFactory[] } = {}): Promise<Party> {
  const network = new MemoryNetwork(o.conditions, o.seed ?? 7), peers: Peer[] = [], place = o.at ?? (i => [-62 + (i % 4) * 4, -330 + Math.floor(i / 4) * 4, -1.3]);
  const p: Party = {
    network, peers, code: '',
    async add(name, at, join = true) {
      const base = 5000 + peers.length * 123_456.789, notes: string[] = []; let net!: ReturnType<typeof createNet>, transport!: MemoryTransport; // every tab has its own clock
      const t = await headless([...(o.world ?? WORLD), ...(o.extra ?? []), g => (net = createNet(g, { transport: () => (transport = network.transport()), clock: () => base + network.now }))], { at });
      t.g.ui.notify = s => { notes.push(s); }; t.g.ui.big = s => { notes.push(s); }; t.g.settings.name = name;
      const peer: Peer = { t, g: t.g, name, net, get transport() { return transport; }, notes, awake: true }; peers.push(peer);
      if (join) { let done = false, bad: unknown; t.g.net.join(p.code).then(() => { done = true; }, e => { done = true; bad = e; }); await p.run(20, () => done); if (bad) throw bad; if (!done) throw new Error('join did not finish'); }
      return peer;
    },
    async run(seconds, each) {
      const frames = Math.round(seconds * 60);
      for (let i = 0; i < frames; i++) { network.advance(FRAME); for (const q of peers) if (q.awake) q.t.run(1 / 60); for (let k = 0; k < 4; k++) await Promise.resolve(); if (each?.(i / 60)) return i / 60; }
      return seconds;
    },
    census() {
      const m = new Map<string, { owners: string[]; shown: string[] }>();
      for (const q of peers) for (const e of [...q.g.vehicles.all, ...q.g.characters.all]) { let c = m.get(e.netId); if (!c) m.set(e.netId, (c = { owners: [], shown: [] })); c.shown.push(q.name); if (!e.remote) c.owners.push(q.name); }
      return m;
    },
  };
  const host = await p.add('P0', place(0), false); p.code = await host.g.net.host(); for (let i = 1; i < n; i++) await p.add('P' + i, place(i));
  await p.run(1.5); return p;
}
/** Every entity has exactly one simulating client. */
export function problems(p: Party): string[] { return [...p.census()].filter(([, c]) => c.owners.length !== 1).map(([id, c]) => `${id}: simulated by [${c.owners}], shown by [${c.shown}]`); }
export const avatarOf = (viewer: Peer, who: Peer) => viewer.g.net.players.get(who.g.net.selfId)?.char ?? null;
export const twin = (viewer: Peer, v: Vehicle) => [...viewer.g.vehicles.all].find(x => x.netId === v.netId);
/** How many other players this one sees. */
export const others = (q: Peer) => Math.max(0, q.g.net.players.size - 1);
export const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
/** Puts a peer's player into a vehicle next to them. */
export async function drive(p: Party, peer: Peer, spec = 'sedan', at?: { x: number; z: number }, heading = -1.3): Promise<Vehicle> {
  const c = peer.g.player.char.pos, v = peer.g.vehicles.spawn(spec, at ?? { x: c.x + 2.5, z: c.z }, heading, { role: 'player' }); await p.run(.2); await peer.g.characters.board(peer.g.player.char, v, 0, { instant: true }); return v;
}
/** Handbrake until the car really stands, then long enough for everybody to have seen it. */
export async function halt(p: Party, peer: Peer, v: Vehicle): Promise<void> {
  const i = peer.t.input; i.throttle = i.brake = i.moveX = 0; i.hold('handbrake'); let still = 0; await p.run(25, () => (still = v.vel.length() < .05 ? still + 1 : 0) > 20); await p.run(1.5); i.hold('handbrake', false);
}
