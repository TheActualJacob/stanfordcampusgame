/** Trees and shrubs. Placement is baked (veg.bin); models, textures and rendering live beside this file. See docs/notes/vegetation-visual.md. */
import type * as THREE from 'three'; import type RAPIER from '@dimforge/rapier3d-compat'; import type { Quality, SystemFactory } from '../../core/types'; import { G, groups } from '../../core/physics'; import { bakeCards } from './cards'; import { loadPlacement, MODELS, type Vegetation } from './data'; import { Forest } from './forest'; import { loadPlants } from './plants'; import { uniforms } from './shaders';
const TIER: Record<Quality, { tier: number; detail: number; tris: number; fine: number; card: number }> = { low: { tier: 0, detail: .45, tris: 130e3, fine: 0, card: 64 }, medium: { tier: 1, detail: .7, tris: 260e3, fine: 14, card: 80 }, high: { tier: 2, detail: 1, tris: 480e3, fine: 20, card: 96 }, ultra: { tier: 3, detail: 1.35, tris: 900e3, fine: 40, card: 128 } };
/** Trunks are solid this close to the focus. */
const SOLID = 76, STEP = 8, /** hedges */ HEDGE = 48;
const factory: SystemFactory = g => {
  let V: Vegetation | null = null, forest: Forest | null = null, tier: Quality | null = null, atX = 1e9, atZ = 1e9; const solid = new Map<number, RAPIER.Collider>(), gpu = typeof (g.renderer as any)?.getContext === 'function';
  /** The ground system draws a map of its surfaces around the camera. Borrow it once its material exists; without it plants stand on the bare terrain. */
  const cover = () => { if (uniforms.tVegCover.value || g.time.frame % 20) return; const m = (g.scene.getObjectByName('ground')?.getObjectByName('terrain') as THREE.Mesh | undefined)?.material, u = m && (g.renderer as any).properties.get(m).uniforms; if (u?.gCover?.value && u.gCoverRect?.value) { uniforms.tVegCover.value = u.gCover.value; uniforms.uVegCover.value = u.gCoverRect.value; } };
  let light: THREE.Object3D | undefined, unhook = () => {}; /** env's cascades, already fitted when a frame starts to draw */
  const sun = () => { light ??= g.scene.getObjectByName('sun'); const s = (light as any)?.shadow; return s?.isSunLightShadow ? s : null; };
  const trunks = () => {
    if (!V) return; const { x, z } = g.focus; if ((x - atX) ** 2 + (z - atZ) ** 2 < STEP * STEP) return; atX = x; atZ = z; const T = V.trees, keep = new Set<number>(), P = g.physics;
    T.near(x, z, SOLID, i => { keep.add(i); if (solid.has(i)) return; const sp = MODELS[T.model[i]].sp, h = Math.max(1.6, sp.clear * T.sy[i]) / 2 + .1; solid.set(i, P.tag(P.world.createCollider(P.R.ColliderDesc.cylinder(h, Math.max(.07, sp.trunk * T.s[i])).setTranslation(T.x[i], T.y[i] + h - .3, T.z[i]).setFriction(.7).setCollisionGroups(groups(G.STATIC))), { kind: 'static', name: 'tree' })); });
    const U = V.under, n = T.n; U.near(x, z, HEDGE, i => { const sp = MODELS[U.model[i]].sp; if (sp.id !== 'hedge') return; keep.add(n + i); if (solid.has(n + i)) return; const h = (sp.h * U.sy[i] + .3) / 2, a = U.yaw[i] / 2; // boxes a metre long, end to end
      solid.set(n + i, P.tag(P.world.createCollider(P.R.ColliderDesc.cuboid(.57 * U.s[i], h, .4).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }).setTranslation(U.x[i], U.y[i] + h - .3, U.z[i]).setFriction(.5).setCollisionGroups(groups(G.STATIC))), { kind: 'static', name: 'hedge' })); });
    for (const [i, c] of solid) if (!keep.has(i)) { P.removeCollider(c); solid.delete(i); }
  };
  return {
    id: 'vegetation',
    async init() {
      const url = (p: string) => g.assets.url(p), say = (f: number, l: string) => g.loading?.report('vegetation', f, l); const place = loadPlacement(url('world/veg.bin'), g.map); if (!gpu) { V = await place; return; }
      const q = TIER[g.settings.quality] ?? TIER.high, [v, p] = await Promise.all([place, loadPlants(g.renderer, url, g.settings.quality === 'low', g.settings.quality === 'high' || g.settings.quality === 'ultra', f => say(f * .7, 'Growing trees'))]); V = v; tier = g.settings.quality;
      forest = new Forest(g.renderer, v, p, { tier: q.tier, detail: q.detail, tris: q.tris, fine: q.fine, shadows: true }, { frame: () => g.time.frame, wind: g.env.uniforms.uWind.value, time: () => g.time.now, wet: () => g.env.uniforms.uWet.value }); await bakeCards(g.renderer, p, q.card, async f => { say(.7 + f * .3, 'Growing trees'); await new Promise(r => setTimeout(r)); }, f => (g as { shaders?: { prepare(f: (dry: boolean) => void): Promise<void> } }).shaders?.prepare(f) ?? Promise.resolve()); g.scene.add(forest.group);
      const fo = forest, before = g.scene.onBeforeRender; g.scene.onBeforeRender = function (...a) { before.apply(this, a); if ((a[2] as unknown) === g.camera) fo.prepare(g.camera as THREE.PerspectiveCamera, sun()); }; unhook = () => { g.scene.onBeforeRender = before; }; (globalThis as any).__veg = forest;
    },
    start: trunks, update() { trunks(); if (!forest) return; cover(); const n = g.settings.quality; if (n !== tier && TIER[n]) { tier = n; const { card: _, ...o } = TIER[n]; forest.setTier(o); } },
    dispose() { for (const c of solid.values()) g.physics.removeCollider(c); solid.clear(); if (forest) { unhook(); g.scene.remove(forest.group); } },
  };
};
export default factory;
