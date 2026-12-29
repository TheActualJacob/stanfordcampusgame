/** Shops: bikes, vehicles, mechanic, clothes, food, gadgets. Every menu is built fresh from live state, so prices and stock are always right. */
import type { MenuItem, Vehicle } from '../../core/types';
import { rng } from '../../core/rng';
import { money, paintCost, repairCost, resaleValue, scrapValue, UPGRADE_MAX, upgradeCost, UPGRADES, upgradeSpend } from '../economy/model';
import type { Goodwill } from '../economy/goodwill';
import type { Kit } from '../engine/scene';
import { dist, type PlaceId, type XZ } from '../places';
import type { Sites } from '../sites';
import { KIT } from '../economy/kit';
import { doorLabel, through } from './doors';
import type { Garage } from './garage';

const TWO = new Set(['bicycle', 'ebike', 'scooter', 'skateboard']);
export const PAINTS: [string, number][] = [['Cardinal', 0x8c1515], ['Cream', 0xf7f1e3], ['Night', 0x16181c], ['Slate', 0x4a5560], ['Sandstone', 0xd2c295], ['Gold', 0xe0a83a], ['Oak', 0x175e54], ['Sky', 0x8fb8d4], ['Tile', 0xb5523b], ['Plum', 0x5b2a4e], ['Lime mistake', 0xa8c23a], ['Hastily black', 0x0b0b0c]];
export const FOOD: { name: string; desc: string; price: number; heal: number; stamina?: boolean }[] = [
  { name: 'Coffee', desc: 'Not food, legally', price: 4, heal: 8, stamina: true }, { name: 'Banana', desc: 'Comes in its own packaging', price: 2, heal: 6 }, { name: 'Salad', desc: 'You will tell people about it', price: 14, heal: 25 },
  { name: 'Burrito', desc: 'Weighs as much as a textbook, reads better', price: 11, heal: 45, stamina: true }, { name: 'The whole menu', desc: 'The cashier nods slowly', price: 26, heal: 100, stamina: true },
];
export class Shops {
  /** Set once goodwill exists. */ goodwill: Goodwill | null = null;
  readonly snackSpots: { id: string; name: string; at: XZ }[] = [];
  constructor(private kit: Kit, private garage: Garage, private sites: Sites) {
    const { places } = kit, shop = (id: string, place: PlaceId, name: string, icon: string, use: () => void, when: 'foot' | 'vehicle' = 'foot') => sites.add({ id: 'shop:' + id, at: places.raw(place), spot: () => (when === 'vehicle' ? places.road(place) : places.foot(place)), r: when === 'vehicle' ? 9 : 3.4, when, label: () => { const inside = doorLabel(kit.g, 'shop:' + id); return inside !== undefined ? inside : name; }, use: () => through(kit.g, 'shop:' + id, use), blip: { icon, label: name } });
    shop('bikes', 'bikeShop', 'Campus bike shop', 'bike', () => this.vehicles('Campus bike shop', 'Two wheels, some brakes', true)); shop('bikes2', 'bikeShop2', 'El Camino bike shop', 'bike', () => this.vehicles('El Camino bike shop', 'The bikes here have seen traffic', true));
    shop('dealer', 'dealer', 'Vehicle dealer', 'vehicle', () => this.vehicles('The car lot', 'No test drives since the last test drive', false)); shop('mech', 'mechanic', 'Mechanic', 'mechanic', () => this.mechanic(), 'vehicle'); shop('mech2', 'mechanic2', 'Cal Ave mechanic', 'mechanic', () => this.mechanic(), 'vehicle');
    shop('clothes', 'bookstore', 'Bookstore: clothes', 'clothes', () => this.clothes()); shop('clothes2', 'townCountry', 'Town and Country: clothes', 'clothes', () => this.clothes()); shop('gadgets', 'prl', 'Machine shop: gadgets', 'gadget', () => this.gadgets());
    // The corner café has a room, a door and a counter of its own; this is only its menu and its mark on the map. It comes first, so whoever asks for "some food site" gets the right one.
    sites.add({ id: 'food:corner', at: places.foot('claw'), r: 0, label: () => null, use: () => this.food('Corner cafe'), blip: { icon: 'food', label: 'Corner cafe' }, blipWithin: 700 });
    for (const f of this.pickFood()) { this.snackSpots.push(f); sites.add({ id: f.id, at: f.at, spot: () => places.nearFoot(f.at.x, f.at.z), r: 3, label: `${f.name}: food`, use: () => this.food(f.name), blip: { icon: 'food', label: f.name }, blipWithin: 700 }); }
  }
  /** About two dozen real cafes, spread out so there is always one nearby. */
  private pickFood() { const all = this.kit.g.map.pois.filter(p => /^(cafe|fast_food|ice_cream)$/.test(p.kind) && this.kit.g.map.inWorld(p.x, p.z, 60)), r = rng('snacks'), out: { id: string; name: string; at: XZ }[] = [], order = all.map(p => ({ p, k: r() + (Math.hypot(p.x, p.z) > 1100 ? 1 : 0) })).sort((a, b) => a.k - b.k); for (const { p } of order) if (out.length < 26 && out.every(q => dist(q.at, p) > 170) && this.clear(this.kit.places.nearFoot(p.x, p.z))) out.push({ id: 'food:' + out.length, name: p.name.replace(/[\u200b\u200e]/g, '').replace(/ \(.*\)/, ''), at: { x: p.x, z: p.z } }); return out; }

