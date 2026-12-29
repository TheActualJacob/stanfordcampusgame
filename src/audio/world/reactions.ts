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
/** Gadget id → what it sounds like leaving the hand and arriving. First match wins. */
const GADGET_SOUNDS: [RegExp, string, string][] = [
  [/balloon/, 'gadget.balloon', 'gadget.balloon.hit'], [/tennis|ball/, 'gadget.tennis', 'gadget.tennis.hit'], [/shirt|cannon|launcher/, 'gadget.cannon', 'gadget.cannon.hit'], [/foam|exting|silly/, 'gadget.foam', 'gadget.foam.hit'], [/paint/, 'gadget.paint', 'gadget.paint.hit'], [/glitter|popper|bomb|confetti|party/, 'throw', 'gadget.glitter'], [/fizz|soda|rocket|firework|flare/, 'gadget.fizz', 'soda.burst'],
  [/banana|peel/, 'throw', 'gadget.slip'], [/horn/, 'gadget.airhorn', 'hit.soft'], [/frisbee|disc/, 'frisbee.throw', 'frisbee.catch'], [/grapple|hook/, 'gadget.grapple', 'hit.metal'], [/camera|photo/, 'camera.shutter', 'camera.shutter'], [/glider/, 'glider.open', 'hit.soft'], [/kite/, 'whoosh', 'hit.soft'], [/duck/, 'throw', 'duck.squeak'], [/note|sticker/, 'note.stick', 'note.stick'],
  [/zap|buzz/, 'gadget.buzzer', 'gadget.buzzer'], [/bubble/, 'gadget.bubble', 'gadget.bubble'], [/glue|gum|sticky|goo|slime/, 'throw', 'gadget.sticky'], [/whistle/, 'gadget.whistle', 'hit.soft'], [/smoke/, 'throw', 'gadget.pop'], [/fist|hand|punch|melee/, 'throw', 'hit.pat'], [/bat|racket|stick|club|noodle/, 'whoosh', 'hit.wood'],
];
export function gadgetSounds(id: string): { fire: string; hit: string } { const k = id.toLowerCase(), m = GADGET_SOUNDS.find(([re]) => re.test(k)); return m ? { fire: m[1], hit: m[2] } : { fire: 'throw', hit: 'hit.soft' }; }
/** Voice of an animal by kind or name, null for anything that keeps quiet. */
const CALLS: [RegExp, string][] = [[/rubber/, 'duck.squeak'], [/burrow/, 'owl.burrowing'], [/barn.?owl/, 'owl.barn'], [/screech/, 'owl.screech'], [/owl/, 'bird.owl'], [/heron|egret/, 'bird.heron'], [/hawk|eagle|falcon|kite.?bird/, 'bird.hawk'], [/duck|mallard|goose/, 'bird.mallard'], [/quail/, 'bird.quail'], [/humming/, 'bird.hummingbird'], [/jay/, 'bird.jay'], [/crow|raven/, 'bird.crow'], [/woodpecker/, 'bird.woodpecker'], [/dove|pigeon/, 'bird.dove'], [/chickadee/, 'bird.chickadee'], [/junco|sparrow/, 'bird.junco'], [/finch|bird/, 'bird.finch'], [/squirrel/, 'squirrel'], [/deer/, 'deer.snort'], [/dog/, 'dog.bark']];
export function animalCall(text: string): string | null { const k = text.toLowerCase(); return CALLS.find(([re]) => re.test(k))?.[1] ?? null; }
/** Photo scores are taken as 0..100. */
export const photoChime = (score: number) => (score >= 75 ? 'photo.great' : score >= 40 ? 'photo.good' : null);
const LIGHT: ReadonlySet<VehicleClass> = new Set<VehicleClass>(['bicycle', 'ebike', 'scooter', 'skateboard']);
export const isLight = (v: Vehicle) => LIGHT.has(v.spec.cls);
export const hasCabin = (v: Vehicle) => !LIGHT.has(v.spec.cls) && v.spec.cls !== 'motorcycle' && v.spec.cls !== 'cart';

