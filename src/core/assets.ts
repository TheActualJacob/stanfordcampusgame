import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Cached loaders. Paths are relative to public/ ("assets/ground/asphalt_color.webp"). Use WebP textures and meshopt-compressed GLB. */
export class Assets {
  base = import.meta.env?.BASE_URL ?? '/'; private g = new Map<string, Promise<GLTF>>(); private t = new Map<string, THREE.Texture>(); private gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); private tl = new THREE.TextureLoader(); maxAniso = 8;
  url(p: string) { return /^(https?:|blob:|data:|\/)/.test(p) ? p : this.base + p; }
  gltf(p: string): Promise<GLTF> { let r = this.g.get(p); if (!r) this.g.set(p, (r = this.gl.loadAsync(this.url(p)))); return r; }
  /** Texture is returned immediately and fills in when loaded. Colour maps must pass srgb: true. */
  tex(p: string, o: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}): THREE.Texture { const k = p + JSON.stringify(o); let t = this.t.get(k); if (!t) { t = this.tl.load(this.url(p)); if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; if (o.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = o.aniso ?? this.maxAniso; this.t.set(k, t); } return t; }
  async texAsync(p: string, o: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}): Promise<THREE.Texture> { const t = await this.tl.loadAsync(this.url(p)); if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; if (o.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = o.aniso ?? this.maxAniso; return t; }
  async json<T = any>(p: string): Promise<T> { const r = await fetch(this.url(p)); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); }
}
