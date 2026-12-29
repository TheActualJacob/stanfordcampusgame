/** GP_AI=1 runs every suite with the real traffic and campus safety from src/ai instead of the fake. */
/** Test kit for gameplay: fake UI and campus safety, and a bot that plays any mission by following the engine's step hints. */
import * as THREE from 'three'; import { headless, type Headless } from './harness';
import ai from '../src/ai/index'; import vehicles from '../src/vehicles/index'; import characters from '../src/characters/index'; import player from '../src/player/index'; import gameplay, { type Gameplay } from '../src/gameplay/index';
import { MASK } from '../src/core/mapdata'; import type { Blip, Game, MenuItem, SystemFactory, Vehicle } from '../src/core/types'; import { posOf } from '../src/gameplay/engine/scene'; import { dist, headingTo, type XZ } from '../src/gameplay/places';

export interface FakeUi { blips: Map<string, Blip>; stats: Map<string, any>; objective: string | null; objectives: string[]; big: string[]; notes: string[]; said: string[]; menus: { title: string; items: MenuItem[]; close(): void }[]; asked: string[][]; answer: (prompt: string, options: string[]) => number; faded: number; hudOn: boolean; boxed: boolean; apps: any[] }
const uiFactory = (f: FakeUi): SystemFactory => g => {
  Object.assign(g.ui, {
    notify: (t: string) => { f.notes.push(t); }, subtitle: async (s: string, t: string) => { f.said.push(`${s}: ${t}`); }, big: (t: string, s?: string) => { f.big.push(s ? `${t} | ${s}` : t); }, help() {}, objective: (t: string | null) => { f.objective = t; if (t) f.objectives.push(t); },
    stat: (id: string, v: any) => { v ? f.stats.set(id, v) : f.stats.delete(id); }, blip: (b: Blip) => { if (f.blips.has(b.id)) throw new Error('duplicate blip ' + b.id); f.blips.set(b.id, { ...b }); return { update: (p: Partial<Blip>) => { const q = f.blips.get(b.id); if (q) Object.assign(q, p); }, remove: () => { f.blips.delete(b.id); } }; },
    choice: async (p: string, o: string[]) => { f.asked.push([p, ...o]); return f.answer(p, o); }, fade: async (to: number) => { f.faded = to; }, hud: (v: boolean) => { f.hudOn = v; }, letterbox: (v: boolean) => { f.boxed = v; }, phoneApp: (a: any) => { f.apps.push(a); },
    menu: (o: any) => { const m = { title: o.title, get items() { return typeof o.items === 'function' ? o.items() : o.items; }, close() { const i = f.menus.indexOf(m); if (i >= 0) { f.menus.splice(i, 1); o.onClose?.(); } } }; f.menus.push(m); return { close: m.close, refresh() {} }; },
  }); return { id: 'ui' };
};
/** Stars that fade by themselves, quickly, unless the player stands still next to nobody. */
const wantedFactory: SystemFactory = g => { let imm = 0; const w = g.wanted; Object.assign(w, { set(n: number) { const prev = w.stars; w.stars = n; if (n !== prev) g.events.emit('wanted', { stars: n, prev }); }, clear() { w.set(0); }, immune(s: number) { imm = s; }, report(crime: any, pos: any) { if (imm <= 0) g.events.emit('crime', { crime, pos, heat: 1 }); } }); return { id: 'wanted', update(dt) { imm -= dt; } }; };

