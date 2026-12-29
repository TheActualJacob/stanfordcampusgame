/** Fixed points in the world the player can use. Positions, prompts and visuals are only built when the player is near, so hundreds are cheap. */
import * as THREE from 'three';
import type { Game } from '../core/types';
import { dist, type XZ } from './places';

export interface Site {
  id: string; /** Rough position, cheap to give. */ at: XZ; /** Exact standing point, worked out on first approach. */ spot?(): XZ; r?: number; label: string | (() => string | null); use(): void; when?: 'foot' | 'vehicle' | 'any'; priority?: number;
  blip?: { icon: string; color?: string; label?: string }; /** Only show the blip within this distance. */ blipWithin?: number; enabled?(): boolean;
  /** Build visuals at the exact point; returns their remover. */ show?(pos: THREE.Vector3): () => void;
}
interface Live { s: Site; pos: THREE.Vector3 | null; prompt: (() => void) | null; hide: (() => void) | null; blip: { remove(): void } | null }
const NEAR = 80, FAR = 105;
export class Sites {
  private all = new Map<string, Live>(); private t = 1;
  /** `hush` silences prompts while a mission is asking for the same button. */
  constructor(private g: Game, private hush: () => boolean = () => false) {}
  add(...sites: Site[]) { for (const s of sites) this.all.set(s.id, { s, pos: null, prompt: null, hide: null, blip: null }); this.t = 1; }
  remove(id: string) { const l = this.all.get(id); if (l) { this.off(l, true); this.all.delete(id); } }
  get(id: string) { return this.all.get(id)?.s; } ids() { return [...this.all.keys()]; }
  /** Exact standing point of a site. */ point(id: string): THREE.Vector3 | null { const l = this.all.get(id); return l ? this.locate(l) : null; }
  /** Is another site's standing point within r of this one? */ crowded(p: XZ, r: number): boolean { for (const l of this.all.values()) if (dist(l.s.at, p) < 250 && dist(this.locate(l), p) < r) return true; return false; }
  /** Standing points of everything with a prompt. */ points(): THREE.Vector3[] { return [...this.all.values()].filter(l => l.s.r !== 0).map(l => this.locate(l)); }
  refresh() { this.t = 1; }
  /** Put a site somewhere else, such as at a door that is only known once the rooms are loaded. */ move(id: string, p: XZ) { const l = this.all.get(id); if (!l) return; this.off(l, true); l.s.at = p; l.s.spot = () => p; l.pos = null; this.t = 1; }
  private locate(l: Live) { if (!l.pos) { const p = l.s.spot?.() ?? l.s.at, h = this.g.map.top(p.x, p.z); l.pos = new THREE.Vector3(p.x, h, p.z); } return l.pos; }
  private off(l: Live, blip: boolean) { l.prompt?.(); l.prompt = null; l.hide?.(); l.hide = null; if (blip) { l.blip?.remove(); l.blip = null; } }
  update(dt: number) {
    if ((this.t += dt) < 0.4) return; this.t = 0; const me = this.g.player.pos;
    for (const l of this.all.values()) {
      const s = l.s; if (s.enabled && !s.enabled()) { this.off(l, true); continue; } const d = dist(me, l.pos ?? s.at);
      if (s.blip) { const show = d < (s.blipWithin ?? Infinity); if (show && !l.blip) { const p = l.pos ?? s.at; l.blip = this.g.ui.blip({ id: 'gp:site:' + s.id, pos: { x: p.x, z: p.z }, icon: s.blip.icon, color: s.blip.color ?? '#d2c295', label: s.blip.label, edge: false, scale: 0.85 }); } else if (!show && l.blip && d > (s.blipWithin ?? Infinity) + 15) { l.blip.remove(); l.blip = null; } }
      if (d < NEAR && !l.prompt) { const p = this.locate(l), gy = this.g.physics.groundY(p.x, p.z, p.y + 0.6, 1); if (gy !== null) p.y = gy; l.prompt = this.g.interact.add({ pos: p, r: s.r ?? 3, label: () => (this.hush() ? null : typeof s.label === 'string' ? s.label : s.label()), use: s.use, when: s.when, priority: s.priority ?? 1 }); l.hide = s.show?.(p) ?? null; }
      else if (d > FAR && l.prompt) this.off(l, false);
    }
  }
}
