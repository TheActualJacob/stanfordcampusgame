/**
 * What gameplay adds inside the rooms of src/interiors. The rooms bring their own doors, beds, wardrobes, counters and lights; here are only the things that
 * need to know about jobs, finds and vehicles. A room says where its things stand (`g.interiors.room.plan.spots`), and an entry here takes over the button there.
 */
import * as THREE from 'three';
import type { Collections } from '../activities/collections';
import type { MissionEngine } from '../engine/missions';
import type { Kit } from '../engine/scene';
import { PROPERTIES } from '../economy/property';
import type { Sites } from '../sites';
import { doorOf, ROOM_OF } from './doors';
import type { Homes } from './homes';
import type { Shops } from './shops';

/** `spot` is the id in the room file. */ interface Point { spot: string; label: () => string | null; use(): void }
export const DECK = { /** metres above sea level from which somebody near the tower is on the observation deck */ floor: 85, near: 16, pay: 100 };
/** Medals after which Juno, who shares the room, mentions the shelf. */
export const SHELF: [number, string][] = [[1, 'There is a small trophy above your desk now. I dusted around it'], [3, 'Three trophies. I moved my calculator to make room. Come and look'], [6, 'The shelf has started to creak. I ran the numbers. It will hold'], [12, 'We are going to need a second shelf. I have drawn one']];
/** Seconds of reading that count, and that make everybody stop looking for you. */ const READ = 8;

