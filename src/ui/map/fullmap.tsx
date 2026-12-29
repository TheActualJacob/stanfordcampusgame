import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { WORLD, type Poi } from '../../core/mapdata';
import type { Game } from '../../core/types';
import type { UiCore } from '../core';
import { drawArrow, drawBlip, safeColour } from '../hud/radar';
import { CATEGORIES, colourOf, PALETTES, type BlipRec, type Category } from '../logic/blips';
import { distance } from '../logic/format';
import { areaName } from '../logic/areas';
import { poiIcon, searchPlaces } from '../logic/places';
import type { RouteTracker } from '../logic/route';
import { useEnv } from '../menus/host';
import { Btn, Icon, useNav } from '../menus/kit';
import type { Nav } from '../nav';
import { Labels, type Label } from './labels';
import { ROUTE } from './style';
import { levelFor, type TileCache } from './tiles';

const HIDE_KEY = 'ui.mapHidden'; let labels: Labels | null = null;
/** Pan/zoom canvas. Redraws only when something it shows has changed. */
class MapView {
  x: number; z: number; k: number; tx: number; tz: number; tk: number; w = 0; h = 0; dpr = 1; unit = 1; hidden = new Set<string>(); cursor = false; dirty = true; hover: BlipRec | null = null;
  private seen = ''; private labels: Label[] = []; private lkey = ''; private raf = 0; private last = performance.now(); private c: CanvasRenderingContext2D; private pulse = 0;
  constructor(private g: Game, private core: UiCore, private tiles: TileCache, private nav: Nav, private cv: HTMLCanvasElement, private changed: () => void) { this.c = cv.getContext('2d', { alpha: false })!; labels ??= new Labels(g.map); this.x = this.tx = g.player.pos.x; this.z = this.tz = g.player.pos.z; this.k = .55; this.tk = .7; this.frame = this.frame.bind(this); this.raf = requestAnimationFrame(this.frame); }
  stop() { cancelAnimationFrame(this.raf); }
  resize(w: number, h: number, unit: number) { this.w = w; this.h = h; this.unit = unit; this.dpr = Math.min(2, devicePixelRatio || 1); this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr); this.zoomTo(this.tk, w / 2, h / 2, true); this.dirty = true; }
  get minK() { return Math.min(this.w / WORLD.size, this.h / WORLD.size) * .96; }
  world(px: number, py: number) { return { x: (px - this.w / 2) / this.k + this.x, z: (py - this.h / 2) / this.k + this.z }; }
  zoomTo(k: number, px: number, py: number, now = false) { k = Math.max(this.minK, Math.min(4.5, k)); const ax = (px - this.w / 2) / this.tk + this.tx, az = (py - this.h / 2) / this.tk + this.tz; this.tk = k; this.tx = ax - (px - this.w / 2) / k; this.tz = az - (py - this.h / 2) / k; this.clamp(); if (now) { this.k = this.tk; this.x = this.tx; this.z = this.tz; } this.dirty = true; }
  pan(dx: number, dy: number, now = false) { this.tx -= dx / this.tk; this.tz -= dy / this.tk; this.clamp(); if (now) { this.x = this.tx; this.z = this.tz; } this.dirty = true; }
  goto(x: number, z: number, k = Math.max(this.tk, 1)) { this.tx = x; this.tz = z; this.tk = k; this.clamp(); this.dirty = true; }
  private clamp() { this.tx = Math.max(WORLD.x0, Math.min(WORLD.x0 + WORLD.size, this.tx)); this.tz = Math.max(WORLD.z0, Math.min(WORLD.z0 + WORLD.size, this.tz)); }
  visible(b: BlipRec) { return !b.hidden && (b.cat === 'target' || b.cat === 'police' || !this.hidden.has(b.cat)); }
  pick(px: number, py: number): BlipRec | null { let best: BlipRec | null = null, d = 20 * this.unit; for (const b of this.core.blips.all.values()) { if (!this.visible(b)) continue; const q = Math.hypot((b.pos.x - this.x) * this.k + this.w / 2 - px, (b.pos.z - this.z) * this.k + this.h / 2 - py); if (q < d) { d = q; best = b; } } return best; }

  private frame(now: number) {
    this.raf = requestAnimationFrame(this.frame); const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; const { nav, core } = this, p = nav.pad;
    if (document.activeElement === this.cv) { const s = 620 * this.unit * dt, kx = (nav.keys.has('KeyD') || nav.keys.has('ArrowRight') ? 1 : 0) - (nav.keys.has('KeyA') || nav.keys.has('ArrowLeft') ? 1 : 0), ky = (nav.keys.has('KeyS') || nav.keys.has('ArrowDown') ? 1 : 0) - (nav.keys.has('KeyW') || nav.keys.has('ArrowUp') ? 1 : 0), mx = kx + p.lx, my = ky + p.ly; if (mx || my) { this.cursor = true; this.pan(-mx * s, -my * s); } const zoom = (nav.keys.has('Equal') || nav.keys.has('NumpadAdd') ? 1 : 0) - (nav.keys.has('Minus') || nav.keys.has('NumpadSubtract') ? 1 : 0) + p.rt - p.lt; if (zoom) this.zoomTo(this.tk * Math.exp(zoom * 1.9 * dt), this.w / 2, this.h / 2); }
    if (this.w < 2) return;
    const e = core.still ? 1 : 1 - Math.exp(-16 * dt), mv = Math.abs(this.tx - this.x) * this.tk + Math.abs(this.tz - this.z) * this.tk + Math.abs(Math.log(this.tk / this.k)) * 200; if (mv > .2) { this.k *= Math.exp(Math.log(this.tk / this.k) * e); this.x += (this.tx - this.x) * e; this.z += (this.tz - this.z) * e; this.dirty = true; } else if (mv) { this.x = this.tx; this.z = this.tz; this.k = this.tk; this.dirty = true; }
    this.tiles.work(this.dirty ? 5 : 10); if ((this.pulse += dt) > .25) { this.pulse = 0; const P = this.g.player.pos, s = `${P.x.toFixed(1)},${P.z.toFixed(1)},${core.blips.version},${core.wayRoute.version},${core.jobRoute.version},${this.g.net.players.size}`; if (s !== this.seen || this.g.net.active) { this.seen = s; this.dirty = true; this.changed(); } }
    const v = this.tiles.version; if (v !== this.tv) { this.tv = v; this.dirty = true; } if (this.dirty) { this.dirty = false; this.draw(); }
  }
  private tv = -1;
  private draw() {
    const { c, g, core, k, w, h, unit: u } = this, D = this.dpr, mode = core.prefs.blipColours, X = (x: number) => (x - this.x) * k + w / 2, Y = (z: number) => (z - this.z) * k + h / 2; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = '#1a1512'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    const L = levelFor(k * D), a = this.world(0, 0), b = this.world(w, h); c.setTransform(k * D, 0, 0, k * D, (w / 2 - this.x * k) * D, (h / 2 - this.z * k) * D); c.imageSmoothingQuality = 'high'; this.tiles.paint(c, L, a.x, a.z, b.x, b.z, true); c.setTransform(D, 0, 0, D, 0, 0);
    if (core.search) { const s = core.search; c.beginPath(); c.arc(X(s.x), Y(s.z), s.r * k, 0, 7); c.fillStyle = 'rgb(91 141 255 / .2)'; c.fill(); c.strokeStyle = 'rgb(91 141 255 / .7)'; c.lineWidth = 1.5; c.stroke(); }
    this.route(core.wayRoute, ROUTE.way, X, Y); this.route(core.jobRoute, ROUTE.job, X, Y);
    const key = `${Math.round(this.x * k / 3)},${Math.round(this.z * k / 3)},${k.toFixed(3)},${w},${h},${u},${this.hidden.has('place')}`; if (key !== this.lkey) { this.lkey = key; this.labels = labels!.layout(this.x, this.z, k, w, h, { places: !this.hidden.has('place'), unit: u, measure: (t, kind) => { c.font = this.font(kind); return c.measureText(t).width; } }); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; for (const l of this.labels) { c.font = this.font(l.kind); c.save(); c.translate(l.x, l.y); if (l.a) c.rotate(l.a); c.lineWidth = 3.2 * u; c.strokeStyle = 'rgb(26 21 18 / .85)'; c.strokeText(l.text, 0, 0); c.fillStyle = l.kind === 'area' ? '#c3cfa0' : l.kind === 'street' ? '#dccdb2' : '#f7f1e3'; c.fillText(l.text, 0, 0); c.restore(); }
    for (const q of core.blips.all.values()) if (this.visible(q)) { const x = X(q.pos.x), y = Y(q.pos.z); if (x > -20 && y > -20 && x < w + 20 && y < h + 20) drawBlip(c, x, y, 9.5 * u * (q === this.hover ? 1.25 : 1), q.cat, colourOf(q, mode), q.icon); }
    if (g.net.active && !this.hidden.has('people')) for (const p of g.net.players.values()) if (p.id !== g.net.selfId && p.char) drawArrow(c, X(p.char.pos.x), Y(p.char.pos.z), 7 * u, p.char.heading + Math.PI / 2, mode === 'standard' ? safeColour(p.color) : PALETTES[mode].people);
    if (core.waypoint) drawBlip(c, X(core.waypoint.x), Y(core.waypoint.z), 10 * u, 'target', mode === 'standard' ? ROUTE.way : PALETTES[mode].target, 'pin');
    const P = g.player.pos, ph = (g.player.vehicle?.heading ?? g.player.char?.heading ?? 0) + Math.PI / 2; c.beginPath(); c.arc(X(P.x), Y(P.z), 17 * u, 0, 7); c.fillStyle = 'rgb(247 241 227 / .16)'; c.fill(); drawArrow(c, X(P.x), Y(P.z), 9 * u, ph);
    if (this.cursor) { const s = 13 * u; c.strokeStyle = 'rgb(20 14 11 / .8)'; c.lineWidth = 4 * u; for (let i = 0; i < 2; i++) { c.beginPath(); c.moveTo(w / 2 - s, h / 2); c.lineTo(w / 2 - s * .35, h / 2); c.moveTo(w / 2 + s * .35, h / 2); c.lineTo(w / 2 + s, h / 2); c.moveTo(w / 2, h / 2 - s); c.lineTo(w / 2, h / 2 - s * .35); c.moveTo(w / 2, h / 2 + s * .35); c.lineTo(w / 2, h / 2 + s); c.stroke(); c.strokeStyle = '#f7f1e3'; c.lineWidth = 2 * u; } }
  }
  private font(k: Label['kind']) { const u = this.unit * this.core.prefs.textSize; return k === 'area' ? `italic 500 ${14 * u}px 'Source Serif 4 Variable', serif` : k === 'street' ? `600 ${11.5 * u}px 'Source Sans 3 Variable', sans-serif` : `600 ${12.5 * u}px 'Source Sans 3 Variable', sans-serif`; }
  private route(r: RouteTracker, col: string, X: (n: number) => number, Y: (n: number) => number) { const { c, unit: u } = this, p = r.pts, t = r.target; if (!t) return; c.beginPath(); if (p) { c.moveTo(X(r.at.x), Y(r.at.z)); for (let i = r.seg + 1; i < p.length / 2; i++) c.lineTo(X(p[i * 2]), Y(p[i * 2 + 1])); } else c.moveTo(X(this.g.player.pos.x), Y(this.g.player.pos.z)); c.lineTo(X(t.x), Y(t.z)); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = ROUTE.under; c.lineWidth = 8 * u; c.stroke(); c.strokeStyle = col; c.lineWidth = 4.5 * u; c.stroke(); }
}

