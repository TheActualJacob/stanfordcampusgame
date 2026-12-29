/**
 * The seam to gameplay. Gameplay keeps its prompts, prices and menus (`sites`, `homes`, `shops` on its system object); a room only gives them a place. Nothing
 * there is changed or imported: if gameplay is missing or looks different, rooms still open and the counters say that nobody is there.
 */
import type { Game, InteriorsApi } from '../core/types';
import type { Entry } from './doors';
import { ENTRIES } from './doors';
import type { Own } from './plan';

interface Site { id: string; at?: { x: number; z: number }; spot?(): { x: number; z: number }; label: string | (() => string | null); use(): void; enabled?(): boolean }
interface Gp { kit?: { look?(who: { name: string; tags: string[]; seed: string }): string; state?: { d?: { owned?: string[]; found?: Record<string, string[]>; done?: Record<string, { medal?: number }>; garage?: { uid: string; spec: string; color: number }[]; home?: string } } }; sites?: { get(id: string): Site | undefined; add?(...s: Site[]): void; remove?(id: string): void }; homes?: { openGarage?(): void }; garage?: { isOut?(uid: string): boolean }; engine?: { run?: unknown } }
export class Links {
  private menus = new Map<string, () => void>(); private undo: (() => void)[] = [];
  constructor(private g: Game) {}
  private get gp(): Gp | null { return (this.g.systems.get('gameplay') as unknown as { gp?: Gp } | undefined)?.gp ?? null; }
  private get d() { return this.gp?.kit?.state?.d; }
  /** Prompts of gameplay that belong to a room move to its real door and lead into it. What they did before happens at the counter inside. Returns the rooms that have such a prompt. */
  start(api: InteriorsApi): Set<string> {
    const done = new Set<string>(), S = this.gp?.sites; for (const [id, e] of Object.entries(ENTRIES)) { const old = e.site ? S?.get(e.site) : undefined; if (!old || !S?.add || !S.remove) continue; const menu = () => old.use(), at = { x: e.door.x + Math.cos(e.door.heading) * .7, z: e.door.z + Math.sin(e.door.heading) * .7 }; this.menus.set(id, menu); S.remove(old.id); S.add({ ...old, at, spot: () => at, label: () => (this.g.wanted.state === 'pursuit' ? null : e.site!.startsWith('shop:') ? `Go in: ${e.name}` : typeof old.label === 'string' ? old.label : old.label()), use: () => { if (this.open(id, e)) void api.enter(id); else menu(); } }); done.add(id); this.undo.push(() => { S.remove!(old.id); S.add!(old); }); }
    return done;
  }
  dispose() { for (const f of this.undo) f(); this.undo = []; }
  private owned(id: string) { return !!this.d?.owned?.includes(id); }
  /** Homes open once they are owned; everything else is open to everybody. */
  private open(_id: string, e: Entry) { const p = e.site?.startsWith('prop:') ? e.site.slice(5) : null; return !p || !this.d || this.owned('home:' + p); }
  blocks(_id: string) { return false; }
  label(id: string, e: Entry): string | null { return this.open(id, e) && this.g.wanted.state !== 'pursuit' ? `Go in: ${e.name}` : null; }
  use(_id: string, _e: Entry, enter: () => Promise<void>) { return enter(); }
  /** The menu gameplay had at the door. */
  menu(id: string): boolean { const m = this.menus.get(id); if (!m) return false; m(); return true; }
  /** Opens a gameplay site by its own name. */
  site(id: string): boolean { const own = Object.entries(ENTRIES).find(([, e]) => e.site === id); if (own) return this.menu(own[0]); const s = this.gp?.sites?.get(id); if (!s) return false; s.use(); return true; }
  look(who?: { name: string; tags: string[]; seed: string }): string | undefined { return who && this.gp?.kit?.look?.(who); }
  /** The garage menu of the homes. */ garage(): boolean { const h = this.gp?.homes; if (!h?.openGarage) return false; h.openGarage(); return true; }
  /** Food from the nearest place that sells any. */ food(): boolean { const s = this.gp?.sites as unknown as { ids?(): string[]; get(id: string): Site | undefined } | undefined, id = s?.ids?.().find(q => q.startsWith('food:')); if (!id) return false; const { ui } = this.g, menu = ui.menu; /* the menu is that of another cafe: put our name on it */ ui.menu = o => menu.call(ui, { ...o, title: 'Corner cafe' }); try { s!.get(id)!.use(); } finally { ui.menu = menu; } return true; }
  get mission() { return !!this.gp?.engine?.run; }
  async sleep() {
    const { g } = this, c = g.player.char; g.player.lock('interiors:sleep'); try { await g.ui.fade(1, 600); c.health = 100; c.stamina = 1; if (!g.net.active) g.env.setTod((g.env.tod + 8) % 24); g.wanted.clear(); const id = g.interiors.current, site = id && ENTRIES[id]?.site, st = this.gp?.kit?.state as { d: { home: string }; commit?(): void } | undefined; if (site?.startsWith('prop:') && st) { st.d.home = site.slice(5); st.commit?.(); } g.save.flush(); await new Promise(r => setTimeout(r, 350)); g.interiors.refresh?.(); await new Promise(r => setTimeout(r, 200)); } finally { await g.ui.fade(0, 900); g.player.unlock('interiors:sleep'); } g.ui.notify('Slept eight hours. Progress saved', { icon: 'home' });
  }
  own(): Own {
    const { g } = this, d = this.d, found = d?.found ?? {}, done = d?.done ?? {}, all = g.params.has('full');
    if (all) return { looks: Array(20).fill('x'), acorns: 50, photos: 20, fountains: 8, medals: 8, missions: Array(14).fill('m'), goodwill: 100, vehicles: ['sedan', 'pickup', 'sports', 'van', 'bicycle', 'ebike', 'scooter'].map((spec, i) => ({ spec, color: [0x8c1515, 0x4a5560, 0x8fb8d4, 0xf7f1e3, 0xe0a83a, 0x175e54, 0x16181c][i] })), cash: 1e5, stats: {} };
    return { looks: (d?.owned ?? []).filter(o => o.startsWith('look:')), acorns: found.acorns?.length ?? found.acorn?.length ?? 0, photos: Math.max(found.photos?.length ?? 0, g.economy.stats?.photos ?? 0), fountains: found.fountains?.length ?? 0, medals: Object.values(done).filter(q => (q.medal ?? 0) > 0).length, missions: Object.keys(done).filter(k => /^s\d/.test(k)), goodwill: g.economy.goodwill ?? 40, vehicles: (d?.garage ?? []).filter(q => !this.gp?.garage?.isOut?.(q.uid)).map(q => ({ spec: q.spec, color: q.color })), cash: g.economy.cash, stats: g.economy.stats ?? {} };
  }
}
