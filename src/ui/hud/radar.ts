import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import { drawIcon } from '../icons';
import { colourOf, PALETTES, shapeOf, type Category, type ColourMode } from '../logic/blips';
import { applyMat, arch, clampArch, NORTH, radarMatrix, radarScale, screenAngle, type Arch, type Mat } from '../logic/radar';
import type { RouteTracker } from '../logic/route';
import { levelFor, metresPerPixel, TILE, type TileCache } from '../map/tiles';
import { ROUTE } from '../map/style';

/** Draws a blip marker: a shape per category (readable without colour) with a dark icon inside. */
export function drawBlip(c: CanvasRenderingContext2D, x: number, y: number, r: number, cat: Category, colour: string, icon: string, rot = 0) {
  const s = shapeOf(cat); c.beginPath();
  if (s === 'round') c.arc(x, y, r, 0, 7); else if (s === 'square') c.roundRect(x - r * .92, y - r * .92, r * 1.84, r * 1.84, r * .3); else if (s === 'diamond') { c.moveTo(x, y - r * 1.25); c.lineTo(x + r * 1.25, y); c.lineTo(x, y + r * 1.25); c.lineTo(x - r * 1.25, y); c.closePath(); } else { c.moveTo(x, y - r * 1.25); c.lineTo(x + r * 1.2, y + r * .85); c.lineTo(x - r * 1.2, y + r * .85); c.closePath(); }
  c.fillStyle = colour; c.strokeStyle = 'rgb(20 14 11 / .9)'; c.lineWidth = Math.max(1.2, r * .22); c.lineJoin = 'round'; c.stroke(); c.fill();
  if (r > 5) drawIcon(c, icon, x, y + (s === 'tri' ? r * .22 : 0), r * (s === 'tri' ? 1.05 : 1.3), '#1b1512', rot, 2.8);
}
/** The player: a cream arrowhead. */
export function drawArrow(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, fill = '#f7f1e3') { c.save(); c.translate(x, y); c.rotate(rot); c.beginPath(); c.moveTo(0, -r * 1.25); c.lineTo(r * .92, r); c.lineTo(0, r * .5); c.lineTo(-r * .92, r); c.closePath(); c.lineJoin = 'round'; c.lineWidth = r * .42; c.strokeStyle = 'rgb(20 14 11 / .92)'; c.stroke(); c.fillStyle = fill; c.fill(); c.restore(); }

