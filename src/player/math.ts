import * as THREE from 'three';
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), lerp = (a: number, b: number, t: number) => a + (b - a) * t, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach with a time constant in seconds. */ export const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / Math.max(1e-4, tau));
/** Critically damped spring. */
export class Spring { v = 0; constructor(public x: number, public w: number) {} step(to: number, dt: number, w = this.w) { const n = Math.max(1, Math.ceil(dt * w * 2)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * (to - this.x) - 2 * w * this.v) * h; this.x += this.v * h; } return this.x; } set(x: number) { this.x = x; this.v = 0; } }
/** Smooth 1D noise, -1..1. */ export const wobble = (t: number, seed: number) => (Math.sin(t * 1 + seed * 12.9) + Math.sin(t * 2.17 + seed * 4.1) * .5 + Math.sin(t * 4.33 + seed * 7.7) * .25) / 1.75;
export const UP = new THREE.Vector3(0, 1, 0);
