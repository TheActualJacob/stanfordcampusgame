/** What the player's side of every game needs: who is who, reporting to the referee, moving and holding our own player. */
import * as THREE from 'three';
import { G } from '../../core/physics';
import { isQuiet } from '../../core/quiet';
import type { Character, Game, Vehicle } from '../../core/types';
import type { NetGame, NetGameField, NetGameScore } from '../api';
import type { Context } from '../context';
import { asCharacter } from '../entities';
import type { Games } from './engine';
import { freeSpots, outside } from './fields';
import { Stage } from './stage';

/** Our side of one running game. Everybody has one, also those who only watch; `kit.me` is undefined for them. */
export interface Play {
  /** The game starts, or we arrive while it runs. */ begin?(): void; /** A new phase or round, also once after begin. */ phase?(): void; /** One sentence with the goal and the keys that matter, for our player as they are now. */ rule?(): string | null; /** We joined or left while it runs. */ mine?(joined: boolean): void;
  /** About ten times per second. */ tick?(): void; /** Every rendered frame. */ frame?(dt: number): void; /** 60 Hz before physics. */ fixed?(dt: number): void; end?(): void;
}
export type PlayMaker = (k: Kit) => Play;
/** Keys for the rules, as the ui writes them: names in brackets become the player's own key, gamepad button or thumb control. */
export const RUN = 'Hold [Shift] to run, [Space] jumps.', THROW = 'Hold [Right click] to aim, [Left click] throws a balloon.', PHOTO = 'Hold [Right click] to look through the camera, [Left click] takes the photo.';
export const driving = (g: Game) => ({ kbm: '[W] goes, [S] brakes and reverses.', pad: 'The right trigger goes, the left one brakes and reverses.', touch: 'The big arrows go and brake.' })[g.input.device];
const from = new THREE.Vector3(), to = new THREE.Vector3();
const HOLD = 'net:hold', TRAVEL = 'net:travel';

export class Kit {
  readonly stage: Stage; readonly g: Game; readonly selfId: string; private asked = new Map<string, number>(); private trip = 0; private held = false; /** Where we were before the game took us away. */ home: { x: number; z: number; h: number } | null = null;
  constructor(readonly c: Context, private engine: Games, private gameId: string, private names: (id: string) => string) { this.g = c.g; this.selfId = c.selfId; this.stage = new Stage(c.g); void this.game; }

