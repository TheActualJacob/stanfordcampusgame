import * as THREE from 'three'; import type { EnvApi, SystemFactory, Weather } from '../core/types';
import { Atmosphere } from './atmosphere'; import { AutoQuality } from './autoquality'; import { feeding, patchBatches } from './batches'; import { advanceTod } from './clock'; import { Clouds } from './clouds'; import { CUT, E, ENV, patchChunks, setEnv } from './chunks'; import { dusk as duskOf, type Dusk } from './evening'; import { SkyLight } from './ibl'; import { bakeIndoor } from './indoor'; import { Pace } from './pace'; import { SunAndSky } from './light'; import { Post } from './post'; import { TIERS } from './quality'; import { RainPass } from './rain'; import { Sky } from './sky'; import { starAngle, poleAxis } from './solar'; import { MOVERS, type Mover } from './temporal'; import { WeatherBlend } from './weather'; import { thrift } from '../core/thrift'; import { WorldSun, type CascadedShadow } from './sunlight';

/** Where a new game starts: early sun on the front of the Quad and the palms, streets already busy, and 22 minutes of daylight ahead. */
const DEFAULT_TOD = 7.7;

const factory: SystemFactory = g => {
  const gpu = typeof (g.renderer as any)?.getContext === 'function', params = g.params, person = !globalThis.navigator?.webdriver;
  // This system is created first, so a quality picked here is the one every other system starts with.
  const auto = gpu ? new AutoQuality(g, person || params.has('autoq')) : null; let quality = g.settings.quality, tier = TIERS[quality] ?? TIERS.high; for (const c of params.get('envcut')?.split(',') ?? []) CUT.add(c); if (gpu) patchChunks({ taps: tier.taps, search: tier.contact });
  const weather = new WeatherBlend(), uniforms = g.env.uniforms, base = 28, light = new SunAndSky(gpu ? new Atmosphere() : (null as any)); let tod = 14, interior = false, jump = true; const eve: Dusk = { burn: 0, cirrus: 1, cover: 0, haze: 1 };
  /** Beyond the contract, all optional. `advance`: the hour after some seconds, for predicting the clock. `day`: counts midnights and picks the evening's sky. */
  const env: EnvApi & { advance(tod: number, seconds: number): number; day: number } = {
    advance: (h, s) => advanceTod(h, s, env.dayLength), day: Number(params.get('day')) || 0,
    get tod() { return tod; }, set tod(h: number) { env.setTod(h); }, setTod(h) { h = ((h % 24) + 24) % 24; if (Math.abs(h - tod) > .02) jump = true; tod = h; light.place(tod); env.night = light.lamps; env.sunDir.copy(light.sun); uniforms.uNight.value = env.night; },
    dayLength: 2880, weather: 'clear', setWeather(w: Weather, s = 20) { env.weather = w; weather.set(w, s); if (s <= 0) jump = true; env.wet = weather.wet; uniforms.uWet.value = env.wet; }, night: 0, wet: 0, sunDir: new THREE.Vector3(0, 1, 0), uniforms, setGrade(name) { if (post) post.look = name; }, setInterior(on) { if (on === interior) return; interior = on; if (gpu && post) enterRoom(on); }, envMap: null,
  };
  g.env = env; env.setTod(DEFAULT_TOD);
  let sun: WorldSun, shadow: CascadedShadow, sky: Sky, ibl: SkyLight, post: Post, clouds: Clouds, rain: RainPass; const stars = new THREE.Matrix4();
  const advance = (dt: number) => {
    if (dt > 0) { const next = advanceTod(tod, dt, env.dayLength); if (next < tod - 12) env.day++; tod = next; weather.update(dt); light.place(tod); env.night = light.lamps; env.wet = weather.wet; env.sunDir.copy(light.sun); }
    uniforms.uTime.value = g.time.now; uniforms.uNight.value = env.night; uniforms.uWet.value = env.wet; const gust = weather.now.wind * (1 + .35 * Math.sin(g.time.now * .31) * Math.sin(g.time.now * .13 + 1)); uniforms.uWind.value.set(gust, 0, gust * .4); uniforms.uFocus.value = g.focus;
  };
  // Indoors: sky, sun and haze off, a warm room environment instead. Light counts stay the same so nothing recompiles.
  const tune = { fill: .35, key: .118, keyNight: .015, keyIn: .12, /** most that eye adaptation may open up, by day and by night (night must stay night) */ open: 1.8, openNight: 1.35, /** lift of bright parts with the sun high */ pop: .95, /** at night: extra sky light in the shade, and the share of moonlight that gets through trees */ fillNight: .5, moonShade: .2 }; let room: THREE.Texture | null = null; const pace = new Pace(tier.minScale); pace.enabled = params.has('dres') || person;
  const enterRoom = (on: boolean) => { sky.dome.visible = !on; g.scene.environment = on ? room : env.envMap; shadow.enabled = !on; if (!on) shadow.invalidate(); post.finish.adapt.snap = true; post.taa.resetNext = true; };
  /** The settings menu can change quality at any time. Shadow filter taps stay as they were at start-up. */
  const retier = () => { quality = g.settings.quality; tier = TIERS[quality] ?? TIERS.high; shadow.setSize(tier.shadow); shadow.tune[2].r = tier.far; pace.reset(tier.minScale); post.scale = 1; post.apply(tier); trim(); };
  /** one more frame, for timing */
  const again = () => { shadow.plan(g.camera); post.render(1 / 60, g.time.now); };
  /** Pace decided to give something up or take it back. */
  const trim = () => { post.scale = pace.scale; post.trim(pace.cut);  shadow.tune[2].every = pace.cut > 0 ? 150 : 90; clouds.skip = pace.cut > 1 ? 2 : 1; ENV[E.misc * 4 + 3] = pace.cut > 2 ? Math.min(tier.taps, 5) : tier.taps; };
  // Lightning: a double flicker every so often in heavy rain, thunder after a believable delay.
  let bolt = 25, boltAge = 9;
  const storm = () => {
    if (weather.now.rain < .8 || interior) return 0; bolt -= g.time.dt; boltAge += g.time.dt; if (bolt <= 0) { bolt = 18 + Math.random() * 45; boltAge = 0; const far = .6 + Math.random() * 4; setTimeout(() => g.audio.play('thunder', { volume: 1 / (1 + far * .4), bus: 'ambience' }), far * 1000); }
    const a = boltAge; return a > .7 ? 0 : (Math.exp(-a * 26) + (a > .11 ? .8 * Math.exp(-(a - .11) * 18) : 0) + (a > .3 ? .35 * Math.exp(-(a - .3) * 9) : 0)) * (.5 + 1.1 * light.night);
  };
  let lastEnv = -9, fast = 0; const seen = new THREE.Vector3(1e9, 0, 0);
  const relight = () => {
    if (jump || g.time.frame % thrift(g).sky === 0) light.atm.update(light.sun.y, jump ? 64 : 8, jump); const dry = 1 - weather.now.grey; duskOf(env.day, tod, eve); light.solve(weather.now, base, storm(), 1 + (eve.haze - 1) * dry); const u = sky.uniforms;
    sun.position.copy(light.dir); sun.color.copy(light.color); sun.intensity = interior ? 0 : light.intensity; shadow.dir.copy(light.dir); shadow.intensity = g.settings.shadows ? 1 - tune.moonShade * light.night * (1 - weather.now.grey) : 0;
    u.uEV.value = light.ev / 256; u.uNight.value = light.night; u.uGrey.value = weather.now.grey; u.uGreyCol.value.fromArray(light.grey).divideScalar(Math.PI); u.uGround.value.fromArray(light.bounce); const sd = 420 * weather.now.sun; u.uSunDisc.value.set(light.disc[0] * sd, light.disc[1] * sd, light.disc[2] * sd); u.uSunReal.value.copy(light.sun); u.uDisc.value.set(.0072 + .0036 * light.mood, 1 - .95 * light.mood); u.uMoonDir.value.copy(light.moon); u.uMoonCol.value.set(1.5, 1.45, 1.35); const n = light.night; u.uNightTop.value.set(.0045 * n, .0085 * n, .021 * n); u.uNightLow.value.set(.011 * n, .015 * n, .026 * n); u.uGlow.value.set(.05 * n, .034 * n, .021 * n);
    stars.makeRotationAxis(poleAxis, starAngle(tod)); u.uStars.value.setFromMatrix4(stars);
    const cu = clouds.u, cl = clouds.live; cl.uSunCol.fromArray(light.cloudSun); cl.uHighCol.fromArray(light.highSun); cl.uSkyTop.fromArray(light.cloudTop); cl.uSkyLow.fromArray(light.cloudLow); cl.uGroundCol.fromArray(light.bounce); cl.uLight.copy(light.cloudDir); cl.uMidCol.fromArray(light.midSun); cl.uCover = Math.max(0, weather.now.cover + eve.cover * dry); cl.uBurn = eve.burn * dry; cl.uCirrus = eve.cirrus; cl.uFlat = weather.now.flat; const w = uniforms.uWind.value, km = g.time.dt * .011; cu.uWindPos.value.x -= w.x * km; cu.uWindPos.value.y -= w.z * km;
    const tint = post.finish.mat.uniforms.uTint.value; tint.set(1 + .06 * light.golden - .15 * light.dusk, 1 - .012 * light.golden + .015 * light.dusk, 1 - .05 * light.golden); if (interior) tint.set(1, 1, 1); post.finish.mat.uniforms.uExposure.value = interior ? 1.5 : 1.5 + .2 * light.golden - .17 * light.mood + .75 * light.night; const md = interior ? 0 : light.mood * (1 - weather.now.grey), fu = post.finish.mat.uniforms; post.mood = md; post.pop = interior ? 0 : tune.pop * Math.min(1, Math.max(0, (light.sun.y - .2) / .3)) * (1 - .8 * weather.now.grey); fu.uLift.value.set(-.008 * md, .001 * md, .022 * md); fu.uGain.value.set(1 + .03 * md, 1 - .004 * md, 1 - .05 * md); /* shadows lean to blue, lights to gold */ g.scene.environmentIntensity = interior ? 1 : 1 + tune.fill * (1 - weather.now.grey) + tune.fillNight * light.night + light.flash * 5; const de = weather.now.dapple; setEnv(E.cloud, cu.uWindPos.value.x * 1000, cu.uWindPos.value.y * 1000, 1 / 620, de * (light.sun.y > .02 ? 1 : 0)); setEnv(E.cloud2, .66 - .3 * weather.now.cover, .8 - .3 * weather.now.cover, 0, 0);
    const ad = post.finish.adapt; ad.u.uKey.value = interior ? tune.keyIn : tune.key + (tune.keyNight - tune.key) * light.night; ad.u.uRange.value.y = interior ? tune.open : tune.open + (tune.openNight - tune.open) * light.night; if (jump) ad.snap = true;
    clouds.tick(jump); u.tClouds.value = clouds.newest; u.tCloudsOld.value = clouds.older; u.uCloudMix.value = clouds.mix; u.uCloudGain.value.copy(clouds.gain); u.uCloudGainOld.value.copy(clouds.gainOld); u.uCloudOn.value = 1;
    if (jump || g.time.now - lastEnv > 1.5) { lastEnv = g.time.now; ibl.request(); } if (ibl.tick(jump || !env.envMap)) { env.envMap = ibl.texture; if (!interior) g.scene.environment = env.envMap; } jump = false;
  };
  // Things that move on their own, nearest first, so anti-aliasing and motion blur follow them.
  const pool: Mover[] = Array.from({ length: MOVERS }, () => ({ object: g.scene, half: new THREE.Vector3(), mid: new THREE.Vector3() })), near: { o: THREE.Object3D; d: number; w: number; h: number; l: number }[] = [];
  const pickMovers = () => {
    near.length = 0; const c = g.camera.position, add = (o: THREE.Object3D, l: number, h: number, w: number) => { const e = o.matrixWorld.elements, dx = e[12] - c.x, dy = e[13] - c.y, dz = e[14] - c.z, d = dx * dx + dy * dy + dz * dz; if (d < 3600) near.push({ o, d, l, h, w }); };
    for (const v of g.vehicles.all) add(v.object, v.spec.size[0], v.spec.size[1], v.spec.size[2]); for (const p of g.characters.all) if (!p.vehicle) add(p.object, .9, 1.95, .9); for (const b of (g as { wildlife?: { movers?: { object: THREE.Object3D; l: number; h: number; w: number }[] } }).wildlife?.movers ?? []) add(b.object, b.l, b.h, b.w); near.sort((a, b) => a.d - b.d); post.movers.length = 0;
    for (let i = 0; i < Math.min(MOVERS, near.length); i++) { const n = near[i], m = pool[i]; m.object = n.o; const lift = n.l > 2 ? .14 : Math.min(.06, n.h * .12), pad = Math.min(.1, .03 + n.l * .1); /* stay clear of the ground, or the pavement would be dragged along; small birds get a tight box */ m.half.set(n.l / 2 + pad, (n.h + .08 - lift) / 2, n.w / 2 + pad); m.mid.set(0, (n.h + .08 + lift) / 2, 0); post.movers.push(m); }
  };
  return {
    id: 'env',
    init() {
      if (!gpu) return; const r = g.renderer; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
      sun = new WorldSun(tier.shadow); shadow = sun.shadow; shadow.tune[2].r = tier.far; if (!tier.contact) shadow.tune.forEach(t => (t.soft = 0)); shadow.wrap(r); shadow.world = g.scene; patchBatches(); g.scene.add(sun); sky = new Sky(light.atm); g.scene.add(sky.dome); g.scene.fog = new THREE.Fog(0xb8c8d8, 200, 1400); g.scene.background = null; ibl = new SkyLight(r, sky.envScene); clouds = new Clouds(r, tier.clouds, tier.cloudFrames, tier.cloudSteps, 6); post = new Post(r, g.scene, g.camera, tier); rain = new RainPass(g.camera, shadow, tier.drops, tier.splashes, (x, z) => g.physics.groundY(x, z, g.camera.position.y + 2)); post.addRain(rain);
      // Runs twice: the first time it only starts all programs, so that they are built together (core/shaders.ts).
      const first = (dry: boolean) => { jump = true; setEnv(E.misc, 0, g.time.now, 0, tier.taps); relight(); room = bakeIndoor(ibl.pmrem, dry) ?? room; g.camera.updateMatrixWorld(); shadow.plan(g.camera); post.warm(); }, gate = (g as { shaders?: { prepare(f: (dry: boolean) => void): Promise<void> } }).shaders;
      const rest = () => { if (params.has('envdbg')) (globalThis as any).__env = { post, light, shadow, weather, clouds, sky, pace, rain, tune, auto, feed: feeding, lod: () => ENV[E.misc * 4 + 2] };
      (g.env as { sceneTarget?: unknown }).sceneTarget = post.composer.inputBuffer; /* what the main scene is drawn into, for core/shaders.ts */ g.render = dt => { if (quality !== g.settings.quality) retier(); const c = g.camera.position, step = seen.distanceTo(c); if (step > 60) pace.pause(4); fast += ((step < 4 * dt ? 0 : 1) - fast) * .2; const less = thrift(g); post.finish.glow(less.glow); shadow.tune[0].every = fast > .5 ? less.shadowFast : less.shadow; shadow.tune[1].every = less.shadowMid + (pace.cut > 0 ? 1 : 0); /* quick cars would drag their shadow */ seen.copy(c); if (pace.frame(dt)) trim(); relight(); if (interior) ENV[3] = 0; ENV[E.misc * 4 + 1] = g.time.now; g.camera.updateMatrixWorld(); shadow.plan(g.camera); ENV[E.misc * 4] = (g.time.frame % 64) * .618034 % 1; ENV[E.frame * 4] = g.time.frame % 64; pickMovers(); rain.step(g.time.dt, interior ? 0 : weather.now.rain, uniforms.uWind.value); const rt = .55 / Math.PI + light.night * .03; rain.u.uTone.value.set(light.sky[0] * rt + .02, light.sky[1] * rt + .022, light.sky[2] * rt + .026); post.shaftPass.sun.copy(light.sun); post.shaftPass.power = interior ? 0 : .16 * weather.now.sun * Math.min(1, light.intensity) * (light.sun.y > -.02 ? 1 : 0); post.render(dt, g.time.now); if (auto?.tick(again)) pace.pause(1); else auto?.play(pace.stuck, again); };
      };
      if (gate) return gate.prepare(first).then(rest); first(false); rest();
    },
    update: advance,
  };
};
export default factory;
