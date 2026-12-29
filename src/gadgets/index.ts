/** Gadgets: installs `g.gadgets`. See docs/notes/player-visual.md. Nothing here is a weapon; everybody laughs about it later. */
import * as THREE from 'three';
import { isQuiet } from '../core/quiet';
import type { Character, GadgetsApi, SystemFactory } from '../core/types';
import '../player/contract';
import { kitMaterial } from './build';
import { Balloon } from './ballooning';
import { Carry } from './carry';
import './contract';
import { BALLOON, GADGETS, type Gadget } from './defs';
import { Finder } from './finder';
import { DISCS } from './disc';
import { Glider, type LaunchSite } from './glider';
import { Golf } from './golf';
import { Grapple } from './grapple';
import { Hands } from './hands';
import { Kite } from './kite';
import { KINDS, Loose } from './loose';
import { held, thrown } from './models';
import { Peels } from './peels';
import { React } from './react';
import { Shots } from './shots';
import { Subjects } from './subjects';

const BALLOONS = [0xd7263d, 0x1c7ed6, 0xf2b705, 0x2f9e58, 0xe8590c, 0xb5179e], SHIRTS = [0xf4f1ea, 0x8c2f39, 0x2c5f7c, 0xe0a030, 0x3f7d58, 0x5b4a8a], pick = (l: number[]) => l[(Math.random() * l.length) | 0];
/** Places in the foothills with a clear run and a long way down. */
const SITES: LaunchSite[] = [{ id: 'alta', name: 'Alta Road hill', x: -900, z: 750, heading: -.52, lift: 120 }, { id: 'dish', name: 'Ridge by the Dish', x: -700, z: 2250, heading: -.52, lift: 130 }, { id: 'alpine', name: 'Alpine Road ridge', x: -1900, z: 1200, heading: -.52, lift: 120 }];
const factory: SystemFactory = g => {
  const defs = new Map(GADGETS.map(d => [d.id, d])), owned: Record<string, number> = {}, root = new THREE.Group(), mat = kitMaterial(), make: Record<string, () => THREE.BufferGeometry> = { ...held, balloon: thrown.balloon, 'glitter-bomb': () => thrown.popper().rotateZ(.5), banana: () => thrown.peel().scale(1.3, 1.3, 1.3), frisbee: thrown.frisbee, disc: thrown.golfdisc, kite: () => thrown.kite().scale(.7, .7, .7) }; root.name = 'gadgets';
  let lob = -1; let current = 'fists', dirty = false, saveIn = 0, cool = 0, wind = -1, spray = 0, sprayed = 0, jet: { pos: THREE.Vector3; dir: THREE.Vector3; stop(): void } | null = null, out = 0, nagged = -9, tint = pick(BALLOONS), quiet = false;
  /** What is in the hand now: in quiet places everything else stays in the bag. */ const now = () => (quiet ? 'fists' : deck && current !== 'camera' ? 'fists' : current);
  /** Up in the belfry of the tower only the camera comes out: nothing is thrown or sprayed from there. */ const upTop = (c: Character) => c.pos.y > 88 && Math.hypot(c.pos.x - 240.04, c.pos.z + 12.9) < 9; let deck = false;
  const shots = new Shots(g, thrown, mat, (s, at, n, tag) => {
    if (s.id === 'balloon') { react.balloon(at, n, dir.copy(s.vel).normalize(), tag, s.by, s.color); return true; } if (s.id === 'tshirt-cannon') { react.shirt(at, n, s.vel, tag, s.by, s.color); return true; } if (s.id === 'fizz-rocket') { react.fizz(at, n, s.by); return true; }
    if (s.id === 'banana') { if (tag?.kind === 'character' || tag?.kind === 'vehicle' || n.y < .6) return false; peels.drop(at, n, s.by, s.real); return true; }
    if (s.id === 'tennis-launcher') { if (tag && s.vel.lengthSq() > 50 && (tag.kind === 'character' || tag.kind === 'vehicle')) react.ball(at, s.vel, tag, s.by); return false; }
    if (s.id === 'frisbee' && tag?.kind === 'character') { if (tag.ref === s.by) return true; if (s.vel.lengthSq() > 40) react.disc(at, s.vel, tag, s.by); } return false;
  }, s => { if (s.id === 'glitter-bomb') react.glitter(s.pos, s.by); else if (s.id === 'fizz-rocket') react.fizz(s.pos, UP, s.by); });
  const react = new React(g, p => shots.pin(p)), peels = new Peels(g, react), loose = new Loose(g), carry = new Carry(g, loose, react), subjects = new Subjects(g), finder = new Finder(g, subjects), golf = new Golf(g, root, mat, react), glider = new Glider(g, golf.keys, golf.wind), kite = new Kite(g, root, mat, golf.keys, golf.wind), balloon = new Balloon(g, root, mat, golf.keys, golf.wind, glider), hands = new Hands(make, kitMaterial(), root), hook = new Grapple(g, root, mat), UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3(), tmp = new THREE.Vector3(), others = new Map<Character, { h: Hands; until: number; spray: number; dir: THREE.Vector3; tick: number }>(); root.add(shots.group);
  const touch = () => { dirty = true; }, spend = (d: Gadget, n = 1) => { if (d.maxAmmo) { owned[d.id] = Math.max(0, owned[d.id] - n); touch(); } }, has = (d: Gadget) => !d.maxAmmo || owned[d.id] > 0;
  const api: GadgetsApi = {
    defs: GADGETS, owned, get current() { return now(); }, set current(id) { api.select(id); },
    give(id, ammo) { const d = defs.get(id); if (!d) return; owned[id] = d.maxAmmo ? Math.min(d.maxAmmo, (owned[id] ?? 0) + (ammo ?? d.ammoPack)) : 1; touch(); }, select(id) { if (id === current || owned[id] === undefined || !defs.has(id)) return; stop(); if (carry.load) carry.down(g.player.char); current = id; if (quiet && id !== 'fists') hush(); wind = -1; cool = .18; tint = pick(BALLOONS); g.audio.play('ui.move', { volume: .4 }); touch(); },
    within: (c, yaw) => (now() === 'fists' && !quiet && !deck ? carry.within(c, yaw) : null), get carrying() { return carry.info; }, putDown() { carry.down(g.player.char); },
    photo: { add: s => subjects.add(s), list: () => subjects.list(), get last() { return finder.last; } }, finder: finder.view,
    golf: { start: h => golf.begin(h), get hole() { return golf.hole; }, basket: (x, z) => golf.addBasket(x, z), discs: DISCS, wind: golf.wind }, keys: golf.keys, balloon: { at: BALLOON.at, pos: balloon.pos, get height() { return balloon.h; }, get riding() { return balloon.riding; }, get mode() { return balloon.mode; } }, get ride() { return balloon.riding ? balloon.view : null; }, get kite() { return kite.info; }, get gaze() { return kite.gaze; },
    glider: { launchSite: s => glider.addSite(s), takeoff: s => glider.takeoff(s), get flight() { return glider.info; }, thermals: (x, z, r) => glider.thermals(x, z, r) },
    loose: { kinds: Object.keys(KINDS), add(kind, x, z, y) { const it = loose.add(kind, x, z, y); return it && { get pos() { return it.pos; }, get gone() { return !loose.items.has(it); }, remove() { loose.remove(it); } }; } },
    fireRemote(id, p, d, by) {
      const def = defs.get(id); if (!def || !by || id === 'fists' || isQuiet(p.x, p.z)) return; let o = others.get(by); if (!o) others.set(by, (o = { h: new Hands(make, kitMaterial(), root), until: 0, spray: 0, dir: new THREE.Vector3(), tick: 0 })); o.h.show(id); o.h.kick = def.kick ?? .04; o.until = g.time.now + 2.6; o.dir.copy(d);
      if (def.use === 'spray') o.spray = .95; else if (def.use === 'toot') react.horn(p, d, by); else if (def.use === 'golf') golf.remote(p, d, by); else if (def.flight) launch(def, p, dir.copy(d), by, false); g.events.emit('gadgetFired', { id, from: p.clone(), dir: d.clone(), by });
    },
  };
  g.gadgets = api;
  const launch = (d: Gadget, p: THREE.Vector3, v: THREE.Vector3, by: Character, real: boolean) => { const f = d.flight!, s = shots.fire(d.id, f, p, tmp.copy(v).normalize().multiplyScalar(f.speed), by, real, d.id === 'balloon' ? (real ? tint : pick(BALLOONS)) : d.id === 'tshirt-cannon' ? pick(SHIRTS) : d.id === 'frisbee' ? 0xf2f0ea : 0xffffff); if (!f.thrust) s.vel.addScaledVector(by.vel, .35); if (f.thrust) s.emit = g.fx.emitter('foam', p, { rate: 55, scale: .55, dir: tmp.copy(v).multiplyScalar(-6), color: 0xf8f6f0 }); if (d.id === 'balloon') tint = pick(BALLOONS); return s; };
  /** Which way to throw so that it lands at the reticle. No help with people: whoever wants to splash a friend has to aim. */
  const solve = (d: Gadget, c: Character) => {
    const a = g.player.aim, f = d.flight; if (!a) { dir.set(Math.cos(c.heading), .05, Math.sin(c.heading)); return; } to.copy(a.point); const speed = f?.top ?? f?.speed ?? 60;
    if (d.id === 'banana') { dir.set(a.dir.x, Math.max(-.2, a.dir.y) + .35, a.dir.z).normalize(); return; } Shots.arc(from, to, speed * (f?.thrust ? 1 : 1), f?.gravity ?? 0, f?.drag ?? 0, dir); if (d.id === 'glitter-bomb' && !a.active) dir.y += .22;
  };
  const stop = () => { jet?.stop(); jet = null; spray = 0; }, muzzle = (c: Character) => { const first = g.player.view === 'first'; if (hands.mesh.visible) from.copy(hands.muzzle); else from.copy(c.pos).setY(c.pos.y + 1.4).add(tmp.set(Math.cos(c.heading) * .4, 0, Math.sin(c.heading) * .4)); if (!first) { tmp.copy(c.pos).setY(from.y); const l = tmp.distanceTo(from); if (l > .3) { dir.copy(from).sub(tmp).divideScalar(l); const h = g.physics.raycast(tmp, dir, l + .1, 1 | 2); if (h) from.copy(tmp).addScaledVector(dir, Math.max(.15, h.dist - .12)); } } }; // never start a shot behind a wall
  const release = (d: Gadget, c: Character) => {
    muzzle(c); solve(d, c); spend(d); hands.kick = d.use === 'launch' ? .1 : .03; if (d.kick) g.player.kick?.(d.kick, (Math.random() - .5) * d.kick * .5); const s = d.flight ? launch(d, from, dir, c, true) : null; if (s && d.id === 'frisbee') out = 1; g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c });
    if (d.id === 'tshirt-cannon') { g.fx.air?.(from, tmp.copy(dir).multiplyScalar(15), 1.3); g.fx.shake(.08); g.input.rumble(.5, .4, 110); } else if (d.id === 'fizz-rocket') { g.fx.burst('foam', from, { count: 5, scale: .5, dir: tmp.copy(dir).multiplyScalar(4) }); g.fx.shake(.14); g.input.rumble(.7, .6, 220); } else if (d.use === 'launch') { g.fx.air?.(from, tmp.copy(dir).multiplyScalar(9), .5); g.input.rumble(.25, .35, 60); }
  };
  const use = (d: Gadget, c: Character, pressed: boolean, down: boolean, dt: number) => {
    cool -= dt; const aim = !!g.player.aim?.active; if (wind >= 0) { if ((wind -= dt) < 0) release(d, c); return; }
    if (d.use === 'spray') { const on = down && has(d); if (down && !on) nag(d, pressed); if (!on) { stop(); return; } g.player.square?.(.35); muzzle(c); solve(d, c); if (!jet) { jet = g.fx.emitter('foam', from, { rate: 46, scale: 1, dir: tmp.copy(dir).multiplyScalar(13) }); spray = 0; sprayed = 0; } jet.pos.copy(from); jet.dir.copy(dir).multiplyScalar(13).addScaledVector(c.vel, .5); if (spray <= 0) { spray = .9; g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c }); g.input.rumble(.12, .3, 900); } spray -= dt; sprayed += dt; while (sprayed > d.gap * 1.6) { sprayed -= d.gap * 1.6; react.foam(from, dir, c, d.gap * 1.6); spend(d); } hands.kick = Math.max(hands.kick, .012); return; }
    if (!(pressed || (down && d.id === 'tennis-launcher')) || cool > 0) return; if (d.id === 'frisbee' && out) return; if (!has(d)) { nag(d, pressed); return; } cool = d.gap; g.player.square?.(d.use === 'throw' ? .55 : .7);
    if (d.use === 'throw') { c.play('throw', { speed: 1.25 }); wind = aim ? .15 : .19; } else if (d.use === 'launch') { if (aim || Math.abs(Math.atan2(Math.sin(g.player.camera.yaw - c.heading), Math.cos(g.player.camera.yaw - c.heading))) < .5) release(d, c); else wind = .13; }
    else if (d.use === 'toot') { muzzle(c); solve(d, c); spend(d); react.horn(from, dir, c); hands.kick = .05; g.fx.shake(.05); g.input.rumble(.3, .8, 480); g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c }); }
    else if (d.use === 'line' && !hook.busy) { muzzle(c); solve(d, c); if (!hook.fire(from, dir, g.player.aim?.from ?? from, g.player.aim?.dir ?? dir, c)) { say('The plunger has manners. Somebody is in the way', d.icon); return; } if (hook.high) say('Too high for the line. Low roofs only', d.icon); hands.kick = .1; g.player.kick?.(d.kick ?? 0); g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c }); }
  };
  /** Off a roof the easy way: the line lets you down along the wall. */
  let lookDown = 0, way: THREE.Vector3[] | null = null; const wayAt = new THREE.Vector3(), ways = (c: Character, dt: number) => { if (hook.lowering) { if (!golf.keys.body) golf.keys.body = true; return; } if (lowered) { lowered = false; golf.keys.body = false; } if ((lookDown -= dt) > 0) return; lookDown = .45; way = null; const m = g.map, up = c.pos.y - m.height(c.pos.x, c.pos.z); if (up < 2.6 || !c.grounded || c.vehicle || golf.keys.body || deck || g.interiors.current || g.player.climbing) return; let roof = false; for (const b of m.buildingGrid.query(c.pos.x - 1, c.pos.z - 1, c.pos.x + 1, c.pos.z + 1)) if (b.use !== 'stadium' && c.pos.x > b.bbox[0] - 1 && c.pos.x < b.bbox[2] + 1 && c.pos.z > b.bbox[1] - 1 && c.pos.z < b.bbox[3] + 1) roof = true; if (!roof) return; way = hook.edge(c); if (way) wayAt.copy(c.pos).setY(c.pos.y + .9); }; let lowered = false;
  const say = (text: string, icon: string) => { if (g.time.now - nagged < .3) return; nagged = g.time.now; g.audio.play('gadget.empty', { pos: g.player.char.object }); g.ui.notify(text, { icon, ms: 2600 }); }, nag = (d: Gadget, pressed: boolean) => { if (pressed) say(`${d.name}: empty. The machine shop has refills`, d.icon); }, hush = () => { if (g.time.now - hushed < 6) return; hushed = g.time.now; g.ui.notify('A quiet place. Gadgets stay in the bag', { ms: 3000 }); }; let hushed = -99;
  const next = (k: number) => { const l = GADGETS.filter(d => owned[d.id] !== undefined); if (l.length) api.select(l[(l.findIndex(d => d.id === current) + k + l.length) % l.length].id); };

  const saved = g.save.get<{ owned?: Record<string, number>; current?: string } | null>('gadgets', null); for (const d of GADGETS) { const n = saved?.owned?.[d.id]; if (typeof n === 'number' && Number.isFinite(n)) owned[d.id] = d.maxAmmo ? Math.max(0, Math.min(d.maxAmmo, n)) : 1; else if (d.starter !== undefined) owned[d.id] = d.maxAmmo ? d.starter : 1; } if (saved?.current && owned[saved.current] !== undefined) current = saved.current;
  return {
    id: 'gadgets',
    /** Everything here is drawn with one material, alone or instanced. Both programs are built behind the loading screen. */
    init() { const gate = (g as { shaders?: { warm(o: THREE.Object3D): void } }).shaders; if (!gate) return; const geo = thrown.ball(), many = new THREE.InstancedMesh(geo, mat, 1), one = new THREE.Mesh(geo, mat), set = new THREE.Group(); many.setColorAt(0, new THREE.Color(1, 1, 1)); one.receiveShadow = many.receiveShadow = true; set.add(one, many); gate.warm(set); },
    start() { g.scene.add(root); golf.start(); g.interact.add({ pos: wayAt, r: 2.5, priority: 0, label: () => (way && !hook.lowering ? 'Let yourself down' : null), use: () => { if (way) { golf.keys.body = lowered = true; hook.lower(g.player.char, way); way = null; } } }); subjects.add({ id: 'thing:kite', kind: 'thing', name: 'A kite in the wind', h: .6, w: .6, rare: .5, at: o => (kite.info ? o.copy(kite.info.pos) : null) }); balloon.start(); subjects.add({ id: 'thing:balloon', kind: 'thing', name: 'The balloon over the Oval', h: 10, w: 7.6, rare: .35, at: o => (balloon.riding ? null : o.copy(balloon.pos).setY(balloon.pos.y + 11)) }); (g.player as { glider?: unknown }).glider = { get active() { return glider.on; }, lend(on: boolean) { const mine = owned.glider !== undefined && !glider.lent; if (on === glider.lent || (on && mine)) return; glider.lent = on; if (on) { owned.glider = 1; api.select('glider'); } else { delete owned.glider; if (current === 'glider') { current = 'fists'; touch(); } } } }; for (const q of SITES) glider.addSite(q); g.events.on('characterRemove', c => { const o = others.get(c); if (o) { o.h.mesh.removeFromParent(); o.h.mat.dispose(); others.delete(c); } for (const s of shots.list) if (s.on && s.by === c) s.by = g.player.char; }); },
    fixed(dt) { if (g.player.char) carry.fixed(g.player.char, dt); shots.step(dt); golf.fixed(dt); glider.fixed(dt); if (hook.lowering) hook.fixed(g.player.char, dt); balloon.fixed(dt); peels.fixed(); react.fixed(dt); if (out && !shots.list.some(s => s.on && s.id === 'frisbee' && s.real)) out = 0; },
    postFixed(dt) { loose.postFixed(dt); },
    update(dt) {
      const c = g.player.char, i = g.input; if (!c) return; loose.update(); const hushNow = isQuiet(c.pos.x, c.pos.z, quiet ? 4 : 0); const top = upTop(c); if (top !== deck) { deck = top; stop(); wind = -1; if (deck) { hook.drop(); if (carry.load) carry.down(c); } } if (hushNow !== quiet) { quiet = hushNow; stop(); wind = -1; if (quiet) { hook.drop(); if (current !== 'fists') hush(); } } const on = g.state === 'playing' && !g.player.locked && !c.vehicle && !c.down && !c.dead && !c.swimming && !g.player.climbing && !g.ui.captured && !g.params.has('cam') && !g.params.has('fly') && (!golf.keys.body || now() === 'camera'), d = defs.get(now())!; if (dt > 0) glider.update(c, dt, d.use === 'fly', on, owned.glider !== undefined); ways(c, dt);
      if (g.state === 'playing' && !c.vehicle && !g.player.locked) { const pad = i.device === 'pad'; if (finder.view.on || golf.keys.wheel) { /* the wheel zooms, or tilts the disc */ } else if (!pad || i.down('wheel')) { if (i.pressed('nextGadget')) next(1); else if (i.pressed('prevGadget')) next(-1); } }
      if (d.use === 'hands') { if (lob >= 0) { if ((lob -= dt) < 0) { const a = g.player.aim; carry.toss(c, a?.dir ?? dir.set(Math.cos(c.heading), 0, Math.sin(c.heading)), a?.active ? a.point : null); } } else if (on && carry.load && carry.t > .3 && dt > 0 && i.pressed('attack')) { c.stopAction(); c.play('throw', { speed: 1.25 }); g.player.square?.(.5); lob = .17; } } else if (d.use === 'lens') { stop(); if (dt > 0) finder.update(c, dt, on && !g.player.vehicle); } else if (d.use === 'golf') { stop(); if (dt > 0) golf.update(c, dt, on); } else if (d.use === 'string') { stop(); if (dt > 0) kite.update(c, dt, on); } else { if (on && dt > 0) use(d, c, i.pressed('attack'), i.down('attack'), dt); else { stop(); wind = -1; } } if (d.use !== 'lens') finder.off(); if (d.use !== 'golf') golf.off(); if (d.use !== 'string') kite.pack(); hook.hand.copy(hands.muzzle); if (hook.busy && dt > 0) hook.update(c, dt, (tag, at) => react.hit('grapple', at, tag, c));
      for (const [k, o] of others) if (o.spray > 0) { o.spray -= dt; o.tick += dt; from.copy(o.h.muzzle); g.fx.burst('foam', from, { count: 1, dir: tmp.copy(o.dir).multiplyScalar(13) }); while (o.tick > .08) { o.tick -= .08; react.foam(from, o.dir, k, .08); } }
      if (dirty && (saveIn -= dt) <= 0) { dirty = false; saveIn = 2; g.save.set('gadgets', { owned: { ...owned }, current }); }
    },
    late(dt) {
      const c = g.player.char; if (!c) return; finder.late(dt); let inHands = hands.tris; for (const o of others.values()) inHands += o.h.tris; shots.begin(inHands); shots.draw(); peels.draw(shots); loose.draw(shots); golf.late(dt, now() === 'disc'); golf.draw(shots); glider.late(); glider.draw(shots); balloon.late(dt); balloon.draw(shots); kite.draw(shots, dt); hook.draw(shots); const d = defs.get(now())!, pose = c.action === 'aim' || !!g.player.aim?.active || spray > 0 || hook.busy; hands.show(now()); if (d.use !== 'hands') { const a = g.player.aim, away = (d.use === 'throw' && (!has(d) || (cool > 0 && wind < 0 && cool > d.gap - .3 && d.gap > .3 && cool < d.gap - .01) || (d.id === 'frisbee' && !!out))) || !!g.player.climbing || finder.view.on || c.action === 'photo' || kite.on; hands.update(c, pose && a ? a.dir : null, away, dt, g.player.view === 'first' && !c.vehicle); hands.mat.color.setHex(d.id === 'balloon' ? tint : d.id === 'disc' ? golf.kind.color : 0xffffff); } else { hands.mesh.visible = false; c.data.held = carry.load && !carry.load.big ? 'item' : undefined; }
      for (const [k, o] of others) { if (g.time.now > o.until) { o.h.mesh.visible = false; continue; } o.h.update(k, o.dir, false, dt); } shots.finish();
    },
    dispose() { finder.dispose(); golf.dispose(); glider.dispose(); balloon.dispose(); kite.dispose(); stop(); root.removeFromParent(); mat.dispose(); hands.mat.dispose(); },
  };
};
export default factory;
