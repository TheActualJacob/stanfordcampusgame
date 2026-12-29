/**
 * People. One Person per character (person.ts); this file owns the lists, the per-frame budget and the loading.
 * With a renderer: clips, near models and the far crowd stream in. Without one (tests, servers) everything but the drawing runs.
 */
import * as THREE from 'three';
import type { Character, CharactersApi, SystemFactory } from '../core/types';
import { Animator, type World } from './anim/animator';
import { Boarding } from './boarding';
import { Motor } from './body/motor';
import { WOMEN, type Cast } from './cast';
import { LOOKS, lookOf, randomLook } from './looks';
import { Person } from './person';
import { Crowd, DOTS, FAR, W } from './render/crowd';
import { Extras } from './render/extras';
import { grab } from './render/models';
import { preview } from './render/preview';
import { Strollers } from './render/strollers';
import { INST } from './render/shader';
import { ClipBank, gunzip } from './rig/pack';
import { REST } from './rig/skeleton';

const MAX = 128, DOLLS = 7, /** level-of-detail distances (m) at a normal field of view */ NEAR = 7, MID = 24, SHADE = 125, /** full controller within this distance squared; others follow the ground */ FULL: Record<string, number> = { low: 50, medium: 90 }, /** poses are worked out every frame, 30, 16 and 10 times a second beyond these sizes */ PACE: Record<string, number[]> = { low: [10, 32, 70], medium: [12, 44, 100], high: [20, 60, 130] }, QUALITY: Record<string, number> = { low: .55, medium: .8, high: 1, ultra: 1.5 };

