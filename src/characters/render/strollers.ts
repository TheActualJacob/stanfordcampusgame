/**
 * People beyond the simulated crowd. They only exist on the graphics card and in a few arrays: they walk the real footpaths, share 48 walking
 * poses, and fade out before anybody gets close enough to talk to them (the AI's own people fill that range). Most of them are put where the
 * camera looks, and whoever has been out of view for a while starts again somewhere in view: a few hundred then look like a busy campus.
 */
import * as THREE from 'three';
import { MASK } from '../../core/mapdata';
import type { RoadEdge } from '../../core/mapdata';
import type { Game } from '../../core/types';
import { hash, LOOKS, traits, type Look } from '../looks';
import type { ClipBank } from '../rig/pack';
import { Body, fk, matricesCore, Pose, sample, settle } from '../rig/pose';
import { CORE, REST } from '../rig/skeleton';
import { DOTS, FAR, W, type Crowd } from './crowd';
import { INST } from './shader';

const FIRST_SLOT = 128, FIRST_ROW = 128, PHASES = 12, /** fade in between these distances */ IN = [78, 94], OUT = 560, SPEEDS = [1.07, 1.18, 1.58, 1.5], COUNT: Record<string, number> = { low: 110, medium: 220, high: 380, ultra: 512 };
/** Plain, fairly light clothes: from a roof a dark coat is just a speck. Linear colour. */
const TOPS = [[.68, .67, .64], [.42, .03, .035], [.1, .24, .46], [.62, .42, .08], [.33, .34, .36], [.55, .16, .1], [.12, .3, .2], [.6, .52, .4], [.3, .42, .55], [.05, .08, .2]], LEGS = [[.1, .15, .26], [.36, .29, .19], [.045, .05, .06], [.2, .27, .38]];
/** Where people actually are: the middle of campus counts more than its edges. */
const HEART = { x: -62, z: -330, r: 340 };
/** everybody out there moves every so many frames */ const TURNS: Record<string, number> = { low: 4, medium: 3 };
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
interface Stroller { e: RoadEdge | null; s: number; seg: number; dir: number; off: number; pace: number; look: Look; speed: number; h: number; /** seconds since it was put here (fades in), seconds out of view */ age: number; away: number; /** level it was last drawn at, 0 = not drawn; throws a shadow */ level: number; lit: boolean; /** walks beside this one */ lead: number }

