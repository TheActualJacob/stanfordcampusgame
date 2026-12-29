/** What the player's side of every game needs: who is who, reporting to the referee, moving and holding our own player. */
import * as THREE from 'three';
import { isQuiet } from '../../core/quiet';
import type { Character, Game } from '../../core/types';
import type { NetGame, NetGameField, NetGameScore } from '../api';
import type { Context } from '../context';
import { asCharacter } from '../entities';
import type { Games } from './engine';
import { freeSpots, outside } from './fields';
import { Stage } from './stage';

/** Our side of one running game. Everybody has one, also those who only watch; `kit.me` is undefined for them. */
export interface Play {
  /** The game starts, or we arrive while it runs. */ begin?(): void; /** A new phase or round, also once after begin. */ phase?(): void; /** We joined or left while it runs. */ mine?(joined: boolean): void;
  /** About ten times per second. */ tick?(): void; /** Every rendered frame. */ frame?(dt: number): void; /** 60 Hz before physics. */ fixed?(dt: number): void; end?(): void;
}
export type PlayMaker = (k: Kit) => Play;
const HOLD = 'net:hold', TRAVEL = 'net:travel';

export class Kit {
  readonly stage: Stage; readonly g: Game; readonly selfId: string; private asked = new Map<string, number>(); private trip = 0; private held = false; /** Where we were before the game took us away. */ home: { x: number; z: number; h: number } | null = null;
  constructor(readonly c: Context, private engine: Games, private gameId: string, private names: (id: string) => string) { this.g = c.g; this.selfId = c.selfId; this.stage = new Stage(c.g); }

  /** The latest copy; never keep it. */ get game(): NetGame { return this.engine.all.get(this.gameId)!; }
  get me(): NetGameScore | undefined { return this.game.players[this.selfId]; }
  get now() { return this.engine.now; } /** Seconds left in this phase. */ get left() { return Math.max(0, this.game.phaseEnd - this.now); }
  get field(): NetGameField { return this.game.field!; }
  name(id: string) { return id === this.selfId ? 'You' : this.names(id); }
  person(id: string): Character | null { if (id === this.selfId) return this.c.me; const e = this.c.avatars.get(id); return e?.ref ? asCharacter(e) : null; }
  /** Position in the list of players, the same on every computer. */ index(id = this.selfId) { return Object.keys(this.game.players).sort().indexOf(id); }
  others(filter: (p: NetGameScore, id: string) => boolean): string[] { return Object.entries(this.game.players).filter(([id, p]) => id !== this.selfId && filter(p, id)).map(([id]) => id); }

  /** Report something to the referee. The same thing is repeated at most every half second until it takes effect. */
  act(what: string, who = '', n = 0) { const k = `${what}/${who}/${n}`, t = this.c.now(); if (t - (this.asked.get(k) ?? -1e9) < 500) return; this.asked.set(k, t); this.engine.request({ op: 'act', id: this.gameId, what, who, n }); }
  /** The closest of these players within reach on foot. */
  reach(ids: string[], d: number): string | null {
    const me = this.c.me; let best: string | null = null; if (!me || me.vehicle) return null;
    for (const id of ids) { const p = this.person(id); if (!p || p.vehicle || Math.abs(p.pos.y - me.pos.y) > 2) continue; const q = Math.hypot(p.pos.x - me.pos.x, p.pos.z - me.pos.z); if (q < d) { d = q; best = id; } } return best;
  }
  distance(x: number, z: number) { const p = this.g.player.pos; return Math.hypot(p.x - x, p.z - z); }

  // ───────────── our own player ─────────────
  /** Stand still (frozen, waiting for the start). */
  hold(on: boolean) { if (on === this.held) return; this.held = on; if (on) { this.g.player.lock(HOLD); if (!this.c.me?.vehicle) this.c.me?.move(0, 0); } else this.g.player.unlock(HOLD); }
  spot(i: number): { x: number; z: number } { const l = freeSpots(this.field, this.g.map, 14); return l[((i % l.length) + l.length) % l.length] ?? this.field; }
  /** Bring our player to a place, with a short fade. Fields come from another computer, so look at them first. */
  async travel(x: number, z: number, h?: number): Promise<boolean> {
    const { g } = this, mine = ++this.trip, p = g.player.pos; if (isQuiet(x, z, 20) || !g.map.inWorld(x, z, 30)) return false; this.home ??= { x: p.x, z: p.z, h: this.c.me?.heading ?? 0 };
    const far = Math.hypot(p.x - x, p.z - z) > 25; g.player.lock(TRAVEL);
    try { if (g.interiors.current) await g.interiors.exit(); if (far) await g.ui.fade(1, 250); if (mine !== this.trip) return false; await g.player.teleport(x, z, h); if (h !== undefined) g.player.camera.yaw = h; return mine === this.trip; }
    finally { if (mine === this.trip) { g.player.unlock(TRAVEL); if (far) void g.ui.fade(0, 350); } }
  }
  /** Games on foot: get out of whatever we sit in. */
  onFoot() { const me = this.c.me; if (me?.vehicle && this.trip >= 0) void this.g.characters.alight(me, { instant: true }); }
  /** Tell a player who strays; true while outside. */
  stray(): boolean { const p = this.g.player.pos, o = outside(this.field, p.x, p.z) > 2; if (o !== this.strayed) { this.strayed = o; this.g.ui.objective(o ? 'Go back to the field' : null); } return o; } private strayed = false;

  stat(label: string, value: string, bar?: number, warn?: boolean) { this.g.ui.stat('net-game', { label, value, bar, warn }); }
  clock(s = this.left) { const t = Math.ceil(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  /** Put something above a person's head, bobbing a little. */
  above(o: THREE.Object3D, id: string, up = 2.25): boolean { const p = this.person(id); if (!p) return false; o.position.copy(p.object.getWorldPosition(o.position)); o.position.y += up + Math.sin(this.g.time.now * 3 + this.index(id)) * .06; o.rotation.y = this.g.time.now * 1.5; return true; }

  end() { this.trip++; this.hold(false); this.g.player.unlock(TRAVEL); if (this.strayed) this.g.ui.objective(null); this.g.ui.stat('net-game', null); this.stage.dispose(); }
}
