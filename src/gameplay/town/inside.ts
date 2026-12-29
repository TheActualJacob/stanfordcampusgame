/**
 * What can be done inside buildings. The interiors system builds the rooms and says where things stand, by name (`g.interiors.spot(id, name)`);
 * gameplay puts the prompts there while the player is inside. A room that does not exist yet costs nothing: its shop or home keeps working at the street door.
 */
import * as THREE from 'three';
import type { Kit } from '../engine/scene';
import type { MissionEngine } from '../engine/missions';
import type { Collections } from '../activities/collections';
import { headingTo, type PlaceId, type XZ } from '../places';
import type { Sites } from '../sites';
import { PROPERTIES } from '../economy/property';
import type { Homes } from './homes';
import type { Shops } from './shops';

export interface Point { name: string; label: string | (() => string | null); use(): void; r?: number }
export interface Room { id: string; title: string; /** street door: where the player stands to go in */ door(): XZ & { heading: number }; /** the site that already has a prompt there */ site?: string; points: Point[] }

export class Inside {
  readonly rooms: Room[]; private at: string | null = null; private offs: (() => void)[] = [];
  constructor(private kit: Kit, engine: MissionEngine, homes: Homes, shops: Shops, collections: Collections, sites: Sites) {
    const { g, places: P } = kit, read = () => { if (engine.run) return g.ui.notify('Not now. You are busy', { icon: 'note' }); const c = g.player.char; c.play('study', { hold: true }); void g.ui.fade(1, 700).then(async () => { if (!g.net.active) g.env.setTod((g.env.tod + 2) % 24); c.health = 100; g.wanted.clear(); g.economy.stat('studied', 1); c.stopAction(); await g.ui.fade(0, 700); g.ui.notify('Two hours went by. You learned one thing, and it was about chairs', { icon: 'note' }); }); };
    const home = (id: string): Room => { const p = PROPERTIES.find(q => q.id === id)!; return { id: 'home-' + id, title: p.name, site: 'prop:' + id, door: () => homes.door(p), points: [{ name: 'bed', label: 'Sleep', use: () => { if (!engine.run) void homes.sleep(p); else g.ui.notify('Not during a job', { icon: 'sleep' }); } }, { name: 'wardrobe', label: 'Wardrobe', use: () => shops.wardrobe() }, { name: 'shelf', label: 'Your shelf', use: () => collections.shelf() }, { name: 'desk', label: 'Save', use: () => { kit.state.d.home = p.id; kit.state.commit(); g.save.flush(); g.ui.notify('Progress saved', { icon: 'save' }); } }] }; };
    const spots = new Map<PlaceId, ReturnType<typeof P.foot>>(), own = (id: PlaceId) => { let s = spots.get(id); if (!s) { const f = P.foot(id), q = P.apart(f, [...P.feet, ...sites.points()], 8); spots.set(id, (s = { ...q, heading: headingTo(q, P.raw(id)) })); } return s; }; // clear of the story's spots and every other prompt
    const jobs = () => { g.ui.menu({ title: 'The job board', subtitle: 'Dot updates it. Juno corrects it', items: () => [...engine.defs.values()].filter(d => !d.unlisted && engine.unlocked(d) && !(d.kind === 'story' && engine.done(d.id))).slice(0, 14).map(d => ({ label: d.name, desc: d.blurb, right: d.kind === 'story' ? 'Story' : undefined, onSelect: () => { const q = d.at(); g.ui.setWaypoint({ x: q.x, z: q.z }); g.ui.notify(`Waypoint set: ${d.name}`, { icon: 'map' }); return 'close' as const; } })) }); };
    this.rooms = [home('wilbur'), home('hill'),
      { id: 'office', title: 'Farm Run', door: () => own('hq'), points: [{ name: 'board', label: 'The job board', use: jobs }, { name: 'dot', label: 'Start a delivery shift', use: () => { void g.interiors.exit().then(() => engine.start('delivery')); } }, { name: 'shelf', label: 'Your shelf', use: () => collections.shelf() }] },
      { id: 'cafe', title: 'The café', door: () => own('tresidder'), points: [{ name: 'counter', label: 'Order something', use: () => shops.food('The café') }] },
      { id: 'shop-clothes', title: 'Bookstore: clothes', site: 'shop:clothes', door: () => P.foot('bookstore'), points: [{ name: 'counter', label: 'Clothes', use: () => shops.wardrobe() }, { name: 'mirror', label: 'Try things on', use: () => shops.wardrobe() }] },
      { id: 'shop-gadgets', title: 'Machine shop', site: 'shop:gadgets', door: () => P.foot('prl'), points: [{ name: 'counter', label: 'Gadgets', use: () => shops.gadgets() }] },
      { id: 'library', title: 'The reading room', door: () => own('greenLib'), points: [{ name: 'seat', label: 'Read for a while', use: read }, { name: 'desk', label: 'Lost and found', use: () => { const d = engine.defs.get('lostfound'); if (d && engine.unlocked(d)) void g.interiors.exit().then(() => engine.start('lostfound')); else g.ui.notify('Nothing has been lost yet. Give it time', { icon: 'note' }); } }] },
      { id: 'tower', title: 'The tower', door: () => own('hoover'), points: [{ name: 'view', label: () => (g.economy.stat('towerViews') ? null : 'Look around'), use: () => { g.economy.stat('towerViews', 1); g.economy.add(100, 'A good view'); g.ui.notify('You can see everybody you have ever been late for', { icon: 'camera', title: 'The deck' }); } }] },
      { id: 'garage', title: 'Garage', door: () => own('stockFarm'), points: [{ name: 'desk', label: 'Your vehicles', use: () => homes.openGarage() }] },
    ];
  }
  /** Street doors: a built room is entered, anything else keeps the menu it had. */
  start(sites: Sites) {
    const { g } = this.kit; for (const r of this.rooms) {
      const old = r.site ? sites.get(r.site) : undefined, enter = () => void g.interiors.enter(r.id); if (!old) { const d = r.door(); sites.add({ id: 'door:' + r.id, at: d, spot: () => d, r: 3, label: () => `${r.title}: go in`, use: enter, enabled: () => this.built(r.id) }); continue; }
      const use = old.use, label = old.label, home = r.id.startsWith('home-'); old.use = () => (this.built(r.id) && !home ? enter() : use()); old.label = () => (this.built(r.id) && !home ? `${r.title}: go in` : typeof label === 'string' ? label : label());
    }
  }
  /** Is this room built? */
  built(id: string) { return !!this.kit.g.interiors.spot?.(id, this.rooms.find(r => r.id === id)?.points[0].name ?? ''); }
  update() {
    const { interiors, interact } = this.kit.g, id = interiors.current; if (id === this.at) return; this.at = id; for (const f of this.offs) f(); this.offs = []; const room = id && this.rooms.find(r => r.id === id); if (!room) return;
    for (const p of room.points) { const q = interiors.spot?.(room.id, p.name); if (q) this.offs.push(interact.add({ pos: new THREE.Vector3(q.x, q.y, q.z), r: p.r ?? 1.8, label: p.label, use: p.use, priority: 2 })); }
  }
}
