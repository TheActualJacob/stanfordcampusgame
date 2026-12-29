/** Turns game events into sound, so most systems never call the audio API themselves. */
import type * as THREE from 'three';
import type { Character, Game, Vehicle, VehicleClass } from '../../core/types';
import type { Tag } from '../../core/physics';
import type { Stage } from '../engine/stage';
import { resolveSound } from '../sfx/catalogue';

/** Impact strength (m/s-ish) → which crash and how loud. */
export function crashFor(strength: number): { id: string; volume: number } | null {
  if (!(strength > 1.2)) return null;
  if (strength < 5) return { id: 'crash.small', volume: .35 + (strength - 1.2) * .16 };
  if (strength < 12) return { id: 'crash.medium', volume: .55 + (strength - 5) * .06 };
  return { id: 'crash.big', volume: Math.min(1, .75 + (strength - 12) * .02) };
}
/** Prop kind → material sound. */
export function propSound(kind: string): string {
  if (/hydrant/i.test(kind)) return 'hit.hydrant'; if (/sign|signal|lamp|pole|post(?!er)|mast|flag/i.test(kind)) return 'hit.sign'; if (/bin|waste|trash|recycl|cone|barrel|crate|box|planter|mail/i.test(kind)) return 'hit.plastic';
  if (/bench|table|wood|crate|fence|sandwich|easel|stand/i.test(kind)) return 'hit.wood'; if (/hedge|bush|tree|plant|shrub|flower/i.test(kind)) return 'hit.foliage'; if (/bike|bicycle|scooter|rack/i.test(kind)) return 'bike.crash'; if (/glass|window|shelter|phone|vend/i.test(kind)) return 'glass.break'; return 'hit.metal';
}
/** Gadget id → sound family. */
export function gadgetSounds(id: string): { fire: string; hit: string } {
  const k = id.toLowerCase();
  if (/balloon/.test(k)) return { fire: 'gadget.balloon', hit: 'gadget.balloon.hit' }; if (/shirt|cannon|launcher/.test(k)) return { fire: 'gadget.cannon', hit: 'gadget.cannon.hit' }; if (/foam|exting|silly/.test(k)) return { fire: 'gadget.foam', hit: 'gadget.foam.hit' }; if (/paint/.test(k)) return { fire: 'gadget.paint', hit: 'gadget.paint.hit' };
  if (/firework|rocket|flare/.test(k)) return { fire: 'gadget.firework', hit: 'explosion.small' }; if (/horn/.test(k)) return { fire: 'gadget.airhorn', hit: 'hit.soft' }; if (/taser|zap|shock|emp/.test(k)) return { fire: 'gadget.zap', hit: 'gadget.zap' }; if (/bubble/.test(k)) return { fire: 'gadget.bubble', hit: 'gadget.bubble' }; if (/glue|gum|sticky|goo|slime/.test(k)) return { fire: 'throw', hit: 'gadget.sticky' };
  if (/whistle/.test(k)) return { fire: 'gadget.whistle', hit: 'hit.soft' }; if (/bomb|smoke|confetti|party/.test(k)) return { fire: 'throw', hit: 'gadget.pop' }; if (/fist|punch|hand|melee/.test(k)) return { fire: 'whoosh.fast', hit: 'hit.punch' }; if (/bat|racket|stick|club|noodle/.test(k)) return { fire: 'whoosh', hit: 'hit.wood' }; return { fire: 'throw', hit: 'hit.soft' };
}
const LIGHT: ReadonlySet<VehicleClass> = new Set<VehicleClass>(['bicycle', 'ebike', 'scooter', 'skateboard']);
export const isLight = (v: Vehicle) => LIGHT.has(v.spec.cls);
export const hasCabin = (v: Vehicle) => !LIGHT.has(v.spec.cls) && v.spec.cls !== 'motorcycle' && v.spec.cls !== 'cart';
const headOf = (c: Character) => c.pos;

