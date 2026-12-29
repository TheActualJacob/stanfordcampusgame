import { LAYERS } from './gen/layers';
import type { MeshData } from './gen/mesh';

/** One mesh for all dry surfaces of a distant chunk, so that it costs one draw call. The layer number moves into the alpha of the vertex colour, where the distant material reads it. Water keeps its own mesh. */
export function mergeDry(meshes: MeshData[]): MeshData[] {
  const dry = meshes.filter(m => m.layer !== 'water' && m.layer !== 'paint'), rest = meshes.filter(m => m.layer === 'water'); if (!dry.length) return rest;
  let nv = 0, ni = 0; for (const m of dry) { nv += m.position.length / 3; ni += m.index.length; }
  const o: MeshData = { layer: 'terrain', position: new Float32Array(nv * 3), normal: new Int16Array(nv * 4), uv: new Float32Array(0), color: new Uint8Array(nv * 4), index: nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni) }; let v = 0, i = 0;
  for (const m of dry) {
    const n = m.position.length / 3, layer = LAYERS.indexOf(m.layer); o.position.set(m.position, v * 3); o.normal.set(m.normal, v * 4); o.color.set(m.color, v * 4);
    for (let k = 0; k < n; k++) o.color[(v + k) * 4 + 3] = layer; for (let k = 0; k < m.index.length; k++) o.index[i++] = m.index[k] + v; v += n;
  }
  return [o, ...rest];
}