export function FullMap({ focus }: { focus?: { x: number; z: number } }) {
  const { g, core, host, close } = useEnv(), cv = useRef<HTMLCanvasElement>(null), view = useRef<MapView | null>(null), [, bump] = useState(0), redraw = () => bump(n => n + 1);
  const [side, setSide] = useState(() => innerWidth >= 820), [q, setQ] = useState(''), [sel, setSel] = useState<{ name: string; x: number; z: number } | null>(null), hidden = useRef(new Set<string>(g.save.get<string[]>(HIDE_KEY, [])));
  useEffect(() => {
    const el = cv.current!, v = (view.current = new MapView(g, core, host.tiles, host.nav, el, redraw)); v.hidden = hidden.current; (el as any).__view = v; const fit = () => { const r = el.getBoundingClientRect(); v.resize(r.width, r.height, core.unit); }; fit(); const ro = new ResizeObserver(fit); ro.observe(el); if (focus) v.goto(focus.x, focus.z, 1.2); v.cursor = g.input.device === 'pad'; el.focus({ preventScroll: true });
    const pts = new Map<number, { x: number; y: number }>(); let moved = 0, pinch = 0;
    const at = (e: PointerEvent | WheelEvent | MouseEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const down = (e: PointerEvent) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); if (pts.size === 1) moved = 0; else { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; } v.cursor = false; };
    const move = (e: PointerEvent) => { const p = at(e), o = pts.get(e.pointerId); if (!o) { const h = v.pick(p.x, p.y); if (h !== v.hover) { v.hover = h; v.dirty = true; el.style.cursor = h ? 'pointer' : ''; } return; } if (pts.size === 1) { moved += Math.hypot(p.x - o.x, p.y - o.y); if (moved > 5) v.pan(p.x - o.x, p.y - o.y, true); } else if (pts.size === 2) { const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; pts.set(e.pointerId, p); const [c, d] = [...pts.values()], dd = Math.hypot(c.x - d.x, c.y - d.y), nx = (c.x + d.x) / 2, ny = (c.y + d.y) / 2; v.pan(nx - mx, ny - my, true); if (pinch > 5) v.zoomTo(v.tk * dd / pinch, nx, ny, true); pinch = dd; } pts.set(e.pointerId, p); };
    const up = (e: PointerEvent) => { const had = pts.delete(e.pointerId); if (had && !pts.size && moved <= 5 && e.type === 'pointerup' && e.button === 0) { const p = at(e); tap(p.x, p.y); } };
    const wheel = (e: WheelEvent) => { e.preventDefault(); const p = at(e); v.zoomTo(v.tk * Math.exp(-Math.sign(e.deltaY) * Math.min(.45, Math.abs(e.deltaY) / 260)), p.x, p.y); };
    const ctx = (e: MouseEvent) => { e.preventDefault(); core.setWaypoint(null); setSel(null); v.dirty = true; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('contextmenu', ctx);
    return () => { ro.disconnect(); v.stop(); };
  }, []);
  /** Tap or OK: select a marker, or drop / remove the destination. */
  const tap = (px: number, py: number) => {
    const v = view.current!, b = v.pick(px, py), p = v.world(px, py), w = core.waypoint; v.dirty = true;
    if (b) { setSel({ name: b.label || CATEGORIES.find(c => c.id === b.cat)?.name || 'Marker', x: b.pos.x, z: b.pos.z }); return; }
    if (w && Math.hypot(w.x - p.x, w.z - p.z) * v.k < 22 * v.unit) { core.setWaypoint(null); setSel(null); core.sound('ui_back'); return; }
    if (!g.map.inWorld(p.x, p.z, 5)) return; setSel(null); go(p.x, p.z);
  };
  const go = (x: number, z: number) => { core.setWaypoint({ x, z }); core.update(0); core.sound('ui_waypoint'); if (view.current) view.current.dirty = true; redraw(); };
  const ref = useNav<HTMLDivElement>(k => {
    const v = view.current!, onMap = document.activeElement === cv.current;
    if (k === 'alt') { if (!side) setSide(true); setTimeout(() => (onMap ? host.nav.focusables(ref.current!).find(e => e.closest('.legend') && e.tagName !== 'INPUT') : cv.current)?.focus(), 30); return true; }
    if (k === 'alt2') { v.goto(g.player.pos.x, g.player.pos.z); return true; }
    if (!onMap) return; if (k === 'ok') { v.cursor = true; tap(v.w / 2, v.h / 2); return true; } if (k === 'prev' || k === 'next') { v.zoomTo(v.tk * (k === 'next' ? 1.5 : 1 / 1.5), v.w / 2, v.h / 2); return true; } const dx = k === 'left' ? 1 : k === 'right' ? -1 : 0, dy = k === 'up' ? 1 : k === 'down' ? -1 : 0; if ((dx || dy) && !host.nav.keys.size) { v.cursor = true; v.pan(dx * 70, dy * 70); } return k !== 'back';
  });
  const counts = new Map<Category, number>(); for (const b of core.blips.all.values()) if (!b.hidden) counts.set(b.cat, (counts.get(b.cat) ?? 0) + 1);
  const cats = CATEGORIES.filter(c => c.id === 'place' || (c.id === 'people' ? g.net.active : counts.has(c.id))), mode = core.prefs.blipColours;
  const flip = (id: string) => { const s = hidden.current; if (s.has(id)) s.delete(id); else s.add(id); g.save.set(HIDE_KEY, [...s]); view.current!.dirty = true; redraw(); };
  const found = useMemo<Poi[]>(() => (labels ? searchPlaces(labels.places, q, g.player.pos) : []), [q]);
  const w = core.waypoint, r = core.wayRoute, metric = g.settings.metric, d = g.input.device, zv = (f: number) => view.current!.zoomTo(view.current!.tk * f, view.current!.w / 2, view.current!.h / 2);
  return <div ref={ref} class={`mapscreen ${side ? 'open' : ''}`} data-stick="">
    <canvas ref={cv} data-first="" tabIndex={0} aria-label="Map. Arrow keys move, plus and minus zoom, Enter sets a destination, X opens the legend." />
    <header><button type="button" class="round" aria-label="Close map" onClick={close}><Icon n="left" /></button><div class="where"><strong>{core.zone || areaName(g.map, g.player.pos.x, g.player.pos.z) || 'Campus'}</strong>{core.street && <span>{core.street}</span>}</div></header>
    <div class="mapbtns"><button type="button" class="round" aria-label="Legend and search" aria-expanded={side} onClick={() => setSide(!side)}><Icon n="layers" /></button><button type="button" class="round" aria-label="Go to where I am" onClick={() => view.current!.goto(g.player.pos.x, g.player.pos.z)}><Icon n="target" /></button><button type="button" class="round" aria-label="Zoom in" onClick={() => zv(1.6)}><Icon n="plus" /></button><button type="button" class="round" aria-label="Zoom out" onClick={() => zv(1 / 1.6)}><Icon n="minus" /></button></div>
    {side && <aside class="legend panel"><div class="searchbox"><Icon n="search" /><input class="field" type="search" value={q} maxLength={40} aria-label="Find a place" placeholder="Find a place" autocomplete="off" onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} /></div>
      {q.trim().length > 1 ? <ul class="found">{found.map(p => <li key={p.name + p.x}><Btn kind="row" icon={poiIcon(p) ?? 'pin'} right={distance(Math.hypot(p.x - g.player.pos.x, p.z - g.player.pos.z), metric)} onClick={() => { view.current!.goto(p.x, p.z, 1.4); go(p.x, p.z); setSel({ name: p.name, x: p.x, z: p.z }); if (innerWidth < 820) setSide(false); }}>{p.name}</Btn></li>)}{!found.length && <li class="empty">No place by that name on this map.</li>}</ul>
        : <div class="cats"><h2>Show</h2>{cats.map(c => <button type="button" key={c.id} class={`cat ${hidden.current.has(c.id) ? '' : 'on'}`} role="switch" aria-checked={!hidden.current.has(c.id)} onClick={() => flip(c.id)}><Swatch cat={c.id} colour={PALETTES[mode][c.id]} /><span>{c.id === 'place' ? 'Place names' : c.name}</span>{counts.get(c.id) ? <small class="num">{counts.get(c.id)}</small> : null}</button>)}</div>}
      <p class="attrib">© OpenStreetMap contributors</p></aside>}
    <footer>{sel && !(w && w.x === sel.x && w.z === sel.z) ? <><strong>{sel.name}</strong><span class="num">{distance(Math.hypot(sel.x - g.player.pos.x, sel.z - g.player.pos.z), metric)}</span><Btn kind="primary" onClick={() => go(sel.x, sel.z)}>Set destination</Btn></>
      : w ? <><strong>{sel?.name ?? 'Destination'}</strong><span class="num">{distance(r.remaining, metric)}{r.pts ? (r.mode === 'drive' ? ' by road' : r.mode === 'bike' ? ' by bike' : ' on foot') : ' in a straight line'}</span><Btn onClick={() => { core.setWaypoint(null); setSel(null); view.current!.dirty = true; redraw(); }}>Clear</Btn></>
      : <span class="muted">{d === 'touch' ? 'Tap the map to set a destination' : d === 'pad' ? 'A sets a destination, X opens the legend, triggers zoom' : 'Click to set a destination. Right-click clears it.'}</span>}</footer>
    {!side && <p class="attrib corner">© OpenStreetMap contributors</p>}
  </div>;
}
function Swatch({ cat, colour }: { cat: Category; colour: string }) { const ref = useRef<HTMLCanvasElement>(null); useEffect(() => { const c = ref.current!.getContext('2d')!; c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 24, 24); drawBlip(c, 12, 12, 8, cat, colour, { job: 'star', delivery: 'box', race: 'flag', activity: 'ticket', shop: 'bag', home: 'home', vehicle: 'car', people: 'person', place: 'pin', target: 'pin', police: 'shield' }[cat]); }, [colour, cat]); return <canvas ref={ref} width={48} height={48} class="swatch" />; }
