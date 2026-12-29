/** Drawing: nothing is drawn with another system's shader. Dark lamps are skipped in src/render/chunks.ts, see env.lights. */
import { expect, it } from 'vitest'; import * as THREE from 'three'; import { Lights } from '../src/world/props/lights'; import { Batch } from '../src/world/props/batch';
it('names the light pool material and never nests vColor, a vec4 in this three version, in another vec4', () => {
  const g = { scene: new THREE.Scene(), env: { uniforms: { uNight: { value: 1 }, uWet: { value: 0 } } } } as any, m = new Lights(g, 0).material(); expect(m.name).toBe('props.pool');
  const s: any = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }; m.onBeforeCompile(s, null as any); expect(s.fragmentShader).toContain('gl_FragColor = vec4( vColor.rgb'); expect(s.fragmentShader).not.toMatch(/vec4\( *vColor(?!\.rgb)/);
});
it('draws only while its own shader is bound, because core/shaders.ts leaves out draws whose shader is still being built', () => {
  const mine = {}, other = {}, mat = {}; let bound: object = other, drawn = 0; const gl = { CURRENT_PROGRAM: 1, getParameter: () => bound, getUniformLocation: () => ({}), uniform1i() {} };
  const r = { getContext: () => gl, properties: { get: () => ({ currentProgram: { program: mine } }) }, extensions: { get: () => ({ multiDrawElementsInstancedWEBGL: () => drawn++ }) }, info: { render: { triangles: 0 } } };
  const b = Object.assign(Object.create(Batch.prototype), { lists: [{ n: 1, counts: [3], offs: [0], insts: [1], tris: 1 }], uloc: new Map() }); b.draw(r, 0, mat); expect(drawn).toBe(0); bound = mine; b.draw(r, 0, mat); expect(drawn).toBe(1);
});