export class Radar {
  readonly canvas = document.createElement('canvas'); private c = this.canvas.getContext('2d')!; private ar: Arch = arch(190, 214); private dpr = 1; private unit = 1;
  private scale = 0; private m: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; private pt = { x: 0, y: 0 }; private cl = { x: 0, y: 0, clamped: false }; private hp = 1; private st = 1; private clip = new Path2D(); private outline = new Path2D(); private hpPath = new Path2D(); private stPath = new Path2D(); private sideLen = 1; private flash = 0; private held = { x: 0, z: 0 };
  constructor(private g: Game, private core: UiCore, private tiles: TileCache) { this.canvas.className = 'radar'; this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', 'Radar'); }

  /** CSS pixels; `unit` is the HUD scale. */
  resize(w: number, h: number, dpr: number, unit: number) {
    this.ar = arch(w, h); this.dpr = dpr; this.unit = unit; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    const shape = (m: number) => { const p = new Path2D(), r = w / 2 - m; p.moveTo(m, h - m); p.lineTo(m, w / 2); p.arc(w / 2, w / 2, r, Math.PI, 0); p.lineTo(w - m, h - m); p.closePath(); return p; }; const e = 3.5 * unit;
    this.clip = shape(e * 1.7); this.outline = shape(e / 2);
    const side = (dir: 1 | -1) => { const p = new Path2D(), r = w / 2 - e / 2, x = dir < 0 ? e / 2 : w - e / 2, gap = .05; p.moveTo(x, h - e); p.lineTo(x, w / 2); p.arc(w / 2, w / 2, r, dir < 0 ? Math.PI : 0, dir < 0 ? Math.PI * 1.5 - gap : -Math.PI / 2 + gap, dir > 0); return p; };
    this.hpPath = side(-1); this.stPath = side(1); this.sideLen = h - e - w / 2 + (w / 2 - e / 2) * (Math.PI / 2 - .05);
  }

  draw(dt: number) {
    const { g, c, ar, core } = this, u = this.unit, pl = g.player, v = pl.vehicle, inside = !!g.interiors.current;
    if (!inside) { this.held.x = pl.pos.x; this.held.z = pl.pos.z; }
    const px = this.held.x, pz = this.held.z, yaw = core.prefs.radarNorth ? NORTH : pl.camera.yaw, want = radarScale(ar.w / 2, !!v, v ? v.speed : 0); this.scale = this.scale ? this.scale + (want - this.scale) * Math.min(1, dt * 2.2) : want; const k = this.scale;
    const m = radarMatrix(ar, px, pz, yaw, k, this.m), mode = core.prefs.blipColours, D = this.dpr; this.flash += dt;
    c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, ar.w, ar.h); c.save(); c.clip(this.clip); c.globalAlpha = .94; c.fillStyle = '#1a1512'; c.fillRect(0, 0, ar.w, ar.h);
    // map
    const L = Math.min(2, levelFor(k * D)), reach = ar.h * .72 / k; c.setTransform(m.a * D, m.b * D, m.c * D, m.d * D, m.e * D, m.f * D);
    this.tiles.paint(c, L, px - reach, pz - reach, px + reach, pz + reach, true);
    c.globalAlpha = 1;
    if (core.search) { const s = core.search, pulse = .16 + .07 * Math.sin(this.flash * 4); c.beginPath(); c.arc(s.x, s.z, s.r, 0, 7); c.fillStyle = `rgb(91 141 255 / ${pulse})`; c.fill(); c.lineWidth = 1.5 / k; c.strokeStyle = 'rgb(91 141 255 / .7)'; c.stroke(); }
    this.route(core.wayRoute, ROUTE.way, k, u); this.route(core.jobRoute, ROUTE.job, k, u);
    c.restore(); c.setTransform(D, 0, 0, D, 0, 0); c.save(); c.clip(this.outline);
    if (inside) { c.fillStyle = 'rgb(20 14 11 / .55)'; c.fillRect(0, 0, ar.w, ar.h); }
    this.blips(mode, yaw, u);
    // north
    const n = screenAngle(NORTH, yaw), q = clampArch(ar, ar.cx + Math.sin(n) * 900, ar.cy - Math.cos(n) * 900, 12 * u, this.cl); c.beginPath(); c.arc(q.x, q.y, 7.5 * u, 0, 7); c.fillStyle = '#1b1512'; c.fill(); c.fillStyle = '#f7f1e3'; c.font = `700 ${10.5 * u}px 'Source Sans 3 Variable', sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', q.x, q.y + .5 * u);
    drawArrow(c, ar.cx, ar.cy, 7 * u, screenAngle(v ? v.heading : pl.char?.heading ?? pl.camera.yaw, yaw)); c.restore();
    this.frame(dt, u);
  }
  private route(r: RouteTracker, colour: string, k: number, u: number) {
    const { c } = this, p = r.pts, t = r.target; if (!t) return; c.beginPath();
    if (p) { c.moveTo(r.at.x, r.at.z); const reach = 420; let d = 0; for (let i = r.seg + 1; i < p.length / 2 && d < reach; i++) { c.lineTo(p[i * 2], p[i * 2 + 1]); d += Math.abs(p[i * 2] - p[i * 2 - 2]) + Math.abs(p[i * 2 + 1] - p[i * 2 - 1]); } if (d < reach) c.lineTo(t.x, t.z); }
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = ROUTE.under; c.lineWidth = 7.5 * u / k; c.stroke(); c.strokeStyle = colour; c.lineWidth = 4.2 * u / k; c.stroke();
  }
  private mark(x: number, z: number, edge: boolean, r: number, cat: Category, colour: string, icon: string, rot = 0) { const p = applyMat(this.m, x, z, this.pt), q = clampArch(this.ar, p.x, p.y, r + 3 * this.unit, this.cl); if (q.clamped && !edge) return; drawBlip(this.c, q.x, q.y, q.clamped ? r * .86 : r, cat, colour, icon, rot); }
  private blips(mode: ColourMode, yaw: number, u: number) {
    const { g, core } = this, pal = PALETTES[mode], w = core.waypoint, P = this.held;
    for (const b of core.blips.all.values()) { if (b.hidden) continue; const far = Math.abs(b.pos.x - P.x) + Math.abs(b.pos.z - P.z) > 700; if (far && !b.edge && !b.route) continue; this.mark(b.pos.x, b.pos.z, !!(b.edge || b.route), 7.5 * u * (b.scale ?? 1), b.cat, colourOf(b, mode), b.icon, b.heading === undefined ? 0 : screenAngle(b.heading, yaw)); }
    if (g.wanted.stars > 0) { const on = Math.sin(this.flash * 9) > 0, near = 260; for (const v of g.vehicles.all) if (v.role === 'police' && !v.wrecked && Math.hypot(v.pos.x - P.x, v.pos.z - P.z) < near) this.mark(v.pos.x, v.pos.z, true, 5 * u, 'police', v.siren && on ? pal.target : pal.police, 'dot'); for (const o of g.characters.all) if (o.kind === 'cop' && !o.vehicle && !o.down && Math.hypot(o.pos.x - P.x, o.pos.z - P.z) < near) this.mark(o.pos.x, o.pos.z, false, 3.6 * u, 'police', pal.police, 'dot'); }
    if (g.net.active) for (const p of g.net.players.values()) if (p.id !== g.net.selfId && p.char) { const c = p.char, q = applyMat(this.m, c.pos.x, c.pos.z, this.pt), e = clampArch(this.ar, q.x, q.y, 8 * u, this.cl); drawArrow(this.c, e.x, e.y, 5.5 * u, screenAngle(c.heading, yaw), mode === 'standard' ? safeColour(p.color) : pal.people); }
    if (w) this.mark(w.x, w.z, true, 7.5 * u, 'target', mode === 'standard' ? ROUTE.way : pal.target, 'pin');
  }
  /** Health climbs the left side of the arch, stamina the right. */
  private frame(dt: number, u: number) {
    const { c, g } = this, ch = g.player.char, h = ch ? Math.max(0, Math.min(1, ch.health / 100)) : 1, s = ch ? Math.max(0, Math.min(1, ch.stamina)) : 1, e = Math.min(1, dt * 8); this.hp += (h - this.hp) * e; this.st += (s - this.st) * e; const w = 3.5 * u, low = this.hp < .3;
    c.lineCap = 'butt'; c.lineWidth = w; c.setLineDash([]); c.strokeStyle = 'rgb(20 14 11 / .8)'; c.stroke(this.outline); c.strokeStyle = 'rgb(247 241 227 / .2)'; c.stroke(this.hpPath); c.stroke(this.stPath);
    c.setLineDash([this.sideLen * this.hp, 9999]); c.strokeStyle = low ? (Math.sin(this.flash * 7) > -.2 ? '#e8505f' : '#8c1515') : '#f7f1e3'; c.stroke(this.hpPath); c.setLineDash([this.sideLen * this.st, 9999]); c.strokeStyle = '#e0a83a'; c.stroke(this.stPath); c.setLineDash([]);
  }
  /** World metres covered by one tile at the radar's level, for tests. */ get tileSpan() { return TILE * metresPerPixel(Math.min(2, levelFor(this.scale * this.dpr))); }
}
/** Colours from other players are untrusted: accept plain hex only. */
export const safeColour = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#7fd6c2');
