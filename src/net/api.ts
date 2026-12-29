/**
 * Optional members the net system adds to the NetApi contract, declared here by module augmentation so that no shared
 * file changes. They exist whenever this system is installed; other code should still use `g.net.games?.…`.
 */
/** Party games take over the player for a few minutes: one at a time, with a lobby, a field and a score table. */
export type PartyKind = 'freeze' | 'hide' | 'ball' | 'flag' | 'relay' | 'bingo';
export type GameKind = 'race' | 'tag' | 'delivery' | PartyKind;
/** A real lawn or pitch, or a round zone. Metres; `h` is the direction of the length. */
export interface NetGameField { name: string; x: number; z: number; h: number; /** half the length, or the radius */ l: number; /** half the width, 0 = a circle */ w: number }
export interface NetGameScore {
  /** race: seconds of the finish, tag: seconds held, everything else: points */ score: number; /** race: checkpoints passed; relay: leg; bingo: bits of the cells found */ step: number; /** shared time of finishing, 0 = not yet */ finished: number;
  /** 0 or 1, -1 = none */ team: number; /** what they are in this round, e.g. 'seeker' */ role: string; /** what happened to them, e.g. 'frozen', 'soaked' */ state: string; /** shared time since when */ since: number;
}
export interface NetOrder { x: number; z: number; label: string; /** player who took it, '' = open */ by: string; done: boolean }
/** A flag or a parcel. Exactly one of: at home, carried by one player, lying somewhere. The host decides. */
export interface NetGameItem { team: number; x: number; z: number; /** carrier, '' = nobody */ by: string; home: boolean; since: number }
export interface NetGameCell { kind: string; id: string; label: string }
/** One shared activity. The session host keeps the true copy; everyone has a replica, so it survives host changes. */
export interface NetGame {
  id: string; kind: GameKind; /** player who started it */ by: string; title: string; state: 'lobby' | 'running' | 'done';
  /** Counts every change the host published. */ rev: number;
  /** Shared clock, g.net.now(). */ startAt: number; endAt: number;
  /** Party games: part of the round ('ready', 'play', 'break') and its end on the shared clock. */ phase: string; phaseEnd: number; round: number; rounds: number;
  players: Record<string, NetGameScore>; teams: [number, number]; field: NetGameField | null; items: NetGameItem[]; cells: NetGameCell[];
  /** race: checkpoints in order; relay: where each leg starts, then the finish */ points: [number, number][];
  /** delivery */ orders: NetOrder[];
  /** tag: the golden bike */ veh: string; holder: string; x: number; z: number; goal: number;
  /** Why it ended, if that needs saying. */ note: string;
}
export type GameChange = 'new' | 'players' | 'start' | 'phase' | 'progress' | 'done' | 'gone';
export interface NetGamesApi {
  readonly all: ReadonlyMap<string, NetGame>;
  /** Everything here is a request to the host and takes effect when `on` reports it. Starters take part automatically. */
  race(points: [number, number][], o?: { title?: string; countdown?: number; seconds?: number }): void;
  tag(at: { x: number; z: number }, o?: { goal?: number; seconds?: number }): void;
  delivery(orders: { x: number; z: number; label: string }[], o?: { title?: string; seconds?: number }): void;
  /** Opens the lobby of a party game near us. */ open(kind: PartyKind, o?: { countdown?: number }): void;
  /** Do not wait for the countdown (starter or host, two players or more). */ go(id: string): void;
  join(id: string): void; quit(id: string): void; cancel(id: string): void;
  /** Race checkpoints are detected automatically; orders are not, because only gameplay knows when goods are on board. */
  takeOrder(id: string, order: number): void; deliverOrder(id: string, order: number): void;
  on(cb: (game: NetGame, change: GameChange) => void): () => void;
  /** The menu with everything one can play, join or leave. */ menu?(): void;
}

export type ReportReason = 'rude' | 'name' | 'spam' | 'cheating' | 'annoying';
export interface NetReport { who: string; by: string; why: ReportReason; at: number }
/** For the player list. Everything takes player ids and lasts until the page is closed. */
export interface NetPeopleApi {
  /** True for hidden players too. */ muted(id: string): boolean; hidden(id: string): boolean; mute(id: string, on?: boolean): void; hide(id: string, on?: boolean): void;
  /** Tells the host, and mutes. */ report(id: string, why: ReportReason): void; /** Host only. */ remove(id: string): void; /** What the host has been told. */ reports(): readonly NetReport[]; menu(): void;
}

declare module '../core/types' {
  interface NetApi {
    /** Readable reason of the last failure, for the lobby screen. Null when all is well. */ error?: string | null;
    /** Address that brings a friend into the current room, or null when offline. */ link?(): string | null;
    /** Mute, hide, report and remove players. */ people?: NetPeopleApi;
    /** Shared races, deliveries and party games. */ games?: NetGamesApi;
    /** Our player is in a running party game, from the way to the field until the score table is gone. Stories, messages and hints wait so long. */ readonly inParty?: boolean;
    /** Upload in payload bytes per second (average of the last seconds) and number of replicated entities. */ traffic?: { up: number; mine: number; theirs: number };
  }
}