  private clear(p: XZ) { return !this.sites.crowded(p, 8) && this.kit.places.feet.every(f => dist(f, p) >= 8); }
  private bill(price: number, what: string): boolean { const { g } = this.kit; if (g.economy.spend(price, what)) { g.audio.play('purchase'); return true; } g.ui.notify(`You need ${money(price - g.economy.cash)} more`, { icon: 'cash' }); return false; }

  // ── vehicles ──
  stock(two: boolean) { return Object.values(this.kit.g.vehicles.specs).filter(s => s.price > 0 && s.cls !== 'police' && TWO.has(s.cls) === two).sort((a, b) => a.price - b.price); }
  buyVehicle(id: string): boolean { const { g, places } = this.kit, s = g.vehicles.specs[id]; if (!s) return false; if (this.garage.full) { g.ui.notify('No garage space. Buy a bigger life first', { icon: 'vehicle' }); return false; } if (!this.bill(s.price, s.name)) return false; const q = this.garage.add(id, { paid: true }); if (!q) return false; this.garage.fetch(q.uid, places.nearRoad(g.player.pos.x, g.player.pos.z)); g.economy.stat('vehiclesBought', 1); this.kit.state.commit(); this.kit.goals?.bought('veh:' + id); g.ui.notify(`${s.name} is yours. It is at the kerb`, { icon: 'vehicle' }); return true; }
  private vehicles(title: string, subtitle: string, two: boolean) { const { g } = this.kit, m = g.ui.menu({ title, subtitle, items: () => this.stock(two).map(s => ({ label: s.name, right: money(s.price), desc: `Speed ${Math.round(s.stats.speed)}, acceleration ${Math.round(s.stats.accel)}, handling ${Math.round(s.stats.handling)}`, disabled: this.garage.full, icon: 'vehicle', onSelect: () => { if (this.wish('veh:' + s.id, s.price)) return 'refresh'; if (this.buyVehicle(s.id)) m.close(); return 'refresh'; } })) }); }
  /** Too expensive today: save up for it instead. */
  private wish(id: string, price: number): boolean { if (this.kit.g.economy.cash >= price || !this.kit.goals) return false; this.kit.goals.set(id); return true; }

