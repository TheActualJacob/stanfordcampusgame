/**
 * Looks, and only looks. The rest of the system talks to `VehicleModel`; replace `buildModel` to ship real models.
 * Placeholders are merged boxes with shared geometry per spec, so many parked cars stay cheap.
 *
 * Authoring rules for a real model: metres, faces +X, right side is +Z, origin on the ground at the middle of the wheelbase rectangle.
 * `update` gets everything needed every frame: wheels (suspension, steer, roll), lights, parts (dents, glass, lamps, smoke), lean, doors.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VehicleSpec } from '../core/types';
import type { VehicleLights, VehicleParts, WheelView } from './contract';
import type { Rig } from './tuning';

export interface ModelInput { wheels: WheelView[]; lights: VehicleLights; parts: VehicleParts; wrecked: boolean; steerAngle: number; focusDist: number }
export interface VehicleModel {
  /** Interpolated by the vehicle; characters and gadgets attach here. */ root: THREE.Object3D;
  /** Whole painted body; dents deform or tilt this. */ body: THREE.Object3D;
  /** Same order as Vehicle.wheels: hub (suspension travel and steer) with a spinning child. */ wheels: { hub: THREE.Object3D; spin: THREE.Object3D }[];
  /** One hinge per seat, or null for open vehicles. */ doors: (THREE.Object3D | null)[];
  /** Steering wheel, handlebar or null. */ steering: THREE.Object3D | null;
  setColor(c: number): void; setDoor(seat: number, open: number): void; update(v: ModelInput, dt: number): void; dispose(): void;
}

const box = (a: number, b: number, c: number, x: number, y: number, z: number) => new THREE.BoxGeometry(a, b, c).translate(x, y, z);
const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: .55, ...o });
const paints = new Map<number, THREE.MeshStandardMaterial>(), paint = (c: number) => { let m = paints.get(c); if (!m) paints.set(c, (m = std(c, { roughness: .35, metalness: .15 }))); return m; };
const MAT = { glass: std(0x1f2c38, { roughness: .15 }), rubber: std(0x141414, { roughness: .95 }), metal: std(0x9a9da1, { roughness: .4, metalness: .6 }), dark: std(0x26282b), burnt: std(0x17150f, { roughness: 1 }) };
const lamp = (off: number, on: number) => ({ off: std(off), on: std(on, { emissive: on, emissiveIntensity: 2.4 }) });
const LAMPS = { head: lamp(0xcfd3d6, 0xfff3d8), brake: lamp(0x5a1010, 0xff2412), reverse: lamp(0xb8bcc0, 0xffffff), left: lamp(0x6e4310, 0xffa41c), right: lamp(0x6e4310, 0xffa41c), red: lamp(0x4d0d0d, 0xff2020), blue: lamp(0x10204d, 0x2c5cff) };
type LampKey = keyof typeof LAMPS;
interface Kit { body: THREE.BufferGeometry; glass: THREE.BufferGeometry | null; dark: THREE.BufferGeometry | null; lamps: Partial<Record<LampKey, THREE.BufferGeometry>>; door: THREE.BufferGeometry | null; wheel: THREE.BufferGeometry; steer: THREE.BufferGeometry | null }
const kits = new Map<string, Kit>(), join = (...g: THREE.BufferGeometry[]) => (g.length ? mergeGeometries(g)! : null);

