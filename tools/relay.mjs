/**
 * Optional WebSocket relay for multiplayer on networks that block WebRTC. No dependencies, no storage, no accounts.
 *
 *   node tools/relay.mjs                      listens on :8787
 *   PORT=80 ORIGINS=https://my.site node tools/relay.mjs
 *
 * Open the game with ?relay=ws://localhost:8787 (from an https page the relay needs wss://, so put it behind a TLS proxy).
 *
 * It only forwards bytes between the members of a room and never looks inside. Protocol: connect to /?room=CODE.
 * Text frames are control, server to client only: {t:'welcome',slot,peers:[slot…]}, {t:'join',slot}, {t:'leave',slot},
 * {t:'full'}. Binary frames are [slot][payload]: the receiver's slot on the way up, the sender's on the way down. The
 * server fills in the sender itself, so nobody can speak for somebody else.
 */
import crypto from 'node:crypto';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const ROOM = /^[A-Z0-9]{3,12}$/;
const LIMITS = {
  perRoom: 12, rooms: 2000, perAddress: 40,
  /** One message, slot byte included. */ message: 64 * 1024 + 1,
  /** Upload per client: sustained bytes per second and burst. */ rate: 200_000, burst: 800_000,
  /** A client that does not read this much is cut off. */ backlog: 2 * 1024 * 1024,
  heartbeat: 20_000,
};
const OP = { more: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 };

function frame(op, payload) {
  const n = payload.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.alloc(10);
  if (n >= 65536) { head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, payload]);
}

/** Server side of one WebSocket connection (RFC 6455, no extensions). */
export class Connection {
  onBinary = () => {}; /** The game protocol ignores text from clients. */ onText = () => {}; onClose = () => {}; alive = true;
  #input = Buffer.alloc(0); #parts = []; #size = 0; #op = 0; #closed = false;
  constructor(socket, head) {
    this.socket = socket; socket.setNoDelay(true); socket.setTimeout(0);
    socket.on('data', d => this.#read(d)); socket.on('close', () => this.#end()); socket.on('error', () => socket.destroy()); if (head.length) this.#read(head);
  }
  send(op, payload) { if (this.#closed) return; if (this.socket.writableLength > LIMITS.backlog) return this.socket.destroy(); this.socket.write(frame(op, payload)); }
  json(o) { this.send(OP.text, Buffer.from(JSON.stringify(o))); }
  close(code) { if (this.#closed) return; const b = Buffer.alloc(2); b.writeUInt16BE(code); this.send(OP.close, b); this.socket.end(); this.#end(); }
  #end() { if (this.#closed) return; this.#closed = true; this.onClose(); }
  #read(data) {
    this.#input = this.#input.length ? Buffer.concat([this.#input, data]) : data;
    while (!this.#closed) {
      const b = this.#input; if (b.length < 2) return;
      const fin = b[0] & 0x80, op = b[0] & 15, masked = b[1] & 0x80; let n = b[1] & 127, at = 2;
      if (b[0] & 0x70 || !masked) return this.close(1002); // no extensions; browsers always mask
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); at = 4; } else if (n === 127) { if (b.length < 10) return; const big = b.readBigUInt64BE(2); if (big > BigInt(LIMITS.message)) return this.close(1009); n = Number(big); at = 10; }
      if (n + this.#size > LIMITS.message) return this.close(1009); if (b.length < at + 4 + n) return;
      const mask = b.subarray(at, at + 4), body = Buffer.from(b.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
      this.#input = b.subarray(at + 4 + n); this.alive = true;
      if (op >= 8) { if (!fin || n > 125) return this.close(1002); if (op === OP.close) return this.close(1000); if (op === OP.ping) this.send(OP.pong, body); continue; }
      if (op === OP.more ? !this.#op : this.#op) return this.close(1002); // continuation without a start, or a new start inside one
      if (op !== OP.more) this.#op = op; this.#parts.push(body); this.#size += n;
      if (fin) { const whole = this.#parts.length === 1 ? body : Buffer.concat(this.#parts), kind = this.#op; this.#parts = []; this.#size = 0; this.#op = 0; if (kind === OP.binary) this.onBinary(whole); else this.onText(whole.toString()); }
    }
  }
}

/** Completes the opening handshake. */
export function accept(key, socket, head) {
  const hash = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${hash}\r\n\r\n`); return new Connection(socket, head);
}

/** Starts a relay. Resolves with its port and a close function. `origins`: allowed page origins, empty = any. */
export function startRelay({ port = 8787, host, origins = [], limits = {} } = {}) {
  const max = { ...LIMITS, ...limits }, rooms = new Map(), addresses = new Map(), connections = new Set();
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(`Farm Run relay: ${rooms.size} rooms, ${connections.size} players\n`); });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const refuse = status => { socket.end(`HTTP/1.1 ${status}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`); };
    let room; try { room = new URL(req.url, 'http://relay').searchParams.get('room') ?? ''; } catch { return refuse('400 Bad Request'); }
    const key = req.headers['sec-websocket-key'], address = req.socket.remoteAddress ?? '';
    if (req.headers.upgrade?.toLowerCase() !== 'websocket' || !key || req.headers['sec-websocket-version'] !== '13' || !ROOM.test(room)) return refuse('400 Bad Request');
    if (origins.length && !origins.includes(req.headers.origin ?? '')) return refuse('403 Forbidden');
    if ((addresses.get(address) ?? 0) >= max.perAddress || (!rooms.has(room) && rooms.size >= max.rooms)) return refuse('503 Service Unavailable');
    enter(accept(key, socket, head), room, address);
  });

  function enter(c, name, address) {
    const members = rooms.get(name) ?? new Map(); if (members.size >= max.perRoom) { c.json({ t: 'full' }); return c.close(1013); }
    rooms.set(name, members); let slot = 0; while (members.has(slot)) slot++; let tokens = max.burst, at = Date.now();
    c.json({ t: 'welcome', slot, peers: [...members.keys()] }); for (const o of members.values()) o.json({ t: 'join', slot }); members.set(slot, c); connections.add(c); addresses.set(address, (addresses.get(address) ?? 0) + 1);
    c.onBinary = d => {
      const now = Date.now(); tokens = Math.min(max.burst, tokens + ((now - at) / 1000) * max.rate) - d.length; at = now; if (tokens < 0) return c.close(1008);
      const to = d.length > 1 && d[0] !== slot ? members.get(d[0]) : null; if (!to) return; d[0] = slot; to.send(OP.binary, d);
    };
    c.onClose = () => {
      members.delete(slot); connections.delete(c); const n = (addresses.get(address) ?? 1) - 1; if (n > 0) addresses.set(address, n); else addresses.delete(address);
      if (!members.size) rooms.delete(name); else for (const o of members.values()) o.json({ t: 'leave', slot });
    };
  }

  const beat = setInterval(() => { for (const c of connections) { if (!c.alive) { c.socket.destroy(); continue; } c.alive = false; c.send(OP.ping, Buffer.alloc(0)); } }, max.heartbeat); beat.unref();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ port: server.address().port, close: () => new Promise(done => { clearInterval(beat); for (const c of connections) c.socket.destroy(); server.close(done); }) }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await startRelay({ port: Number(process.env.PORT) || 8787, host: process.env.HOST, origins: (process.env.ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean) });
  console.log(`Farm Run relay on port ${port}. Open the game with ?relay=ws://localhost:${port}`);
}