/** The one thing rooms need from gameplay. `gp.service` keeps these names. */
export interface RoomService {
  /** Eight hours, everything saved, and this is where the next game starts. */ sleep(room: string): Promise<void>;
  /** The menus of the counters, the wardrobe, the key board, the shelf and the job board. */ open(what: 'gadgets' | 'clothes' | 'cafe' | 'garage' | 'shelf' | 'jobs'): void;
}
export class Inside {
  readonly service: RoomService; private placed = false; private wait = 0; private quiet = 0;
  readonly rooms: Record<string, Point[]>; private at: string | null = null; private offs: (() => void)[] = []; private read = 0; private t = 0;
  constructor(private kit: Kit, private engine: MissionEngine, collections: Collections, private sites: Sites, private homes: Homes, shops: Shops) {
    const { g } = kit, shelf: Point = { spot: 'shelf', label: () => 'Your shelf', use: () => { this.look('shelf'); collections.shelf(() => g.player.camera.shot(null)); } }, out = (id: string) => void g.interiors.exit().then(() => engine.start(id));
    const jobs = () => { this.look('board'); g.ui.menu({ title: 'The job board', subtitle: 'Dot updates it. Juno corrects it', onClose: () => g.player.camera.shot(null), items: () => { const open = [...engine.defs.values()].filter(d => !d.unlisted && engine.unlocked(d) && !(d.kind === 'story' && engine.done(d.id))), rank = (k: string) => (k === 'story' ? 0 : k === 'side' || k === 'delivery' ? 1 : 2); return [...(engine.defs.has('delivery') && engine.unlocked(engine.defs.get('delivery')!) ? [{ label: 'Start a delivery shift', desc: 'Orders come in, you go out', icon: 'delivery', onSelect: () => { out('delivery'); return 'close' as const; } }] : []), { label: 'Courier kit', desc: 'Small things that help', icon: 'upgrade', onSelect: () => { shops.courierKit(); return 'close' as const; } }, ...open.filter(d => d.kind !== 'delivery').sort((a, b) => rank(a.kind) - rank(b.kind)).slice(0, 14).map(d => ({ label: d.name, desc: d.blurb, right: d.kind === 'story' ? 'Story' : undefined, onSelect: () => { const q = d.at(); g.ui.setWaypoint({ x: q.x, z: q.z }); g.ui.notify(`Waypoint set: ${d.name}`, { icon: 'map' }); return 'close' as const; } }))]; } }); };
    this.service = {
      sleep: room => { const id = Object.keys(ROOM_OF).find(k => ROOM_OF[k] === room)?.replace('prop:', ''), p = PROPERTIES.find(q => q.id === id && homes.owns(q)); if (engine.run || !p) { g.ui.notify(engine.run ? 'Not during a job' : 'This is not your bed', { icon: 'sleep' }); return Promise.resolve(); } return homes.sleep(p); },
      open: what => ({ gadgets: () => shops.gadgets(), clothes: () => shops.wardrobe(), cafe: () => shops.food('Corner cafe'), garage: () => homes.openGarage(), shelf: () => collections.shelf(), jobs })[what](),
    };
    this.rooms = {
      dorm: [shelf], flat: [shelf], office: [{ spot: 'board', label: () => 'The job board', use: jobs }],
      library: [{ spot: 'desk', label: () => { const d = engine.defs.get('lostfound'); return d && engine.unlocked(d) && !engine.run ? 'Ask what has been lost' : null; }, use: () => out('lostfound') }],
    };
  }
  /** The camera goes to the thing, as it does when the room shows it. */
  private look(id: string) { const r = this.kit.g.interiors.room, s = r?.plan.spots.find(q => q.id === id)?.shot; if (r && s) this.kit.g.player.camera.shot({ pos: new THREE.Vector3(...s.pos).add(r.origin), look: new THREE.Vector3(...s.look).add(r.origin), fov: s.fov, blend: 0.6 }); }
  /** Winning things fills the shelf at home; somebody should say so. Once per step, and never during a job. */
  private shelf() { const { g, state } = this.kit; if (this.engine.run || this.engine.hold || g.interiors.current || !g.interiors.list?.().length) return; const n = Object.values(state.d.done).filter(q => (q.medal ?? 0) > 0).length, told = g.economy.stat('shelfTold'), step = [...SHELF].reverse().find(q => n >= q[0]); if (!step || step[0] <= told || this.kit.titleT > 0) return; if ((this.quiet += 1) < 14) return; this.quiet = 0; g.economy.stat('shelfTold', step[0] - told); g.ui.notify(step[1], { icon: 'chat', title: 'Juno' }); }
  /** The rooms are loaded: every prompt that leads into one goes to its real door, and the kerbs to where the homes really are. */
  private place() { this.placed = true; const { g } = this.kit; for (const id of Object.keys(ROOM_OF)) { const d = doorOf(g, id); if (d) this.sites.move(id, { x: d.x, z: d.z }); } this.homes.kerbs(this.sites); }
  update(dt: number) {
    if (!this.placed && ((this.wait += dt) > 4 || this.kit.g.interiors.list?.().length)) this.place(); const { g } = this.kit, { interiors, interact } = g, room = interiors.room ?? null, id = room ? interiors.current : null;
    if (id !== this.at) { this.at = id; this.read = 0; for (const f of this.offs) f(); this.offs = []; for (const p of (id && this.rooms[id]) || []) { const s = room!.plan.spots.find(q => q.id === p.spot); if (s) /* reach is measured from the feet, so high shelves get their button at knee height */ this.offs.push(interact.add({ pos: new THREE.Vector3(s.at[0], 0.5, s.at[2]).add(room!.origin), r: (s.r ?? 1) + 0.35, priority: 3, label: () => (this.engine.run && p.spot !== 'shelf' ? null : p.label()), use: p.use })); } }
    if (id === 'library' && g.player.char.action === 'study') { if ((this.read += dt) > READ && this.read - dt <= READ) { g.wanted.clear(); g.economy.stat('studied', 1); g.ui.notify('You learned one thing, and it was about chairs', { icon: 'note' }); } } else this.read = 0;
    if ((this.t += dt) < 1) return; this.t = 0; this.shelf(); if (g.economy.stats.towerViews || g.player.vehicle || interiors.current) return; const p = g.player.pos, h = this.kit.places.raw('hoover'); if (p.y > DECK.floor && Math.hypot(p.x - h.x, p.z - h.z) < DECK.near + 20 && !g.gadgets.glider?.flight) { g.economy.stat('towerViews', 1); g.economy.add(DECK.pay, 'A good view'); g.ui.notify('You can see everybody you have ever been late for', { icon: 'camera', title: 'The deck' }); }
  }
}
