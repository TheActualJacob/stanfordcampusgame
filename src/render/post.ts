import * as THREE from 'three'; import { EffectComposer, MipmapBlurPass, Pass, RenderPass } from 'postprocessing'; import { N8AOPostPass } from 'n8ao'; import type { Tier } from './quality'; import { TemporalPass, type Mover } from './temporal'; import { Shafts } from './shafts'; import { Adaptation } from './adapt'; import { CUT, E, ENV } from './chunks'; import { CUTS } from './pace'; import type { RainPass } from './rain'; import { done as batchesDone } from './batches';
const TRI = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 1., 1. ); }`;

/** Everything that turns scene light into a picture, in one full-screen draw: bloom, exposure, AgX with a warm film look, grade, vignette, grain. */
const FINISH = /* glsl */`
varying vec2 vUv; uniform sampler2D tScene, tBloom, tShafts, tVel, tRain, tAdapt; uniform float uRain; uniform vec3 uShaftCol; uniform float uShutter; uniform vec2 uPx; uniform vec4 uMilk; uniform float uPop; uniform float uExposure, uBloom, uTime, uSharp, uSat, uContrast, uVignette, uGrain, uFlash, uFade, uSpeed, uMono; uniform vec3 uTint, uLift, uGain; uniform vec4 uLook;
const mat3 IN = mat3( .856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859 );
const mat3 OUT = mat3( 1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405 );
const mat3 TO2020 = mat3( .6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956 );
const mat3 TO709 = mat3( 1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187 );
vec3 curve( vec3 x ) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232; }
float luma( vec3 c ) { return dot( c, vec3( .2126, .7152, .0722 ) ); }
vec3 film( vec3 c ) {
	c = IN * ( TO2020 * max( c, vec3( 0. ) ) ); c = clamp( ( log2( max( c, 1e-10 ) ) + 12.47393 ) / 16.5, 0., 1. ); c = curve( c );
	// Look: contrast about mid grey, then saturation, in the log-ish display space.
	c = pow( max( c, 0. ), vec3( uContrast ) ) * uGain + uLift; float l = luma( c ); c = l + uSat * ( c - l ); c = OUT * c; return clamp( TO709 * pow( max( c, 0. ), vec3( 2.2 ) ), 0., 1. );
}
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec3 tap( vec2 uv ) { return texture2D( tScene, uv ).rgb; }
void main() {
	vec2 q = vUv - .5; vec3 c = tap( vUv ); bool still = uSpeed <= .001;
	if ( uSpeed > .001 ) { vec2 s = q * dot( q, q ) * uSpeed; c = vec3( 0. ); for ( int i = 0; i < 8; i ++ ) { float f = ( float( i ) + hash( gl_FragCoord.xy ) ) / 8.; vec2 u = vUv - s * f * .35; c += vec3( tap( u + s * .02 ).r, tap( u ).g, tap( u - s * .02 ).b ); } c /= 8.; }
	if ( uShutter > 0. ) { vec2 v = texture2D( tVel, vUv ).xy; float run = smoothstep( .007, .026, length( v * vec2( uPx.y / uPx.x, 1. ) ) ); v *= uShutter * run; /* driving only: at walking pace and slow turns the picture stays sharp */ float px = length( v / uPx ); if ( px > 1.5 ) { still = false; v *= min( 1., .016 / ( px * uPx.y ) ); float j = hash( gl_FragCoord.xy + 3.7 ), w = 1.; for ( int i = 0; i < 8; i ++ ) { vec2 u = vUv + v * ( ( float( i ) + j ) / 8. - .5 ); vec2 sv = texture2D( tVel, u ).xy * uShutter * run; float k = smoothstep( .25, .7, length( sv / uPx ) / px ); c += tap( u ) * k; w += k; } c /= w; } }
	if ( still && uSharp > 0. ) { // contrast-adaptive: strong on soft texture, gentle where edges are already crisp
		vec3 k0 = c / ( 1. + c ), a = tap( vUv + vec2( uPx.x, 0. ) ), b = tap( vUv - vec2( uPx.x, 0. ) ), e = tap( vUv + vec2( 0., uPx.y ) ), g = tap( vUv - vec2( 0., uPx.y ) ); a /= 1. + a; b /= 1. + b; e /= 1. + e; g /= 1. + g;
		float hi = max( luma( k0 ), max( max( luma( a ), luma( b ) ), max( luma( e ), luma( g ) ) ) ), lo = min( luma( k0 ), min( min( luma( a ), luma( b ) ), min( luma( e ), luma( g ) ) ) ), amp = sqrt( clamp( min( lo, 1. - hi ) / max( hi, 1e-4 ), 0., 1. ) ), wt = - amp * uSharp;
		vec3 k1 = clamp( ( k0 + wt * ( a + b + e + g ) ) / ( 1. + 4. * wt ), 0., .999 ); c = k1 / ( 1. - k1 ); }
	if ( uRain > 0. ) { vec4 w = texture2D( tRain, vUv ); c = c * ( 1. - w.a ) + w.rgb; }
	vec3 b = texture2D( tBloom, vUv ).rgb; c = mix( c, b, uBloom ) + b * uBloom * .35; if ( uShaftCol.x > 0. ) c += min( texture2D( tShafts, vUv ).rgb, vec3( 64. ) ) * uShaftCol; // the texture is not redrawn while the sun is behind the camera, and 0 * NaN is NaN
	c *= uExposure * uTint * texelFetch( tAdapt, ivec2( 0 ), 0 ).r; c += uFlash; float vig = 1. - uVignette * smoothstep( .16, .62, dot( q, q ) * 1.25 ); c *= vig; c = film( c );
	float l = luma( c ); c = mix( c, vec3( l ), uMono ); c = mix( c, c * uLook.rgb + uLook.rgb * l * .25, uLook.a ); c *= 1. - uFade;
	if ( uMilk.a > 0. ) c = 1. - ( 1. - c ) * ( 1. - uMilk.rgb * uMilk.a * mix( .15, 1., smoothstep( .04, .5, dot( q, q ) * 1.25 ) ) ); // pale veil, denser towards the edges
	c = mix( c * 12.92, 1.055 * pow( max( c, 1e-6 ), vec3( 1. / 2.4 ) ) - .055, step( .0031308, c ) );
	// Midday sun: lift what is brighter than mid grey, so white clouds and concrete in the sun are white. Shadows and middle tones stay.
	if ( uPop > 0. ) { float v = luma( c ), t = clamp( ( v - .4 ) / .6, 0., 1. ), up = .4 + .6 * ( 1. - pow( 1. - t, 1. + uPop ) ); c = min( c * mix( 1., up / max( v, .01 ), smoothstep( .4, .5, v ) ), vec3( 1. ) ); }
	c += ( hash( gl_FragCoord.xy + fract( uTime ) * 91.7 ) + hash( gl_FragCoord.yx + fract( uTime * 1.3 ) * 47.1 ) - 1. ) * ( uGrain * ( 1. - l * .7 ) + 1. / 255. );
	gl_FragColor = vec4( c, 1. );
}`;

export class FinishPass extends Pass {
  mat: THREE.ShaderMaterial; blur = new MipmapBlurPass(); adapt = new Adaptation(); dt = 0; /** read from here instead of the composer buffer */ source: (() => THREE.WebGLRenderTarget) | null = null;
  constructor() {
    super('FinishPass'); const u = (v: unknown) => ({ value: v }); this.blur.levels = 7; this.blur.radius = .8;
    this.mat = new THREE.ShaderMaterial({ vertexShader: TRI, fragmentShader: FINISH, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tScene: u(null), tBloom: u(null), tShafts: u(null), tVel: u(null), tRain: u(null), tAdapt: u(null), uRain: u(0), uShaftCol: u(new THREE.Vector3()), uShutter: u(0), uPx: u(new THREE.Vector2()), uExposure: u(1.5), uBloom: u(.05), uTime: u(0), uSharp: u(0), uSat: u(1.3), uContrast: u(1.24), uVignette: u(.32), uGrain: u(.012), uFlash: u(0), uPop: u(0), uFade: u(0), uSpeed: u(0), uMono: u(0), uTint: u(new THREE.Vector3(1, 1, 1)), uLift: u(new THREE.Vector3()), uGain: u(new THREE.Vector3(1, 1, 1)), uLook: u(new THREE.Vector4(1, 1, 1, 0)), uMilk: u(new THREE.Vector4(1, 1, 1, 0)) } }); this.fullscreenMaterial = this.mat;
  }
  initialize(r: THREE.WebGLRenderer, alpha: boolean, type: number) {
    this.blur.initialize(r, alpha, type); if (!r.extensions.has('EXT_color_buffer_float')) return; const b = this.blur as any; // blurred light has no alpha and hides coarse steps, so half the bytes do
    for (const t of [...b.downsamplingMipmaps, ...b.upsamplingMipmaps]) { t.texture.format = THREE.RGBFormat; t.texture.type = THREE.UnsignedInt101111Type; }
  }
  setSize() {}
  /** How many sizes of glow are drawn. */ glow(n: number) { if (this.blur.levels !== n) this.blur.levels = n; }
  /** Bloom works at scene size; everything else in the finish at output size. */
  fit(w: number, h: number, sw: number, sh: number) { this.blur.setSize(sw, sh); this.mat.uniforms.uPx.value.set(1 / w, 1 / h); }
  render(r: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget | null, output: THREE.WebGLRenderTarget | null) {
    const from = this.source?.() ?? input!; this.blur.render(r, from, null as any); const u = this.mat.uniforms, small = (this.blur as any).downsamplingMipmaps as THREE.WebGLRenderTarget[]; this.adapt.render(r, small[Math.min(4, small.length - 1)].texture, this.dt); u.tAdapt.value = this.adapt.target.texture; u.tScene.value = from.texture; u.tVel.value = from.textures[1]; u.tBloom.value = this.blur.texture; r.setRenderTarget(this.renderToScreen ? null : output); r.render(this.scene, this.camera);
  }
}
/** Shafts need the finished scene and its depth, so they run as a pass between the temporal filter and the finish. */
class ShaftPass extends Pass {
  shafts = new Shafts(); depth: THREE.Texture | null = null; sun = new THREE.Vector3(0, 1, 0); power = 0; source: (() => THREE.WebGLRenderTarget) | null = null; /** draw even with no sun in view */ force = false;
  constructor(private cam: THREE.PerspectiveCamera, private finish: FinishPass) { super('ShaftPass'); this.needsSwap = false; this.needsDepthTexture = true; }
  setDepthTexture(t: THREE.Texture) { this.depth = t; } setSize(w: number, h: number) { this.shafts.setSize(w, h); }
  render(r: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget | null) { this.shafts.render(r, (this.source?.() ?? input!).texture, this.depth!, this.cam, this.sun, this.power, this.force); this.finish.mat.uniforms.tShafts.value = this.shafts.texture; const k = this.shafts.strength; this.finish.mat.uniforms.uShaftCol.value.setScalar(k > .002 ? k : 0); }
}
/** Full-screen looks other systems can switch on by name. */
export interface Look { mono: number; tint: [number, number, number, number]; vignette: number; speed: number; sat: number; fade: number; contrast: number; /** bloom */ glow: number; /** pale veil over the picture: colour and strength */ milk: [number, number, number, number] }
const PLAIN: Look = { mono: 0, tint: [1, 1, 1, 0], vignette: .3, speed: 0, sat: 1.3, fade: 0, contrast: 1.19, glow: .05, milk: [1, 1, 1, 0] };
const LOOKS: Record<string, Look> = {
  // "Written up": a faded, warm holiday snap. "Wiped out": soft and dreamy. Both stay light and friendly (docs/PLAY.md).
  busted: { ...PLAIN, mono: .14, tint: [1.28, 1.06, .76, .75], vignette: .08, sat: 1.12, contrast: 1.1, glow: .08, milk: [1, .78, .46, .08] }, wasted: { ...PLAIN, tint: [1.14, 1.02, 1.12, .7], vignette: 0, speed: .1, sat: 1.28, contrast: 1.04, glow: .4, milk: [1, .84, .97, .24] },
  phone: { ...PLAIN, mono: .12, tint: [.95, .98, 1.05, .4], vignette: .62, speed: 0, sat: 1.15, fade: .16, contrast: 1.16 }, boost: { ...PLAIN, tint: [1.05, 1, .97, .3], vignette: .48, speed: 1.1, sat: 1.42, fade: 0, contrast: 1.28 },
};
export class Post {
  composer: EffectComposer; ao: any; finish = new FinishPass(); taa: TemporalPass; shaftPass: ShaftPass; private render_: RenderPass; private key = ''; private cut = 0; /** canvas and scene size in pixels */ size = { w: 1, h: 1, sw: 1, sh: 1 }; private tier: Tier; scale = 1; look: string | null = null; private cur: Look = structuredClone(PLAIN); /** strength of the sunset look, set by the hour */ mood = 0; /** lift of the lights at midday */ pop = 0; movers: Mover[] = []; rain: RainPass | null = null;
  constructor(private r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, tier: Tier) {
    this.tier = tier; r.toneMapping = THREE.NoToneMapping; this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 0 }); const c = this.composer, s = r.getDrawingBufferSize(new THREE.Vector2());
    this.render_ = new RenderPass(scene, camera); c.addPass(this.render_); this.ao = new N8AOPostPass(scene, camera, s.x, s.y); this.ao.autoDetectTransparency = false; /* or it draws everything transparent twice more */ c.addPass(this.ao); this.taa = new TemporalPass(camera); c.addPass(this.taa); this.shaftPass = new ShaftPass(camera, this.finish); c.addPass(this.shaftPass); c.addPass(this.finish); this.finish.source = this.shaftPass.source = () => this.taa.target; this.finish.renderToScreen = true; this.finish.mat.uniforms.uSharp.value = .17; this.share(); this.apply(tier);
  }
  /**
   * Fewer full-scene buffers than the libraries make by default. The composer copies depth every frame in case a pass draws into the buffer whose depth it
   * reads; none of ours does (AO writes the second buffer, everything after it has its own target), so all read the scene's own depth and the second buffer
   * needs none. AO drew into a private buffer and then copied that to the second one; now it draws there directly.
   */
  private share() {
    const c = this.composer as any, ao = this.ao; c.depthRenderTarget?.dispose(); c.depthRenderTarget = null; c.outputBuffer.depthTexture?.dispose(); c.outputBuffer.depthTexture = null; c.outputBuffer.depthBuffer = false;
    for (const p of this.composer.passes) if (p.needsDepthTexture) p.setDepthTexture(c.inputBuffer.depthTexture); ao.outputTargetInternal.dispose(); ao.outputTargetInternal = c.outputBuffer; ao.copyQuad.render = () => {};
  }
  addRain(p: RainPass) { this.rain = p; this.composer.addPass(p, this.composer.passes.indexOf(this.finish)); p.setDepthTexture((this.composer as any).inputBuffer.depthTexture); this.finish.mat.uniforms.tRain.value = p.target.texture; }
  apply(t: Tier) {
    this.tier = t; const c = this.ao.configuration, f = this.finish.mat; this.ao.autosetGamma = false; c.transparencyAware = false; c.gammaCorrection = false; c.aoRadius = 2.6; c.distanceFalloff = 1; c.intensity = 1.7; c.color = new THREE.Color(0x100d12); this.mode = ''; f.uniforms.uSharp.value = .17; this.key = '';
    this.trim(this.cut);
  }
  /** Effects given up for speed, mildest first (see Pace). Nothing here recompiles a scene material. */
  trim(cut: number) {
    this.cut = cut; const t = this.tier; this.shaftPass.enabled = t.shafts && cut < 2 && !CUT.has('shafts'); if (!this.shaftPass.enabled) this.finish.mat.uniforms.uShaftCol.value.setScalar(0); this.ao.enabled = t.ao !== null && cut <= CUTS && !CUT.has('ao'); if (t.ao) { const mode = cut > 0 ? 'Performance' : t.ao, half = t.aoHalf || cut > 0; if (this.mode !== mode + half) { this.mode = mode + half; this.ao.setQualityMode(mode); this.ao.configuration.halfRes = half; } }
  }
  private mode = '';
  /** The canvas is as sharp as the screen (within the tier's output cap); the scene is drawn at the tier's pixel budget times `scale`. */
  private fit() {
    const w = innerWidth, h = innerHeight, t = this.tier, pr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(t.out * 1e6 / (w * h))), key = [w, h, pr, t.mp, this.scale].join(); if (key === this.key) return; this.key = key; const r = this.r; if (Math.abs(r.getPixelRatio() - pr) > 1e-4) r.setPixelRatio(pr); r.setSize(w, h, false);
    const W = r.domElement.width, H = r.domElement.height, k = Math.min(1, Math.sqrt(t.mp * 1e6 / (W * H))) * this.scale, sw = Math.max(64, Math.round(W * k)), sh = Math.max(64, Math.round(H * k)), c = this.composer as any; this.size = { w: W, h: H, sw, sh };
    c.inputBuffer.setSize(sw, sh); c.outputBuffer.setSize(sw, sh); for (const p of [this.render_, this.ao, this.shaftPass, this.rain]) p?.setSize(sw, sh); this.taa.fit(W, H, sw, sh); this.finish.fit(W, H, sw, sh);
    // Textures pick their mip level from scene pixels; bias it back to what the full-size picture needs, plus a little because frames are accumulated.
    ENV[E.misc * 4 + 2] = Math.log2(sw / W) - .35;
  }
  /** Builds all programs of the chain, rain and shafts included, by drawing one frame. Called before other systems load, when nothing else waits to be built. */
  warm() {
    const s = this.shaftPass, on = this.rain?.enabled ?? false; s.force = true; if (this.rain) this.rain.enabled = true; this.render(1 / 60, 0); s.force = false; if (this.rain) this.rain.enabled = on; this.taa.resetNext = this.finish.adapt.snap = true;
  }
  render(dt: number, now: number) {
    this.fit();
    const L = this.look ? LOOKS[this.look] ?? PLAIN : PLAIN, k = 1 - Math.exp(-dt * 5), c = this.cur, u = this.finish.mat.uniforms; for (const q of ['mono', 'vignette', 'speed', 'sat', 'fade', 'contrast', 'glow'] as const) c[q] += (L[q] - c[q]) * k; for (let i = 0; i < 4; i++) { c.tint[i] += (L.tint[i] - c.tint[i]) * k; c.milk[i] += (L.milk[i] - c.milk[i]) * k; }
    u.uMono.value = c.mono; u.uVignette.value = c.vignette; u.uSpeed.value = c.speed; u.uSat.value = c.sat + .03 * this.mood; u.uFade.value = c.fade; u.uContrast.value = c.contrast + .08 * this.mood; u.uLook.value.fromArray(c.tint); u.uPop.value = this.pop; u.uBloom.value = c.glow + .035 * this.mood; u.uMilk.value.fromArray(c.milk); if (c.milk[3] < .002) u.uMilk.value.w = 0; u.uTime.value = now; this.finish.dt = dt;
    u.uShutter.value = Math.min(1.2, .38 * (1 / 60) / Math.max(dt, .004)); this.taa.before(); this.taa.aim(this.movers); u.uRain.value = this.rain?.enabled ? 1 : 0; this.composer.render(dt); batchesDone(); this.taa.after();
  }
}
