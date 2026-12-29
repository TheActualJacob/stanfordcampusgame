/**
 * The seam to gameplay. Gameplay keeps its prompts, prices and menus (`sites`, `homes`, `shops` on its system object); a room only gives them a place. Nothing
 * there is changed or imported: if gameplay is missing or looks different, rooms still open and the counters say that nobody is there.
 */
import type { Game, InteriorsApi } from '../core/types';
import type { Entry } from './doors';
import { ENTRIES } from './doors';
import type { Own } from './plan';

interface Site { id: string; label: string | (() => string | null); use(): void; enabled?(): boolean }
interface Gp { kit?: { state?: { d?: { owned?: string[]; found?: Record<string, string[]>; done?: Record<string, { medal?: number }>; garage?: { spec: string; color: number }[]; home?: string } } }; sites?: { get(id: string): Site | undefined }; homes?: { sleep?(p: unknown): Promise<void> }; engine?: { run?: unknown } }
export class Links {
  private menus = new Map<string, () => void>(); private undo: (() => void)[] = [];
  constructor(private g: Game) {}
  private get gp(): Gp | null { return (this.g.systems.get('gameplay') as unknown as { gp?: Gp } | undefined)?.gp ?? null; }
  private get d() { return this.gp?.kit?.state?.d; }
  /** Prompts of gameplay that belong to a room now lead into it. What they did before happens at the counter inside. */
  start(api: InteriorsApi) {
    for (const [id, e] of Object.entries(ENTRIES)) { if (!e.site) continue; const s = this.gp?.sites?.get(e.site); if (!s) continue; const menu = s.use.bind(s), old = s.use; this.menus.set(id, menu); s.use = () => { if (this.open(id, e)) void api.enter(id); else menu(); }; this.undo.push(() => { s.use = old; }); }
  }
  dispose() { for (const f of this.undo) f(); this.undo = []; }
  private owned(id: string) { return !!this.d?.owned?.includes(id); }
  /** Homes open once they are owned; everything else is open to everybody. */
  private open(_id: string, e: Entry) { const p = e.site?.startsWith('prop:') ? e.site.slice(5) : null; return !p || !this.d || this.owned('home:' + p); }
  blocks(_id: string) { return false; }
  label(id: string, e: Entry): string | null { return this.open(id, e) ? `Go in: ${e.name}` : null; }
  use(_id: string, _e: Entry, enter: () => Promise<void>) { return enter(); }
  /** The menu gameplay had at the door. */
  menu(id: string): boolean { const m = this.menus.get(id); if (!m) return false; m(); return true; }
  /** Opens a gameplay site by its own name. */
  site(id: string): boolean { const own = Object.entries(ENTRIES).find(([, e]) => e.site === id); if (own) return this.menu(own[0]); const s = this.gp?.sites?.get(id); if (!s) return false; s.use(); return true; }
  get mission() { return !!this.gp?.engine?.run; }
  async sleep() {
    const { g } = this, c = g.player.char; g.player.lock('interiors:sleep'); try { await g.ui.fade(1, 600); c.health = 100; c.stamina = 1; if (!g.net.active) g.env.setTod((g.env.tod + 8) % 24); g.wanted.clear(); const id = g.interiors.current, site = id && ENTRIES[id]?.site, st = this.gp?.kit?.state as { d: { home: string }; commit?(): void } | undefined; if (site?.startsWith('prop:') && st) { st.d.home = site.slice(5); st.commit?.(); } g.save.flush(); await new Promise(r => setTimeout(r, 250)); } finally { await g.ui.fade(0, 900); g.player.unlock('interiors:sleep'); } g.ui.notify('Slept eight hours. Progress saved', { icon: 'home' });
  }
  own(): Own {
    const { g } = this, d = this.d, found = d?.found ?? {}, done = d?.done ?? {}, all = g.params.has('full');
    if (all) return { looks: Array(20).fill('x'), acorns: 50, photos: 20, fountains: 8, medals: 8, missions: Array(14).fill('m'), goodwill: 100, vehicles: [], cash: 1e5, stats: {} };
    return { looks: (d?.owned ?? []).filter(o => o.startsWith('look:')), acorns: found.acorns?.length ?? found.acorn?.length ?? 0, photos: Math.max(found.photos?.length ?? 0, g.economy.stats?.photos ?? 0), fountains: found.fountains?.length ?? 0, medals: Object.values(done).filter(q => (q.medal ?? 0) > 0).length, missions: Object.keys(done).filter(k => /^s\d/.test(k)), goodwill: g.economy.goodwill ?? 40, vehicles: d?.garage ?? [], cash: g.economy.cash, stats: g.economy.stats ?? {} };
  }
}
