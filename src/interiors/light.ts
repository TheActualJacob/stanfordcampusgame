/**
 * Light of the room the player is in. env keeps the sun, its shadows, the sky and the exposure; indoors it switches all of that off. This turns the sun back on
 * for the room (it falls through the windows with its real shadow map), hides the world while the room is drawn, and keeps the baked light in step with the hour.
 * Everything here is undone when the player leaves. No lights are added: the number of lights is part of every shader program.
 */
import * as THREE from 'three';
import type { Game, Weather } from '../core/types';
import { SUN_HOURS, type Plan } from './plan';
import { ROOM } from './surface';

/** Strength of the sun or moon, and the light of the sky, by hour in clear weather. Read from src/render at 22 times of day. */
const TABLE: [number, number, number, number, number][] = [[0, .46, .055, .078, .13], [5.5, .01, .151, .191, .364], [6.2, 0, .5, .56, .8], [6.6, 6.3, .316, .434, .608], [7, 6.24, .246, .384, .593], [7.5, 5.8, .213, .354, .592], [8, 5.37, .196, .335, .585], [9, 4.64, .174, .306, .561], [10, 4, .159, .283, .533], [11, 3.61, .151, .27, .514], [12.5, 3.44, .147, .264, .506], [14, 3.61, .151, .27, .514], [15, 4, .159, .283, .533], [16, 4.64, .174, .306, .561], [17, 5.37, .196, .335, .585], [17.5, 5.8, .213, .354, .592], [18, 6.24, .246, .384, .593], [18.4, 6.3, .316, .434, .608], [18.7, 2.83, .5, .56, .8], [19, 0, .43, .46, .72], [19.5, .26, .151, .191, .364], [20, .46, .055, .078, .13], [24, .46, .055, .078, .13]];
const CLOUD: Record<Weather, [number, number]> = { clear: [1, 1], cloudy: [.3, 1.15], fog: [.05, .95], rain: [.02, .62] };
export const TUNE = { /** sunlight in the room, share of what it is outside */ sun: .95, /** the sky in the windows */ sky: 15, /** more of it while the sun is high: at noon a room is bright, in the evening it has contrast */ noon: 1.05, /** light bounced off sunny floors */ bounce: 3.4, lamp: 1, accent: 1, /** glow of lamp shades and bulbs, of screens */ glow: 5.5, screen: 1.15, /** brightness of the view outside by day and by night */ view: 2.5, viewNight: 1.25, /** light on people */ probe: 1.75 };

export function daylight(tod: number, w: Weather, out = { sun: 0, sky: [0, 0, 0] }) { let i = 0; while (i < TABLE.length - 2 && tod > TABLE[i + 1][0]) i++; const a = TABLE[i], b = TABLE[i + 1], t = Math.min(1, Math.max(0, (tod - a[0]) / (b[0] - a[0]))), c = CLOUD[w]; out.sun = (a[1] + (b[1] - a[1]) * t) * c[0]; for (let k = 0; k < 3; k++) out.sky[k] = (a[2 + k] + (b[2 + k] - a[2 + k]) * t) * c[1]; return out; }
interface SunLight extends THREE.Light { shadow: any }
type Mode = 'room' | 'probe' | 'world';

export class RoomLight {
  private sun: SunLight | null = null; private on = false; private plan!: Plan; private hidden: THREE.Object3D[] = []; private shown: THREE.Object3D[] = []; private before: THREE.Scene['onBeforeRender'] | null = null; private after!: THREE.Scene['onAfterRender']; private saved: { plan: any; r: number; every: number } | null = null; private view = new THREE.Object3D();
  /** What the next draw of the scene shows: the room, the room without people (for reflections), or the world outside. */ mode: Mode = 'world'; /** 0..1, follows night and the light switch */ level = 0; lampsOn: boolean | null = null; private cube: THREE.WebGLCubeRenderTarget | null = null; private eye: THREE.CubeCamera | null = null; private pmrem: THREE.PMREMGenerator | null = null; private map: THREE.WebGLCubeRenderTarget | null = null; private face = -1; private age = 99; private env: number[] = []; private day = { sun: 0, sky: [0, 0, 0] }; private stash: { env: THREE.Texture | null; k: number; sun: number; fog: number } | null = null; private soft = { sun: 1, sky: 1 }; private mean = .4;
  constructor(private g: Game, private root: THREE.Object3D) { this.env = (THREE.UniformsLib as any).fog.uEnv?.value ?? new Float32Array(64); }
  /** Colour of the sun and the direction it comes from, as env set them this frame. */ get dir() { return this.sun?.position; }

