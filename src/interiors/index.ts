/**
 * Interiors. A prompt at a real door, a short fade, and the player stands in a room that exists only while somebody is in it. Rooms lie far below their own
 * door, so the streets above stay loaded and friends who enter the same room are simply near each other. See docs/notes/interiors.md.
 */
import * as THREE from 'three';
import type { Game, InteriorDef, InteriorsApi, SystemFactory } from '../core/types';
import './api';
import { ARRIVE, Deck } from './deck';
import { ENTRIES } from './doors';
import { RoomLight } from './light';
import { loadLight, Place, type Baked } from './place';
import type { Own, Plan, RoomFile } from './plan';
import { ROOM, roomMaterial } from './surface';
import { Mirrors } from './mirror';
import { Views } from './view';
import { Fleet } from './fleet';
import { Service } from './service';
import { Deeds } from './deeds';

const TOP = -220, STOREY = 44, tick = () => new Promise<void>(r => setTimeout(r, 0));
interface Item { id: string; name: string; door: { x: number; z: number; heading: number }; room?: string; def?: InteriorDef; origin: THREE.Vector3 }

const factory: SystemFactory = (g: Game) => {
  const gpu = typeof (g.renderer as any)?.getContext === 'function', items = new Map<string, Item>(), root = new THREE.Group(), light = new RoomLight(g, root), views = new Views(g), mirrors = new Mirrors(g), service = new Service(g), fleet = new Fleet(g); root.name = 'interiors'; root.visible = false;
  let rooms: Promise<{ ROOMS: RoomFile[] }> | null = null, mat: THREE.Material | null = null, pane: THREE.Material | null = null, art: Promise<THREE.Texture> | null = null, now: { item: Item; place: Place; plan: Plan; custom?: Awaited<ReturnType<InteriorDef['build']>> } | null = null, busy = false, slow = 0, again = 0, warmed = false; const prompts: (() => void)[] = [], bakes = new Map<string, Promise<Baked | null>>(), faded = new Set<{ fade?: number }>();
  let arrive: string | null = null; /* the spot where the player appears instead of the door */
  const deck = new Deck(g, async () => { arrive = 'lift'; await api.enter('tower'); }), deeds = new Deeds(g, service, light, () => api.exit(), () => lift());
  /** Up: the bronze doors slide open, then dark, then daylight. */
  async function lift() { const l = now?.place.moving.get('liftA'), r = now?.place.moving.get('liftB'), c = g.player.char; if (!now || busy) return; g.player.lock('interiors:lift'); try { c.face(Math.PI / 2); g.audio.play('notify', { volume: .5 }); if (l && r) { const x0 = l.position.x, x1 = r.position.x, t0 = performance.now(); for (let k = 0; k < 1;) { k = Math.min(1, (performance.now() - t0) / 1100); const s = k * k * (3 - 2 * k) * .47; l.position.x = x0 + s; r.position.x = x1 - s; await new Promise<void>(q => requestAnimationFrame(() => q())); } } } finally { g.player.unlock('interiors:lift'); } await api.leaveTo!(ARRIVE.x, ARRIVE.y, ARRIVE.z, ARRIVE.heading); }

  /** Rooms are stacked by id, so every player finds the same one in the same place. */
  const slot = (id: string) => { const l = [...Object.keys(ENTRIES)]; let i = l.indexOf(id); if (i < 0) { i = l.length; for (const k of items.keys()) { if (k === id) break; if (!ENTRIES[k]) i++; } } return i; };
  /** Moves a room sideways if there is water above it: swimming is decided by the map position alone. */
  const dry = (x: number, z: number, half: number) => { for (let r = 0; r < 200; r += 12) for (let k = 0; k < (r ? 8 : 1); k++) { const a = k * Math.PI / 4, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; let ok = true; for (let i = -half; i <= half && ok; i += 4) for (let j = -half; j <= half && ok; j += 4) if (g.ground.waterAt(X + i, Z + j)) ok = false; if (ok) return [X, Z]; } return [x, z]; };
  const add = (id: string, name: string, door: Item['door'], more: Partial<Item>) => { const [x, z] = dry(door.x, door.z, 26), item: Item = { id, name, door, origin: new THREE.Vector3(Math.round(x), TOP - slot(id) * STOREY, Math.round(z)), ...more }; items.set(id, item); /* a floor that is always there, so friends inside do not fall while the room is not built here */ g.physics.addBox({ x: item.origin.x, y: item.origin.y - .5, z: item.origin.z }, { x: 34, y: .5, z: 34 }, 0, { kind: 'static', name: 'interior', surface: 'wood' }); return item; };
  const api: InteriorsApi = {
    current: null,
    register(d) { if (items.has(d.id)) return; const it = add(d.id, d.name, d.door, { def: d }); prompts.push(g.interact.add({ pos: spot(it), r: 1.9, priority: 3, label: () => (busy ? null : `Go in: ${d.name}`), use: () => void api.enter(d.id) })); },
    async enter(id) {
      const item = items.get(id), c = g.player.char; if (!item || busy || api.current === id || !c || c.dead) return; busy = true; g.player.lock('interiors'); const from = now;
      try {
        const make = plan(item); if (c.vehicle) await g.characters.alight(c, { instant: true }); await g.ui.fade(1, 380); c.move(0, 0); if (from) shut(true); const { plan: p, custom, baked } = await make; const place = new Place(g, p, item.origin, gpu ? mat : null); await tick(); if (gpu) { place.build(baked); place.glass(pane ??= new THREE.MeshStandardMaterial({ name: 'interior glass', color: 0, roughness: .04, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); await tick(); } if (custom) place.root.add(custom.object);
        if (gpu && p.view) { views.build(p, place.root, item.origin); await views.shoot(p); } if (gpu) mirrors.build(p, place.root, item.origin); place.solids(); root.add(place.root); root.visible = true; now = { item, place, plan: p, custom }; place.show(service.own()); if (p.bays) fleet.open(place.root, item.origin, p.bays, service.own()); g.env.setInterior(true); if (gpu) { light.enter(p, item.origin); views.tick(); light.setMean(place.sample(ROOM.uInEye.value)); }
        const from2 = arrive ? p.spots.find(s => s.id === arrive) : undefined; arrive = null; const at = new THREE.Vector3(...(from2?.stand ?? p.spawn)).add(item.origin); at.y += .02; api.current = id; stand(at, from2?.heading ?? p.heading); custom?.onEnter?.(); deeds.open(p, item.origin, place); g.events.emit('interior', { id }); await ready(); light.reflect(); if (gpu) await tick();
      } catch (e) { console.error('[interiors] enter', id, e); if (now) await leave(true); else if (api.current) { api.current = null; g.events.emit('interior', { id: null }); await g.player.teleport(item.door.x + Math.cos(item.door.heading), item.door.z + Math.sin(item.door.heading), item.door.heading); } } finally { await g.ui.fade(0, 480); g.player.unlock('interiors'); busy = false; }
    },
    async exit() { if (busy || !now) return; busy = true; g.player.lock('interiors'); try { await g.ui.fade(1, 320); await leave(true); } catch (e) { console.error('[interiors] exit', e); } finally { await g.ui.fade(0, 480); g.player.unlock('interiors'); busy = false; } },
    /** Where the player is, for other systems and tests. */ get room() { return now ? { id: now.item.id, origin: now.item.origin, plan: now.plan } : null; }, list: () => [...items.values()].map(i => ({ id: i.id, name: i.name, door: i.door })), refresh: () => { again = .3; /* the sky needs a few frames after a jump in time */ }, light: k => { if (k !== undefined) light.lampsOn = k; return light.lit; },
    /** The room opens on another side: used by the lift. */ async leaveTo(x, y, z, heading) { if (!now || busy) return; busy = true; g.player.lock('interiors'); try { await g.ui.fade(1, 420); shut(); stand(new THREE.Vector3(x, y + .03, z), heading); await settle(x, z); } finally { await g.ui.fade(0, 700); g.player.unlock('interiors'); busy = false; } },
  };
  g.interiors = api;

  function spot(i: Item) { const p = new THREE.Vector3(i.door.x + Math.cos(i.door.heading) * .55, 0, i.door.z + Math.sin(i.door.heading) * .55); p.y = g.physics.groundY(p.x, p.z, g.map.height(p.x, p.z) + 3, 0) ?? g.map.height(p.x, p.z); return p; }
  function stand(at: THREE.Vector3, h: number) { const c = g.player.char; c.stopAction(); c.face(null); c.move(0, 0); c.teleport(at, h); c.object.position.copy(at); g.focus.copy(at); g.player.camera.yaw = h; g.player.camera.pitch = -.14; }
  /** Loads the room file, its light and the shared pictures. */
  async function plan(i: Item): Promise<{ plan: Plan; baked: Baked | null; custom?: Awaited<ReturnType<InteriorDef['build']>> }> {
    if (i.def) { const c = await i.def.build(), box = new THREE.Box3().setFromObject(c.object); return { baked: null, custom: c, plan: { mesh: boxes(c.colliders), box: [box.min.toArray(), box.max.toArray()], portals: [], lamps: [], people: [], spots: [], spawn: c.spawn.toArray(), heading: c.heading, exit: c.exit.toArray(), day: 1 } }; }
    rooms ??= import('./rooms/index'); const light = gpu ? bakes.get(i.id) ?? loadLight(g, i.room!) : Promise.resolve(null); bakes.delete(i.id); const [{ ROOMS }, baked] = await Promise.all([rooms, light, gpu ? material() : null]), f = ROOMS.find(q => q.id === i.room); if (!f) throw new Error('no room file ' + i.room); const p = f.build(); if (gpu) p.mesh.finish(); return { plan: p, baked };
  }
  /** A room handed in by another system brings its own triangles: use their boxes. */
  function boxes(c: { verts: Float32Array; indices: Uint32Array }) { const m = { solids: [] as { x: number; y: number; z: number; w: number; h: number; d: number; ry: number }[] }; for (let i = 0; i < c.indices.length; i += 36) { const b = new THREE.Box3(), v = new THREE.Vector3(); for (let k = i; k < Math.min(i + 36, c.indices.length); k++) b.expandByPoint(v.fromArray(c.verts, c.indices[k] * 3)); const s = b.getSize(new THREE.Vector3()).max(new THREE.Vector3(.02, .02, .02)), q = b.getCenter(new THREE.Vector3()); m.solids.push({ x: q.x, y: q.y, z: q.z, w: s.x, h: s.y, d: s.z, ry: 0 }); } return m as unknown as Plan['mesh']; }
  async function material() { mat ??= roomMaterial(g); art ??= g.assets.texAsync('assets/interiors/atlas.webp', { srgb: true, repeat: false }); ROOM.uInArt.value = await art; }
  /** Dark until every program and picture of the room is there, at most three seconds. */
  async function ready() { if (!gpu) return tick(); const gate = (g as any).shaders, t0 = performance.now(); let clean = 0; while (performance.now() - t0 < 3000 && clean < 3) { await new Promise<void>(r => requestAnimationFrame(() => r())); clean = !gate || gate.skipped === 0 ? clean + 1 : 0; } }
  async function settle(x: number, z: number) { const t0 = performance.now(); while (!g.ground.ready(x, z, 40) && performance.now() - t0 < 8000) await new Promise(r => setTimeout(r, 40)); for (let i = 0; i < (gpu ? 4 : 1); i++) await new Promise<void>(r => (gpu ? requestAnimationFrame(() => r()) : setTimeout(r, 0))); }
  /** Takes the room away without moving anybody. `next`: straight into another room, so the player stays indoors for everybody else. */
  function shut(next = false) { if (!now) return; const n = now; deeds.close(); n.custom?.onExit?.(); g.player.camera.shot(null); for (const q of faded) q.fade = 1; faded.clear(); views.close(); mirrors.close(); fleet.clear(); light.leave(); n.place.dispose(); root.visible = false; now = null; g.env.setInterior(false); if (!next) { api.current = null; g.events.emit('interior', { id: null }); } }
  async function leave(move: boolean) { const i = now!.item, d = i.door; shut(); if (move) { await g.player.teleport(d.x + Math.cos(d.heading) * .9, d.z + Math.sin(d.heading) * .9, d.heading); g.player.camera.yaw = d.heading; await settle(d.x, d.z); } }

  return {
    id: 'interiors',
    init() { if (gpu) { mat = roomMaterial(g); } },
    start() {
      if (gpu) { g.scene.add(root); light.install(); warm(); /* in the background: in Safari the first room of a session took 3 s otherwise */ } for (const [id, e] of Object.entries(ENTRIES)) { const it = add(id, e.name, e.door, { room: e.room }); prompts.push(g.interact.add({ pos: spot(it), r: 1.9, priority: 3, label: () => (busy || api.current || (e.site && service.here) || g.wanted.state === 'pursuit' ? null : `Go in: ${e.name}`), use: () => void api.enter(id) })); } deck.start(); if (g.params.has('full')) Object.assign(api, { __deck: deck });
      const dev = g.params.get('inside'); if (dev) void (async () => { while (g.state !== 'playing' || !g.player.char) await new Promise(r => setTimeout(r, 50)); const it = items.get(dev); if (it) await g.player.teleport(it.door.x + Math.cos(it.door.heading), it.door.z + Math.sin(it.door.heading), it.door.heading); await api.enter(dev); (globalThis as any).__room = { ready: true, api, light, shot: (p: number[], l: number[], fov = 60) => g.player.camera.shot({ pos: new THREE.Vector3(...p as [number, number, number]).add(now!.item.origin), look: new THREE.Vector3(...l as [number, number, number]).add(now!.item.origin), fov }) }; })();
    },
    update(dt) {
      deck.update(dt); if (!now) { near(dt); return; } const c = g.player.char; if (!busy && c && c.pos.distanceTo(now.item.origin) > 60) { shut(); return; } // somebody else moved the player: a mission, a race, a respawn
      deeds.update(dt); now.custom?.update?.(dt); if (gpu) { light.tick(dt); views.tick(); if ((slow -= dt) <= 0) { slow = .25; const e = ROOM.uInEye.value, mean = now.place.sample(e), here = c ? now.place.sample(c.pos.clone().setY(c.pos.y + 1.1)) : mean; light.setMean(mean); const want = Math.max(.35, Math.min(2, here / Math.max(mean, .02))); light.local += (want - light.local) * .35; const own = service.own(); now.place.show(own); if (now.plan.bays) fleet.open(now.place.root, now.item.origin, now.plan.bays, own); } }
    },
    late(dt) { if (!now || !gpu) return; if (!busy) { if (again > 0 && (again -= dt) <= 0) views.refresh(light, true); else if (deeds.window) views.live(light); else views.refresh(light); } close(); mirrors.draw(); },
    dispose() { shut(); views.dispose(); for (const f of prompts) f(); light.dispose(); deck.dispose(); (mat as THREE.Material | null)?.dispose(); (pane as THREE.Material | null)?.dispose(); },
  };
  /** In a small room the camera ends up inside people. They dissolve before it gets there, the player too, except in first person. */
  function close() { const cam = g.camera.position, me = g.player.char, mode = g.player.camera.mode, first = mode === 'first', /* a picture of a thing: whoever pressed the button stands right in front of it */ still = mode === 'fixed' && !deeds.posing && !service.mission && Math.hypot(cam.x - me.pos.x, cam.z - me.pos.z) < 1.8; for (const c of g.characters.all) { const p = c.object.position, dx = cam.x - p.x, dz = cam.z - p.z, y = Math.max(p.y + .3, Math.min(p.y + 1.68, cam.y)), d = Math.hypot(dx, cam.y - y, dz), q = c as { fade?: number }; if (q.fade === undefined) continue; if (still && c === me) { q.fade = 0; faded.add(q); continue; } if (d < .85 && !(first && c === me)) { const t = Math.max(0, (d - .42) / .43); q.fade = t * t * (3 - 2 * t); faded.add(q); } else if (faded.delete(q)) q.fade = 1; } }
  /** Builds the two programs of the rooms ahead of time, without holding up a frame. */
  function warm() { if (warmed || !mat) return; warmed = true; const q = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), mat); q.castShadow = q.receiveShadow = true; q.name = 'interior'; (g as any).shaders?.warm?.(q, undefined, 'soon'); }
  /** Fetches the light of a room while the player is still walking up to its door. */
  function near(dt: number) { if (!gpu || (slow -= dt) > 0) return; slow = .7; const p = g.player.pos; for (const i of items.values()) if (i.room && !bakes.has(i.id) && Math.hypot(i.door.x - p.x, i.door.z - p.z) < 14) { void (rooms ??= import('./rooms/index')); void material(); warm(); bakes.set(i.id, loadLight(g, i.room)); } }
};
export default factory;