export interface Rig extends Headless { /** live prompts added by scripts */ prompts: Set<unknown>; ui: FakeUi; gp: Gameplay; /** run() that also lets promises settle between slices */ play(seconds: number, each?: () => boolean | void): Promise<number>; tp(p: XZ): void }
export async function rig(o: { at?: [number, number, number?]; save?: any; systems?: SystemFactory[]; before?: (g: Game) => void } = {}): Promise<Rig> {
  const ui: FakeUi = { blips: new Map(), stats: new Map(), objective: null, objectives: [], big: [], notes: [], said: [], menus: [], asked: [], answer: () => 0, faded: 0, hudOn: true, boxed: false, apps: [] };
  const seed: SystemFactory = g => { if (o.save) g.save.set('gameplay', o.save); o.before?.(g); return { id: 'seed' }; };
  const t = await headless([seed, vehicles, characters, player, wantedFactory, ...(process.env.GP_AI ? [ai] : []), uiFactory(ui), ...(o.systems ?? []), gameplay], { at: o.at ?? [585, 420] }), gp = (t.g.systems.get('gameplay') as any).gp as Gameplay, g = t.g;
  const prompts = new Set<unknown>(), add = g.interact.add.bind(g.interact); g.interact.add = q => { const off = add(q); if (q.priority === 5) prompts.add(q); return () => { prompts.delete(q); off(); }; };
  const settle = () => new Promise<void>(r => setImmediate(r)), tp = (p: XZ) => { const v = g.player.vehicle, pos = new THREE.Vector3(p.x, g.map.height(p.x, p.z) + 0.15, p.z); if (v) { const e = g.map.nearestEdge(p.x, p.z, MASK.drive), a = !/bicycle|bike|scooter|skateboard|motorcycle/.test(v.spec.cls) && e && e.dist < 6 ? e.heading : v.heading; v.teleport(pos, a); v.vel.set(0, 0, 0); } else g.player.char.teleport(pos); g.focus.copy(pos); };
  return { ...t, prompts, ui, gp, tp, async play(s, each) { let n = 0; for (; n < s; n += 0.05) { t.run(0.05); await settle(); if (each?.()) break; } return n; } };
}
export const nearby = (v: Vehicle, d: number) => ({ x: v.pos.x + Math.cos(v.heading + Math.PI) * d, z: v.pos.z + Math.sin(v.heading + Math.PI) * d });