export function installReactions(g: Game, st: Stage, later: (seconds: number, f: () => void) => void): () => void {
  const off: (() => void)[] = [], on = g.events.on.bind(g.events) as typeof g.events.on, sub: typeof on = (k, f) => { const u = on(k, f); off.push(u); return u; };
  const play = st.play.bind(st), mine = (c: Character | undefined | null) => !!c && c === g.player.char, near = (p: THREE.Vector3, r: number) => { const L = st.listener; return Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z) < r; };
  /** Same pair of things hitting repeatedly: one crash per 180 ms per vehicle. */
  const lastHit = new WeakMap<object, number>(); const fresh = (o: object, gap: number) => { const t = g.time.now; if (t - (lastHit.get(o) ?? -9) < gap) return false; lastHit.set(o, t); return true; };

  sub('impact', e => {
    const a = e.a as Tag | undefined, b = e.b as Tag | undefined, v = (a?.kind === 'vehicle' ? a.ref : b?.kind === 'vehicle' ? b.ref : null) as Vehicle | null; if (!near(e.pos, 260)) return;
    const person = a?.kind === 'character' || b?.kind === 'character' || a?.kind === 'ragdoll' || b?.kind === 'ragdoll'; if (v && !fresh(v, .16)) return;
    if (person) { play('hit.body', { pos: e.pos, volume: Math.min(1, .3 + e.strength * .06) }); return; }
    const c = crashFor(e.strength); if (!c) return; const light = !!v && isLight(v); play(light ? 'bike.crash' : c.id, { pos: e.pos, volume: c.volume, rate: v ? Math.max(.75, Math.min(1.25, Math.pow(1500 / Math.max(200, v.spec.mass), .12))) : 1 });
    if (!light && v && e.strength > 9 && Math.random() < .6) later(.03, () => play('glass.break', { pos: e.pos, volume: Math.min(1, e.strength / 18) }));
  });
  sub('vehicleDamage', e => { if (e.amount > .12 && near(e.vehicle.pos, 120) && !isLight(e.vehicle) && fresh(e.vehicle, .5)) play('glass.crack', { pos: e.pos ?? e.vehicle.pos, volume: .8 }); });
  sub('vehicleWrecked', e => { play('car.wreck', { pos: e.vehicle.pos }); if (near(e.vehicle.pos, 40)) st.duck(.5, 1); });
  sub('vehicleEnter', e => { const v = e.vehicle, b = v.spec.cls; if (hasCabin(v)) play(b === 'bus' ? 'bus.door' : b === 'truck' || b === 'fire' ? 'truck.door.close' : 'car.door.close', { pos: v.object }); });
  sub('vehicleExit', e => { const v = e.vehicle, b = v.spec.cls; if (!hasCabin(v)) return; play(b === 'bus' ? 'bus.door' : 'car.door.open', { pos: v.object }); if (b !== 'bus') later(.55, () => play(b === 'truck' || b === 'fire' ? 'truck.door.close' : 'car.door.close', { pos: v.object, volume: .85 })); });

  sub('knocked', e => { const s = Math.hypot(e.vel.x, e.vel.y, e.vel.z); play('hit.body', { pos: headOf(e.char), volume: Math.min(1, .45 + s * .05) }); if (!near(e.char.pos, 60)) return; play(s > 9 ? 'voice.yelp' : 'voice.oof', { pos: e.char.object }); if (e.char.kind === 'ped' && !e.char.dead) later(2.2 + Math.random(), () => { if (!e.char.dead && near(e.char.pos, 45)) play('voice.angry', { pos: e.char.object }); }); });
  sub('hurt', e => { if (e.char.down || e.amount < 2) return; play(mine(e.char) ? 'voice.grunt' : 'voice.oof', { pos: e.char.object, volume: Math.min(1, .5 + e.amount * .02) }); });
  sub('ko', e => { play('voice.oof', { pos: e.char.object, rate: .85 }); });
  sub('jump', e => { play('jump', { pos: e.char.pos, volume: mine(e.char) ? 1 : .7 }); }); sub('land', e => { play('land', { pos: e.char.pos, volume: Math.min(1, .3 + Math.abs(e.speed) * .08) }); });
  sub('propHit', e => { play(propSound(e.kind), { pos: e.pos }); }); sub('nearMiss', e => { play('nearmiss', { pos: e.vehicle.object }); }); sub('airtime', e => { if (e.seconds > .35 && !isLight(e.vehicle)) play('car.land', { pos: e.vehicle.object, volume: Math.min(1, .4 + e.seconds * .35) }); else if (e.seconds > .3) play('gadget.skateboard', { pos: e.vehicle.object }); });

  sub('gadgetFired', e => { const s = gadgetSounds(e.id); play(s.fire, { pos: e.by?.object ?? e.from, ...(s.fire === 'gadget.foam' ? { loop: false } : {}) }); }); sub('gadgetHit', e => { play(gadgetSounds(e.id).hit, { pos: e.pos }); const t = e.target as Tag | Character | undefined, c = (t as Tag)?.kind === 'character' ? ((t as Tag).ref as Character) : null; if (c && !mine(c) && near(c.pos, 40)) later(.12, () => play(Math.random() < .5 ? 'voice.gasp' : 'voice.hey', { pos: c.object })); });

  sub('wanted', e => { if (e.stars > e.prev) { play(`star.${Math.max(1, Math.min(5, Math.round(e.stars)))}`); st.duck(.45, 1); if (e.stars >= 1) later(1.1, () => play('police.radio', { bus: 'ui', volume: .8 })); } else if (e.stars === 0 && e.prev > 0) { play('star.clear'); } });
  sub('busted', () => { play('sting.busted'); st.duck(.9, 3.4); }); sub('wasted', () => { play('sting.wasted'); st.duck(.95, 4); }); sub('respawn', () => { play('heal'); });
  sub('missionStart', () => { play('sting.start'); st.duck(.6, 1.6); }); sub('missionEnd', e => { play(e.passed ? 'sting.passed' : 'sting.failed'); st.duck(.85, 4); }); sub('checkpoint', () => { play('checkpoint'); });
  sub('cash', e => { if (e.delta > 0) play('cash.gain', { volume: Math.min(1, .55 + e.delta / 1000) }); else if (e.delta < 0) play('cash.spend'); }); sub('collect', () => { play('collect'); });
  sub('chat', () => { play('ui.message', { volume: .8 }); }); sub('playerJoin', () => { play('ui.notify'); }); sub('playerLeave', () => { play('ui.back'); });
  sub('interior', e => { play(e.id ? 'door.wood.open' : 'door.wood.close', { bus: 'sfx' }); });
  sub('settings', e => { if (e.key.startsWith('volume') || e.key === '*' || e.key === '') st.applyVolumes(); });
  sub('state', () => { st.applyScene(); st.applyVolumes(); });
  return () => { for (const f of off) f(); };
}
/** True if an id would make a sound (used by tests and the notes). */
export const known = (id: string) => resolveSound(id) !== null;
