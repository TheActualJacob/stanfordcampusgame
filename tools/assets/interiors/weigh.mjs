/** Which building blocks of a room cost the most triangles.  node tools/assets/interiors/weigh.mjs cafe */
import { bundle, load } from './load.mjs'; import fs from 'node:fs';
const file = await bundle(), { ROOMS } = await load(file), id = process.argv[2], r = ROOMS.find(q => q.id === id), by = new Map();
const p = r.build(), proto = Object.getPrototypeOf(p.mesh), net = proto.net; Error.stackTraceLimit = 24; proto.net = function (nu, nv, ...a) { const k = new Error().stack.split('\n').slice(2).map(l => l.match(/at (?:new )?([\w$.]+) /)?.[1] ?? '').find(n => n && !/Mesh|^Array|^Object|^side$|^face$/.test(n)) ?? '?'; by.set(k, (by.get(k) ?? 0) + nu * nv * 2); return net.call(this, nu, nv, ...a); };
const q = r.build(); console.log(id, q.mesh.tris, 'triangles', q.mesh.verts, 'vertices'); for (const [k, n] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 24)) console.log(String(n).padStart(7), k); process.exit(0);
