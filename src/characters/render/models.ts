/** Near models: geometry, textures and materials per person, loaded on demand. */
import * as THREE from 'three';
import type { Game } from '../../core/types';
import { picture, release, squeeze } from '../../core/squeeze'; import { sendAwayArrays } from '../../core/free';
import { readPerson, type PersonData } from '../rig/pack';
import { makeRest, type Rest } from '../rig/skeleton';
import { dress, type Uniforms } from './shader';

export const DIR = 'assets/characters/';
export async function grab(g: Game, file: string): Promise<Response> { const r = await fetch(g.assets.url(DIR + file)); if (!r.ok) throw new Error(`${file} ${r.status}`); return r; }
export interface PersonModel { id: string; data: PersonData; rest: Rest; geo: { solid: THREE.BufferGeometry; cards: THREE.BufferGeometry | null }[]; u: Uniforms; hair: { value: unknown }; solid: THREE.Material; cards: THREE.Material | null; fringe: THREE.Material | null; }

/** Geometry for one level of detail; vertex buffers are shared, the instance attribute is added by whoever draws it. */
function geometry(d: PersonData, attrs: Record<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>, index: THREE.BufferAttribute, part: [number, number]) { const g = new THREE.InstancedBufferGeometry(); for (const k in attrs) g.setAttribute(k, attrs[k]); g.setIndex(index); g.setDrawRange(part[0], part[1]); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); void d; return g; }

export async function image(g: Game, file: string, srgb: boolean, half: boolean): Promise<THREE.Texture> {
  const p = await picture(g.assets.url(DIR + file)), k = half ? 1 : 0, q = squeeze(g.renderer, p.width >> k, p.height >> k, 0, { srgb, repeat: false, aniso: Math.min(8, g.assets.maxAniso), opaque: !file.endsWith('_h.webp'), name: file }); q.put(0, p); release(p); return q.texture;
}

export async function loadPerson(g: Game, id: string, shared: Uniforms, half: boolean): Promise<PersonModel> {
  const d = await readPerson(await (await grab(g, `${id}.bin`)).arrayBuffer());
  const [col, nrm, msk, hair] = await Promise.all([image(g, `${id}_c.webp`, true, half), image(g, `${id}_n.webp`, false, half), image(g, `${id}_m.webp`, false, half), d.cards ? image(g, `${id}_h.webp`, true, false) : Promise.resolve(null)]);
  const ib = new THREE.InterleavedBuffer(d.pos, 4), attrs = { position: new THREE.InterleavedBufferAttribute(ib, 3, 0, true), aKind: new THREE.InterleavedBufferAttribute(ib, 1, 3, true), normal: new THREE.BufferAttribute(d.nor, 4, true), uv: new THREE.BufferAttribute(d.uv, 2, true), aBone: new THREE.BufferAttribute(d.joints, 4), aWeight: new THREE.BufferAttribute(d.weights, 4, true) }, index = new THREE.BufferAttribute(d.index, 1);
  // the packed arrays go once the graphics chip has them; nothing else reads them
  sendAwayArrays(ib, attrs.normal, attrs.uv, attrs.aBone, attrs.aWeight, index); const none = { pos: new Uint16Array(0), nor: new Int8Array(0), uv: new Uint16Array(0), joints: new Uint8Array(0), weights: new Uint8Array(0), index: new Uint16Array(0) };
  const lod = (i: number) => ({ solid: geometry(d, attrs, index, d.parts[i * 2]), cards: d.parts[i * 2 + 1][1] ? geometry(d, attrs, index, d.parts[i * 2 + 1]) : null });
  const u: Uniforms = { ...shared, uBox: { value: d.box }, uCol: { value: col }, uNrm: { value: nrm }, uMsk: { value: msk }, uLum: { value: new THREE.Vector2(Math.max(.012, d.lum[0]), Math.max(.012, d.lum[1])) } }, uh: Uniforms = { ...u, uCol: { value: hair } };
  const std = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, ...o });
  const solid = dress(std(), 'solid', u), cards = hair ? dress(std({ side: THREE.DoubleSide }), 'cards', uh) : null, fringe = hair ? dress(std({ side: THREE.DoubleSide, transparent: true, depthWrite: false }), 'fringe', uh) : null;
  return { id, hair: uh.uCol, data: { ...d, ...none }, rest: makeRest(d.rest.flat(), d.sex), geo: [lod(0), lod(1)], u, solid, cards, fringe };
}