export function installReactions(g: Game, st: Stage, later: (seconds: number, f: () => void) => void): () => void {
  const off: (() => void)[] = [], on = g.events.on.bind(g.events) as typeof g.events.on, sub: typeof on = (k, f) => { const u = on(k, f); off.push(u); return u; };
  const play = st.play.bind(st), mine = (c: Character | undefined | null) => !!c && c === g.player.char, near = (p: THREE.Vector3, r: number) => { const L = st.listener; return Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z) < r; };
  /** Same pair of things hitting repeatedly: one crash per 180 ms per vehicle. */
  const lastHit = new WeakMap<object, number>(); const fresh = (o: object, gap: number) => { const t = g.time.now; if (t - (lastHit.get(o) ?? -9) < gap) return false; lastHit.set(o, t); return true; };

  sub('impact', e => {
    const a = e.a as Tag | undefined, b = e.b as Tag | undefined, v = (a?.kind === 'vehicle' ? a.ref : b?.kind === 'vehicle' ? b.ref : null) as Vehicle | null; if (!near(e.pos, 260)) return;
    const person = a?.kind === 'character' || b?.kind === 'character' || a?.kind === 'ragdoll' || b?.kind === 'ragdoll'; if (v && !fresh(v, .16)) return;
    if (person) { play('hit.body', { pos: e.pos, volume: Math.min(.8, .3 + e.strength * .035) }); return; }
    const c = crashFor(e.strength); if (!c) return; const light = !!v && isLight(v); play(light ? 'bike.crash' : c.id, { pos: e.pos, volume: c.volume, rate: v ? Math.max(.75, Math.min(1.25, Math.pow(1500 / Math.max(200, v.spec.mass), .12))) : 1 });
    if (!light && v && e.strength > 12 && Math.random() < .5) later(.03, () => play('glass.break', { pos: e.pos, volume: Math.min(.7, e.strength / 26) }));
  });
  sub('vehicleDamage', e => { if (e.amount > .12 && near(e.vehicle.pos, 120) && !isLight(e.vehicle) && fresh(e.vehicle, .5)) play('glass.crack', { pos: e.pos ?? e.vehicle.pos, volume: .8 }); });
  // A car gives up: bonnet, steam, a horn that will not stop, a wheel with plans of its own. Near the quiet places it does so discreetly.
  sub('vehicleWrecked', e => {
    const v = e.vehicle, at = v.object; if (!near(v.pos, 220)) return; if (isLight(v)) { play('bike.crash', { pos: v.pos }); if (st.quiet < .5) later(.25, () => play('wheel.roll', { pos: v.pos, volume: .7 })); return; }
    play('car.breakdown', { pos: v.pos }); later(.35, () => play('steam.hiss', { pos: at })); if (st.quiet > .5) return; if (near(v.pos, 40)) st.duck(.3, 1.5); if (hasCabin(v) && Math.random() < .7) later(.9, () => { if (v.wrecked) play('horn.stuck', { pos: at }); }); if (Math.random() < .55) later(.55, () => play('wheel.roll', { pos: v.pos })); });
  sub('vehicleEnter', e => { const v = e.vehicle, b = v.spec.cls; if (hasCabin(v)) play(b === 'bus' ? 'bus.door' : b === 'truck' || b === 'fire' ? 'truck.door.close' : 'car.door.close', { pos: v.object }); });
  sub('vehicleExit', e => { const v = e.vehicle, b = v.spec.cls; if (!hasCabin(v)) return; play(b === 'bus' ? 'bus.door' : 'car.door.open', { pos: v.object }); if (b !== 'bus') later(.55, () => play(b === 'truck' || b === 'fire' ? 'truck.door.close' : 'car.door.close', { pos: v.object, volume: .85 })); });

  /** People are surprised, land softly, dust themselves off and have an opinion about it. */
  const opinion = (c: Character, laughs: number) => { if (c.dead || c.down || st.quiet > .5 || !near(c.pos, 45)) return; play(Math.random() < laughs ? (Math.random() < .5 ? 'voice.laugh' : 'voice.giggle') : 'voice.grumble', { pos: c.object }); };
  sub('knocked', e => { const c = e.char, s = Math.hypot(e.vel.x, e.vel.y, e.vel.z); play('hit.body', { pos: c.pos, volume: Math.min(.9, .45 + s * .04) }); if (!near(c.pos, 60)) return; if (st.quiet < .5) play(s > 8 ? 'voice.whoa' : 'voice.oof', { pos: c.object }); later(1.9 + Math.random() * .4, () => { if (!c.dead && near(c.pos, 30)) play('dustoff', { pos: c.object }); }); if (c.kind !== 'player' && c.kind !== 'remote') later(2.7 + Math.random(), () => opinion(c, .3)); });
  let lastDodge = -9; sub('dodged', e => { const c = e.char; if (!near(c.pos, 60)) return; play('whoosh', { pos: c.pos, volume: .6, rate: 1.15 }); const t = g.time.now, close = e.gap < 1.2; if (t - lastDodge < .3) return; lastDodge = t; if (st.quiet < .5) play(close ? 'voice.whoa' : Math.random() < .5 ? 'voice.yelp' : 'voice.gasp', { pos: c.object }); later(1.2 + Math.random() * .8, () => opinion(c, close ? .1 : .35)); });
  sub('hurt', e => { if (e.char.down || e.amount < 2) return; play(mine(e.char) ? 'voice.grunt' : 'voice.oof', { pos: e.char.object, volume: Math.min(1, .5 + e.amount * .02) }); });
  sub('ko', e => { play('voice.sigh', { pos: e.char.object }); });
  sub('jump', e => { play('jump', { pos: e.char.pos, volume: mine(e.char) ? 1 : .7 }); }); sub('land', e => { play('land', { pos: e.char.pos, volume: Math.min(1, .3 + Math.abs(e.speed) * .08) }); });
  sub('propHit', e => { play(propSound(e.kind), { pos: e.pos }); }); sub('nearMiss', e => { play('nearmiss', { pos: e.vehicle.object }); }); sub('airtime', e => { if (e.seconds > .35 && !isLight(e.vehicle)) play('car.land', { pos: e.vehicle.object, volume: Math.min(1, .4 + e.seconds * .35) }); else if (e.seconds > .3) play('gadget.skateboard', { pos: e.vehicle.object }); });

  sub('gadgetFired', e => { const s = gadgetSounds(e.id); play(s.fire, { pos: e.by?.object ?? e.from, ...(s.fire === 'gadget.foam' ? { loop: false } : {}) }); }); sub('gadgetHit', e => { play(gadgetSounds(e.id).hit, { pos: e.pos }); const t = e.target as Tag | Character | undefined, c = (t as Tag)?.kind === 'character' ? ((t as Tag).ref as Character) : null; if (c && !mine(c) && near(c.pos, 40)) later(.12, () => { if (st.quiet < .5) play(['voice.gasp', 'voice.whoa', 'voice.giggle', 'voice.hey'][Math.floor(Math.random() * 4)], { pos: c.object }); }); });

  sub('wanted', e => { if (e.stars > e.prev) { play(`star.${Math.max(1, Math.min(5, Math.round(e.stars)))}`); st.duck(.25, .8); later(1.2, () => play('safety.radio', { bus: 'ui', volume: .8 })); } else if (e.stars === 0 && e.prev > 0) { play('star.clear'); } });
  sub('busted', () => { play('sting.busted'); st.duck(.7, 2.8); }); sub('wasted', () => { play('sting.wasted'); st.duck(.75, 3.2); }); sub('respawn', () => { play('heal'); });
  sub('caught', e => { const at = g.player.char.object; if (e.how === 'fine') { play('ticket.write'); later(1, () => play('ticket.stamp')); } else if (e.how === 'talk') { play('voice.talk', { pos: at }); later(1.6, () => play('voice.laugh', { pos: at })); } else { play('service.sweep', { pos: at }); later(.55, () => play('service.sweep', { pos: at })); } });
  sub('photo', e => { play('camera.shutter'); const c = photoChime(e.score); if (c) later(.3, () => play(c)); const best = [...(e.subjects ?? [])].sort((a, b) => b.score - a.score)[0], call = best && animalCall(`${best.kind} ${best.id} ${best.name}`); if (call) later(.9, () => play(call, { volume: .6 })); });
  sub('goodwill', e => { const d = Math.abs(e.delta); if (!(d >= .5)) return; play(e.delta > 0 ? 'goodwill.up' : 'goodwill.down', { volume: Math.min(1, .55 + d / 14) }); });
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
