/** Name tags over other players. Drawn on a canvas, so a name is only ever text. */
import * as THREE from 'three';
import type { Game } from '../core/types';

const FAR = 90;
export class NameTags {
  private tags = new Map<string, { sprite: THREE.Sprite; text: string }>();
  constructor(private g: Game) {}

  update() {
    if (typeof document === 'undefined') return; const cam = this.g.camera.position, seen = new Set<string>();
    for (const p of this.g.net.players.values()) {
      const c = p.char; if (!c) continue; const at = c.vehicle?.object.position ?? c.object.position, d = at.distanceTo(cam); if (d > FAR) continue; seen.add(p.id);
      const text = p.name + '|' + p.color; let t = this.tags.get(p.id); if (t && t.text !== text) { this.remove(p.id); t = undefined; } if (!t) this.tags.set(p.id, (t = { sprite: draw(p.name, p.color), text })); if (!t.sprite.parent) this.g.scene.add(t.sprite);
      t.sprite.position.set(at.x, at.y + (c.vehicle ? c.vehicle.spec.size[1] + .55 : c.down ? .9 : 2.05), at.z); const s = .0011 * Math.max(6, d) * (this.g.camera.fov / 60); t.sprite.scale.set(256 * s, 48 * s, 1); (t.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, (FAR - d) / 25);
    }
    for (const id of [...this.tags.keys()]) if (!seen.has(id)) this.remove(id);
  }
  private remove(id: string) { const t = this.tags.get(id); if (!t) return; this.tags.delete(id); t.sprite.removeFromParent(); const m = t.sprite.material as THREE.SpriteMaterial; m.map?.dispose(); m.dispose(); }
  stop() { for (const id of [...this.tags.keys()]) this.remove(id); }
}
function draw(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d')!; x.font = '600 48px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; const w = Math.min(500, x.measureText(name).width + 64);
  x.fillStyle = 'rgba(20,16,14,.62)'; x.beginPath(); x.roundRect(256 - w / 2, 12, w, 72, 36); x.fill(); x.fillStyle = color; x.beginPath(); x.arc(256 - w / 2 + 28, 48, 9, 0, 7); x.fill(); x.fillStyle = '#f3ead8'; x.fillText(name, 264, 51, 440);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })); s.renderOrder = 10; return s;
}
