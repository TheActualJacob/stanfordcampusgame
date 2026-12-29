/** Homes and ventures: buy, sleep, save, store vehicles, collect passive income. */
import type { Collections } from '../activities/collections';
import type { MenuItem } from '../../core/types';
import { money, TUNE } from '../economy/model';
import { COOP_SHARE, PROPERTIES, type Property } from '../economy/property';
import type { Kit } from '../engine/scene';
import type { MissionEngine } from '../engine/missions';
import type { Sites } from '../sites';
import type { Spot } from '../places';
import { doorLabel, doorOf, through } from './doors';
import type { Garage } from './garage';

export class Homes {
  constructor(private kit: Kit, private engine: MissionEngine, private garage: Garage, sites: Sites) {
    for (const p of PROPERTIES) sites.add({ id: 'prop:' + p.id, at: kit.places.raw(p.place), spot: () => this.door(p), r: 3.4, priority: 2, label: () => { if (!this.owns(p)) return this.engine.run || this.engine.hold ? null : `${p.name}: for sale, ${money(p.price)}`; const inside = doorLabel(kit.g, 'prop:' + p.id); return inside !== undefined ? inside : p.kind === 'home' ? `${p.name}: sleep, save, garage` : `${p.name}: check the books`; }, use: () => (this.owns(p) ? through(kit.g, 'prop:' + p.id, () => this.open(p)) : this.open(p)), blip: { icon: p.kind === 'home' ? 'home' : 'venture', label: p.name } });
  }
  /** At the kerb of every home: drive up and put the vehicle away, without getting out first. */
  kerbs(sites: Sites) {
    const { g, places } = this.kit; for (const p of PROPERTIES) if (p.kind === 'home') { const f = this.front(p), k = places.nearRoad(f.x, f.z), it = () => { const v = g.player.vehicle; return v && v.role === 'player' && !v.data.mission && v.spec.cls !== 'police' && (v.data.owned || !this.garage.full) ? v : null; }; sites.add({ id: 'park:' + p.id, at: k, spot: () => k, r: 9, when: 'vehicle', enabled: () => this.owns(p), label: () => { const v = it(); return v && Math.abs(v.speed) < 3 && !this.engine.run ? `Put the ${v.spec.name} away` : null; }, use: () => { const v = it(); if (v) void this.store(v); } }); }
  }
  owns(p: Property) { return this.kit.state.d.owned.includes('home:' + p.id); }
  /** Its real front door, where there is a room behind it. */
  front(p: Property): { x: number; z: number; heading: number } { return doorOf(this.kit.g, 'prop:' + p.id, 1.4) ?? this.door(p); }
  /** Beside the main spot, so a home never shares a prompt with a mission. */
  door(p: Property) { let d = this.doors.get(p.id); if (!d) this.doors.set(p.id, (d = this.kit.places.apart(this.kit.places.foot(p.place), this.kit.places.feet, 8))); return d; }
  /** Set once collections exist. */ collections: Collections | null = null; private doors = new Map<string, Spot>();
  /** What everything owned pays per in-game day. */
  get perDay() { return PROPERTIES.filter(p => this.owns(p)).reduce((s, p) => s + p.perDay, 0) + (this.kit.state.d.owned.includes('income:coop') ? COOP_SHARE : 0); }
  update(dt: number) { const d = this.kit.state.d, period = TUNE.day / TUNE.payoutsPerDay; d.incomeClock += dt; if (d.incomeClock < period) return; d.incomeClock -= period; const n = Math.round(this.perDay / TUNE.payoutsPerDay); this.kit.state.touch(); if (n > 0) { this.kit.g.economy.add(n, 'Rent and takings'); this.kit.g.ui.notify(`Rent and takings: ${money(n)}`, { icon: 'cash' }); } }

  buy(p: Property): boolean {
    const { g, state } = this.kit; if (this.owns(p)) return true; if (!g.economy.spend(p.price, p.name)) { g.ui.notify(`You need ${money(p.price - g.economy.cash)} more`, { icon: 'cash' }); return false; }
    g.economy.own('home:' + p.id); if (p.kind === 'home') state.d.home = p.id; state.commit(); g.ui.big(p.kind === 'home' ? 'New home' : 'New venture', p.name, 'pass'); g.audio.play('purchase'); g.economy.stat('propertiesBought', 1); this.kit.goals?.bought('home:' + p.id); return true;
  }
  /** Save, heal and let eight hours pass. */
  async sleep(p: Property) { const { g, state } = this.kit, c = g.player.char; g.player.lock('gameplay:sleep'); try { await g.ui.fade(1, 500); c.health = 100; c.stamina = 1; if (!g.net.active) g.env.setTod((g.env.tod + 8) % 24); g.wanted.clear(); state.d.home = p.id; state.commit(); g.save.flush(); g.interiors.refresh?.(); } finally { await g.ui.fade(0, 700); g.player.unlock('gameplay:sleep'); } g.ui.notify('Slept eight hours. Progress saved', { icon: 'home' }); }