const factory: SystemFactory = g => {
  const gpu = typeof (g.renderer as { getContext?: unknown })?.getContext === 'function', people = new Set<Person>(), byNet = new Map<string, Person>(), motor = new Motor(g), boarding = new Boarding(g, gpu || g.params.has('bodies')), crowd = gpu ? new Crowd(g) : null, extras = gpu ? new Extras() : null, free = Array.from({ length: MAX }, (_, i) => MAX - 1 - i);
  let bank: ClipBank | null = null, strollers: Strollers | null = null, ids = 0, near: Person[] = [];
  const cast: Cast = {
    g, people, motor, boarding, restOf: base => crowd?.models.get(base)?.rest ?? REST[WOMEN.has(base) ? 'f' : 'm'],
    roomForDoll() { const d = [...people].filter(p => p.doll); if (d.length < DOLLS) return; d.sort((a, b) => (b.doll!.still - a.doll!.still) || (b.doll!.age - a.doll!.age)); const x = d.find(p => p.kind !== 'player') ?? d[0]; x.freeze(); },
    dressed(p) { if (!crowd || p.slot < 0) return; crowd.inst.set(p.tints, p.slot * INST * 4 + 16); crowd.inst[p.slot * INST * 4 + 31] = crowd.modelIndex(p.model.base); if (p.kind === 'player') void crowd.load(p.model.base).then(() => p.refit()); },
  };
  const animate = (p: Person) => { if (!bank || p.anim || !crowd) return; p.anim = new Animator(p.rest, bank, p.seed); if (p.action) p.anim.play(p.action, undefined, 1); p.slot = free.pop() ?? -1; p.stale = 9; cast.dressed(p); };

  /** Somebody who does not look like anybody close by: there are only twenty faces, and two of the same next to each other are noticed at once. */
  const unlike = (kind: string, x: number, z: number) => { let best = randomLook(kind), far = -1; for (let i = 0; i < 12 && far < 22; i++) { const l = randomLook(kind), b = lookOf(l).base; let d = 30; for (const p of people) if (p.model.base === b) d = p.kind === 'player' ? 0 : Math.min(d, Math.hypot(p.pos.x - x, p.pos.z - z)); if (d > far) { far = d; best = l; } } return best; };
  const api: CharactersApi = {
    all: people as unknown as Set<Character>, looks: LOOKS.map(l => ({ id: l.id, name: l.name, tags: l.tags, price: l.price })),
    spawn(o) {
      const h = g.map.height(o.pos.x, o.pos.z), y = o.pos.y ?? g.physics.groundY(o.pos.x, o.pos.z, h + .7, .6) ?? h, /* the floor, not the eaves above it */ p = new Person(cast, ++ids, { kind: o.kind, x: o.pos.x, y, z: o.pos.z, heading: o.heading ?? 0, look: o.look ?? unlike(o.kind, o.pos.x, o.pos.z), name: o.name ?? '', netId: o.netId ?? `${g.net.selfId}:c${ids}` });
      g.scene.add(p.object); people.add(p); byNet.set(p.netId, p); p.object.position.copy(p.pos); p.object.rotation.set(0, -p.heading, 0); animate(p); if (o.remote) p.setRemote(true); g.events.emit('characterSpawn', p); return p;
    },
    remove(c) { const p = c as Person; if (!people.delete(p)) return; if (byNet.get(p.netId) === p) byNet.delete(p.netId); if (p.trip) boarding.cancel(p); if (p.vehicle && p.vehicle.occupants[p.seat] === p) p.vehicle.occupants[p.seat] = null; g.events.emit('characterRemove', p); p.dispose(); if (p.slot >= 0) free.push(p.slot); p.slot = -1; },
    byNetId: id => { const p = byNet.get(id); if (p?.netId === id) return p; for (const q of people) if (q.netId === id) { byNet.set(id, q); return q; } return undefined; },
    nearest(pos, r, f) { let best: Character | null = null, d = r * r; for (const c of people) { const e = c.pos.distanceToSquared(pos); if (e < d && (!f || f(c))) { d = e; best = c; } } return best; },
    board: (c, v, seat, o) => boarding.board(c as Person, v, seat, o), alight: (c, o) => boarding.alight(c as Person, o), quit: c => boarding.quit(c as Person), reach: (c, v, seat) => { const w = boarding.plan(c as Person, v, seat); return w && { side: w.side, seconds: boarding.live ? w.cost : 0 }; },
    preview: look => crowd ? preview(crowd, () => bank, look) : new THREE.Group(),
  };
  g.characters = api;

  // ── what the animator asks about the world
  let who: Person; const world: World = { floor: (x, y, z) => g.physics.groundY(x, z, y, .5) ?? y, step(_foot, run) { if (who.tier < 2 || who.kind === 'player') g.events.emit('footstep', { char: who, surface: g.ground.surfaceAt(who.pos.x, who.pos.z), run }); } };
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.25), origin = new THREE.Vector3(), eye = new THREE.Vector3(); let glanceT = 0;
  /** Now and then people look at whoever passes close by. */
  const glances = (dt: number) => { if ((glanceT -= dt) > 0) return; glanceT = .35; for (const p of near) { if (p.kind === 'player' || p.vehicle) { p.glance = null; continue; } if (Math.random() < .5) continue; let best: Person | null = null, d = 5.5; for (const q of near) { if (q === p) continue; const e = q.pos.distanceTo(p.pos) - (q.kind === 'player' ? 1.5 : 0); if (e < d) { d = e; best = q; } } p.glance = best && Math.random() < .45 ? best.bone('head').getWorldPosition(p.glance ?? new THREE.Vector3()) : null; } };

  const draw = (dt: number) => {
    if (!crowd?.crowd || !extras || !bank) return; const cam = g.camera, zoom = Math.tan(cam.fov * Math.PI / 360) / .6 / (QUALITY[g.settings.quality] ?? 1); cam.updateMatrixWorld(); frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); eye.setFromMatrixPosition(cam.matrixWorld); origin.set(Math.round(eye.x / 32) * 32, Math.round(eye.y / 32) * 32, Math.round(eye.z / 32) * 32);
    crowd.begin(origin); extras.begin(); near = []; const pace = PACE[g.settings.quality] ?? PACE.high;
    for (const p of people) {
      if (p.slot < 0 || !p.anim) { animate(p); if (p.slot < 0 || !p.anim) continue; } p.place(g.time.alpha); const d = p.drive, dist = Math.hypot(d.x - eye.x, d.y + .9 - eye.y, d.z - eye.z), size = dist * zoom, was = p.tier; p.tier = size < NEAR * (was === 0 ? 1.12 : 1) ? 0 : size < MID * (was <= 1 ? 1.1 : 1) ? 1 : 2; if (p.kind === 'player' && dist < 60) p.tier = Math.min(p.tier, 1); if (p.tier !== was && p.tier === 0) p.anim.replant();
      ball.center.set(d.x, d.y + .9, d.z); const /** the camera hides the player when it gets too close; the shadow stays */ seen = p.object.visible && frustum.intersectsSphere(ball), shade = dist < SHADE; p.shown = seen; if (dist < 14) near.push(p); p.stale += dt;
      // how often the pose is worked out: always up close, a few times a second far away or out of sight
      const every = p.kind === 'player' ? 0 : !seen ? (shade ? .12 : 1) : p.tier === 0 ? 0 : /* behind glass nobody sees the difference */ p.vehicle && p.enter >= 1 && !p.trip && p.vehicle.spec.seats[p.seat]?.pose === 'car' ? .12 : size < pace[0] ? 0 : size < pace[1] ? .03 : size < pace[2] ? .062 : .1; if (p.doll) p.updateDoll();
      if (p.stale > every || p.doll) { who = p; p.anim.update(Math.min(p.stale, .15), d, p.tier, world); p.stale = 0; p.anim.write(crowd.bones, p.slot * W * 4, p.tier); crowd.touched(p.slot); p.attachAll(); }
      const at = p.slot * INST * 4; p.matrix(crowd.inst, at, origin); crowd.inst[at + 12] = p.slot; crowd.inst[at + 13] = p.build; crowd.inst[at + 14] = p.fade; crowd.inst[at + 15] = p.seed; crowd.add(p.slot, p.model.base, p.tier < 2 ? p.tier : size < FAR ? 2 : size < DOTS ? 3 : 4, seen); if (shade) crowd.shade(p.slot, dist); if (seen && size < 40) extras.shade(p, p.tier === 0); if (seen && p.tier < 2) extras.prop(p);
    }
    if (!g.params.has('nowalkers')) { const e = cam.matrixWorld.elements; strollers?.update(dt, eye, origin, frustum, zoom, Math.atan2(-e[10], -e[8]), 2 * Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) * 1.1); } glances(dt); crowd.end(g.renderer); extras.end();
  };

  return {
    id: 'characters',
    async init() {
      motor.init(); if (!crowd || !extras) return; crowd.half = crowd.light = g.settings.quality === 'low'; g.scene.add(crowd.group, extras.group); g.loading.report('characters', .05, 'People');
      try { const [raw] = await Promise.all([grab(g, 'anims.bin').then(r => r.arrayBuffer()).then(gunzip), crowd.loadFar()]); bank = new ClipBank(raw); strollers = new Strollers(g, crowd, bank); g.loading.report('characters', .7); for (const p of people) { animate(p); cast.dressed(p); } } catch (e) { console.error('[characters] people will be invisible:', e); } g.loading.report('characters', 1);
    },
    /** After the player exists: its own model first, then everybody else's in the background, common ones first. */
    start() { if (!crowd || !bank) return; const mine = g.player?.char ? lookOf(g.player.char.look).base : 'm01', rank = new Map<string, number>(); for (const l of LOOKS) rank.set(l.base, (rank.get(l.base) ?? 0) + l.weight); const rest = [...rank].sort((a, b) => b[1] - a[1]).map(r => r[0]).filter(b => b !== mine); void (async () => { await crowd.load(mine); const next = async () => { for (let b = rest.shift(); b; b = rest.shift()) { await crowd.load(b); for (const p of people) if (p.model.base === b) p.refit(); } }; await Promise.all([next(), next()]); })(); },
    fixed(dt) { motor.full = 0; for (const p of people) p.step(dt, p.kind === 'player' || (!p.vehicle && !p.remote && p.pos.distanceToSquared(g.focus) < (FULL[g.settings.quality] ?? 130))); if (near.length > 1) Motor.separate(near); },
    postFixed(dt) { for (const p of people) if (p.doll) p.settle(dt); },
    update(dt) { if (crowd) draw(dt); else for (const p of people) if (!p.vehicle) { p.object.position.lerpVectors(p.prev, p.pos, g.time.alpha); p.object.rotation.set(0, -p.heading, 0); } },
    dispose() { for (const p of [...people]) api.remove(p as unknown as Character); crowd?.group.removeFromParent(); extras?.group.removeFromParent(); },
  };
};
export default factory;
