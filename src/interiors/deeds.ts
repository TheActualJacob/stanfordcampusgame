/** What can be done in a room: prompts while the player is inside, sitting, sleeping, looking at things, the light switch, counters, and the people who belong there. */
import * as THREE from 'three';
import { G } from '../core/physics';
import type { Character, Game } from '../core/types';
import type { Service } from './service';
import type { RoomLight } from './light';
import type { Place } from './place';
import type { Plan, Spot } from './plan';

export class Deeds {
  private off: (() => void)[] = []; private staff: Character[] = []; private plan: Plan | null = null; private o = new THREE.Vector3(); private seat: { s: Spot; back: THREE.Vector3; h: number } | null = null; private looking = false; /** the player belongs in the picture: a mirror */ posing = false; /** looking out of a window */ window = false; private place: Place | null = null; private wait = 0;
  constructor(private g: Game, private service: Service, private light: RoomLight, private leave: () => Promise<void>, private lift: () => Promise<void> = async () => {}) {}
  open(p: Plan, origin: THREE.Vector3, place: Place) {
    this.plan = p; this.place = place; this.o.copy(origin); const { g } = this, w = (v: [number, number, number]) => new THREE.Vector3(v[0], 0, v[2]).add(origin); /* reach is measured from the feet in all directions, so every point lies on the floor below its thing */
    this.off.push(g.interact.add({ pos: w(p.exit), r: 1.2, priority: 2, label: () => (this.free ? 'Leave' : null), use: () => void this.leave() }));
    for (const s of p.spots) this.off.push(g.interact.add({ pos: w(s.at), r: s.r ?? 1, priority: s.deed === 'lamp' ? 3 : 2, label: () => (this.free ? this.label(s) : null), use: () => this.use(s) }));
    this.crew();
  }
  close() { for (const f of this.off) f(); this.off = []; for (const c of this.staff) if (this.g.characters.all.has(c)) this.g.characters.remove(c); this.staff = []; if (this.seat) { this.g.player.unlock('interiors:seat'); this.seat = null; } if (this.looking) { this.g.player.unlock('interiors:look'); this.looking = this.window = this.posing = false; } this.plan = null; this.place = null; this.g.ui.help(null); }
  private get free() { return !this.seat && !this.looking && !this.g.player.locked; }
  /** How far the player looks past a point of the room, in radians. */
  private aim(x: number, z: number) { const c = this.g.player.char.pos, d = Math.atan2(z + this.o.z - c.z, x + this.o.x - c.x) - this.g.player.camera.yaw; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); }
  /** Switches are beside the door: whoever looks at the switch means the switch, otherwise the door. */
  private atSwitch(s: Spot) { const { exit: e, box: [a, b] } = this.plan!, w = [e[0] - a[0], b[0] - e[0], e[2] - a[2], b[2] - e[2]], k = w.indexOf(Math.min(...w)); return this.aim(s.at[0], s.at[2]) < this.aim(e[0] + (k === 0 ? -.6 : k === 1 ? .6 : 0), e[2] + (k === 2 ? -.6 : k === 3 ? .6 : 0)); }
  private label(s: Spot) { if (s.deed === 'lamp') return !this.atSwitch(s) ? null : this.light.lit ? 'Switch the light off' : 'Switch the light on'; if (s.deed === 'sleep' && this.service.mission) return null; return s.label; }
  /** Staff and guests. They are marked remote, so the network leaves them alone and every player brings their own. */
  private crew() {
    const { g } = this, p = this.plan!, h = g.env.tod; for (const [i, e] of p.people.entries()) { if (e.from !== undefined && e.to !== undefined && (e.from < e.to ? h < e.from || h > e.to : h < e.from && h > e.to)) continue; try { const c = g.characters.spawn({ kind: 'npc', pos: { x: e.at[0] + this.o.x, y: e.at[1] + this.o.y, z: e.at[2] + this.o.z }, heading: e.heading, look: this.service.look(e.cast) ?? e.look, name: e.name ?? '', netId: `room:${g.interiors.current ?? 'x'}:${i}:${g.net.selfId}`, remote: true }); c.teleport(new THREE.Vector3(e.at[0], e.at[1], e.at[2]).add(this.o), e.heading); c.data.room = true; if (e.do !== 'stand') c.play(e.do, { hold: true }); this.staff.push(c); if (e.says?.length) { let k = 0; this.off.push(g.interact.add({ pos: c.pos.clone().setY(this.o.y), r: 1.4, priority: 0, label: () => (this.free ? `Talk to ${e.name ?? 'them'}` : null), use: () => { const line = e.says![k++ % e.says!.length]; c.lookAt(g.player.pos.clone().setY(g.player.pos.y + 1.6)); void g.ui.subtitle(e.name ?? '', line, 3600); } })); } } catch { /* no people system */ } }
  }
  private use(s: Spot) {
    const { g } = this, c = g.player.char; switch (s.deed) {
      case 'sleep': void this.service.sleep(); return;
      case 'lamp': this.light.lampsOn = !this.light.lit; g.audio.play('click', { volume: .5 }); return;
      case 'exit': void this.leave(); return;
      case 'lift': void this.lift(); return;
      case 'sit': { const at = new THREE.Vector3(...(s.stand ?? s.at)).add(this.o), h = s.heading ?? c.heading; this.seat = { s, back: c.pos.clone(), h }; g.player.lock('interiors:seat'); c.move(0, 0); this.place?.seat(at.x - this.o.x, at.z - this.o.z, true); c.teleport(at, h); c.play(s.data === 'study' ? 'study' : 'sit', { hold: true }); this.wait = .5; if (s.shot) this.shot(s); else this.turn(at, h); return; }
      case 'wear': this.counter('clothes'); return;
      case 'garage': this.counter('garage'); return;
      case 'shop': this.counter(s.data ?? ''); return;
      case 'coffee': c.play('drink'); c.stamina = 1; c.health = Math.min(100, c.health + 5); g.audio.play('pickup', { volume: .5 }); return;
      default: if (s.data === 'bell') g.audio.play('bell.small'); if (s.text?.length && !s.shot) { g.ui.notify(s.text[Math.floor(g.time.now * 7) % s.text.length]); return; } this.looking = true; this.window = s.deed === 'window'; this.wait = .5; g.player.lock('interiors:look'); c.move(0, 0); this.posing = !!s.stand; if (s.stand) c.teleport(new THREE.Vector3(...s.stand).add(this.o), s.heading ?? c.heading); this.shot(s); if (s.text?.length) g.ui.notify(s.text[0]);
    }
  }
  /** Turns the camera so that it has room behind the seat and most of the room in front of it. */
  private turn(at: THREE.Vector3, h: number) { const { g } = this, from = at.clone().setY(at.y + 1.3), free = (a: number, max: number) => g.physics.raycast(from, { x: Math.cos(a), y: .05, z: Math.sin(a) }, max, G.STATIC | G.PROP)?.dist ?? max; let best = h, most = 0; for (const a of [.6, -.6, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2]) { const n = free(h + a + Math.PI, 2.2) + free(h + a, 12) * .18; if (n > most + .1) { most = n; best = h + a; } } g.player.camera.yaw = best; g.player.camera.pitch = -.16; }
  private shot(s: Spot) { const q = s.shot; if (q) this.g.player.camera.shot({ pos: new THREE.Vector3(...q.pos).add(this.o), look: new THREE.Vector3(...q.look).add(this.o), fov: q.fov, blend: .7 }); }
  private counter(what: string) { if (!this.service.open(what)) this.g.ui.notify('Nobody here. The bell is broken too'); }
  update(dt: number) {
    const { g } = this, i = g.input, c = g.player.char; if (!this.seat && !this.looking) return; g.ui.help(this.seat ? 'E: Get up' : 'E: Step back'); /* every frame, like the prompts it stands in for */ if ((this.wait -= dt) > 0) return; const up = i.pressed('interact') || i.pressed('ui_back') || i.pressed('jump') || Math.hypot(i.moveX, i.moveY) > .6; if (!up || g.ui.captured) return;
    if (this.seat) { const s = this.seat, q = s.s.stand ?? s.s.at; this.seat = null; c.stopAction(); c.teleport(s.back, s.h); this.place?.seat(q[0], q[2], false); g.player.unlock('interiors:seat'); } if (this.looking) { this.looking = this.window = this.posing = false; g.player.unlock('interiors:look'); } g.player.camera.shot(null); g.ui.help(null);
  }
}
