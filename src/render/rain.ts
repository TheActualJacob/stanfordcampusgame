import * as THREE from 'three'; import { Pass } from 'postprocessing'; import type { CascadedShadow } from './sunlight';
/**
 * Rain drawn after the temporal filter (which would average fast streaks away) into a half-size layer that the finish pass lays over the picture.
 * Drops respect scene depth and a top-down cover map, so it stays dry under arcades, trees and awnings.
 */
const COMMON = /* glsl */`
uniform highp sampler2DShadow tCover; uniform mat4 uCover; uniform float uCoverOn;
float openSky( vec3 p ) { if ( uCoverOn < .5 ) return 1.; vec3 c = ( uCover * vec4( p, 1. ) ).xyz; if ( c.x < .505 || c.y < .505 || c.x > .995 || c.y > .995 ) return 1.; return textureLod( tCover, vec3( c.xy, c.z - .0012 ), 0. ); }`;
const STREAK_V = /* glsl */`
attribute vec4 seed; uniform vec3 uFall, uEyeVel; uniform float uClock, uAmount; varying float vA; varying vec2 vQ; varying float vDepth;
${COMMON}
void main() {
	bool wide = seed.w > .6; float box = wide ? 74. : 24., k = wide ? 2.1 : 1.; vec3 size = vec3( box, box * .7, box );
	vec3 speed = uFall * ( .85 + .3 * seed.w ), p = seed.xyz * size + speed * uClock - cameraPosition; p = mod( p, size ) - size * vec3( .5, .42, .5 ); vec3 at = p + cameraPosition;
	vec3 rel = speed - uEyeVel, dir = normalize( rel ), side = normalize( cross( dir, normalize( p ) ) ); float dist = length( p ), len = min( length( rel ) * .021, 1.1 ) * k, w = max( .003 * k, dist * .00155 );
	len *= .3 + .7 * smoothstep( 1., 6., dist ); // a drop next to the lens is a blur, not a streak
	at += dir * position.y * len + side * position.x * w; vQ = position.xy; vDepth = dist; float edge = smoothstep( box * .5, box * .34, length( p.xz ) ) * smoothstep( 1.1, 3.2, dist );
	vA = edge * openSky( at ) * step( fract( seed.w * 7.31 + seed.x ), uAmount ) * ( wide ? .2 : .3 ); gl_Position = vA > .001 ? projectionMatrix * viewMatrix * vec4( at, 1. ) : vec4( 2., 2., 2., 1. );
}`;
const STREAK_F = /* glsl */`
uniform highp sampler2D tDepth; uniform vec2 uRes; uniform vec3 uTone; varying float vA; varying vec2 vQ; varying float vDepth;
void main() { float d = texture2D( tDepth, gl_FragCoord.xy / uRes ).r; if ( gl_FragCoord.z > d ) discard; float a = vA * ( 1. - abs( vQ.x ) * .8 ) * smoothstep( -1., -.4, vQ.y ) * smoothstep( 1., .5, vQ.y ); gl_FragColor = vec4( uTone * a, a * .55 ); }`;
const SPLASH_V = /* glsl */`
attribute vec4 spot; uniform float uClock; varying vec2 vQ; varying float vT, vA;
${COMMON}
void main() {
	float t = ( uClock - spot.w ) / .32; vT = t; vec3 p = spot.xyz; float d = distance( p, cameraPosition ), s = .034 * ( .6 + t ) * ( 1. + d * .035 ); bool crown = position.z > .5; vA = t >= 0. && t < 1. ? openSky( p + vec3( 0., .25, 0. ) ) * smoothstep( 26., 14., d ) : 0.;
	vec3 r = normalize( vec3( viewMatrix[0][0], 0., viewMatrix[2][0] ) ); if ( crown ) p += r * position.x * s * .9 + vec3( 0., ( position.y * .5 + .5 ) * s * 1.7, 0. ); else p += vec3( position.x, .012, position.y ) * s * 1.7; vQ = position.xy + vec2( crown ? 4. : 0., 0. );
	gl_Position = vA > 0. ? projectionMatrix * viewMatrix * vec4( p, 1. ) : vec4( 2., 2., 2., 1. );
}`;
const SPLASH_F = /* glsl */`
uniform highp sampler2D tDepth; uniform vec2 uRes; uniform vec3 uTone; varying vec2 vQ; varying float vT, vA;
void main() {
	float d = texture2D( tDepth, gl_FragCoord.xy / uRes ).r; if ( gl_FragCoord.z > d + .00002 ) discard; float a;
	if ( vQ.x > 2. ) { // four droplets thrown up and out on little arcs
		vec2 q = vec2( vQ.x - 4., vQ.y * .5 + .5 ); a = 0.; for ( int i = 0; i < 4; i ++ ) { float s = float( i ) / 3. * 2. - 1., v = .55 + .45 * fract( float( i ) * 5.37 + .3 ); vec2 c = vec2( s * vT * .85, v * 3.4 * vT * ( 1. - vT ) + .04 ); a += smoothstep( .13, .03, length( ( q - c ) * vec2( 1., .8 ) ) ); }
	} else { float r = length( vQ ); a = smoothstep( .14, 0., abs( r - .2 - .65 * vT ) ) * .26; }
	a *= vA * ( 1. - vT ) * .6; if ( a < .004 ) discard; gl_FragColor = vec4( uTone * a, a * .5 );
}`;
export class RainPass extends Pass {
  target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  private world = new THREE.Scene(); u: Record<string, THREE.IUniform>; private spots: THREE.InstancedBufferAttribute; private next = 0; private clock = 0; private eye = new THREE.Vector3(); private vel = new THREE.Vector3(); private streaks: THREE.InstancedBufferGeometry; private due = 0; amount = 0;
  constructor(private cam: THREE.PerspectiveCamera, private shadow: CascadedShadow, drops: number, private splashes: number, private groundAt: (x: number, z: number) => number | null) {
    super('RainPass'); this.needsSwap = false; /* depth comes from Post.addRain; asking the composer for it would bring its extra copies back */ const v = (value: unknown) => ({ value });
    this.u = { tCover: v(null), uCover: v(shadow.coverMatrix), uCoverOn: v(0), uFall: v(new THREE.Vector3(1, -9, 0)), uEyeVel: v(this.vel), uClock: v(0), uAmount: v(0), tDepth: v(null), uRes: v(new THREE.Vector2()), uTone: v(new THREE.Vector3(1, 1, 1)) };
    const quad = (extra = false) => { const g = new THREE.InstancedBufferGeometry(), p = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], i = [0, 1, 2, 0, 2, 3]; if (extra) { p.push(-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1); i.push(4, 5, 6, 4, 6, 7); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); return g; };
    const mat = (vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.streaks = quad(); const s = new Float32Array(drops * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); this.streaks.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); this.streaks.instanceCount = drops; const a = new THREE.Mesh(this.streaks, mat(STREAK_V, STREAK_F));
    const sg = quad(true); this.spots = new THREE.InstancedBufferAttribute(new Float32Array(splashes * 4).fill(-99), 4); this.spots.setUsage(THREE.DynamicDrawUsage); sg.setAttribute('spot', this.spots); sg.instanceCount = splashes; const b = new THREE.Mesh(sg, mat(SPLASH_V, SPLASH_F)); a.frustumCulled = b.frustumCulled = false; this.world.add(a, b);
  }
  setSize(w: number, h: number) { const x = Math.max(1, w >> 1), y = Math.max(1, h >> 1); this.target.setSize(x, y); this.u.uRes.value.set(x, y); }
  setDepthTexture(t: THREE.Texture) { this.u.tDepth.value = t; }
  /** Once per frame: keep splashes landing around the camera. */
  step(dt: number, amount: number, wind: THREE.Vector3) {
    this.amount = amount; this.enabled = amount > .01; this.shadow.cover = this.enabled; if (!this.enabled) return; this.clock += dt; const e = this.cam.matrixWorld.elements, x = e[12], y = e[13], z = e[14]; if (dt > 0) { this.vel.set((x - this.eye.x) / dt, (y - this.eye.y) / dt, (z - this.eye.z) / dt); if (this.vel.lengthSq() > 3600) this.vel.set(0, 0, 0); } this.eye.set(x, y, z);
    this.u.uClock.value = this.clock; this.u.uAmount.value = amount; this.u.uFall.value.set(wind.x * 1.1, -9.2, wind.z * 1.1); this.u.tCover.value = this.shadow.map.depthTexture; this.u.uCoverOn.value = 1;
    this.due = Math.min(24, this.due + dt / .36 * this.splashes * amount); const a = this.spots.array as Float32Array, fx = -e[8], fz = -e[10], l = Math.hypot(fx, fz) || 1; let changed = false;
    while (this.due >= 1) { this.due--; const r = 1 + 21 * Math.random() ** 1.3, t = Math.atan2(fz / l, fx / l) + (Math.random() - .5) * 2.2, px = x + Math.cos(t) * r, pz = z + Math.sin(t) * r, gy = this.groundAt(px, pz); if (gy === null || Math.abs(gy - y) > 14) continue; const i = this.next++ % this.splashes * 4; a[i] = px; a[i + 1] = gy; a[i + 2] = pz; a[i + 3] = this.clock + Math.random() * .03; changed = true; } if (changed) this.spots.needsUpdate = true;
  }
  render(r: THREE.WebGLRenderer) { const old = r.getClearAlpha(), ac = r.autoClear; r.setRenderTarget(this.target); r.setClearAlpha(0); r.clear(true, false, false); r.autoClear = false; r.render(this.world, this.cam); r.autoClear = ac; r.setClearAlpha(old); }
}
