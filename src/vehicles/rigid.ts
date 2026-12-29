/** Scratch copy of one rigid body. Simulations read it, integrate substeps on it in plain numbers, and write velocities back. */
import type RAPIER from '@dimforge/rapier3d-compat';
export const GRAVITY = 9.81;
const V = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 };
export class Rigid {
  // origin, centre of mass offset (world), velocity of the centre of mass, angular velocity
  px = 0; py = 0; pz = 0; cx = 0; cy = 0; cz = 0; vx = 0; vy = 0; vz = 0; wx = 0; wy = 0; wz = 0;
  // basis: forward, up, right
  fx = 1; fy = 0; fz = 0; ux = 0; uy = 1; uz = 0; rx = 0; ry = 0; rz = 1;
  // accumulated force and torque of the current substep
  Fx = 0; Fy = 0; Fz = 0; Tx = 0; Ty = 0; Tz = 0;
  im = 0; iRoll = 0; iYaw = 0; iPitch = 0;
  read(b: RAPIER.RigidBody, mass: number, inertia: readonly number[], comX: number, comY: number) {
    b.translation(V); this.px = V.x; this.py = V.y; this.pz = V.z; b.rotation(Q); const { x, y, z, w } = Q;
    this.fx = 1 - 2 * (y * y + z * z); this.fy = 2 * (x * y + w * z); this.fz = 2 * (x * z - w * y);
    this.ux = 2 * (x * y - w * z); this.uy = 1 - 2 * (x * x + z * z); this.uz = 2 * (y * z + w * x);
    this.rx = 2 * (x * z + w * y); this.ry = 2 * (y * z - w * x); this.rz = 1 - 2 * (x * x + y * y);
    this.cx = this.fx * comX + this.ux * comY; this.cy = this.fy * comX + this.uy * comY; this.cz = this.fz * comX + this.uz * comY;
    b.linvel(V); this.vx = V.x; this.vy = V.y; this.vz = V.z; b.angvel(V); this.wx = V.x; this.wy = V.y; this.wz = V.z;
    this.im = 1 / mass; this.iRoll = 1 / inertia[0]; this.iYaw = 1 / inertia[1]; this.iPitch = 1 / inertia[2];
  }
  begin() { this.Fx = this.Fy = this.Fz = this.Tx = this.Ty = this.Tz = 0; }
  /** Force at an offset from the centre of mass. */
  add(fx: number, fy: number, fz: number, ox: number, oy: number, oz: number) { this.Fx += fx; this.Fy += fy; this.Fz += fz; this.Tx += oy * fz - oz * fy; this.Ty += oz * fx - ox * fz; this.Tz += ox * fy - oy * fx; }
  end(h: number) {
    this.vx += this.Fx * this.im * h; this.vy += (this.Fy * this.im - GRAVITY) * h; this.vz += this.Fz * this.im * h;
    const a = (this.Tx * this.fx + this.Ty * this.fy + this.Tz * this.fz) * this.iRoll * h, b = (this.Tx * this.ux + this.Ty * this.uy + this.Tz * this.uz) * this.iYaw * h, c = (this.Tx * this.rx + this.Ty * this.ry + this.Tz * this.rz) * this.iPitch * h;
    this.spin(a, b, c);
  }
  /** Add angular velocity about the body axes: roll (forward axis), yaw (up), pitch (right). */
  spin(roll: number, yaw: number, pitch: number) { this.wx += this.fx * roll + this.ux * yaw + this.rx * pitch; this.wy += this.fy * roll + this.uy * yaw + this.ry * pitch; this.wz += this.fz * roll + this.uz * yaw + this.rz * pitch; }
  /** Switch the velocity between the centre of mass (what the engine stores) and the origin (the tyre contact line a bike leans about). */
  toOrigin() { this.vx -= this.wy * this.cz - this.wz * this.cy; this.vy -= this.wz * this.cx - this.wx * this.cz; this.vz -= this.wx * this.cy - this.wy * this.cx; }
  toCom() { this.vx += this.wy * this.cz - this.wz * this.cy; this.vy += this.wz * this.cx - this.wx * this.cz; this.vz += this.wx * this.cy - this.wy * this.cx; }
  /** The body has gravity scale 0: velocities written here are exactly what it moves with. */
  write(b: RAPIER.RigidBody) { V.x = this.vx; V.y = this.vy; V.z = this.vz; b.setLinvel(V, true); V.x = this.wx; V.y = this.wy; V.z = this.wz; b.setAngvel(V, true); }
}

/** Static friction: remembers where a held vehicle stopped and gives a tiny velocity back towards it, so nothing creeps down a slope. */
export class Anchor {
  private x = 0; private z = 0; private on = false; vx = 0; vz = 0;
  update(hold: boolean, px: number, pz: number, speed: number) {
    if (!hold || speed > .3) { this.on = false; this.vx = this.vz = 0; return; } if (!this.on) { if (speed > .06) return; this.on = true; this.x = px; this.z = pz; }
    const dx = this.x - px, dz = this.z - pz, d = Math.hypot(dx, dz); if (d > .2) { this.on = false; this.vx = this.vz = 0; return; } const k = Math.min(5, .15 / Math.max(1e-6, d)); this.vx = dx * k; this.vz = dz * k;
  }
}
/**
 * Force that stops a falling mass within the travel a wheel has left, so that hard landings end on the wheels. If the hull reaches the ground instead,
 * the physics engine may report false sideways contacts at the seams of the terrain grid and stop the vehicle dead.
 * The limit has to cover a 4 m drop on a board: 8.9 m/s within 7 cm take 560 m/s².
 * @param into closing speed m/s  @param room travel left before the hull touches, m  @param h substep, s
 */
export function landing(mass: number, into: number, room: number, h: number): number { return into <= 0 ? 0 : mass * Math.min(into * into / (2 * Math.max(.02, room)), into / h, 700); }
