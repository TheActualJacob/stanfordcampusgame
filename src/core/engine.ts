import * as THREE from 'three';
import { MapData } from './mapdata'; import { Physics, FIXED_DT } from './physics'; import { Input } from './input'; import { Save, DEFAULT_SETTINGS } from './save'; import { Assets } from './assets'; import { EventBus } from './events'; import { installStubs } from './stubs'; import { SYSTEMS } from './registry'; import { ShaderGate } from './shaders'; import { packWith } from './squeeze'; import { tighten } from './tight'; import { breathe } from './turn';
import type { Game, GameState, System, Settings } from './types';

/** Steps of the start, for tools and the browser's performance view. */
const mark = (step: string) => performance.mark('boot: ' + step);

/**
 * Boots the game. URL params (dev): sys=a,b (only these systems) · no=a,b (skip) · auto=1 (skip menu) · at=x,z[,heading] (start position)
 * · tod=0..24 · weather=clear|cloudy|fog|rain · q=low|medium|high|ultra · cam=x,y,z,yawDeg,pitchDeg (fixed free camera, y relative to terrain) · fly=1 (WASD free-fly) · nohud=1
 */
export async function boot(canvas: HTMLCanvasElement, onProgress: (f: number, label: string) => void): Promise<Game> {
  const params = new URLSearchParams(location.search), g = {} as Game, save = new Save(); g.params = params; g.save = save;
  g.settings = { ...DEFAULT_SETTINGS, ...save.get<Partial<Settings>>('settings', {}) } as Settings; const q = params.get('q'); if (q) g.settings.quality = q as any;
  const only = params.get('sys')?.split(','), no = params.get('no')?.split(',') ?? [], composed = (!only || only.includes('env')) && !no.includes('env');
  g.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: !composed /* env draws the scene into a target of its own, the canvas only gets the finished picture */ }); tighten(g.renderer);
  // `flat` varyings: on Metal the default (last vertex) makes the browser rewrite index buffers for every such draw and keep the copies. In Safari that took 5 GB.
  { const gl = g.renderer.getContext(), e: any = gl.getExtension('WEBGL_provoking_vertex'); e?.provokingVertexWEBGL(e.FIRST_VERTEX_CONVENTION_WEBGL); }
  g.renderer.setSize(innerWidth, innerHeight, false); g.renderer.shadowMap.enabled = g.settings.shadows; g.renderer.shadowMap.type = THREE.PCFSoftShadowMap; g.renderer.info.autoReset = false; g.renderer.debug.checkShaderErrors = import.meta.env.DEV && !params.has('fastgl');
  g.scene = new THREE.Scene(); const gate = new ShaderGate(g.renderer, g.scene); (g as any).shaders = gate; g.camera = new THREE.PerspectiveCamera(g.settings.fov, innerWidth / innerHeight, .2, 7000); g.scene.add(g.camera);
  g.events = new EventBus(); g.input = new Input(canvas); g.assets = new Assets(); g.assets.renderer = g.renderer; packWith(g.renderer); g.assets.maxAniso = Math.min(8, g.renderer.capabilities.getMaxAnisotropy()); g.focus = new THREE.Vector3(); g.time = { dt: 0, now: 0, frame: 0, alpha: 0, scale: 1 }; g.state = 'boot'; g.systems = new Map();
  g.setState = (s: GameState) => { if (s === g.state) return; const from = g.state; g.state = s; g.events.emit('state', { from, to: s }); };
  g.render = () => g.renderer.render(g.scene, g.camera);
  const frac = new Map<string, number>(); g.loading = { frac: 0, label: '', report(id, f, label) { frac.set(id, f); let s = 0; for (const v of frac.values()) s += v; this.frac = s / frac.size; if (label) this.label = label; onProgress(this.frac, this.label); } };
  g.loading.report('map', 0, 'Surveying campus'); mark('begin'); g.map = await MapData.load(g.assets.base + 'world/', f => g.loading.report('map', f)); mark('map'); g.physics = new Physics(); await g.physics.init(g.map); mark('physics'); installStubs(g);
  const at = params.get('at')?.split(',').map(Number) ?? [28, -238, 1.84]; g.focus.set(at[0], g.map.height(at[0], at[1]), at[1]);
  const want = SYSTEMS.filter(s => (!only || only.includes(s.id)) && !no.includes(s.id)); for (const s of want) frac.set(s.id, 0);
  const mods = await Promise.all(want.map(s => s.load().then(m => ({ s, m }), e => { console.error(`[system ${s.id}] failed to load`, e); return null; })));
  mark('modules'); const target = () => (g.env as any).sceneTarget ?? null, pause = (ms: number) => new Promise<void>(f => setTimeout(f, ms)), list: System[] = [];
  // One system at a time, with a breath in between: together they would freeze the page for a second.
  for (const x of mods) if (x) { try { const sys = x.m.default(g); list.push(sys); g.systems.set(x.s.id, sys); } catch (e) { console.error(`[system ${x.s.id}] factory failed`, e); } await breathe(); }
  // Programs start as soon as their objects are in the scene, while files are still being unpacked. They need the light and the sky, so env comes first.
  mark('factories'); let loaded = false, lit = !g.systems.has('env'); void (async () => { let last = 0; while (!loaded) { if (lit) { gate.warmScene(); if (gate.waiting) gate.start(g.camera, target()); else if (gate.enabled && performance.now() - last > 150) { try { g.render(1 / 60); } catch (e) { console.warn('[load]', e); } gate.endFrame(); last = performance.now(); if (!gate.finishing) void gate.finish(); } } await pause(gate.waiting ? 4 : 50); } })();
  const inits: Promise<void>[] = []; for (const s of list) { inits.push((async () => { try { await s.init?.(); } catch (e) { console.error(`[system ${s.id}] init failed`, e); } if (s.id === 'env') lit = true; mark('init ' + s.id); g.loading.report(s.id, 1); })()); await breathe(); } await Promise.all(inits); loaded = true;
  for (const s of list) { try { s.start?.(); } catch (e) { console.error(`[system ${s.id}] start failed`, e); } mark('start ' + s.id); await breathe(); }
  if (!g.systems.has('env')) { g.scene.background = new THREE.Color(0x9fc4e8); g.scene.fog = new THREE.Fog(0x9fc4e8, 400, 3500); const sun = new THREE.DirectionalLight(0xfff2dd, 3); sun.position.set(400, 800, 300); g.scene.add(sun, new THREE.HemisphereLight(0xbfd8ff, 0x8a7a5a, 1.4)); g.renderer.toneMapping = THREE.ACESFilmicToneMapping; }
  const tod = params.get('tod'); if (tod) g.env.setTod(+tod); const w = params.get('weather'); if (w) g.env.setWeather(w as any, 0);
  // dev cameras
  const cam = params.get('cam')?.split(',').map(Number), fly = params.has('fly'); const dev = { yaw: cam ? THREE.MathUtils.degToRad(cam[3] ?? 0) : at[2] ?? 0, pitch: cam ? THREE.MathUtils.degToRad(cam[4] ?? 0) : 0, on: !!cam || fly };
  const setCam = (x: number, y: number, z: number, yawDeg: number, pitchDeg = 0) => { dev.on = true; dev.yaw = THREE.MathUtils.degToRad(yawDeg); dev.pitch = THREE.MathUtils.degToRad(pitchDeg); g.camera.position.set(x, g.map.height(x, z) + y, z); g.focus.copy(g.camera.position); };
  if (cam) setCam(cam[0], cam[1], cam[2], cam[3] ?? 0, cam[4] ?? 0); else if (fly) g.camera.position.set(g.focus.x, g.focus.y + 3, g.focus.z);
  const run = (k: 'fixed' | 'postFixed' | 'update' | 'late', dt: number) => { for (const s of list) { const f = s[k]; if (f) try { const t = gate.loading ? performance.now() : 0; f.call(s, dt); if (t && performance.now() - t > 40) mark(`slow ${k} ${s.id} ${Math.round(performance.now() - t)} ms`); } catch (e) { const t = s as any; if ((t.__err = (t.__err || 0) + 1) < 5) console.error(`[system ${s.id}] ${k}`, e); } } };
  let last = performance.now(), acc = 0, drawn = 0, drawings = 0; const cost: Record<string, number> = {}; (g as any).cost = cost;
  const frame = (now: number) => {
    requestAnimationFrame(frame); const real = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now; g.input.poll(real); const paused = g.state === 'paused' && !g.net.active, dt = paused ? 0 : real * g.time.scale; g.time.dt = dt; g.time.now += dt; g.time.frame++; g.renderer.info.reset(); const t0 = performance.now();
    if (!paused) { acc = Math.min(acc + dt, FIXED_DT * 5); while (acc >= FIXED_DT) { run('fixed', FIXED_DT); g.physics.step(); run('postFixed', FIXED_DT); acc -= FIXED_DT; } } g.time.alpha = acc / FIXED_DT; const t1 = performance.now();
    run('update', dt); if (dev.on) { if (fly) { dev.yaw += g.input.lookX; dev.pitch = Math.max(-1.5, Math.min(1.5, dev.pitch - g.input.lookY)); const sp = (g.input.down('sprint') ? 120 : 25) * real, f = g.input.moveY * sp, r = g.input.moveX * sp; g.camera.position.x += Math.cos(dev.yaw) * Math.cos(dev.pitch) * f - Math.sin(dev.yaw) * r; g.camera.position.z += Math.sin(dev.yaw) * Math.cos(dev.pitch) * f + Math.cos(dev.yaw) * r; g.camera.position.y += Math.sin(dev.pitch) * f; g.focus.copy(g.camera.position); } }
    run('late', dt); if (dev.on) { const p = g.camera.position; g.camera.lookAt(p.x + Math.cos(dev.yaw) * Math.cos(dev.pitch), p.y + Math.sin(dev.pitch), p.z + Math.sin(dev.yaw) * Math.cos(dev.pitch)); g.camera.updateMatrixWorld(); } const t2 = performance.now(); if (!gate.mute || t2 - drawn > (gate.waiting ? 60 : 12)) { drawn = t2; g.render(real); drawings++; gate.endFrame(); } if (!gate.loading) gate.start(g.camera, target(), g.state !== 'playing'); const t3 = performance.now(); g.input.endFrame();
    const mix = (k: string, v: number) => (cost[k] = (cost[k] ?? v) * .95 + v * .05); mix('fixed', t1 - t0); mix('update', t2 - t1); mix('render', t3 - t2); mix('frame', real * 1000); cost.calls = g.renderer.info.render.calls; cost.tris = g.renderer.info.render.triangles;
  };
  addEventListener('resize', () => { g.renderer.setSize(innerWidth, innerHeight, false); g.camera.aspect = innerWidth / innerHeight; g.camera.updateProjectionMatrix(); });
  Object.assign(window as any, { __game: g, __setCam: setCam, __THREE: THREE }); g.setState(params.has('auto') || cam || fly ? 'playing' : 'menu'); if (params.has('nohud')) { g.ui.hud(false); const el = document.getElementById('ui'); if (el) el.style.display = 'none'; } frac.set('shaders', 0); requestAnimationFrame(frame);
  // The loading screen stays until everything in the first view, and everything handed to shaders.warm(), can be drawn. See core/shaders.ts: start all programs, wait for them together, then draw.
  const hidden = () => document.hidden /* no frames are drawn then */, frames = async (n: number) => { for (const to = drawings + n, t0 = performance.now(); drawings < to && !hidden() && performance.now() - t0 < 3000;) await pause(8); };
  if (gate.enabled) {
    let most = 1, done = false; void (async () => { while (!done) { await gate.finish(); await pause(30); } })();
    // Everything in view is asked for in the first frames (a few at a time), then the list is closed.
    gate.most = 0; for (let n = 0, last = -1; n < 40 && last !== gate.asked_ && !hidden(); n++) { last = gate.asked_; await frames(1); if (!n) { mark('first frame'); gate.warmScene(); } while (gate.waiting) { gate.start(g.camera, target()); await pause(0); } } gate.pin(); gate.most = 8; mark('all asked for');
    for (let idle = 0, was = -1, t0 = performance.now(); gate.missing && idle < 40 && !hidden() && performance.now() - t0 < 25000;) { const left = gate.missing; most = Math.max(most, left); idle = left === was && !gate.open ? idle + 1 : 0; /* something that left the view meanwhile */ was = left; g.loading.report('shaders', .95 * (1 - left / most), 'Mixing paint'); await frames(1); }
    done = true;
  }
  g.loading.report('shaders', 1); gate.mute = gate.loading = false; gate.budget = 6; gate.most = 1;
  mark('ready'); (window as any).__ready = true; return g;
}