  /** The latest copy; never keep it. Stays available while the game is being put away. */ get game(): NetGame { return (this.last = this.engine.all.get(this.gameId) ?? this.last); } private last!: NetGame;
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
    for (const id of ids) { const p = this.person(id); if (!p || p.vehicle || Math.abs(p.pos.y - me.pos.y) > 2) continue; const q = Math.hypot(p.pos.x - me.pos.x, p.pos.z - me.pos.z); if (q < d && !this.wall(me.pos, p.pos)) { d = q; best = id; } } return best;
  }
  /** Can our player see this one from here? */ sees(id: string, range: number): boolean { const me = this.c.me, p = this.person(id); return !!me && !!p && Math.hypot(p.pos.x - me.pos.x, p.pos.z - me.pos.z) < range && !this.wall(me.pos, p.pos); }
  /** Something solid between two people? */
  private wall(a: THREE.Vector3, b: THREE.Vector3) { from.copy(a).setY(a.y + 1); to.copy(b).setY(b.y + 1).sub(from); const d = to.length(); return d > .4 && !!this.g.physics.raycast(from, to.divideScalar(d), d, G.STATIC); }
  distance(x: number, z: number) { const p = this.g.player.pos; return Math.hypot(p.x - x, p.z - z); }

  /** Keep players off the map and without a name tag while this says so. */ veil(f: (id: string) => boolean) { this.c.veils.add(f); this.undo.push(() => this.c.veils.delete(f)); this.refresh(); }
  refresh() { this.c.refresh(); }
  /** An "E: ..." line that goes wherever our player goes. */
  prompt(label: () => string | null, use: () => void, priority = 3) { const pos = new THREE.Vector3().copy(this.g.player.pos); this.followers.push(pos); this.undo.push(this.g.interact.add({ pos, r: 6, when: 'foot', priority, label: () => (this.me ? label() : null), use })); }
  /** Let the referee see the ball. */ setBall(b: Games['ball']) { this.engine.ball = b; }
  /** Binary messages of this game from other players. */ onPacket: (from: string, m: Uint8Array) => void = () => {};
  private undo: (() => void)[] = []; private followers: THREE.Vector3[] = [];
  frame(dt: number) {
    for (const p of this.followers) p.copy(this.g.player.pos); const t = this.told; if (!t || t.left <= 0 || (t.wait -= dt) > 0 || this.travelling || this.dark) return;
    // Said again and again, because other systems clear this line as they please.
    t.left -= dt; if ((t.again -= dt) <= 0) { t.again = .4; this.g.ui.help(t.text, 600); }
  }
  /** What to do, and the two keys for it, while everybody waits for the start: for six seconds, once the title card is gone. The same text is not repeated in later rounds. */
  explain(text: string | null | undefined) { if (text && this.told?.text !== text) this.told = { text, wait: 3.3, left: 6, again: 0 }; } private told: { text: string; wait: number; left: number; again: number } | null = null;

  // ───────────── our own player ─────────────
  /** Stand still (frozen, waiting for the start). */
  hold(on: boolean) { if (on === this.held) return; this.held = on; if (on) { this.g.player.lock(HOLD); if (!this.c.me?.vehicle) this.c.me?.move(0, 0); } else this.g.player.unlock(HOLD); }
  /** The same for a vehicle of ours, every step: brakes alone let it creep on a slope. */
  park(v: Vehicle | null | undefined) { if (!v || v.remote || !this.g.vehicles.all.has(v)) return; const l = v.body.linvel(); v.body.setLinvel({ x: 0, y: Math.min(0, l.y), z: 0 }, true); }
  spot(i: number): { x: number; z: number } { const l = freeSpots(this.field, this.g.map, 14); return l[((i % l.length) + l.length) % l.length] ?? this.field; }
  /** Bring our player to a place, with a short fade. Fields come from another computer, so look at them first. */
  async travel(x: number, z: number, h?: number): Promise<boolean> {
    const { g } = this, mine = ++this.trip, p = g.player.pos; if (isQuiet(x, z, 20) || !g.map.inWorld(x, z, 30)) return false; this.home ??= { x: p.x, z: p.z, h: this.c.me?.heading ?? 0 };
    const far = Math.hypot(p.x - x, p.z - z) > 25; this.travelling = true; g.player.lock(TRAVEL);
    try { if (g.interiors.current) await g.interiors.exit(); if (far) { this.dark = true; await g.ui.fade(1, 250); } if (mine !== this.trip) return false; await g.player.teleport(x, z, h); if (h !== undefined) g.player.camera.yaw = h; return mine === this.trip; }
    finally { if (mine === this.trip) { this.travelling = false; g.player.unlock(TRAVEL); this.light(); } }
  }
  /** Whoever faded the picture out, and whatever interrupted them: it comes back. */ private light() { if (!this.dark) return; this.dark = false; void this.g.ui.fade(0, 350); } private dark = false;
  /** Our player is no longer part of it, now or at the end: free to go. */
  release() { if (this.told && this.told.left > 0) this.g.ui.help(null); this.told = null; this.trip++; this.travelling = false; this.hold(false); this.g.player.unlock(TRAVEL); this.light(); if (this.strayed) { this.strayed = false; this.g.ui.objective(null); } this.g.ui.stat('net-game', null); }
  /** On the way to a field. */ travelling = false;
  /** Games on foot and outdoors: get out of whatever we are in. */
  onFoot() { const me = this.c.me; if (this.travelling) return; if (me?.vehicle) void this.g.characters.alight(me, { instant: true }); if (this.g.interiors.current) void this.g.interiors.exit(); }
  /** Tell a player who strays; true while outside. */
  stray(): boolean { const p = this.g.player.pos, o = outside(this.field, p.x, p.z) > 2; if (o !== this.strayed) { this.strayed = o; this.g.ui.objective(o ? 'Go back to the field' : null); } return o; } private strayed = false;

  stat(label: string, value: string, bar?: number, warn?: boolean) { this.g.ui.stat('net-game', { label, value, bar, warn }); }
  clock(s = this.left) { const t = Math.ceil(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  /** Put something above a person's head, bobbing a little. */
  above(o: THREE.Object3D, id: string, up = 2.25): boolean { const p = this.person(id); if (!p) return false; o.position.copy(p.object.getWorldPosition(o.position)); o.position.y += up + Math.sin(this.g.time.now * 3 + this.index(id)) * .06; o.rotation.y = this.g.time.now * 1.5; return true; }

  end() { this.release(); for (const f of this.undo) f(); this.undo = []; this.refresh(); this.stage.dispose(); }
}
