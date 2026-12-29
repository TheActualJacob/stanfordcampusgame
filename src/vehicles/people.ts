/** Vehicles against people. Bodies do not collide physically (a kinematic pedestrian would stop a bus); hits are found by overlap and turned into knockdowns. */
import * as THREE from 'three';
import type { Character, Game } from '../core/types';
import type { VehicleImpl } from './vehicle';
const KNOCK = 1.4, d = new THREE.Vector3(), dir = new THREE.Vector3(), last = new WeakMap<Character, number>();

export function hitPeople(g: Game, vehicles: Iterable<VehicleImpl>) {
  const people = g.characters.all; if (!people.size) return;
  for (const v of vehicles) {
    if (v.asleep || v.fallen || v.wrecked && Math.abs(v.speed) < 3) continue; const sp = Math.hypot(v.vel.x, v.vel.z); if (sp < KNOCK) continue; const [l, h, w] = v.spec.size, hx = l / 2 + .28 + sp / 120, hz = w / 2 + .24, reach = (hx + hz) * (hx + hz), ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    for (const c of people) {
      const dx = c.pos.x - v.pos.x, dz = c.pos.z - v.pos.z; if (dx * dx + dz * dz > reach || c.vehicle || c.down) continue; const dy = c.pos.y - v.pos.y; if (dy > Math.max(.35, h * .8) || dy < -1.6) continue; const x = dx * ch + dz * sh, z = -dx * sh + dz * ch; if (Math.abs(x) > hx || Math.abs(z) > hz) continue;
      const rx = v.vel.x - c.vel.x, rz = v.vel.z - c.vel.z; if (rx * dx + rz * dz < 0) continue; const rel = Math.hypot(rx, rz), now = g.time.now; if (rel < KNOCK || now - (last.get(c) ?? -9) < .8) continue; last.set(c, now);
      const light = Math.min(1, v.rig.mass / 400); dir.set(v.vel.x / sp, 0, v.vel.z / sp).addScaledVector(d.set(-sh, 0, ch), Math.sign(z) * .35 * (1 - Math.min(1, Math.abs(x) / hx))).normalize(); const push = Math.min(12, rel * .72) * (.45 + .55 * light);
      g.events.emit('impact', { a: v.tag, b: { kind: 'character', ref: c }, pos: new THREE.Vector3(c.pos.x, c.pos.y + .9, c.pos.z), strength: rel });
      if (!g.characters.all.has(c) || v.removed) continue; // a listener may have cleared either of them away
      if (!c.remote) { c.knock(new THREE.Vector3(dir.x * push, Math.min(5, 1.2 + rel * .14 * light), dir.z * push), Math.min(4.5, 1.2 + rel * .16)); if (rel > 3.5) c.hurt(Math.min(75, (rel - 3.5) * 3.1 * (.4 + .6 * light)), v, dir.clone()); }
      if (!v.remote) { v.slowBy(v.rig.mass / (v.rig.mass + 75)); if (v.isTwo && rel > v.rig.tune.throwAt * 1.5 && v.driver) v.throwRiders(d.copy(v.vel).multiplyScalar(.7)); }
    }
  }
}
