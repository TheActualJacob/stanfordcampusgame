/**
 * Optional members the UI adds to the UiApi contract, declared here by module augmentation so that no shared file changes.
 * Other systems call `g.ui.feed?.('golf', () => card)`. Each part of the screen exists only while its reader returns something.
 * Readers are called often (HUD ones every frame), so return an object you already keep.
 */
type At = { x: number; z: number };
export interface PartyGame { id: string; name: string; desc?: string; icon?: string; /** players needed and allowed */ min?: number; max?: number; state: 'idle' | 'lobby' | 'running'; /** names of those taking part */ players?: string[]; joined?: boolean; /** seconds until it starts */ startsIn?: number; /** takes over the player: needs free hands */ party?: boolean; /** we opened it, or run the session */ boss?: boolean }
export interface UiFeedMap {
  /** A clean driving run in progress. The end of a run comes from the `flow` event. */
  flow: { score: number; /** multiplier */ combo?: number; /** what just scored, e.g. "Drift" */ label?: string };
  /** What rides on the vehicle. */
  cargo: { name: string; /** 0..1 */ condition: number; /** pieces still on board, of how many */ left?: number; total?: number };
  /** Telling campus safety a story: press interact while the needle (0..1) is between `from` and `to`. The caller owns the rules. */
  talk: { line: string; needle: number; from: number; to: number; round?: number; rounds?: number };
  /** Everything worth photographing. The UI keeps the photos themselves, from the `photo` event. */
  album: { subjects: { id: string; name: string; hint?: string }[] };
  /** `hole` is the index being played, -1 between rounds. A throw count of null is a hole not played yet. */
  golf: { course: string; hole: number; holes: { par: number; metres?: number; pos?: At }[]; players: { name: string; throws: (number | null)[] }[]; wind?: string; /** best total so far */ best?: number };
  pranks: { items: { id: string; name: string; hint?: string; done: boolean; /** cleaned up afterwards, for the bonus */ tidied?: boolean; pos?: At }[] };
  collections: { sets: { id: string; name: string; icon?: string; items: { id: string; name: string; got: boolean; hint?: string }[] }[] };
  party: { games: PartyGame[]; start(id: string): void; join(id: string): void; leave(id: string): void; /** start without waiting */ go?(id: string): void; /** end it for everybody */ cancel?(id: string): void };
}
export type FeedId = keyof UiFeedMap;
declare module '../core/types' {
  interface UiApi { /** Hand live data to the HUD or phone (src/ui/api.ts). Returns a remover. */ feed?<K extends FeedId>(id: K, read: () => UiFeedMap[K] | null | undefined): () => void }
}

/** Keeps the readers and shields the UI from one that throws. */
export class LiveFeeds {
  private readers = new Map<FeedId, () => unknown>(); private bad = new Set<FeedId>();
  add<K extends FeedId>(id: K, read: () => UiFeedMap[K] | null | undefined): () => void { this.readers.set(id, read); this.bad.delete(id); return () => { if (this.readers.get(id) === read) this.readers.delete(id); }; }
  get<K extends FeedId>(id: K): UiFeedMap[K] | null {
    const f = this.readers.get(id); if (!f || this.bad.has(id)) return null;
    try { return (f() as UiFeedMap[K]) ?? null; } catch (e) { this.bad.add(id); console.error(`[ui] feed ${id} failed and is off`, e); return null; }
  }
}