function carKit(s: VehicleSpec, rig: Rig): Kit {
  const [l, h, w] = s.size, T = rig.tune, y0 = T.clear, boxy = /van|bus|fire/.test(s.cls), cart = s.cls === 'cart', belt = cart ? .62 : boxy ? h * .5 : h * .62, body: THREE.BufferGeometry[] = [box(l, belt - y0, w, 0, (belt + y0) / 2, 0)], glass: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  if (cart) { body.push(box(l * .7, .06, w, -l * .05, h - .03, 0)); for (const x of [-.38, .28]) for (const z of [-1, 1]) dark.push(box(.05, h - belt, .05, x * l, (h + belt) / 2, z * (w / 2 - .06))); dark.push(box(.45, .12, w * .85, s.seats[0].pos[0], belt + .05, 0)); }
  else if (boxy) { body.push(box(l * .74, h - belt, w, -l * .13, (h + belt) / 2, 0)); glass.push(box(l * .22, (h - belt) * .7, w * .94, l * .35, belt + (h - belt) * .4, 0)); }
  else { const cab = s.cls === 'pickup' ? [.02, .3] : [-.12, .5]; glass.push(box(l * cab[1], h - belt - .05, w * .84, l * cab[0], (h + belt - .05) / 2, 0)); body.push(box(l * cab[1] * .86, .06, w * .8, l * cab[0], h - .03, 0)); if (s.cls === 'pickup') dark.push(box(l * .32, .04, w * .82, -l * .31, belt + .02, 0)); }
  const ly = y0 + (belt - y0) * .62, k = w * .34, pair = (x: number, a: number, b: number, dz = k) => join(box(.06, a, b, x, ly, -dz), box(.06, a, b, x, ly, dz))!;
  const lamps: Kit['lamps'] = { head: pair(l / 2, .14, .3), brake: pair(-l / 2, .14, .3), reverse: pair(-l / 2, .1, .12, w * .16), left: join(box(.08, .1, .1, l / 2, ly, -w * .47), box(.08, .1, .1, -l / 2, ly, -w * .47))!, right: join(box(.08, .1, .1, l / 2, ly, w * .47), box(.08, .1, .1, -l / 2, ly, w * .47))! };
  if (s.tags.includes('siren')) { lamps.red = box(.25, .1, w * .3, l * (boxy ? .3 : -.1), h + .05, -w * .2); lamps.blue = box(.25, .1, w * .3, l * (boxy ? .3 : -.1), h + .05, w * .2); }
  const wheel = new THREE.CylinderGeometry(T.radius, T.radius, T.tyre, 14).rotateX(Math.PI / 2), hub = box(T.radius * 1.1, T.radius * .22, T.tyre * 1.04, 0, 0, 0);
  return { body: join(...body)!, glass: join(...glass), dark: join(...dark), lamps, door: cart ? null : box(1, (belt - y0) * .8, .05, -.5, 0, 0), wheel: mergeGeometries([wheel, hub])!, steer: new THREE.TorusGeometry(.18, .02, 6, 14).rotateY(Math.PI / 2) };
}
function cycleKit(s: VehicleSpec, rig: Rig): Kit {
  const T = rig.tune, [l, h, w] = s.size, r = T.radius, [xf, xr] = T.axle, seat = s.seats[0].pos, wheel = new THREE.CylinderGeometry(r, r, s.id === 'skateboard' ? .19 : T.tyre, 14).rotateX(Math.PI / 2), spoke = box(r * 1.5, .03, T.tyre * .6, 0, 0, 0), lamps: Kit['lamps'] = {};
  if (s.id === 'skateboard') return { body: box(l, .02, w * .85, 0, h - .01, 0), glass: null, dark: null, lamps, door: null, wheel, steer: null };
  if (s.id === 'scooter') { lamps.head = box(.05, .06, .06, xf + .04, h - .12, 0); lamps.brake = box(.04, .05, .1, xr - .05, .2, 0); return { body: box(xf - xr, .05, .14, 0, .14, 0), glass: null, dark: box(.05, h - .15, .05, xf - .06, h / 2 + .05, 0), lamps, door: null, wheel: mergeGeometries([wheel, spoke])!, steer: box(.03, .03, w, xf - .08, h - .02, 0) }; }
  const moto = s.cls === 'motorcycle', body = moto ? [box(.95, .34, .26, 0, .55, 0), box(.5, .2, .28, .18, .78, 0)] : [box(.62, .05, .04, 0, .66, 0), box(.05, .5, .04, -.14, .55, 0), box(.5, .04, .04, -.28, .36, 0), box(.05, .55, .04, xf - .12, .62, 0)]; lamps.head = box(.06, .1, .1, xf - .02, h - .18, 0); lamps.brake = box(.05, .06, .12, xr - .1, .68, 0); if (moto) { lamps.left = box(.05, .05, .05, xr - .1, .62, -.16); lamps.right = box(.05, .05, .05, xr - .1, .62, .16); }
  return { body: join(...body)!, glass: null, dark: box(moto ? .7 : .24, .07, .2, seat[0] - (moto ? .15 : 0), seat[1] - .12, 0), lamps, door: null, wheel: mergeGeometries([wheel, spoke])!, steer: box(.04, .04, w, xf - .16, h - .03, 0) };
}