/** Does whatever the current step wants. `stall` makes it stand still, `sabotage` runs instead of helping on a matching guard. */
export function bot(t: Rig, o: { until?: () => boolean } = {}) {
  const { g, input, gp } = t; let busy = false, cool = 0;
  return () => {
    const m = gp.engine.run?.m, h = m?.hint; if (!m || !h || o.until?.()) return; if (m.inScene || h.kind === 'say') { input.tap('ui_ok'); return; } if (busy || (cool -= 0.05) > 0) return; const me = g.player.pos, p = g.player;
    const board = (v: Vehicle) => { busy = true; t.tp({ x: v.pos.x + 2, z: v.pos.z }); void g.characters.board(p.char, v, 0, { instant: true, force: true }).finally(() => { busy = false; }); }, off = () => { busy = true; void g.characters.alight(p.char, { instant: true }).finally(() => { busy = false; }); };
    const by = h.by; if (by && typeof by === 'object' && p.vehicle !== by) return board(by); if ((by === 'foot' || (h.kind === 'use' && h.when === 'foot')) && p.vehicle) return off();
    switch (h.kind) {
      case 'goto': case 'use': case 'photo': { const q = h.target && posOf(h.target); if (!q) return; if (dist(me, q) > Math.min(1.5, h.r * 0.5)) t.tp({ x: q.x + 0.6, z: q.z }); if (h.kind === 'photo') p.camera.yaw = headingTo(me, q); if (h.kind !== 'goto') { input.tap('interact'); cool = 0.1; } return; }
      case 'enterAny': { const v = g.vehicles.nearest(me, 80, q => !q.wrecked && h.ok(q)); return v ? board(v) : undefined; } case 'enter': return board(h.vehicle); case 'leave': return p.vehicle ? off() : undefined;
      case 'heat': g.wanted.clear(); return; case 'chase': case 'follow': case 'protect': { const v = h.target as Vehicle, d = h.kind === 'chase' ? 7 : 12; if (dist(me, v.pos) > d + 3 || h.kind === 'chase') t.tp(nearby(v, d)); if (h.kind === 'protect') { for (const f of [...h.foes]) if (dist(f.v.pos, v.pos) < 30) h.spoil(f); } return; }
      case 'tail': { const v = h.target as Vehicle; if (Math.abs(dist(me, v.pos) - 45) > 14) t.tp(nearby(v, 45)); return; }
      case 'shake': { t.tp({ x: me.x > 0 ? me.x - 700 : me.x + 700, z: me.z }); cool = 5; return; } case 'race': { t.tp(h.course.gates[Math.min(h.next, h.course.gates.length - 1)]); cool = 0.1; return; }
    }
  };
}
/** Makes the guard with this reason trip by playing badly in the matching way. */
export async function sabotage(t: Rig, reason: string, limit = 700): Promise<boolean> {
  const { g, gp } = t, b = bot(t), n = t.log.missionEnd?.length ?? 0, over = () => (t.log.missionEnd?.length ?? 0) > n, find = () => [...(gp.engine.run?.m.guards ?? [])].find(q => q.reason === reason); await t.play(limit, () => { if (over() || find()) return true; b(); }); if (over()) return false;
  await t.play(limit, () => {
    const q = find(), m = gp.engine.run?.m; if (m?.inScene || m?.hint?.kind === 'say') { t.input.tap('ui_ok'); return over(); } if (!q) return over(); const r = q.ref, me = g.player.pos;
    switch (q.kind) {
      case 'timer': if (r.orders) for (const o of r.orders) { o.carried = true; o.left = Math.min(o.left, .1); } else r.left = Math.min(r.left, .2); break; case 'wreck': r.damage(1); break; case 'cargo': r.hit(1); break; case 'ward': r.damage(1); break;
      case 'lost': if (dist(me, posOf(r)) < 800) t.tp({ x: posOf(r).x > 0 ? -900 : 900, z: posOf(r).z > 0 ? -900 : 900 }); break; case 'left': if (g.player.vehicle) void g.characters.alight(g.player.char, { instant: true }); else if (r && dist(me, posOf(r)) < 500) t.tp({ x: posOf(r).x > 0 ? -900 : 900, z: posOf(r).z }); break;
      case 'spotted': if (Array.isArray(r)) { const c = r[0].c; t.tp({ x: c.pos.x + Math.cos(c.heading) * 3, z: c.pos.z + Math.sin(c.heading) * 3 }); } else t.tp(nearby(r, 7)); break; case 'caught': break; case 'custom': if (r && 'lost' in r) r.lost = 99; break;
    } return over();
  }); return over();
}
/** What a finished script must not leave behind. */
export async function leaks(t: Rig): Promise<string[]> {
  const { g, ui, gp } = t, bad: string[] = []; await t.play(0.2); if (gp.engine.run) bad.push('still running'); for (const id of ui.blips.keys()) if (/^gp:\d+$/.test(id)) bad.push('blip ' + id); const left = [...ui.stats.keys()].filter(k => k !== 'gp:goal'); /* the savings bar belongs to free roaming */ if (left.length) bad.push('stats ' + left); if (ui.objective) bad.push('objective ' + ui.objective); if (!ui.hudOn || ui.boxed) bad.push('letterbox'); if (g.player.locked) bad.push('locked'); if (t.prompts.size) bad.push('prompts ' + t.prompts.size);
  if (g.player.vehicle) await g.characters.alight(g.player.char, { instant: true }); t.tp({ x: -2000, z: 1700 }); await t.play(2); const world = !!process.env.GP_AI, cars = [...g.vehicles.all].filter(v => !world || v.role === 'mission' || v.role === 'player'); if (cars.length) bad.push('vehicles ' + cars.map(v => v.spec.id + ':' + v.data.mission)); const others = [...g.characters.all].filter(c => c !== g.player.char && !(world && (c.kind !== 'npc' || cars.length === 0 && c.vehicle))); if (others.length) bad.push('people ' + others.map(c => c.name)); return bad;
}
/** Plays the active mission to its end. Returns true if it passed. */
export async function finish(t: Rig, limit = 900): Promise<boolean> { const b = bot(t), n = t.log.missionEnd?.length ?? 0; await t.play(limit, () => { b(); return (t.log.missionEnd?.length ?? 0) > n; }); const e = t.log.missionEnd?.[n]; return !!e?.passed; }