  /** Take over the drawing of the scene. Costs nothing while nobody is inside. */
  install() {
    const { scene } = this.g; this.sun = scene.getObjectByName('sun') as SunLight ?? null; this.before = scene.onBeforeRender; this.after = scene.onAfterRender; const self = this;
    scene.onBeforeRender = function (...a) { if (!self.on || self.mode === 'world') { self.before!.apply(this, a); if (self.on) self.outside(); return; } self.hide(); self.shine(); }; scene.onAfterRender = function (...a) { self.restore(); self.after.apply(this, a); };
  }
  /** Things that stay visible indoors: lights (their number must not change), people, small effects. */
  private stays(o: THREE.Object3D) { return o === this.root || (o as THREE.Light).isLight || o.name === 'props.lights' || (this.mode === 'room' && (o.name === 'people' || o.name === 'people extras' || o.name === 'character' || o.name === 'gadgets' || o.name === 'fx' || (o as THREE.Camera).isCamera || (!!this.plan.bays && o.name.startsWith('vehicles:') && !/halo|beam/.test(o.name)))); }
  private hide() { for (const o of this.g.scene.children) if (o.visible && !this.stays(o)) { o.visible = false; this.hidden.push(o); } if (this.mode === 'probe') for (const o of this.root.children) if (o.userData.noProbe && o.visible) { o.visible = false; this.hidden.push(o); } }
  /** Draws the world while the player is inside: the room steps aside and the daylight comes back. */
  private sky: THREE.Object3D | null = null;
  private outside() { this.sky ??= this.g.scene.getObjectByName('sky') ?? null; if (this.sky && !this.sky.visible) { this.sky.visible = true; this.shown.push(this.sky); } if (this.root.visible) { this.root.visible = false; this.hidden.push(this.root); } this.stash ??= { env: this.g.scene.environment, k: this.g.scene.environmentIntensity, sun: this.sun?.intensity ?? 0, fog: this.env[3] }; this.g.scene.environment = this.g.env.envMap; this.g.scene.environmentIntensity = 1.35; if (this.sun) this.sun.intensity = this.day.sun; this.env[3] = 1; }
  private shine() { const s = this.g.scene; this.stash ??= { env: s.environment, k: s.environmentIntensity, sun: this.sun?.intensity ?? 0, fog: this.env[3] }; if (this.map) s.environment = this.map.texture; s.environmentIntensity = TUNE.probe * this.local; if (this.sun) this.sun.intensity = this.day.sun * TUNE.sun; this.env[3] = 0; }
  private restore() { for (const o of this.hidden) o.visible = true; this.hidden.length = 0; for (const o of this.shown) o.visible = false; this.shown.length = 0; const s = this.stash; if (!s) return; this.stash = null; this.g.scene.environment = s.env; this.g.scene.environmentIntensity = s.k; if (this.sun) this.sun.intensity = s.sun; this.env[3] = s.fog; }
  /** Light where the player stands, compared with the middle of the room. */ local = 1;

  enter(plan: Plan, origin: THREE.Vector3) {
    this.plan = plan; this.on = true; this.mode = 'room'; this.lampsOn = null; this.soft.sun = CLOUD[this.g.env.weather][0]; const [a, b] = plan.box, R = ROOM; R.uInMin.value.set(...a).add(origin); R.uInMax.value.set(...b).add(origin); R.uInEye.value.set((a[0] + b[0]) / 2, a[1] + Math.min(1.5, (b[1] - a[1]) * .5), (a[2] + b[2]) / 2).add(origin); this.level = this.want; this.tick(0);
    // One tight shadow map over the whole room instead of three over the campus.
    const s = this.sun?.shadow; if (s?.tune && !this.saved) { const orig = s.plan, r = s.tune[0].r, half = Math.min(26, Math.max(4, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * .52)), v = this.view.matrixWorld, mid = R.uInMin.value.clone().add(R.uInMax.value).multiplyScalar(.5); this.saved = { plan: orig, r, every: 0 }; s.tune[0].r = half; v.identity().setPosition(mid.x, mid.y, mid.z + half * .72); s.plan = () => { s.age[1] = s.age[2] = s.age[3] = 0; const ok = orig.call(s, this.view as unknown as THREE.PerspectiveCamera); return ok; }; s.enabled = true; for (const i of [1, 2]) this.park(s, i); }
    if (typeof (this.g.renderer as any)?.getContext === 'function') { this.age = 99; for (let i = 0; i < 2; i++) this.probe(true); }
  }
  /** Draws the street once while the player is inside, with its own sky and shadows, as `g.camera` sees it now. */
  world(draw: () => void) { const mode = this.mode, s = this.sun?.shadow, mine = s?.plan, k = this.saved; this.mode = 'world'; if (s && k) { const half = s.tune[0].r; s.tune[0].r = k.r; s.invalidate(); k.plan.call(s, this.g.camera); try { draw(); } finally { s.tune[0].r = half; s.plan = mine; for (const i of [1, 2]) this.park(s, i); this.mode = mode; } } else { try { draw(); } finally { this.mode = mode; } } }
  /** Moves an unused cascade away, so nothing in the room falls into it. */
  private park(s: any, i: number) { const m = s.getMatrix(i) as THREE.Matrix4; m.set(0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 1); }
  leave() { this.on = false; this.mode = 'world'; const s = this.sun?.shadow; if (s && this.saved) { delete s.plan; if (s.plan !== this.saved.plan) s.plan = this.saved.plan; s.tune[0].r = this.saved.r; this.saved = null; s.invalidate?.(); } this.face = -1; }
  dispose() { this.leave(); if (this.before) { this.g.scene.onBeforeRender = this.before; this.g.scene.onAfterRender = this.after; } this.cube?.dispose(); this.map?.dispose(); this.pmrem?.dispose(); }