export class Strollers {
  private all: Stroller[] = []; private pose = new Pose(); private body = new Body(); private row = 0; private t = 0; private casual: Look[]; private foot = new Set<number>(); active = 0;
  constructor(private g: Game, private crowd: Crowd, private bank: ClipBank) {
    this.casual = LOOKS.filter(l => l.weight > 0 && !l.tags.includes('cop')); const total = this.casual.reduce((s, l) => s + l.weight, 0), n = COUNT[g.settings.quality] ?? 420;
    for (let i = 0; i < n; i++) { let r = hash('w' + i) * total, l = this.casual[0]; for (const c of this.casual) if ((r -= c.weight) <= 0) { l = c; break; } const pace = hash('p' + i) < .7 ? 0 : 2, t = traits(l, hash('s' + i)), sex = this.sex(l.base), at = (FIRST_SLOT + i) * INST * 4; const top = TOPS[Math.floor(hash('t' + i) * TOPS.length)], legs = LEGS[Math.floor(hash('l' + i) * LEGS.length)]; this.crowd.inst.set(t.tints, at + 16); this.crowd.inst.set([...top, .92, ...legs, .85], at + 16); this.crowd.inst[at + 31] = this.crowd.modelIndex(l.base); this.crowd.inst[at + 12] = FIRST_ROW + (pace + sex) * PHASES + (i % PHASES); this.crowd.inst[at + 13] = t.build; this.crowd.inst[at + 15] = hash('q' + i); this.all.push({ e: null, s: 0, seg: 0, dir: 1, off: i % 5 === 1 || i % 5 === 4 ? .85 : i % 15 === 2 ? 1.6 : (hash('o' + i) - .7) * 1.1, pace, look: l, speed: SPEEDS[pace + sex], h: 0, age: 0, away: 0, level: 0, lit: false, lead: i % 5 === 1 || i % 5 === 4 || i % 15 === 2 ? i - 1 : -1 }); }
    for (let i = 0; i < 48; i++) this.animate(0);
  }
  private sex(base: string) { return this.crowd.crowd!.people.find(p => p.id === base)?.sex === 'f' ? 1 : 0; }
  /** Refresh one of the 48 shared poses. */
  private animate(dt: number) { this.t += dt; const r = (this.row = (this.row + 1) % 48), kind = (r / PHASES) | 0, sex = kind & 1 ? 'f' : 'm', c = this.bank.get(kind < 2 ? 'walk' : 'brisk', sex); sample(this.pose, c, (this.t + (r % PHASES) / PHASES * c.sec) % c.sec, 1, CORE, true); settle(this.pose, CORE); fk(REST[sex], this.pose, this.body, CORE); matricesCore(REST[sex], this.body, this.crowd.bones, (FIRST_ROW + r) * W * 4, CORE); this.crowd.touched(FIRST_ROW + r); }
  /** Somewhere on a footpath beyond the simulated crowd, mostly in the direction the camera looks. */
  private place(p: Stroller, x: number, z: number, yaw: number, wide: number): boolean { const a = Math.random() < .88 ? yaw + (Math.random() - .5) * wide : Math.random() * Math.PI * 2, r = 88 + Math.pow(Math.random(), 1.5) * (OUT - 130), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, d = Math.hypot(px - HEART.x, pz - HEART.z) / HEART.r; if (Math.random() > .12 + .88 * Math.exp(-d * d)) return false; const hit = this.g.map.nearestEdge(px, pz, MASK.foot, 45); if (!hit || (hit.edge.tunnel && !hit.edge.low) || hit.edge.len < 6 || this.g.map.buildingAt(hit.x, hit.z)) return false; p.e = hit.edge; p.s = hit.s; p.seg = hit.seg; p.dir = Math.random() < .5 ? 1 : -1; p.h = NaN; p.age = p.away = 0; return true; }
  update(dt: number, eye: THREE.Vector3, o: THREE.Vector3, frustum: THREE.Frustum, zoom: number, yaw: number, wide: number) {
    const { g, crowd } = this, { map, env } = g, tod = env.tod, day = smooth(5.8, 8, tod) * (1 - smooth(18.5, 23, tod) * .85), busy = (.07 + .93 * day) * (1 - .6 * (env.wet ?? 0)), n = Math.round(this.all.length * busy), I = crowd.inst; for (let i = 0; i < 4; i++) this.animate(i ? 0 : dt); let tries = this.active < n * .5 ? 40 : 8; const ball = this.ball, still = this.last.equals(o); this.last.copy(o); this.active = 0; const turns = TURNS[g.settings.quality] ?? 2; let step = dt; for (let k = 0; k < turns - 1; k++) step += this.dts[k]; this.dts.pop(); this.dts.unshift(dt); this.turn = (this.turn + 1) % turns;
    for (let i = 0; i < this.all.length; i++) {
      const p = this.all[i], at = (FIRST_SLOT + i) * INST * 4; /* some of them move each frame: that is a few cm late at most, a hundred metres away */ if ((i >> 1) % turns !== this.turn && still && p.e) { this.active++; if (p.level) this.show(i, p); continue; } p.level = 0; const lead = p.lead >= 0 ? this.all[p.lead] : null; if (lead) { if (!lead.e || i >= n) { p.e = null; continue; } if (p.e !== lead.e) p.h = p.e ? p.h : NaN; p.e = lead.e; p.dir = lead.dir; p.seg = lead.seg; p.s = Math.max(.02, Math.min(lead.e.len - .02, lead.s - p.dir * .18)) - p.speed * step * p.dir; } else if (!p.e) { if (i >= n || tries-- <= 0 || !this.place(p, eye.x, eye.z, yaw, wide)) continue; } let e: RoadEdge = p.e!; p.s += p.speed * step * p.dir;
      if (p.s <= 0 || p.s >= e.len) { const node = p.s <= 0 ? e.a : e.b, next = map.nodes[node].edges.filter(k => k !== e.i && (1 << map.edges[k].cls) & MASK.foot && (!map.edges[k].tunnel || map.edges[k].low)); if (next.length) { e = p.e = map.edges[next[Math.floor(Math.random() * next.length)]]; p.dir = e.a === node ? 1 : -1; p.s = p.dir > 0 ? .01 : e.len - .01; p.seg = p.dir > 0 ? 0 : e.cum.length - 2; } else { p.dir = -p.dir; p.s = Math.max(.01, Math.min(e.len - .01, p.s)); } }
      const c = e.cum; while (p.seg < c.length - 2 && c[p.seg + 1] < p.s) p.seg++; while (p.seg > 0 && c[p.seg] > p.s) p.seg--; const k = p.seg * 2, l = c[p.seg + 1] - c[p.seg] || 1, u = (p.s - c[p.seg]) / l, dx = (e.pts[k + 2] - e.pts[k]) / l, dz = (e.pts[k + 3] - e.pts[k + 1]) / l, side = p.off * p.dir, x = e.pts[k] + (e.pts[k + 2] - e.pts[k]) * u - dz * side, z = e.pts[k + 1] + (e.pts[k + 3] - e.pts[k + 1]) * u + dx * side, X = x - eye.x, Z = z - eye.z, flat = X * X + Z * Z;
      if (flat > OUT * OUT || flat < 3600 || i >= n) { p.e = null; continue; } this.active++; p.age = lead ? lead.age : p.age + step; const dist = Math.sqrt(flat), fade = Math.min(smooth(0, 1.2, p.age), smooth(IN[0], IN[1], dist), 1 - smooth(OUT - 70, OUT, dist)); if (fade <= 0) continue; const y = e.y ? e.y[p.seg] + (e.y[p.seg + 1] - e.y[p.seg]) * u : map.height(x, z), want = Math.atan2(dz * p.dir, dx * p.dir); p.h = Number.isNaN(p.h) ? want : p.h + Math.atan2(Math.sin(want - p.h), Math.cos(want - p.h)) * Math.min(1, step * 5);
      ball.center.set(x, y + .9, z); if (!frustum.intersectsSphere(ball)) { if (!lead && (p.away += step) > 3) p.e = null; continue; } p.away = 0; const size = Math.hypot(dist, y - eye.y) * zoom, /** people grow a little with distance so they stay readable from a roof */ grow = 1 + .5 * smooth(120, 480, size), C = Math.cos(p.h) * grow, S = Math.sin(p.h) * grow; I[at] = C; I[at + 1] = 0; I[at + 2] = -S; I[at + 3] = x - o.x; I[at + 4] = 0; I[at + 5] = grow; I[at + 6] = 0; I[at + 7] = y - o.y; I[at + 8] = S; I[at + 9] = 0; I[at + 10] = C; I[at + 11] = z - o.z; I[at + 14] = fade; p.level = size < FAR ? 2 : size < DOTS ? 3 : 4; p.lit = dist < 125; this.show(i, p);
    }
  }
  private show(i: number, p: Stroller) { this.crowd.add(FIRST_SLOT + i, '', p.level, true); if (p.lit) this.crowd.shade(FIRST_SLOT + i, 99); }
  private ball = new THREE.Sphere(new THREE.Vector3(), 1.6); private last = new THREE.Vector3(NaN); private dts = [0, 0, 0]; private turn = 0;
}
