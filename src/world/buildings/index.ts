import * as THREE from 'three'; import { ChunkStreamer } from '../../core/streaming'; import type { SystemFactory } from '../../core/types';
/** BASELINE: plain extrusions with colliders. Replaced by the buildings owner. */
const factory: SystemFactory = g => { const mat = new THREE.MeshStandardMaterial({ color: 0xd8c49c, roughness: .9, side: THREE.DoubleSide });
  const st = new ChunkStreamer<{ m?: THREE.Mesh; c?: any }>({ radius: 500, load(c) { const v: number[] = [], ix: number[] = [];
    for (const b of g.map.buildingGrid.query(c.x0, c.z0, c.x1 - .01, c.z1 - .01)) { if (b.part || b.cx < c.x0 || b.cx >= c.x1 || b.cz < c.z0 || b.cz >= c.z1 || g.landmarks.replaces.has(b.id)) continue; const r = b.rings[0], y0 = b.lo - 1, y1 = (b.lo + b.hi) / 2 + b.h;
      for (let i = 0; i < r.length - 2; i += 2) { const k = v.length / 3; v.push(r[i], y0, r[i + 1], r[i + 2], y0, r[i + 3], r[i + 2], y1, r[i + 3], r[i], y1, r[i + 1]); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
      const pts: THREE.Vector2[] = []; for (let i = 0; i < r.length - 2; i += 2) pts.push(new THREE.Vector2(r[i], r[i + 1])); const k = v.length / 3; for (const p of pts) v.push(p.x, y1, p.y); for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) ix.push(k + t[0], k + t[1], k + t[2]); }
    if (!v.length) return {}; const f = new Float32Array(v), u = new Uint32Array(ix), q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(f, 3)); q.setIndex(new THREE.BufferAttribute(u, 1)); const e = q.toNonIndexed(); e.computeVertexNormals(); const m = new THREE.Mesh(e, mat); m.castShadow = m.receiveShadow = true; g.scene.add(m); return { m, c: g.physics.addTrimesh(f, u, { kind: 'static', name: 'building' }) }; },
    unload(o) { if (o.m) { g.scene.remove(o.m); o.m.geometry.dispose(); } if (o.c) g.physics.removeCollider(o.c); } });
  return { id: 'buildings', update() { st.update(g.focus.x, g.focus.z); } }; };
export default factory;
