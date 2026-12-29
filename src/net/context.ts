import type { Character, Game } from '../core/types';
import type { Entities, Entity } from './entities';
import type { Mesh } from './mesh';
import type { Session } from './session';
import { Msg, packJson } from './wire';

/** Everything the parts of a running session share. One per hosted or joined game; thrown away on leave. */
export class Context {
  /** Where each other player is (from their snapshots), for interest and ownership decisions. */
  readonly focus = new Map<string, { x: number; z: number; at: number }>();
  /** Player id → the entity of their character. */
  readonly avatars = new Map<string, Entity>();
  /** Reasons to leave a player's character out of the public list, so that no name tag or map arrow shows it. */ readonly veils = new Set<(id: string) => boolean>();
  entities!: Entities;
  constructor(readonly g: Game, readonly selfId: string, readonly mesh: Mesh, readonly session: Session, /** ms, monotonic */ readonly now: () => number) {}

  send(id: string, data: Uint8Array, reliable = true) { if (this.session.isReady(id)) this.mesh.send(id, data, reliable); }
  broadcast(data: Uint8Array, reliable = true) { for (const id of this.session.readyIds) this.mesh.send(id, data, reliable); }
  json(type: Msg, data: unknown, to?: string) { const m = packJson(type, data); if (to) this.send(to, m); else this.broadcast(m); }

  veiled(id: string) { for (const f of this.veils) if (f(id)) return true; return false; }
  /** Our player does not want to see this one. */ unseen: (id: string) => boolean = () => false;
  /** The colour of somebody's team, for name tags and map arrows, or null. */ teamColor: (id: string) => string | null = () => null;
  /** Show changes of `veils` right away. */ refresh: () => void = () => {};

  get me(): Character | null { return this.g.player.char ?? null; }
  awake(id: string) { const l = this.mesh.links.get(id); return !!l?.up && !l.asleep; }
  /** Horizontal distance from a player to a point; Infinity while unknown. Pass our own id for us. */
  distance(id: string, x: number, z: number): number {
    if (id === this.selfId) return Math.hypot(this.g.player.pos.x - x, this.g.player.pos.z - z);
    const f = this.focus.get(id); return f ? Math.hypot(f.x - x, f.z - z) : Infinity;
  }
  /** Closest awake player to a point, us included. Ties go to the lower id so that everyone agrees. */
  nearest(x: number, z: number, except?: string): { id: string; d: number } {
    let id = '', d = Infinity;
    const look = (p: string) => { if (p === except) return; const q = this.distance(p, x, z); if (q < d || (q === d && p < id)) { d = q; id = p; } };
    if (!this.session.asleep) look(this.selfId); for (const p of this.session.readyIds) if (this.awake(p)) look(p);
    return { id, d };
  }
}
