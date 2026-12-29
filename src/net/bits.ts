/** Bit-level writer and reader. The reader never throws: past the end it returns zeros and clears `ok`. */

const encoder = new TextEncoder(), decoder = new TextDecoder();

export class BitWriter {
  private buf = new Uint8Array(256);
  /** Length in bits. */ pos = 0;

  reset(): this { this.pos = 0; return this; }
  get byteLength() { return (this.pos + 7) >> 3; }

  private reserve(bits: number) {
    const need = (this.pos + bits + 7) >> 3;
    if (need <= this.buf.length) return;
    const next = new Uint8Array(Math.max(need, this.buf.length * 2));
    next.set(this.buf); this.buf = next;
  }

  /** Unsigned integer, 1..32 bits, least significant bit first. */
  uint(value: number, bits: number): this {
    this.reserve(bits);
    let v = value >>> 0, left = bits;
    while (left > 0) {
      const byte = this.pos >> 3, off = this.pos & 7, n = Math.min(8 - off, left), part = v & ((1 << n) - 1);
      this.buf[byte] = off ? this.buf[byte] | (part << off) : part;
      v >>>= n; this.pos += n; left -= n;
    }
    return this;
  }
  bool(v: boolean): this { return this.uint(v ? 1 : 0, 1); }
  /** Value clamped to [min, max] and stored in `bits` bits. Non-finite input becomes the lower bound or zero. */
  quant(v: number, min: number, max: number, bits: number): this {
    const top = 2 ** bits - 1, x = Number.isFinite(v) ? v : Math.max(min, Math.min(max, 0));
    return this.uint(Math.round(((Math.max(min, Math.min(max, x)) - min) / (max - min)) * top), bits);
  }
  /** Symmetric range with an exact zero, so a resting value stays resting. */
  signed(v: number, range: number, bits: number): this {
    const half = 2 ** (bits - 1) - 1, x = Number.isFinite(v) ? Math.max(-range, Math.min(range, v)) : 0;
    return this.uint(Math.round((x / range) * half) + half, bits);
  }
  /** 9 bits for small flag sets, 33 for anything else. */
  flags(v: number): this { const f = v >>> 0; return f < 256 ? this.bool(false).uint(f, 8) : this.bool(true).uint(f, 32); }
  align(): this { this.pos = (this.pos + 7) & ~7; return this; }
  str(s: string, max = 255): this {
    let b = encoder.encode(s); if (b.length > max) b = b.subarray(0, max);
    this.uint(b.length, 8); return this.bytes(b);
  }
  bytes(b: Uint8Array): this {
    if (this.pos & 7) { for (const x of b) this.uint(x, 8); return this; }
    this.reserve(b.length * 8); this.buf.set(b, this.pos >> 3); this.pos += b.length * 8; return this;
  }
  /** Copy of the written bytes. */
  finish(): Uint8Array { return this.buf.slice(0, this.byteLength); }
}

export class BitReader {
  pos = 0; ok = true; private readonly end: number;
  constructor(private buf: Uint8Array, byteOffset = 0) { this.pos = byteOffset * 8; this.end = buf.length * 8; }

  uint(bits: number): number {
    if (this.pos + bits > this.end) { this.ok = false; this.pos = this.end; return 0; }
    let out = 0, got = 0;
    while (got < bits) {
      const off = this.pos & 7, n = Math.min(8 - off, bits - got), part = (this.buf[this.pos >> 3] >> off) & ((1 << n) - 1);
      out += part * 2 ** got; got += n; this.pos += n;
    }
    return out;
  }
  bool(): boolean { return this.uint(1) === 1; }
  quant(min: number, max: number, bits: number): number { return min + (this.uint(bits) / (2 ** bits - 1)) * (max - min); }
  signed(range: number, bits: number): number { const half = 2 ** (bits - 1) - 1; return Math.max(-range, Math.min(range, ((this.uint(bits) - half) / half) * range)); }
  flags(): number { return this.bool() ? this.uint(32) : this.uint(8); }
  align(): this { this.pos = (this.pos + 7) & ~7; return this; }
  str(): string { const b = this.bytes(this.uint(8)); return decoder.decode(b); }
  bytes(n: number): Uint8Array {
    if (this.pos + n * 8 > this.end) { this.ok = false; this.pos = this.end; return new Uint8Array(0); }
    if (!(this.pos & 7)) { const at = this.pos >> 3; this.pos += n * 8; return this.buf.subarray(at, at + n); }
    const o = new Uint8Array(n); for (let i = 0; i < n; i++) o[i] = this.uint(8); return o;
  }
  /** At least one whole byte left. */
  get more() { return this.ok && this.end - this.pos >= 8; }
}