  open(p: Property) {
    const { g, state } = this.kit, busy = () => !!this.engine.run; if (!this.owns(p)) { const m = g.ui.menu({ title: p.name, subtitle: p.blurb, items: () => [{ label: 'Buy', right: money(p.price), desc: [`Pays ${money(p.perDay)} a day`, p.slots ? `room for ${p.slots} vehicles` : ''].filter(Boolean).join(', '), icon: 'cash', onSelect: () => { if (g.economy.cash < p.price && this.kit.goals) { this.kit.goals.set('home:' + p.id); return 'refresh'; } if (this.buy(p)) m.close(); return 'refresh'; } }] }); return; }
    if (p.kind === 'venture') { g.ui.menu({ title: p.name, subtitle: p.blurb, items: [{ label: 'Takings', right: `${money(p.perDay)} a day`, desc: 'Paid four times a day, straight to your account' }, { label: 'Everything you own', right: `${money(this.perDay)} a day` }] }); return; }
    const v = g.player.vehicle ?? g.vehicles.nearest(g.player.pos, 14, q => q.role === 'player' && !q.data.mission), menu = g.ui.menu({ title: p.name, subtitle: p.blurb, items: () => [
      { label: 'Sleep', desc: 'Save, cool down, let any trouble blow over and wake up eight hours later', disabled: busy(), icon: 'sleep', onSelect: () => { menu.close(); void this.sleep(p); } },
      { label: 'Save', desc: 'Start here next time', icon: 'save', onSelect: () => { state.d.home = p.id; state.commit(); g.save.flush(); g.ui.notify('Progress saved', { icon: 'save' }); return 'close' as const; } },
      { label: 'Garage', right: `${this.garage.list.length} of ${this.garage.slots}`, desc: 'Bring one of your vehicles to the door', icon: 'vehicle', onSelect: () => { menu.close(); this.openGarage(p); } },
      ...(v && g.vehicles.all.has(v) && v.spec.cls !== 'police' ? [{ label: `Store the ${v.spec.name}`, desc: v.data.owned ? 'Put it away safely' : 'Nobody has asked for it back', disabled: !!v.data.mission || (!v.data.owned && this.garage.full), icon: 'vehicle', onSelect: () => { menu.close(); void this.store(v); } }] : []),
      { label: 'Your shelf', desc: 'Stickers, outfits and things people gave you', icon: 'star', onSelect: () => { menu.close(); this.collections?.shelf(); } },
      { label: 'Property', right: `${money(this.perDay)} a day`, desc: 'What everything you own pays', disabled: true, icon: 'cash' },
    ] satisfies MenuItem[] });
  }
  private async store(v: import('../../core/types').Vehicle) { const { g } = this.kit; if (g.player.vehicle === v) await g.characters.alight(g.player.char, { instant: true }); g.ui.notify(this.garage.store(v), { icon: 'vehicle' }); }
  /** What stands outside the garage and could be put away. The room itself is far below its door. */
  private outside(): import('../../core/types').Vehicle | null { const { g } = this.kit, d = g.interiors.current && g.interiors.list?.().find(e => e.id === g.interiors.current)?.door; if (!d) return null; let best: import('../../core/types').Vehicle | null = null, n = 30; for (const v of g.vehicles.all) { const r = Math.hypot(v.pos.x - d.x, v.pos.z - d.z); if (r < n && v.role === 'player' && !v.data.mission && v.spec.cls !== 'police') { n = r; best = v; } } return best; }
  openGarage(p?: Property) {
    const { g, places } = this.kit, m = g.ui.menu({ title: 'Garage', subtitle: `${this.garage.list.length} of ${this.garage.slots} places used`, items: () => [...((v => (v ? [{ label: `Put away the ${v.spec.name}`, right: this.garage.full && !v.data.owned ? 'full' : undefined, desc: 'It is standing outside the door', icon: 'vehicle', disabled: this.garage.full && !v.data.owned, onSelect: () => { void this.store(v); return 'refresh' as const; } }] : []))(this.outside())), ...(this.garage.list.length ? this.garage.list.map(q => { const s = g.vehicles.specs[q.spec], fix = this.garage.recovery(q); return { label: s?.name ?? q.spec, right: this.garage.isOut(q.uid) ? 'out' : fix ? money(fix) : `${Math.round(q.health * 100)}%`, desc: fix ? 'Broken down. The tow and repair are not free' : 'Bring it to the kerb', icon: 'vehicle', onSelect: () => { g.ui.notify(this.garage.order(q.uid, 0, p ? places.road(p.place) : undefined), { icon: 'vehicle' }); m.close(); } }; }) : [{ label: 'Nothing here yet', desc: 'Buy something with wheels, or bring something home', disabled: true }])] });
  }
}
