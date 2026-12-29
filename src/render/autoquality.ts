import * as THREE from 'three'; import type { Game, Quality } from '../core/types';
import { TIERS } from './quality';
/**
 * Picks the graphics quality by itself, until the player picks one in the settings; from then on it never touches it again.
 *   1. before anything loads: from the GPU's name, or a short test drawing where the browser hides the name (Safari says "Apple GPU" for all)
 *   2. shortly after loading: a few real frames are timed, and the choice is moved if they disagree clearly
 * The record lives in `settings.graphics`, next to the other settings. Phones and integrated graphics never get more than `medium`, `ultra` is never automatic.
 *   3. during play: if everything Pace can give up is gone, it is still slow, and drawing is what takes the time, one step down
 */
export interface Graphics { /** what was picked here */ tier: Quality; /** and before that */ prev?: Quality; /** the player chose; hands off */ chosen?: boolean; gpu: string; /** ms per frame when last timed */ ms?: number; /** tier that turned out too slow */ fell?: Quality }
export interface Machine { gpu: string; /** finger is the main pointer */ touch: boolean; /** screen pixels, millions */ mp: number; /** speed against an M5 Pro; only called when the name says nothing */ probe(): number }
const ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'], rank = (q: Quality) => ORDER.indexOf(q), least = (a: Quality, b: Quality) => (rank(a) < rank(b) ? a : b);
type Guess = { tier: Quality; cap: Quality } | null;
/** What a GPU name tells us. null = nothing. */
export function readGpu(name: string, touch: boolean): Guess {
  const n = name.toLowerCase(), g = (tier: Quality, cap: Quality = tier): Guess => ({ tier, cap }), num = (r: RegExp) => +(n.match(r)?.[1] ?? 0);
  if (/swiftshader|llvmpipe|software|basic render/.test(n)) return g('low');
  if (/adreno|mali|immortalis|powervr|xclipse|videocore|apple a\d/.test(n)) return /adreno.*x1-/.test(n) ? g('low', 'medium') : g('low', 'medium');
  if (/apple m\d/.test(n)) return / (pro|max|ultra)/.test(n.slice(n.indexOf('apple m'))) && !touch ? g('high') : g('medium', touch ? 'medium' : 'high');
  if (/rtx/.test(n)) return g('high'); if (/gtx/.test(n)) return num(/gtx\s*(\d+)/) >= 1060 ? g('high') : g('medium', 'high'); if (/geforce|nvidia|quadro/.test(n)) return g('low', 'high');
  if (/radeon|amd/.test(n)) { const rx = num(/rx\s*(?:vega\s*)?(\d+)/); if (rx) return rx >= 5000 && !/rx\s*\d+m\b/.test(n) ? g('high') : g('medium', 'high'); if (/radeon pro/.test(n)) return g('medium', 'high'); return /[678]\d0m/.test(n) ? g('medium') : g('low', 'medium'); }
  if (/intel/.test(n)) return /arc.*[ab]\d{3}/.test(n) ? g('medium', 'high') : g('low', 'medium');
  return touch ? g('low', 'medium') : null;
}
/** Best guess before loading. */
export function guess(m: Machine): Guess & object {
  const g = readGpu(m.gpu, m.touch); if (g) return g; const s = m.probe(); return s >= .6 ? { tier: 'high', cap: 'high' } : s >= .22 ? { tier: 'medium', cap: 'high' } : { tier: 'low', cap: 'high' };
}
/** Relative cost of a frame: a part that does not depend on pixels, and the pixels with simpler shading on the lower tiers. */
const cost = (q: Quality, mp: number) => .2 + .8 * { low: .75, medium: .85, high: 1, ultra: 1.15 }[q] * Math.min(TIERS[q].mp, TIERS[q].out, mp) / TIERS.high.mp;
/** Pace can win back about a quarter by itself, so a tier may start a little over budget; to move up there must be clear room. */
const KEEP = 21, UP = 15;
/** Where to go after a frame at tier `now` took `ms`. */
export function settle(now: Quality, ms: number, mp: number, cap: Quality, fell?: Quality): Quality {
  const at = (q: Quality) => ms * cost(q, mp) / cost(now, mp); if (ms > KEEP) { let q = now; while (rank(q) > 0 && at(q) > KEEP - 2) q = ORDER[rank(q) - 1]; return q; }
  const next = ORDER[Math.min(rank(now) + 1, rank(cap))]; return rank(next) > rank(now) && at(next) < (fell === next ? UP - 1 : UP) ? next : now;
}
/** One step down when play stays slow with every saving already in use and drawing alone takes most of a frame. */
export const relief = (now: Quality, ms: number): Quality => (ms > 16 ? ORDER[Math.max(0, rank(now) - 1)] : now);
/** What to start with. `auto` is false when the player or the address bar decided. */
export function start(saved: { quality?: Quality; graphics?: Graphics } | undefined, param: string | null, m: Machine): { tier: Quality; cap: Quality; auto: boolean } {
  const q = saved?.quality, r = saved?.graphics; if (param) return { tier: param as Quality, cap: 'ultra', auto: false };
  // Saves from before this existed hold "high" for everybody, so only another value proves a choice. With a record, any value we did not write does.
  if (q && (r?.chosen || (r ? q !== r.tier && q !== r.prev : q !== 'high'))) return { tier: q, cap: 'ultra', auto: false };
  // A known machine needs no test drawing.
  if (r && r.gpu === m.gpu) { const cap = readGpu(m.gpu, m.touch)?.cap ?? 'high'; return { tier: least(r.tier, cap), cap, auto: true }; } return { ...guess(m), auto: true };
}

