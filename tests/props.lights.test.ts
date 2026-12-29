/** Drawing: nothing is drawn with another system's shader. Dark lamps are skipped in src/render/chunks.ts, see env.lights. */
import { describe, expect, it } from 'vitest'; import * as THREE from 'three'; import { Lights, type LampAt } from '../src/world/props/lights'; import { Batch } from '../src/world/props/batch';
it('names the light pool material and never nests vColor, a vec4 in this three version, in another vec4', () => {
  const g = { scene: new THREE.Scene(), env: { uniforms: { uNight: { value: 1 }, uWet: { value: 0 } } } } as any, m = new Lights(g, 0).material(); expect(m.name).toBe('props.pool');
  const s: any = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }; m.onBeforeCompile(s, null as any); expect(s.fragmentShader).toContain('gl_FragColor = vec4( vColor.rgb'); expect(s.fragmentShader).not.toMatch(/vec4\( *vColor(?!\.rgb)/);
});
it('draws only while its own shader is bound, because core/shaders.ts leaves out draws whose shader is still being built', () => {
  const mine = {}, other = {}, mat = {}; let bound: object = other, drawn = 0; const gl = { CURRENT_PROGRAM: 1, getParameter: () => bound, getUniformLocation: () => ({}), uniform1i() {} };
  const r = { getContext: () => gl, properties: { get: () => ({ currentProgram: { program: mine } }) }, extensions: { get: () => ({ multiDrawElementsInstancedWEBGL: () => drawn++ }) }, info: { render: { triangles: 0 } } };
  const b = Object.assign(Object.create(Batch.prototype), { lists: [{ n: 1, counts: [3], offs: [0], insts: [1], tris: 1 }], uloc: new Map() }); b.draw(r, 0, mat); expect(drawn).toBe(0); bound = mine; b.draw(r, 0, mat); expect(drawn).toBe(1);
});

describe('overlapping pools of light', () => {
  const lamp = (x: number, power = 1): LampAt => ({ x, y: 5, z: 0, r: 10, power, warm: 0, on: true, cd: 20 });
  it('leave a lone lamp alone and never multiply to more than the lamps together', () => {
    const one = lamp(0); expect(Lights.share(one, [one, lamp(40)], 19)).toBe(1);
    for (const n of [2, 3, 5]) { const all = Array.from({ length: n }, () => lamp(0)), k = Lights.share(all[0], all, 19); expect(k).toBeLessThan(1); expect(Math.pow(1 + 19 * k, n)).toBeCloseTo(1 + 19 * n, 0); }
    const pair = [lamp(0), lamp(6)], near = Lights.share(pair[0], pair, 19); expect(near).toBeGreaterThan(Lights.share(pair[0], [pair[0], lamp(1)], 19)); expect(near).toBeLessThan(1);
  });
});
