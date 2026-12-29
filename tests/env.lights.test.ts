/** Lamps and headlights cost nothing while they are dark. */
import { expect, it } from 'vitest'; import * as THREE from 'three'; import { skipDarkLights } from '../src/render/chunks';
const src = (THREE.ShaderChunk as any).lights_fragment_begin as string, count = (s: string, c: string) => s.split(c).length - 1;
it('skips dark point and spot lights and leaves every other light alone', () => {
  const C = { lights_fragment_begin: src }; expect(skipDarkLights(C)).toBe(true); const out = C.lights_fragment_begin; expect(count(out, 'if ( directLight.visible ) RE_Direct')).toBe(2); expect(count(out, '{')).toBe(count(out, '}'));
  const plain = out.replace(/ \/\* dark lamps \*\/ if \( (point|spot)Light\.color\.r \+ \1Light\.color\.g \+ \1Light\.color\.b > 0\. \) \{/g, '').replaceAll('if ( directLight.visible ) RE_Direct', 'RE_Direct').replaceAll('reflectedLight ); }', 'reflectedLight );'); expect(plain).toBe(src); skipDarkLights(C); expect(C.lights_fragment_begin).toBe(out);
});
it('keeps its hands off a chunk it does not recognise', () => { const C = { lights_fragment_begin: 'something else' }; expect(skipDarkLights(C)).toBe(false); expect(C.lights_fragment_begin).toBe('something else'); });