export function gpuName(r: THREE.WebGLRenderer): string { try { const gl = r.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''); } catch { return ''; } }
const px = new Uint8Array(4), half = new Uint16Array(4);
/** Wait until the GPU has really finished. Works everywhere, unlike timer queries. */
const drain = (r: THREE.WebGLRenderer) => { const gl = r.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
/** Arithmetic and texture reads in about the mix the game uses. 1 = M5 Pro. */
export function probeSpeed(r: THREE.WebGLRenderer): number {
  const N = 1024, a = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false, type: THREE.HalfFloatType }), b = a.clone(), scene = new THREE.Scene(), cam = new THREE.Camera(), old = r.getRenderTarget();
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 u; void main() { u = position.xy * .5 + .5; gl_Position = vec4( position.xy, 0., 1. ); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { vec4 c = vec4( u, 1., 1. ); for ( int i = 0; i < 48; i ++ ) { float f = float( i ); c = c * .9 + .1 * texture2D( t, fract( u + c.xy * .01 + f * .137 ) ); c.xyz += .1 * sin( c.yzx * 3. + f ) * pow( abs( c.zxy ) + .01, vec3( 1.3 ) ); } gl_FragColor = c; }' });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const q = new THREE.Mesh(g, mat); q.frustumCulled = false; scene.add(q); let best = 1e9;
  // Four draws per reading, because Safari's clock only counts whole milliseconds. The first reading includes compiling and waking the GPU, so it does not count.
  const gl = r.getContext() as WebGL2RenderingContext;
  for (let i = 0; i < 5; i++) { const t = performance.now(); for (let k = 0; k < 4; k++) { mat.uniforms.t.value = k & 1 ? a.texture : b.texture; r.setRenderTarget(k & 1 ? b : a); r.render(scene, cam); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.HALF_FLOAT, half); const ms = performance.now() - t; if (i) best = Math.min(best, ms); if (i && ms > 60) break; }
  r.setRenderTarget(old); a.dispose(); b.dispose(); mat.dispose(); g.dispose(); return PROBE_REF / best;
}
/** ms of one reading on the reference machine */
const PROBE_REF = 6.5;

