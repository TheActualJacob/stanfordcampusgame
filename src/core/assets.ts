import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { squeezed } from './squeeze';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface TexLook { srgb?: boolean; repeat?: boolean; aniso?: number; raw?: boolean; opaque?: boolean }
/** Cached loaders. Paths are relative to public/ ("assets/ground/asphalt_color.webp"). Use WebP textures and meshopt-compressed GLB. */
export class Assets {
  base = import.meta.env?.BASE_URL ?? '/'; private g = new Map<string, Promise<GLTF>>(); private t = new Map<string, THREE.Texture>(); /** set by the engine */ renderer: THREE.WebGLRenderer | null = null; private gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); maxAniso = 8;
  url(p: string) { return /^(https?:|blob:|data:|\/)/.test(p) ? p : this.base + p; }
  gltf(p: string): Promise<GLTF> { let r = this.g.get(p); if (!r) this.g.set(p, (r = this.gl.loadAsync(this.url(p)))); return r; }
  /**
   * Texture is returned immediately and fills in when loaded. Colour maps must pass srgb: true. The first row of the picture is at v = 1. Pictures are packed on the graphics chip
   * (squeeze.ts), so there is no `image` to read; `raw` keeps every pixel exact, for numbers.
   */
  tex(p: string, o: TexLook = {}): THREE.Texture { const k = p + JSON.stringify(o); let t = this.t.get(k); if (!t) { const x = new THREE.ExternalTexture(); this.t.set(k, (t = x as THREE.Texture)); x.name = p; if (o.srgb) x.colorSpace = THREE.SRGBColorSpace; this.texAsync(p, o).then(q => { x.sourceTexture = (q as THREE.ExternalTexture).sourceTexture; x.addEventListener('dispose', () => q.dispose()); }, e => console.warn('[assets]', p, e)); } return t; }
  texAsync(p: string, o: TexLook = {}): Promise<THREE.Texture> { return squeezed(this.renderer!, this.url(p), { ...o, aniso: o.aniso ?? this.maxAniso, name: p }, 'flip'); }
  async json<T = any>(p: string): Promise<T> { const r = await fetch(this.url(p)); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); }
}