  /** Are the lamps on: the switch, or what the hour makes of it. The brightness follows slowly. */
  get lit() { return this.lampsOn ?? this.level > .5; }
  private get want() { const n = this.g.env.night; return this.lampsOn === null ? Math.max(this.plan.day ?? 0, Math.min(1, n * 1.4)) : this.lampsOn ? 1 : 0; }
  /** Every frame, before drawing. */
  tick(dt: number) {
    if (!this.on) return; const { env } = this.g, P = this.plan, R = ROOM, k = 1 - Math.exp(-dt * .4), c = CLOUD[env.weather], gain = P.gain ?? 1; this.soft.sun += (c[0] - this.soft.sun) * (dt ? k : 1); this.soft.sky += (c[1] - this.soft.sky) * (dt ? k : 1); daylight(env.tod, 'clear', this.day); this.day.sun *= this.soft.sun; const s = this.day.sky, l = (s[0] * .2 + s[1] * .7 + s[2] * .1) * this.soft.sky; this.level += (this.want - this.level) * (dt ? 1 - Math.exp(-dt * 7) : 1);
    const sc = this.sun?.color ?? new THREE.Color(1, .9, .8), up = Math.max(0, this.dir?.y ?? .5), ground = up * this.day.sun * .05, high = Math.min(1, Math.max(0, (up - .12) / .4)), lift = 1 + TUNE.noon * high * high * (3 - 2 * high); for (let q = 0; q < 3; q++) { const sky = (s[q] * .4 + l * .6) * this.soft.sky + ground * [1, .9, .74][q]; R.uInSky.value.setComponent(q, sky * TUNE.sky * lift * gain * .4); R.uInSun.value.setComponent(q, [sc.r, sc.g, sc.b][q] * this.day.sun * TUNE.bounce * TUNE.sun * gain * (.35 + .65 * (P.warm ?? [1, .86, .7])[q])); } const L = this.level * TUNE.lamp * (P.lampGain ?? 1); R.uInLamp.value.setScalar(L); const A = Math.max(this.level, .15) * TUNE.accent * (P.lampGain ?? 1); R.uInAcc.value.set(A, A * .7, A * .42); R.uInGlow.value.set(this.level * TUNE.glow, TUNE.screen);
    const h = env.tod, H = SUN_HOURS, w = [0, 0, 0, 0, 0, 0, 0, 0]; if (h <= H[0]) w[0] = 1; else if (h >= H[7]) w[7] = 1; else { let i = 0; while (h > H[i + 1]) i++; const f = (h - H[i]) / (H[i + 1] - H[i]); w[i] = 1 - f; w[i + 1] = f; } if (env.night > .6) w.fill(0); R.uInHour.value[0].set(w[0], w[1], w[2], w[3]); R.uInHour.value[1].set(w[4], w[5], w[6], w[7]); R.uInMean.value = this.mean; this.age += dt; if (this.face >= 0 || this.age > 5) this.probe(false);
  }
  /** Reflections and the light on people, taken anew: after loading, when the room can really be drawn. */ reflect() { if (typeof (this.g.renderer as any)?.getContext === 'function' && this.on) for (let i = 0; i < 2; i++) { this.face = -1; this.probe(true); } }
  /** Average light in the room now, from the probes (place.ts). */ setMean(v: number) { this.mean = Math.max(.02, v); }

  /** Refreshes the cube that people and shiny things reflect: one face per frame, or all of it at once. */
  private probe(now: boolean) {
    const g = this.g, r = g.renderer; if (typeof (r as any)?.getContext !== 'function') return; if (!this.cube) { this.cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.eye = new THREE.CubeCamera(.05, 80, this.cube); this.eye.coordinateSystem = r.coordinateSystem; this.eye.updateCoordinateSystem(); this.pmrem = new THREE.PMREMGenerator(r); } if (this.face < 0) this.face = 0;
    const old = r.getRenderTarget(), ac = r.autoClear, mode = this.mode; this.eye!.position.copy(ROOM.uInEye.value); this.eye!.updateMatrixWorld(true); r.autoClear = true; this.mode = 'probe'; do { if (this.face < 6) { r.setRenderTarget(this.cube, this.face); r.render(g.scene, this.eye!.children[this.face] as THREE.Camera); this.face++; } if (this.face === 6) { this.map = this.pmrem!.fromCubemap(this.cube.texture as unknown as THREE.CubeTexture, this.map as any) as unknown as THREE.WebGLCubeRenderTarget; this.face = -1; this.age = 0; } } while (now && this.face >= 0); this.mode = mode; r.autoClear = ac; r.setRenderTarget(old);
  }
}