export function buildModel(spec: VehicleSpec, rig: Rig, color: number): VehicleModel {
  let kit = kits.get(spec.id); if (!kit) kits.set(spec.id, (kit = rig.tune.kind === 'car' ? carKit(spec, rig) : cycleKit(spec, rig))); const k = kit, root = new THREE.Group(), body = new THREE.Group(), detail = new THREE.Group(); root.add(body); body.add(detail); let color0 = color, burnt = false, seen = -1;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, shadow = true) => { const q = new THREE.Mesh(g, m); q.castShadow = shadow; q.receiveShadow = shadow; to.add(q); return q; };
  const shell = mesh(k.body, paint(color), body); shell.name = 'body'; const glass = k.glass && mesh(k.glass, MAT.glass, body); if (k.dark) mesh(k.dark, MAT.dark, body);
  const lamps = Object.fromEntries(Object.entries(k.lamps).map(([n, g]) => [n, mesh(g!, LAMPS[n as LampKey].off, detail, false)])) as Partial<Record<LampKey, THREE.Mesh>>, set = (n: LampKey, on: boolean) => { const m = lamps[n]; if (m) m.material = on ? LAMPS[n].on : LAMPS[n].off; };
  const T = rig.tune, spots = T.kind === 'car' ? [0, 1, 2, 3].map(i => [T.axle[i >> 1], i & 1 ? T.track : -T.track]) : T.axle.map(x => [x, 0]), wheels = spots.map(([x, z]) => { const hub = new THREE.Group(); hub.position.set(x, T.radius, z); const spin = mesh(k.wheel, MAT.rubber, hub); root.add(hub); return { hub, spin }; });
  const doors = spec.seats.map(s => { if (!k.door || spec.cls === 'bus') return null; const hinge = new THREE.Group(); hinge.position.set(s.pos[0] + .5, T.clear + (spec.size[1] * .6 - T.clear) * .5, s.side * (spec.size[2] / 2 + .01)); mesh(k.door, shell.material as THREE.Material, hinge, false).name = 'door'; detail.add(hinge); return hinge; }), doorT = doors.map(() => 0), doorV = doors.map(() => 0);
  let steering: THREE.Object3D | null = null; if (k.steer) { steering = mesh(k.steer, MAT.dark, detail, false); if (T.kind === 'car') { const s = spec.seats[0].pos; steering.position.set(s[0] + .42, s[1] + .42, s[2]); } }
  const repaint = () => { const m = burnt ? MAT.burnt : paint(color0); shell.material = m; for (const d of doors) if (d) (d.children[0] as THREE.Mesh).material = m; };
  return {
    root, body, wheels, doors, steering,
    setColor(c) { color0 = c; repaint(); }, setDoor(i, o) { if (i in doorT) doorT[i] = o; },
    update(v, dt) {
      detail.visible = v.focusDist < 90; for (let i = 0; i < wheels.length; i++) { const w = v.wheels[i], h = wheels[i].hub; h.position.y = T.radius + w.y - (v.parts.wheels[i].flat ? .05 : 0); h.rotation.y = -w.steer; h.rotation.x = v.parts.wheels[i].bent * .12; wheels[i].spin.rotation.z = -w.roll; }
      if (v.parts.version !== seen || burnt !== v.wrecked) { seen = v.parts.version; const p = v.parts.panels; if (burnt !== v.wrecked) { burnt = v.wrecked; repaint(); } body.rotation.set((p.right - p.left) * .02, 0, (p.rear - p.front) * .015); body.scale.set(1 - (p.front + p.rear) * .03, 1 - p.top * .08, 1 - (p.left + p.right) * .02); if (glass) { const b = v.parts.glass; glass.visible = (b.front + b.rear + b.left + b.right) / 4 < .8; } }
      if (!detail.visible) return; const l = v.lights; set('head', l.head); set('brake', l.brake); set('reverse', l.reverse); set('left', l.left); set('right', l.right); set('red', l.siren === 1); set('blue', l.siren === 2); if (steering) { if (T.kind === 'car') steering.rotation.x = v.steerAngle * 5; else steering.rotation.y = -v.steerAngle; }
      for (let i = 0; i < doors.length; i++) { const d = doors[i]; if (!d || doorV[i] === doorT[i]) continue; doorV[i] += Math.max(-dt * 2.6, Math.min(dt * 2.6, doorT[i] - doorV[i])); d.rotation.y = doorV[i] * 1.15 * spec.seats[i].side; }
    },
    dispose() { root.clear(); },
  };
}
