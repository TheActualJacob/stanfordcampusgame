/** Lamps must cost nothing when they are dark. */
import { expect, it } from 'vitest'; import * as THREE from 'three'; import { Lights, skipDarkLights } from '../src/world/props/lights';
const src = (THREE.ShaderChunk as any).lights_fragment_begin as string;
it('skips dark point lights and leaves every other light alone', () => {
  const C = { lights_fragment_begin: src }; expect(skipDarkLights(C)).toBe(true); const out = C.lights_fragment_begin; expect((out.match(/if \( directLight\.visible \) RE_Direct/g) ?? []).length).toBe(1);
  const plain = out.replace(' /* dark lamps */ if ( pointLight.color.r + pointLight.color.g + pointLight.color.b > 0. ) {', '').replace('if ( directLight.visible ) RE_Direct', 'RE_Direct').replace('reflectedLight ); }', 'reflectedLight );'); expect(plain).toBe(src);
  const count = (c: string) => out.split(c).length - 1; expect(count('{')).toBe(count('}')); skipDarkLights(C); expect(C.lights_fragment_begin).toBe(out);
});
it('keeps its hands off a chunk it does not recognise', () => { const C = { lights_fragment_begin: 'something else' }; expect(skipDarkLights(C)).toBe(false); expect(C.lights_fragment_begin).toBe('something else'); });
it('names the light pool material and never nests vColor, a vec4 in this three version, in another vec4', () => {
  const g = { scene: new THREE.Scene(), env: { uniforms: { uNight: { value: 1 }, uWet: { value: 0 } } } } as any, m = new Lights(g, 0).material(); expect(m.name).toBe('props.pool');
  const s: any = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }; m.onBeforeCompile(s, null as any); expect(s.fragmentShader).toContain('gl_FragColor = vec4( vColor.rgb'); expect(s.fragmentShader).not.toMatch(/vec4\( *vColor(?!\.rgb)/);
});
