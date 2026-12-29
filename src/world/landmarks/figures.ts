/** Reads the sculpted figures baked by tools/assets/landmarks/figures.mjs. */
export interface Sculpted { p: Float32Array; n: Float32Array; ao: Float32Array; i: Uint16Array }
export interface Sculpt { near: Sculpted; far: Sculpted }
/** Kept so other files can name the baked poses. */
export const figure = ['a', 'b', 'c'] as const;
export function decodeFigures(buf: ArrayBuffer): Record<string, Sculpt> {
  const d = new DataView(buf); let o = 0; const read = (): Sculpted => { const nv = d.getUint32(o, true), ni = d.getUint32(o + 4, true); o += 8; const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), ao = new Float32Array(nv); for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) { p[i * 3 + k] = d.getInt16(o + i * 8 + k * 2, true) / 1000; n[i * 3 + k] = d.getInt8(o + nv * 8 + i * 4 + k) / 127; } for (let i = 0; i < nv; i++) ao[i] = d.getUint8(o + nv * 8 + i * 4 + 3) / 255; const ix = new Uint16Array(ni); for (let i = 0; i < ni; i++) ix[i] = d.getUint16(o + nv * 12 + i * 2, true); o += nv * 12 + Math.ceil(ni / 2) * 4; return { p, n, ao, i: ix }; };
  return Object.fromEntries(figure.map(k => [k, { near: read(), far: read() }]));
}
