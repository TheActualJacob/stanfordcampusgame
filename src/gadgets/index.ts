/** Gadgets: installs `g.gadgets`. See docs/notes/player-visual.md. Nothing here is a weapon; everybody laughs about it later. */
import * as THREE from 'three';
import type { Character, GadgetsApi, SystemFactory } from '../core/types';
import { kitMaterial } from './build';
import { GADGETS, type Gadget } from './defs';
import { Grapple } from './grapple';
import { Hands } from './hands';
import { held, thrown } from './models';
import { Peels } from './peels';
import { React } from './react';
import { Shots } from './shots';

const BALLOONS = [0xd7263d, 0x1c7ed6, 0xf2b705, 0x2f9e58, 0xe8590c, 0xb5179e], SHIRTS = [0xf4f1ea, 0x8c2f39, 0x2c5f7c, 0xe0a030, 0x3f7d58, 0x5b4a8a], pick = (l: number[]) => l[(Math.random() * l.length) | 0];
const factory: SystemFactory = g => {
  const defs = new Map(GADGETS.map(d => [d.id, d])), owned: Record<string, number> = {}, root = new THREE.Group(), mat = kitMaterial(), make: Record<string, () => THREE.BufferGeometry> = { ...held, balloon: thrown.balloon, 'glitter-bomb': thrown.bomb, banana: () => thrown.peel().scale(1.3, 1.3, 1.3), frisbee: thrown.frisbee }; root.name = 'gadgets';
  let current = 'fists', dirty = false, saveIn = 0, cool = 0, wind = -1, spray = 0, sprayed = 0, jet: { pos: THREE.Vector3; dir: THREE.Vector3; stop(): void } | null = null, out = 0, nagged = -9, tint = pick(BALLOONS);
  const shots = new Shots(g, thrown, mat, (s, at, n, tag) => {
    if (s.id === 'balloon') { react.balloon(at, n, dir.copy(s.vel).normalize(), tag, s.by, s.real, s.color); return true; } if (s.id === 'tshirt-cannon') { react.shirt(at, n, s.vel, tag, s.by, s.real, s.color); return true; } if (s.id === 'fizz-rocket') { react.fizz(at, n, s.by, s.real); return true; }
    if (s.id === 'banana') { if (tag?.kind === 'character' || tag?.kind === 'vehicle' || n.y < .6) return false; peels.drop(at, n, s.by, s.real); return true; }
    if (s.id === 'tennis-launcher') { if (tag && s.vel.lengthSq() > 50 && (tag.kind === 'character' || tag.kind === 'vehicle')) react.ball(at, s.vel, tag, s.by, s.real); return false; }
    if (s.id === 'frisbee') { if (tag?.kind === 'character') { if (tag.ref === s.by) return true; if (s.vel.lengthSq() > 40) { const c = tag.ref as Character; g.fx.burst('stars', at, { count: 4 }); if (s.real) { c.knock(dir.copy(s.vel).setY(0).normalize().multiplyScalar(2.4).setY(1.6).clone(), 1.7); g.wanted.report(c.kind === 'cop' ? 'hitCop' : 'gadgetPed', c.pos, .5); } react.hit('frisbee', at, tag, s.by); } } return false; } return false;
  }, s => { if (s.id === 'glitter-bomb') react.glitter(s.pos, s.by, s.real); else if (s.id === 'fizz-rocket') react.fizz(s.pos, UP, s.by, s.real); });
  const react = new React(g, p => shots.pin(p)), peels = new Peels(g, react), hands = new Hands(make, kitMaterial(), root), hook = new Grapple(g, root), UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3(), tmp = new THREE.Vector3(), others = new Map<Character, { h: Hands; until: number; spray: number; dir: THREE.Vector3; tick: number }>(); root.add(shots.group);
  const touch = () => { dirty = true; }, spend = (d: Gadget, n = 1) => { if (d.maxAmmo) { owned[d.id] = Math.max(0, owned[d.id] - n); touch(); } }, has = (d: Gadget) => !d.maxAmmo || owned[d.id] > 0;
  const api: GadgetsApi = {
    defs: GADGETS, owned, get current() { return current; }, set current(id) { api.select(id); },
    give(id, ammo) { const d = defs.get(id); if (!d) return; owned[id] = d.maxAmmo ? Math.min(d.maxAmmo, (owned[id] ?? 0) + (ammo ?? d.ammoPack)) : 1; touch(); }, select(id) { if (id === current || owned[id] === undefined || !defs.has(id)) return; stop(); current = id; wind = -1; cool = .18; tint = pick(BALLOONS); g.audio.play('ui.move', { volume: .4 }); touch(); },
    fireRemote(id, p, d, by) {
      const def = defs.get(id); if (!def || !by || id === 'fists') return; let o = others.get(by); if (!o) others.set(by, (o = { h: new Hands(make, kitMaterial(), root), until: 0, spray: 0, dir: new THREE.Vector3(), tick: 0 })); o.h.show(id); o.h.kick = def.kick ?? .04; o.until = g.time.now + 2.6; o.dir.copy(d);
      if (def.use === 'spray') o.spray = .95; else if (def.use === 'blast') react.horn(p, d, by, false); else if (def.flight) launch(def, p, dir.copy(d), by, false); g.events.emit('gadgetFired', { id, from: p.clone(), dir: d.clone(), by });
    },
  };
  g.gadgets = api;
  const launch = (d: Gadget, p: THREE.Vector3, v: THREE.Vector3, by: Character, real: boolean) => { const f = d.flight!, s = shots.fire(d.id, f, p, tmp.copy(v).normalize().multiplyScalar(f.speed), by, real, d.id === 'balloon' ? (real ? tint : pick(BALLOONS)) : d.id === 'tshirt-cannon' ? pick(SHIRTS) : d.id === 'frisbee' ? 0xf2f0ea : 0xffffff); if (!f.thrust) s.vel.addScaledVector(by.vel, .35); if (f.thrust) s.emit = g.fx.emitter('foam', p, { rate: 55, scale: .8, dir: tmp.copy(v).multiplyScalar(-6), color: 0xf0dcc0 }); if (d.id === 'balloon') tint = pick(BALLOONS); return s; };
  /** Where the shot should go: the reticle, or a person close to it, led by the time it takes to get there. */
  const solve = (d: Gadget, c: Character) => {
    const a = g.player.aim, f = d.flight; if (!a) { dir.set(Math.cos(c.heading), .05, Math.sin(c.heading)); return; } to.copy(a.point); const speed = f?.top ?? f?.speed ?? 60; if (d.help) { const k = Math.cos(d.help * (g.input.device === 'kbm' ? 1 : 2) * .01745); let best = k; for (const o of g.characters.all) { if (o === c || o.dead) continue; tmp.copy(o.pos); tmp.y += o.down ? .3 : 1.15; const l = tmp.distanceTo(from); if (l > 48 || l < 1) continue; tmp.addScaledVector(o.vel, Math.min(1.2, l / speed)); const q = dir.copy(tmp).sub(a.from), r = q.dot(a.dir) / (q.length() || 1); if (r > best) { best = r; to.copy(tmp); } } }
    if (d.id === 'banana') { dir.set(a.dir.x, Math.max(-.2, a.dir.y) + .35, a.dir.z).normalize(); return; } Shots.arc(from, to, speed * (f?.thrust ? 1 : 1), f?.gravity ?? 0, f?.drag ?? 0, dir); if (d.id === 'glitter-bomb' && !a.active) dir.y += .22;
  };
  const stop = () => { jet?.stop(); jet = null; spray = 0; }, muzzle = (c: Character) => { const first = g.player.view === 'first'; if (hands.mesh.visible) from.copy(hands.muzzle); else from.copy(c.pos).setY(c.pos.y + 1.4).add(tmp.set(Math.cos(c.heading) * .4, 0, Math.sin(c.heading) * .4)); if (!first) { tmp.copy(c.pos).setY(from.y); const l = tmp.distanceTo(from); if (l > .3) { dir.copy(from).sub(tmp).divideScalar(l); const h = g.physics.raycast(tmp, dir, l + .1, 1 | 2); if (h) from.copy(tmp).addScaledVector(dir, Math.max(.15, h.dist - .12)); } } }; // never start a shot behind a wall
  const release = (d: Gadget, c: Character) => {
    muzzle(c); solve(d, c); spend(d); hands.kick = d.use === 'shoot' ? .14 : .03; if (d.kick) g.player.kick?.(d.kick, (Math.random() - .5) * d.kick * .5); const s = d.flight ? launch(d, from, dir, c, true) : null; if (s && d.id === 'frisbee') out = 1; g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c });
    if (d.id === 'tshirt-cannon') { g.fx.air?.(from, tmp.copy(dir).multiplyScalar(15), 1.3); g.fx.shake(.16); g.input.rumble(.7, .4, 130); } else if (d.id === 'fizz-rocket') { g.fx.burst('foam', from, { count: 6, scale: .8, dir: tmp.copy(dir).multiplyScalar(4) }); g.fx.shake(.3); g.input.rumble(1, .7, 240); } else if (d.use === 'shoot') { g.fx.air?.(from, tmp.copy(dir).multiplyScalar(9), .5); g.input.rumble(.25, .35, 60); }
  };
  const use = (d: Gadget, c: Character, pressed: boolean, down: boolean, dt: number) => {
    cool -= dt; const aim = !!g.player.aim?.active; if (wind >= 0) { if ((wind -= dt) < 0) release(d, c); return; }
    if (d.use === 'spray') { const on = down && has(d); if (down && !on) nag(d, pressed); if (!on) { stop(); return; } g.player.square?.(.35); muzzle(c); solve(d, c); if (!jet) { jet = g.fx.emitter('foam', from, { rate: 46, scale: 1, dir: tmp.copy(dir).multiplyScalar(13) }); spray = 0; sprayed = 0; } jet.pos.copy(from); jet.dir.copy(dir).multiplyScalar(13).addScaledVector(c.vel, .5); if (spray <= 0) { spray = .9; g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c }); g.input.rumble(.12, .3, 900); } spray -= dt; sprayed += dt; while (sprayed > d.gap * 1.6) { sprayed -= d.gap * 1.6; react.foam(from, dir, c, true, d.gap * 1.6); spend(d); } hands.kick = Math.max(hands.kick, .012); return; }
    if (!(pressed || (down && d.id === 'tennis-launcher')) || cool > 0) return; if (d.id === 'frisbee' && out) return; if (!has(d)) { nag(d, pressed); return; } cool = d.gap; g.player.square?.(d.use === 'throw' ? .55 : .7);
    if (d.use === 'throw') { c.play('throw', { speed: 1.25 }); wind = aim ? .15 : .19; } else if (d.use === 'shoot') { if (aim || Math.abs(Math.atan2(Math.sin(g.player.camera.yaw - c.heading), Math.cos(g.player.camera.yaw - c.heading))) < .5) release(d, c); else wind = .13; }
    else if (d.use === 'blast') { muzzle(c); solve(d, c); spend(d); react.horn(from, dir, c, true); hands.kick = .05; g.fx.shake(.12); g.input.rumble(.3, .8, 480); g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c }); }
    else if (d.use === 'hook' && !hook.busy) { muzzle(c); solve(d, c); hook.fire(from, dir, g.player.aim?.from ?? from, g.player.aim?.dir ?? dir, c); hands.kick = .1; g.player.kick?.(d.kick ?? 0); g.events.emit('gadgetFired', { id: d.id, from: from.clone(), dir: dir.clone(), by: c }); }
  };
  const nag = (d: Gadget, pressed: boolean) => { if (!pressed || g.time.now - nagged < .3) return; nagged = g.time.now; g.audio.play('gadget.empty', { pos: g.player.char.object }); g.ui.notify(`${d.name}: none left. The machine shop sells more`, { icon: d.icon, ms: 2600 }); };
  const next = (k: number) => { const l = GADGETS.filter(d => owned[d.id] !== undefined); if (l.length) api.select(l[(l.findIndex(d => d.id === current) + k + l.length) % l.length].id); };

  const saved = g.save.get<{ owned?: Record<string, number>; current?: string } | null>('gadgets', null); for (const d of GADGETS) { const n = saved?.owned?.[d.id]; if (typeof n === 'number' && Number.isFinite(n)) owned[d.id] = d.maxAmmo ? Math.max(0, Math.min(d.maxAmmo, n)) : 1; else if (d.starter !== undefined) owned[d.id] = d.maxAmmo ? d.starter : 1; } if (saved?.current && owned[saved.current] !== undefined) current = saved.current;
  return {
    id: 'gadgets',
    start() { g.scene.add(root); g.events.on('characterRemove', c => { const o = others.get(c); if (o) { o.h.mesh.removeFromParent(); o.h.mat.dispose(); others.delete(c); } for (const s of shots.list) if (s.on && s.by === c) s.by = g.player.char; }); },
    fixed(dt) { shots.step(dt); peels.fixed(); react.fixed(dt); if (out && !shots.list.some(s => s.on && s.id === 'frisbee' && s.real)) out = 0; },
    update(dt) {
      const c = g.player.char, i = g.input; if (!c) return; const on = g.state === 'playing' && !g.player.locked && !c.vehicle && !c.down && !c.dead && !c.swimming && !g.player.climbing && !g.ui.captured && !g.params.has('cam') && !g.params.has('fly'), d = defs.get(current)!;
      if (g.state === 'playing' && !c.vehicle && !g.player.locked) { const pad = i.device === 'pad'; if (!pad || i.down('wheel')) { if (i.pressed('nextGadget')) next(1); else if (i.pressed('prevGadget')) next(-1); } }
      if (d.use !== 'fist') { if (on && dt > 0) use(d, c, i.pressed('attack'), i.down('attack'), dt); else { stop(); wind = -1; } } hook.hand.copy(hands.muzzle); if (hook.busy && dt > 0) hook.update(c, dt, (tag, at) => { react.hit('grapple', at, tag, c); if (tag.kind === 'character') g.wanted.report(tag.ref.kind === 'cop' ? 'hitCop' : 'gadgetPed', at); });
      for (const [k, o] of others) if (o.spray > 0) { o.spray -= dt; o.tick += dt; from.copy(o.h.muzzle); g.fx.burst('foam', from, { count: 1, dir: tmp.copy(o.dir).multiplyScalar(13) }); while (o.tick > .08) { o.tick -= .08; react.foam(from, o.dir, k, false, .08); } }
      if (dirty && (saveIn -= dt) <= 0) { dirty = false; saveIn = 2; g.save.set('gadgets', { owned: { ...owned }, current }); }
    },
    late(dt) {
      const c = g.player.char; if (!c) return; let inHands = hands.tris; for (const o of others.values()) inHands += o.h.tris; shots.begin(inHands); shots.draw(); peels.draw(shots); hook.draw(shots); const d = defs.get(current)!, pose = c.action === 'aim' || !!g.player.aim?.active || spray > 0 || hook.busy; hands.show(current); if (d.use !== 'fist') { const a = g.player.aim, away = (d.use === 'throw' && (!has(d) || (cool > 0 && wind < 0 && cool > d.gap - .3 && d.gap > .3 && cool < d.gap - .01) || (d.id === 'frisbee' && !!out))) || !!g.player.climbing; hands.update(c, pose && a ? a.dir : null, away, dt, g.player.view === 'first' && !c.vehicle); hands.mat.color.setHex(d.id === 'balloon' ? tint : 0xffffff); } else hands.mesh.visible = false;
      for (const [k, o] of others) { if (g.time.now > o.until) { o.h.mesh.visible = false; continue; } o.h.update(k, o.dir, false, dt); } shots.finish();
    },
    dispose() { stop(); root.removeFromParent(); mat.dispose(); hands.mat.dispose(); },
  };
};
export default factory;
