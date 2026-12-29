/**
 * Optional members the net system adds to the NetApi contract, declared here by module augmentation so that no shared
 * file changes. They exist whenever this system is installed; other code should still use `g.net.games?.…`.
 */
export type GameKind = 'race' | 'tag' | 'delivery';
export interface NetGameScore { /** race: seconds of the finish, tag: seconds held, delivery: orders delivered */ score: number; /** race: checkpoints passed */ step: number; /** race: shared time of finishing, 0 = not yet */ finished: number }
export interface NetOrder { x: number; z: number; label: string; /** player who took it, '' = open */ by: string; done: boolean }
/** One shared activity. The session host keeps the true copy; everyone has a replica, so it survives host changes. */
export interface NetGame {
  id: string; kind: GameKind; /** player who started it */ by: string; title: string; state: 'lobby' | 'running' | 'done';
  /** Shared clock, g.net.now(). */ startAt: number; endAt: number;
  players: Record<string, NetGameScore>;
  /** race: x/z of the checkpoints in order */ points: [number, number][];
  /** delivery */ orders: NetOrder[];
  /** tag: the golden bike */ veh: string; holder: string; x: number; z: number; goal: number;
}
export type GameChange = 'new' | 'players' | 'start' | 'progress' | 'done' | 'gone';
export interface NetGamesApi {
  readonly all: ReadonlyMap<string, NetGame>;
  /** Everything here is a request to the host and takes effect when `on` reports it. Starters take part automatically. */
  race(points: [number, number][], o?: { title?: string; countdown?: number; seconds?: number }): void;
  tag(at: { x: number; z: number }, o?: { goal?: number; seconds?: number }): void;
  delivery(orders: { x: number; z: number; label: string }[], o?: { title?: string; seconds?: number }): void;
  join(id: string): void; quit(id: string): void; cancel(id: string): void;
  /** Race checkpoints are detected automatically; orders are not, because only gameplay knows when goods are on board. */
  takeOrder(id: string, order: number): void; deliverOrder(id: string, order: number): void;
  on(cb: (game: NetGame, change: GameChange) => void): () => void;
}

declare module '../core/types' {
  interface NetApi {
    /** Readable reason of the last failure, for the lobby screen. Null when all is well. */ error?: string | null;
    /** Address that brings a friend into the current room, or null when offline. */ link?(): string | null;
    /** Shared races, golden bike and co-op deliveries. */ games?: NetGamesApi;
    /** Upload in payload bytes per second (average of the last seconds) and number of replicated entities. */ traffic?: { up: number; mine: number; theirs: number };
  }
}