/** The part that lives in the game: applies the first choice at once, times real frames later, listens for the player's own choice. */
export class AutoQuality {
  auto: boolean; cap: Quality; private due = 0; private frames = 0; private runs: number[] = []; private gpu: string; /** last measured ms, for the debug handle */ ms = 0; probe = 0;
  constructor(private g: Game, private live: boolean) {
    const nav = globalThis.navigator, touch = !!globalThis.matchMedia?.('(pointer: coarse)').matches || (nav?.maxTouchPoints ?? 0) > 2, saved = g.save.get<{ quality?: Quality; graphics?: Graphics } | undefined>('settings', undefined); this.gpu = gpuName(g.renderer);
    const s = start(saved, live ? g.params.get('q') : g.params.get('q') ?? g.settings.quality, { gpu: this.gpu, touch, mp: this.mp(), probe: () => (this.probe = probeSpeed(g.renderer)) }); this.auto = s.auto; this.cap = s.cap; g.settings.quality = s.tier; if (s.auto) this.note(s.tier, {});
    g.events.on('settings', ({ key }) => { if (key !== 'quality') return; this.auto = false; this.note(g.settings.quality, { chosen: true }); });
  }
  private mp() { const d = Math.min(globalThis.devicePixelRatio || 1, 2); return (globalThis.innerWidth || 1600) * (globalThis.innerHeight || 900) * d * d / 1e6; }
  private note(tier: Quality, more: Partial<Graphics>) { const s = this.g.settings as unknown as { graphics?: Graphics }, r = s.graphics; s.graphics = { ...(r?.gpu === this.gpu ? r : {}), tier, gpu: this.gpu, ...(r && r.tier !== tier ? { prev: r.tier } : {}), ...more }; this.g.save.set('settings', this.g.settings); }
  /** ms for one drawn frame. A short burst wakes the GPU up; the quicker of the last frames is the honest one. */
  private time(draw: () => void) { const r = this.g.renderer; drain(r); let best = 1e9; for (let i = 0; i < 3; i++) { const t = performance.now(); draw(); drain(r); const ms = performance.now() - t; best = Math.min(best, ms); if (ms > 70) break; } return best; }
  private watch = 0;
  /** Call every frame during play with the seconds Pace has been out of ideas. A slow processor is not helped by fewer pixels, so drawing is timed first; at most once a minute. */
  play(stuck: number, draw: () => void) {
    if (stuck < 8 || !this.auto || !this.live || this.due !== Infinity) return; const now = performance.now(); if (now < this.watch) return; this.watch = now + 60000; const from = this.g.settings.quality, ms = this.time(draw), to = relief(from, ms); this.ms = ms;
    if (to !== from) { this.note(to, { ms: Math.round(ms * 10) / 10, fell: from }); this.g.settings.quality = to; }
  }
  /** Call every frame after drawing. `draw` renders one more frame. Returns true while the first timing is still to come. */
  tick(draw: () => void): boolean {
    // Clock time, not frame time: the title page draws only now and then once it covers the campus, which is the best moment for this.
    if (!this.auto || !this.live || this.due === Infinity) return false; const now = performance.now(); if (!this.due) this.due = now + 4000; if (++this.frames < 24 || now < this.due || globalThis.document?.hidden) return true;
    this.runs.push(this.time(draw)); this.due = performance.now() + 400; if (this.runs.length < 3) return true;
    this.due = Infinity; this.ms = this.runs.sort((a, b) => a - b)[1]; const rec = (this.g.settings as unknown as { graphics?: Graphics }).graphics, from = this.g.settings.quality, to = settle(from, this.ms, this.mp(), this.cap, rec?.fell);
    this.note(to, { ms: Math.round(this.ms * 10) / 10, ...(rank(to) < rank(from) ? { fell: from } : {}) }); this.g.settings.quality = to; return false;
  }
}
