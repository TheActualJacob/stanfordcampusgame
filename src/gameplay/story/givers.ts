/** Map markers and people for scripts that can be started: a blip each, and a person or prompt once the player is close. */
import * as THREE from 'three';
import type { Character } from '../../core/types';
import type { Kit, Person } from '../engine/scene';
import type { MissionEngine } from '../engine/missions';
import type { ScriptDef } from '../engine/types';
import { dist } from '../places';
import type { Lift } from '../town/lift';
import { CAST } from './cast';

const ICON: Record<ScriptDef['kind'], { icon: string; color: string }> = { story: { icon: 'mission', color: '#e0a83a' }, side: { icon: 'job', color: '#8fb8d4' }, race: { icon: 'race', color: '#b83a4b' }, delivery: { icon: 'delivery', color: '#e0a83a' }, activity: { icon: 'activity', color: '#8fb8d4' } };
const SHOW = 75, HIDE = 110;
interface Marker { def: ScriptDef; blip: { remove(): void } | null; prompt: (() => void) | null; npc: Character | null }

export class Givers {
  private marks = new Map<string, Marker>(); private t = 1; /** what was open before the mission that just ended */ private open: Set<string> | null = null; private news = 0;
  constructor(private kit: Kit, private engine: MissionEngine, private lift: Lift) { const soon = () => { this.t = 1; }; kit.g.events.on('missionStart', () => { this.open = this.list(); this.news = 0; this.hideAll(); }); kit.g.events.on('missionEnd', e => { soon(); if (e.passed && this.engine.defs.get(e.id)?.kind === 'story') this.news = 5.5; }); }
  private list() { return new Set([...this.engine.defs.values()].filter(d => !d.unlisted && this.engine.unlocked(d)).map(d => d.id)); }
  /** After a story mission: what is new on the map, and during the first act the way to whoever is next. */
  private tell() {
    const { g } = this.kit, was = this.open, fresh = [...this.engine.defs.values()].filter(d => d.kind !== 'story' && !d.id.startsWith('life-') && !d.unlisted && this.engine.unlocked(d) && !was?.has(d.id)).map(d => d.name); this.open = null; if (fresh.length) this.kit.mail.post(fresh.length > 3 ? `${fresh.slice(0, 2).join(', ')} and ${fresh.length - 2} more` : fresh.join(', '), { icon: 'map', title: 'New on the map' });
    const next = this.lift.next; this.lift.offer(); if (next && (next.act ?? 1) === 1 && !g.ui.waypoint) { const p = next.at(); g.ui.setWaypoint({ x: p.x, z: p.z }); }
  }
  private person(d: ScriptDef): Person | null { return d.kind === 'story' ? Object.values(CAST).find(c => c.name === d.giver) ?? { name: d.giver } : null; }
  private clear(m: Marker, all = true) { m.prompt?.(); m.prompt = null; if (m.npc) { if (this.kit.g.characters.all.has(m.npc)) this.kit.g.characters.remove(m.npc); m.npc = null; } if (all) { m.blip?.remove(); m.blip = null; } }
  private hideAll() { for (const m of this.marks.values()) this.clear(m); this.marks.clear(); }
  get count() { return this.marks.size; }
  update(dt: number) {
    if (this.kit.mail.party) { if (this.marks.size) this.hideAll(); this.t = 1; return; } if (this.news > 0 && !this.engine.run && (this.news -= dt) <= 0) this.tell();
    if ((this.t += dt) < 0.5) return; this.t = 0; const { g, places } = this.kit, me = g.player.pos; if (this.engine.run || this.engine.hold) { if (this.marks.size) this.hideAll(); return; }
    for (const d of this.engine.defs.values()) {
      // Finished story missions are replayed from the phone, not from the street.
      const on = !d.unlisted && this.engine.unlocked(d) && !(d.kind === 'story' && this.engine.done(d.id)); let m = this.marks.get(d.id); if (!on) { if (m) { this.clear(m); this.marks.delete(d.id); } continue; }
      const p = d.at(); if (!m) { const k = ICON[d.kind]; this.marks.set(d.id, (m = { def: d, prompt: null, npc: null, blip: g.ui.blip({ id: 'gp:start:' + d.id, pos: { x: p.x, z: p.z }, icon: d.icon ?? k.icon, color: k.color, label: d.kind === 'story' ? `${d.giver}: ${d.name}` : d.name, edge: d.kind === 'story' }) })); }
      const r = dist(me, p); if (r < SHOW && !m.prompt) {
        const y = places.map.height(p.x, p.z), who = this.person(d), gy = g.physics.groundY(p.x, p.z, y + 0.6, 1) ?? y; m.prompt = g.interact.add({ pos: new THREE.Vector3(p.x, gy + 0.2, p.z), r: who ? 4 : 6, when: who ? 'foot' : 'any', label: () => (this.engine.run ? null : who ? `Talk to ${who.name}: ${d.name}` : d.name), use: () => this.engine.start(d.id), priority: who ? 4 : 2 });
        if (who) { const h = 'heading' in p ? (p as { heading: number }).heading : 0; m.npc = g.characters.spawn({ kind: 'npc', pos: { x: p.x + 1.5, y: gy, z: p.z }, heading: h, look: this.kit.look(who), name: who.name }); m.npc.data.giver = d.id; }
      } else if (r > HIDE && m.prompt) this.clear(m, false);
    }
  }
}
