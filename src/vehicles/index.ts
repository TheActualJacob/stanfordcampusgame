/** Vehicles: driving physics and behaviour for all 18 types. Installs `g.vehicles`. See docs/notes/vehicles.md. */
import * as THREE from 'three';
import type { SystemFactory, Vehicle, VehiclesApi } from '../core/types';
import './contract';
import { Crashes } from './crash';
import { driverKeys } from './keys';
import { HeadBeam } from './beam';
import { buildModel } from './model';
import { People } from './people';
import { restPose } from './recovery';
import { RIGS, SPECS } from './specs';
import { VehicleImpl, type Shared } from './vehicle';
import { Contacts } from './wheels';

const DOOR_SECONDS = .9;

const factory: SystemFactory = g => {
  const all = new Set<Vehicle>() as Set<Vehicle> & Set<VehicleImpl>, specs = Object.fromEntries(SPECS.map(s => [s.id, s])), contacts = new Contacts(g), crashes = new Crashes(g), beam = new HeadBeam(g), people = new People(g), doors: { v: VehicleImpl; seat: number; t: number }[] = []; let ids = 1;
  const shared: Shared = { g, contacts, onRemoved: () => {} };

  const api: VehiclesApi = {
    specs, all,
    spawn(specId, p, heading, o = {}) {
      const spec = specs[specId] ?? specs.sedan, id = ids++, at = new THREE.Vector3(), rot = new THREE.Quaternion(), h = Number.isFinite(heading) ? heading : 0; restPose(g, RIGS[spec.id], p.x, p.y, p.z, h, at, rot); const dropped = p.y !== undefined && p.y > at.y + .15; if (dropped) at.y = p.y!;
      const v = new VehicleImpl(shared, id, spec, o.netId ?? `${g.net.selfId}:v${id}`, o.color ?? spec.colors[(Math.random() * spec.colors.length) | 0], o.role ?? 'parked', !!o.locked, at, rot, h);
      all.add(v); if (o.remote) v.setRemote(true); else if (v.role === 'parked' && !dropped) v.parkNow(); g.events.emit('vehicleSpawn', v); return v;
    },
    remove(v) {
      if (!all.has(v)) return; const i = v as VehicleImpl; for (const c of [...v.occupants]) if (c) { try { void g.characters.alight(c, { instant: true }); } catch (e) { console.error('[vehicles] alight on remove', e); } if (c.vehicle === v) c.vehicle = null; }
      v.occupants.fill(null); all.delete(v as VehicleImpl); g.events.emit('vehicleRemove', v); i.dispose();
    },
    byNetId(id) { for (const v of all) if (v.netId === id) return v; return undefined; },
    nearest(p, r, filter) { let best: Vehicle | null = null, d = r; for (const v of all) { if (Math.abs(v.pos.x - p.x) > r + 6 || Math.abs(v.pos.z - p.z) > r + 6 || Math.abs(v.pos.y - p.y) > 4 + r * .5) continue; const e = (v as VehicleImpl).distanceTo(p.x, p.z); if (e < d && (!filter || filter(v))) { d = e; best = v; } } return best; },
    pick(kind, rnd = Math.random) { let t = 0; for (const s of SPECS) t += s[kind]; let x = rnd() * t; for (const s of SPECS) if (s[kind] > 0 && (x -= s[kind]) < 0) return s.id; return 'sedan'; },
    preview(specId, color) { const s = specs[specId] ?? specs.sedan; return buildModel(s, RIGS[s.id], color ?? s.colors[0]).root; },
  };
  g.vehicles = api;

  const swing = (v: Vehicle, seat: number) => { if (v.speed > 2 || g.time.now - (v as VehicleImpl).doorAt < 1.5) return; /* somebody climbed in or out and has worked the door already */ v.setDoor?.(seat, 1); doors.push({ v: v as VehicleImpl, seat, t: DOOR_SECONDS }); };
  g.events.on('vehicleEnter', e => { if (e.vehicle.alarm) { e.vehicle.alarm = 0; e.vehicle.controls.horn = false; } if (e.char.kind === 'player') e.vehicle.locked = false; swing(e.vehicle, e.seat); }); g.events.on('vehicleExit', e => swing(e.vehicle, e.seat));

  return {
    id: 'vehicles',
    fixed(dt) { contacts.next(); for (const v of all) v.fixed(dt); people.step(dt, all); },
    postFixed(dt) { for (const v of all) { v.postFixed(dt); if (!v.asleep && !v.remote) { crashes.resolve(v, dt); if (v.immune > 0) v.touch.force = 0; } } },
    update(dt) { driverKeys(g); for (let i = doors.length - 1; i >= 0; i--) { const d = doors[i]; if ((d.t -= dt) <= 0) { if (!d.v.removed) d.v.setDoor(d.seat, 0); doors.splice(i, 1); } } const a = g.time.alpha; for (const v of all) v.update(dt, a); beam.update(); },
    dispose() { for (const v of [...all]) api.remove(v); beam.dispose(); },
  };
};
export default factory;
