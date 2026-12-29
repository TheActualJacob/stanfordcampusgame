/** A single person for menus and shops: own small textures, animates itself while something renders it (any renderer, any scene). */
import * as THREE from 'three';
import { Animator, type Drive } from '../anim/animator';
import { lookOf, traits } from '../looks';
import { BONES } from '../rig/skeleton';
import type { ClipBank } from '../rig/pack';
import type { Crowd } from './crowd';
import { dress, INST, type Uniforms } from './shader';

export function preview(crowd: Crowd, bank: () => ClipBank | null, look: string): THREE.Object3D {
  const root = new THREE.Group(), l = lookOf(look); root.name = 'preview ' + l.id; root.userData.look = l.id; root.userData.ready = false;
  void crowd.load(l.base).then(m => {
    const b = bank(); if (!m || !b) return; const W = BONES * 3, bones = new Float32Array(W * 4), inst = new Float32Array(INST * 4), tex = (a: Float32Array, w: number) => { const t = new THREE.DataTexture(a, w, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }, tb = tex(bones, W), ti = tex(inst, INST), t = traits(l, .42);
    inst.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0], 0); inst.set(t.tints, 16); const slot = new THREE.InstancedBufferAttribute(new Float32Array([0]), 1), anim = new Animator(m.rest, b, .42), drive: Drive = { x: 0, y: 0, z: 0, h: 0, vf: 0, vr: 0, vy: 0, yawRate: 0, grounded: true, crouch: false, swimming: false, air: 0, aimPitch: 0, look: null, scale: 1, vehicle: null, seat: 0, enter: 1, fit: 1, door: new THREE.Vector3(), loose: true }; let last = 0;
    const tick = () => { const now = performance.now() / 1000; if (now - last < .008) return; const dt = last ? Math.min(.05, now - last) : .016; last = now; anim.update(dt, drive, 0, { floor: () => 0, step() {} }); anim.write(bones, 0, 0); tb.needsUpdate = true; }; tick(); last = 0;
    const add = (src: THREE.BufferGeometry, mat: THREE.Material, part: 'solid' | 'cards' | 'fringe', shade: boolean) => { const geo = new THREE.InstancedBufferGeometry(); for (const k in src.attributes) if (k !== 'aSlot') geo.setAttribute(k, src.attributes[k]); geo.setAttribute('aSlot', slot); geo.setIndex(src.index); geo.setDrawRange(src.drawRange.start, src.drawRange.count); geo.instanceCount = 1; const u: Uniforms = { ...m.u, uBones: { value: tb }, uInst: { value: ti }, uWetness: { value: 0 } }; if (part !== 'solid') u.uCol = m.hair; const c = mat.clone(); c.onBeforeCompile = () => {}; dress(c, part, u); const o = new THREE.Mesh(geo, c); o.frustumCulled = false; o.receiveShadow = true; if (shade) { o.castShadow = true; o.customDepthMaterial = dress(new THREE.MeshDepthMaterial({ side: part === 'solid' ? THREE.FrontSide : THREE.DoubleSide }), part, u, true); } o.onBeforeRender = tick; if (part === 'fringe') o.renderOrder = -1; root.add(o); };
    add(m.geo[0].solid, m.solid, 'solid', true); if (m.geo[0].cards && m.cards) { add(m.geo[0].cards, m.cards, 'cards', true); add(m.geo[0].cards, m.fringe!, 'fringe', false); } root.userData.ready = true; root.userData.play = (a: Parameters<Animator['play']>[0]) => anim.play(a, undefined, 1);
  });
  return root;
}