  // ── mechanic ──
  repair(v: Vehicle) { const cost = repairCost(v.spec.price, v.health); if (v.health > 0.99 && !v.wrecked) return false; if (!this.bill(cost, 'Repairs')) return false; v.repair(); this.saveUp(v); return true; }
  upgrade(v: Vehicle, id: string) { const l = v.upgraded[id] ?? 0; if (l >= UPGRADE_MAX || !this.bill(upgradeCost(v.spec.price, l), 'Upgrade')) return false; v.upgraded[id] = l + 1; this.kit.g.economy.stat('upgrades', 1); this.saveUp(v); return true; }
  paint(v: Vehicle, color: number) { if (v.color === color || !this.bill(paintCost(v.spec.price), 'Paint')) return false; v.setColor(color); v.color = color; if (this.kit.g.wanted.stars > 0 && this.kit.g.wanted.stars <= 2 && this.kit.g.wanted.state !== 'pursuit') { this.kit.g.wanted.clear(); this.kit.g.ui.notify('New colour, new person. Campus safety drove right past', { icon: 'mechanic' }); } this.saveUp(v); return true; }
  /** Resale for something bought, scrap for something that was simply driven home one night. */
  worth(v: Vehicle) { return this.garage.record(v)?.paid ? resaleValue(v.spec.price, v.health, upgradeSpend(v.spec.price, v.upgraded)) : scrapValue(v.spec.price, v.health); }
  async sell(v: Vehicle) { const q = this.garage.record(v); if (!q) return; const { g } = this.kit, n = this.worth(v); this.garage.drop(q.uid); await g.characters.alight(g.player.char, { instant: true }); this.kit.litter.take(v); g.vehicles.remove(v); g.economy.add(n, `Sold ${v.spec.name}`); g.ui.notify(`Sold for ${money(n)}. They were kind about the smell`, { icon: 'cash' }); }
  private saveUp(v: Vehicle) { const q = this.garage.record(v); if (q) { q.upgrades = { ...v.upgraded }; q.color = v.color; q.health = v.health; } this.kit.state.touch(); }
  private mechanic() {
    const { g } = this.kit, v = g.player.vehicle; if (!v) return; if (v.data.mission) { g.ui.notify('They will not touch it while you are on the clock', { icon: 'mechanic' }); return; } const m = g.ui.menu({ title: 'Mechanic', subtitle: v.spec.name, items: (): MenuItem[] => { const broke = (n: number) => g.economy.cash < n, fix = repairCost(v.spec.price, v.health); return [
      { label: 'Repair', right: v.health > 0.99 ? 'fine' : money(fix), desc: `Condition ${Math.round(v.health * 100)}%`, disabled: v.health > 0.99 || broke(fix), icon: 'mechanic', onSelect: () => { this.repair(v); return 'refresh'; } },
      ...UPGRADES.map(u => { const l = v.upgraded[u.id] ?? 0, c = upgradeCost(v.spec.price, l), max = l >= UPGRADE_MAX; return { label: `${u.name} ${'I'.repeat(Math.min(l + 1, UPGRADE_MAX))}`, right: max ? 'fitted' : money(c), desc: max ? 'There is no level four. They checked' : u.desc[l], disabled: max || broke(c), icon: 'upgrade', onSelect: () => { this.upgrade(v, u.id); return 'refresh' as const; } }; }),
      { label: 'Paint', right: money(paintCost(v.spec.price)), desc: 'Twelve colours, one of them a mistake', disabled: broke(paintCost(v.spec.price)), icon: 'paint', onSelect: () => { m.close(); this.paints(v); } },
      ...(v.data.owned ? [{ label: 'Sell', right: money(this.worth(v)), desc: this.garage.record(v)?.paid ? 'They will not haggle and neither will you' : 'No papers, scrap price, no questions', icon: 'cash', onSelect: () => { m.close(); void this.sell(v); } }] : []),
    ]; } });
  }
  private paints(v: Vehicle) { const { g } = this.kit; g.ui.menu({ title: 'Paint', subtitle: v.spec.name, items: () => PAINTS.map(([label, c]) => ({ label, right: v.color === c ? 'current' : money(paintCost(v.spec.price)), disabled: v.color === c || g.economy.cash < paintCost(v.spec.price), icon: 'paint', onSelect: () => { this.paint(v, c); return 'refresh' as const; } })) }); }

  // ── clothes ──
  wear(id: string): boolean { const { g, state } = this.kit, l = g.characters.looks.find(q => q.id === id); if (!l) return false; if (l.price && !state.d.owned.includes('look:' + id)) { if (!this.bill(l.price, l.name)) return false; g.economy.own('look:' + id); g.economy.stat('clothesBought', 1); this.kit.goals?.bought('look:' + id); } g.player.char.setLook(id); state.d.look = id; state.touch(); return true; }
  /** Also the wardrobe at home: owned outfits are free to change into. */ wardrobe() { this.clothes(); }
  private clothes() { const { g, state } = this.kit; g.ui.menu({ title: 'Clothes', subtitle: 'Everything here says the name of the place you are in', items: () => g.characters.looks.filter(l => !l.tags.includes('cop') && !l.tags.includes('locked')).map(l => { const mine = !l.price || state.d.owned.includes('look:' + l.id), on = g.player.char.look === l.id; return { label: l.name, right: on ? 'wearing' : mine ? 'owned' : money(l.price!), disabled: on, icon: 'clothes', onSelect: () => { if (!mine && this.wish('look:' + l.id, l.price!)) return 'refresh' as const; this.wear(l.id); return 'refresh' as const; } }; }) }); }

