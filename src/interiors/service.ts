/**
 * What rooms need from gameplay: the two calls of `gp.service` (docs/notes/gameplay.md, "Rooms"), how people from the story are dressed, and what the player
 * owns, so shelves and bays fill up. Without gameplay the rooms still open and nobody is at the counters.
 */
import type { Game } from '../core/types';
import type { Own } from './plan';

type Counter = 'gadgets' | 'clothes' | 'cafe' | 'garage' | 'shelf' | 'jobs';
interface State { owned?: string[]; found?: Record<string, string[]>; done?: Record<string, { medal?: number }>; garage?: { uid: string; spec: string; color: number }[] }
interface Gp { service?: { sleep(room: string): Promise<void>; open(what: Counter): void }; kit?: { look?(who: { name: string; tags: string[]; seed: string }): string; state?: { d?: State } }; garage?: { isOut?(uid: string): boolean }; engine?: { run?: unknown } }
export class Service {
  constructor(private g: Game) {}
  private get gp(): Gp | null { return (this.g.systems.get('gameplay') as unknown as { gp?: Gp } | undefined)?.gp ?? null; }
  /** Gameplay is there, and so are its prompts at the doors of homes and shops. */ get here() { return !!this.gp?.service; }
  get mission() { return !!this.gp?.engine?.run; }
  /** The menu of a counter, the wardrobe or the key board. */ open(what: string): boolean { const s = this.gp?.service; if (!s) return false; s.open(what as Counter); return true; }
  async sleep() { const id = this.g.interiors.current, s = this.gp?.service; if (id && s) await s.sleep(id); else this.g.ui.notify('You are not tired'); }
  look(who?: { name: string; tags: string[]; seed: string }): string | undefined { return who && this.gp?.kit?.look?.(who); }
  own(): Own {
    const { g } = this, d = this.gp?.kit?.state?.d, found = d?.found ?? {}, done = d?.done ?? {}, all = g.params.has('full');
    if (all) return { looks: Array(20).fill('x'), acorns: 50, photos: 20, fountains: 8, medals: 8, missions: Array(14).fill('m'), goodwill: 100, vehicles: ['sedan', 'pickup', 'sports', 'van', 'bicycle', 'ebike', 'scooter'].map((spec, i) => ({ spec, color: [0x8c1515, 0x4a5560, 0x8fb8d4, 0xf7f1e3, 0xe0a83a, 0x175e54, 0x16181c][i] })), cash: 1e5, stats: {} };
    return { looks: (d?.owned ?? []).filter(o => o.startsWith('look:')), acorns: found.acorn?.length ?? 0, photos: Math.max(found.photo?.length ?? 0, g.economy.stats?.photos ?? 0), fountains: found.fountain?.length ?? 0, medals: Object.values(done).filter(q => (q.medal ?? 0) > 0).length, missions: Object.keys(done).filter(k => /^s\d/.test(k)), goodwill: g.economy.goodwill ?? 40, vehicles: (d?.garage ?? []).filter(q => !this.gp?.garage?.isOut?.(q.uid)).map(q => ({ spec: q.spec, color: q.color })), cash: g.economy.cash, stats: g.economy.stats ?? {} };
  }
}
