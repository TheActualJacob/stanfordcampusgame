/**
 * Sculpts every animal and writes public/assets/wildlife/wildlife.bin. No downloads, no outside models.
 *   node tools/assets/wildlife/build.ts [id ...]      only these are sculpted again; the others come from the cache in tools/raw/wildlife
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { gzipSync } from 'node:zlib'; import { createHash } from 'node:crypto';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { BONE_NAMES } from '../../../src/wildlife/rig.ts'; import type { Mesh } from './sculpt.ts'; import type { Model } from './kit.ts';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), OUT = path.join(ROOT, 'public/assets/wildlife'), RAW = path.join(ROOT, 'tools/raw/wildlife'); fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(RAW, { recursive: true });
await MeshoptSimplifier.ready; await MeshoptEncoder.ready; (MeshoptSimplifier as any).useExperimentalFeatures = true;
/** In the order the game stores them. */
const LIST: [string, string][] = fs.readFileSync(path.join(HERE, 'animals/index.txt'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/) as [string, string]);
const want = process.argv.slice(2), STRIDE = 32;
interface Packed { id: string; kind: string; joints: number[]; info: Record<string, number>; lods: { v: number; i: number; vb: Buffer; ib: Uint32Array }[]; shell: { v: number; i: number; vb: Buffer; ib: Uint32Array } | null }
function pack(m: Mesh) {
  const f = new Float32Array(m.v.length * STRIDE / 4), b = new Uint8Array(f.buffer), s8 = new Int8Array(f.buffer), i16 = new Int16Array(f.buffer), u16 = new Uint16Array(f.buffer);
  m.v.forEach((v, i) => { const o = i * STRIDE; // position in tenths of a millimetre up to 3.2 m
    for (let k = 0; k < 3; k++) { i16[o / 2 + k] = Math.round(v.p[k] * 1e4); s8[o + 8 + k] = Math.round(v.n[k] * 127); b[o + 12 + k] = Math.round(Math.min(1, Math.max(0, v.c[k])) * 255); } i16[o / 2 + 3] = Math.round(Math.min(.32, v.fur) * 1e5); b[o + 11] = Math.round(Math.min(1, v.ao) * 255); b[o + 15] = v.mat * 32 + Math.round(Math.min(1, v.gloss) * 31);
    i16[o / 2 + 8] = Math.max(-32767, Math.min(32767, Math.round(v.u * 1e4))); i16[o / 2 + 9] = Math.max(-32767, Math.min(32767, Math.round(v.v * 1e4))); let left = 255; const w = v.bones.slice(0, 4); for (let k = 0; k < 4; k++) { const e = w[k]; b[o + 20 + k] = e ? e[0] : 0; const q = e ? (k === w.length - 1 ? left : Math.round(e[1] * 255)) : 0; b[o + 24 + k] = Math.max(0, Math.min(255, q)); left -= q; } u16[o / 2 + 14] = 0; });
  const ib = Uint32Array.from(m.idx), [remap, unique] = MeshoptEncoder.reorderMesh(ib, true, true), vb = Buffer.alloc(unique * STRIDE); for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) vb.set(b.subarray(i * STRIDE, (i + 1) * STRIDE), remap[i] * STRIDE); return { v: unique, i: ib.length, vb, ib };
}
const models: Packed[] = [];
for (const [id, file] of LIST) {
  const src = [file, '../kit', '../avian', '../beast', '../sculpt', '../../../../src/wildlife/rig'].map(f => fs.readFileSync(path.join(HERE, 'animals', f + '.ts'))).reduce((h, b) => h.update(b), createHash('md5')).digest('hex'), cache = path.join(RAW, id + '.json'); if (!want.includes(id) && fs.existsSync(cache)) { const c = JSON.parse(fs.readFileSync(cache, 'utf8')); if (c.src === src || !want.includes('all')) { const back = (e: any) => e && { ...e, vb: Buffer.from(e.vb, 'base64'), ib: Uint32Array.from(e.ib) }; models.push({ ...c.m, lods: c.m.lods.map(back), shell: back(c.m.shell) }); if (c.src !== src) console.log(id, '(from an older source)'); continue; } }
  const t = Date.now(), mod = await import(path.join(HERE, 'animals', file + '.ts')), m: Model = mod[id](); const names = BONE_NAMES[m.kind], joints = names.flatMap(n => { const j = m.joints[n] ?? (n === 'held' ? m.joints.jaw : undefined); if (!j) throw new Error(`${id}: no joint ${n}`); return j; });
  const p: Packed = { id, kind: m.kind, joints, info: m.info ?? {}, lods: m.lods.map(pack), shell: m.shell ? pack(m.shell) : null }; models.push(p); const enc = (e: any) => e && { ...e, vb: e.vb.toString('base64'), ib: [...e.ib] }; fs.writeFileSync(cache, JSON.stringify({ src, m: { ...p, lods: p.lods.map(enc), shell: enc(p.shell) } }));
  console.log(id.padEnd(12), m.lods.map(l => l.tris).join(' / '), m.shell ? `shell ${m.shell.tris}` : '', `${Date.now() - t} ms`);
}
// one vertex and one index buffer for everything
let nv = 0, ni = 0; const head: any[] = [], vbs: Buffer[] = [], ibs: Uint32Array[] = []; for (const m of models) { const part = (e: Packed['lods'][number]) => { const r = [ni, e.i]; ibs.push(e.ib.map(i => i + nv)); vbs.push(e.vb); nv += e.v; ni += e.i; return r; }; head.push({ id: m.id, kind: m.kind, joints: m.joints.map(x => Math.round(x * 1e5) / 1e5), info: m.info, lods: m.lods.map(part), shell: m.shell ? part(m.shell) : null }); }
const V = Buffer.concat(vbs), I = new Uint32Array(ni); { let o = 0; for (const b of ibs) { I.set(b, o); o += b.length; } }
const ev = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(V.buffer, V.byteOffset, V.length), nv, STRIDE), ei = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(I.buffer), ni, 4); const extra = path.join(RAW, 'extra.json'), h = Buffer.from(JSON.stringify({ verts: nv, indices: ni, v: ev.length, i: ei.length, models: head, extra: fs.existsSync(extra) ? JSON.parse(fs.readFileSync(extra, 'utf8')) : null })), n = Buffer.alloc(4); n.writeUInt32LE(h.length);
const z = gzipSync(Buffer.concat([n, h, ev, ei]), { level: 9 }); fs.writeFileSync(path.join(OUT, 'wildlife.bin'), z); console.log(`${models.length} models, ${nv} vertices, ${ni / 3} triangles, ${(z.length / 1024).toFixed(0)} kB`);