  // ── food ──
  eat(i: number): boolean { const { g } = this.kit, f = FOOD[i], c = g.player.char; if (!f) return false; const free = this.free(i); if (free) this.goodwill?.takeCoffee(); else if (!this.bill(f.price, f.name)) return false; if (free) g.ui.notify('On the house. You are good for the place', { icon: 'food' }); c.health = Math.min(100, c.health + f.heal); if (f.stamina) c.stamina = 1; if (!c.vehicle) c.play('drink'); g.economy.stat('snacks', 1); return true; }
  /** The first coffee of the day, for people everybody likes. */ private free(i: number) { return !!this.goodwill?.freeCoffee && /coffee|latte|espresso|brew/i.test(FOOD[i].name); }
  food(name: string) { const { g } = this.kit; g.ui.menu({ title: name, subtitle: `Cool: ${Math.round(g.player.char.health)} of 100`, items: () => FOOD.map((f, i) => ({ label: f.name, right: this.free(i) ? 'On the house' : money(f.price), desc: `${f.desc}. +${f.heal} cool${f.stamina ? ', full stamina' : ''}`, disabled: !this.free(i) && g.economy.cash < f.price, icon: 'food', onSelect: () => { this.eat(i); return 'refresh' as const; } })) }); }

  // ── courier kit ──
  buyKit(id: string): boolean { const { g } = this.kit, k = KIT.find(q => q.id === id); if (!k || g.economy.owned.has('kit:' + id) || !this.bill(k.price, k.name)) return false; g.economy.own('kit:' + id); g.economy.stat('kitBought', 1); g.ui.notify(k.desc, { icon: k.icon, title: k.name }); this.sites.refresh(); this.kit.goals?.bought('kit:' + id); return true; }
  courierKit() { const { g } = this.kit; g.ui.menu({ title: 'Courier kit', subtitle: 'Small things that help. Dot gets them wholesale, or says so', items: () => KIT.map(k => { const mine = g.economy.owned.has('kit:' + k.id); return { label: k.name, right: mine ? 'yours' : money(k.price), desc: k.desc, icon: k.icon, disabled: mine || g.economy.cash < k.price, onSelect: () => { this.buyKit(k.id); return 'refresh' as const; } }; }) }); }

  // ── gadgets ──
  buyGadget(id: string): boolean { const { g } = this.kit, d = g.gadgets.defs.find(q => q.id === id); if (!d) return false; const has = id in g.gadgets.owned; if (has && g.gadgets.owned[id] >= d.maxAmmo) return false; if (!this.bill(has ? d.ammoPrice : d.price, d.name)) return false; g.gadgets.give(id, d.ammoPack); g.economy.own('gadget:' + id); if (!has) this.kit.goals?.bought('gad:' + id); return true; }
  gadgets() { const { g } = this.kit; g.ui.menu({ title: 'Machine shop', subtitle: 'Built by people who should be writing a thesis', items: () => { const l = g.gadgets.defs.filter(d => d.price > 0 || d.ammoPrice > 0).map(d => { const has = d.id in g.gadgets.owned, full = has && g.gadgets.owned[d.id] >= d.maxAmmo, c = has ? d.ammoPrice : d.price; return { label: has ? `${d.name}: refill ${d.ammoPack}` : d.name, right: full ? 'full' : money(c), desc: d.desc, icon: d.icon, disabled: full || (has && g.economy.cash < c), onSelect: () => { if (!has && this.wish('gad:' + d.id, c)) return 'refresh' as const; this.buyGadget(d.id); return 'refresh' as const; } }; }); return l.length ? l : [{ label: 'Back in five minutes', desc: 'The note is dated last spring', disabled: true }]; } }); }
  /** Re-apply purchases after a load, for systems that do not remember them. */
  restore() { const { g, state } = this.kit; if (state.d.look && g.characters.looks.some(l => l.id === state.d.look)) g.player.char?.setLook(state.d.look); for (const d of g.gadgets.defs) if (state.d.owned.includes('gadget:' + d.id) && !(d.id in g.gadgets.owned)) g.gadgets.give(d.id, d.ammoPack); }
}
