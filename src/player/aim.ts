/** Aiming: what is under the reticle, a gentle pull towards targets, and the reticle itself. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Character, Game, Vehicle } from '../core/types';
import type { Aim } from './contract';
import { clamp, wrap } from './math';

const v = new THREE.Vector3(), RANGE = 120;
export class Aiming {
  readonly aim: Aim = { active: false, from: new THREE.Vector3(), dir: new THREE.Vector3(1, 0, 0), point: new THREE.Vector3(), dist: RANGE, target: null }; private el: HTMLElement | null = null; private on = false; private hot = false; private near: Character | null = null; private nearYaw = 0; private nearPitch = 0; private off = 9;
  constructor(private g: Game) {}
  /** Person closest to the reticle, in angle. */
  private seek(c: Character) { const cam = this.g.camera, d = this.aim.dir; this.near = null; this.off = 9; for (const o of this.g.characters.all) { if (o === c || o.dead || o.down) continue; v.copy(o.pos); v.y += 1.15; v.sub(cam.position); const l = v.length(); if (l > 45 || l < 2) continue; const k = v.dot(d) / l; if (k < .985) continue; const a = Math.acos(Math.min(1, k)) - .45 / l; if (a < this.off) { this.off = a; this.near = o; this.nearYaw = Math.atan2(v.z, v.x); this.nearPitch = Math.asin(v.y / l); } } }
  /** Slows the look near a target and drifts with it. Strong on a pad, barely there on a mouse. */
  assist(yaw: number, pitch: number, dx: number, dy: number, dt: number): { dx: number; dy: number } {
    if (!this.aim.active || !this.near || this.off > .1) return { dx, dy }; const pad = this.g.input.device !== 'kbm', k = clamp(1 - Math.max(0, this.off) / .1, 0, 1), slow = 1 - k * (pad ? .5 : .12), pull = pad ? k * 1.5 * dt : 0; return { dx: dx * slow + clamp(wrap(this.nearYaw - yaw), -.2, .2) * pull * 3, dy: dy * slow - clamp(this.nearPitch - pitch, -.2, .2) * pull * 2 };
  }
  /** What the line of sight meets, looking through the player's own body: in first person the eye is inside it. */
  private past(c: Character, from: THREE.Vector3, dir: THREE.Vector3) { const P = this.g.physics; let h = P.raycast(from, dir, RANGE); if (h?.tag?.ref !== c) return h; const solid = P.raycast(from, dir, RANGE, G.GROUND | G.STATIC | G.VEHICLE | G.PROP); from.addScaledVector(dir, 1.1); h = P.raycast(from, dir, RANGE, G.CHARACTER); from.addScaledVector(dir, -1.1); if (h && h.tag?.ref !== c && (!solid || h.dist + 1.1 < solid.dist)) { h.dist += 1.1; return h; } return solid; }
  /** After the camera has settled. */
  settle(c: Character, active: boolean, show: boolean, scripted: { yaw: number; pitch: number } | null = null) {
    const g = this.g, a = this.aim, cam = g.camera; a.active = active; a.from.copy(cam.position); cam.getWorldDirection(a.dir); if (scripted) { const k = Math.cos(scripted.pitch); a.dir.set(Math.cos(scripted.yaw) * k, Math.sin(scripted.pitch), Math.sin(scripted.yaw) * k); a.from.copy(c.pos).setY(c.pos.y + 1.6); } /* somebody else has the camera: aim from the eyes */ const start = c.vehicle ? 0 : scripted ? .45 : Math.max(0, v.copy(c.pos).sub(a.from).setY(0).length() - .15); v.copy(a.from).addScaledVector(a.dir, start); const h = active || show ? this.past(c, v, a.dir) : null; a.target = null;
    if (h) { a.point.copy(h.point); a.dist = h.dist + start; if (h.tag?.kind === 'character' || h.tag?.kind === 'ragdoll' || h.tag?.kind === 'vehicle') a.target = (h.tag.ref as Character | Vehicle) ?? null; } else { a.dist = RANGE; a.point.copy(a.from).addScaledVector(a.dir, active ? RANGE : 40); } if (active) this.seek(c); this.draw(active && show, !!a.target);
  }
  private draw(on: boolean, hot: boolean) {
    if (typeof document === 'undefined' || !document.body) return; if (on === this.on && hot === this.hot) return; this.on = on; this.hot = hot;
    if (!this.el) { const e = (this.el = document.createElement('div')); e.setAttribute('aria-hidden', 'true'); e.style.cssText = 'position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;pointer-events:none;opacity:0;transition:opacity .12s,transform .12s;z-index:4'; e.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26" fill="none" stroke-linecap="round"><g stroke="#000" stroke-opacity=".45" stroke-width="3.2"><path d="M13 3.5v3M13 19.5v3M3.5 13h3M19.5 13h3"/></g><g class="r" stroke="#fff" stroke-width="1.6"><path d="M13 3.5v3M13 19.5v3M3.5 13h3M19.5 13h3"/></g><circle cx="13" cy="13" r="1.5" fill="#fff"/></svg>'; document.body.appendChild(e); }
    this.el.style.opacity = on ? '1' : '0'; this.el.style.transform = hot ? 'scale(.8)' : 'scale(1)'; const r = this.el.querySelector('.r') as SVGElement | null; if (r) r.style.stroke = hot ? '#ffb43a' : '#fff';
  }
  dispose() { this.el?.remove(); }
}
