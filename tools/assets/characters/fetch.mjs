#!/usr/bin/env node
/** Downloads the Rocketbox files we use (MIT) into tools/raw/characters/. Usage: fetch.mjs [people|anims|all] [name...] */
import fs from 'node:fs'; import path from 'node:path'; import { RAW, REPO, PEOPLE } from './config.mjs';
import { CLIPS } from './clips.mjs';
const [what = 'all', ...only] = process.argv.slice(2), jobs = [];
const tree = JSON.parse(await cached('tree.json', 'https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1')).tree.filter(x => x.type === 'blob');
async function cached(f, url) { const p = path.join(RAW, f); if (!fs.existsSync(p)) { fs.mkdirSync(RAW, { recursive: true }); fs.writeFileSync(p, Buffer.from(await (await fetch(url)).arrayBuffer())); } return fs.readFileSync(p); }
if (what !== 'anims') for (const [id, dir] of Object.entries(PEOPLE)) { if (only.length && !only.includes(id)) continue; for (const x of tree) if (x.path.startsWith(`Assets/Avatars/${dir}/`) && /\/(Export|Textures)\//.test(x.path) && !/_facial/.test(x.path)) jobs.push([x, `people/${id}/${path.basename(x.path)}`]); }
if (what !== 'people') for (const n of new Set(Object.values(CLIPS).map(c => c.src).filter(Boolean))) { const x = tree.find(t => t.path.startsWith('Assets/Animations/') && t.path.endsWith(`/${n}.max.fbx`)); if (!x) { console.log('missing', n); continue; } jobs.push([x, `anims/${n}.fbx`]); }
let n = 0, bytes = 0; const run = async () => { for (let j; (j = jobs.shift()); ) { const [x, to] = j, p = path.join(RAW, to); if (fs.existsSync(p) && fs.statSync(p).size === x.size) continue; fs.mkdirSync(path.dirname(p), { recursive: true }); for (let t = 0; ; t++) try { const r = await fetch(REPO + x.path.split('/').map(encodeURIComponent).join('/')); if (!r.ok) throw new Error(r.status); fs.writeFileSync(p, Buffer.from(await r.arrayBuffer())); break; } catch (e) { if (t > 3) throw e; } n++; bytes += x.size; } };
await Promise.all(Array.from({ length: 10 }, run)); console.log('fetched', n, (bytes / 1e6).toFixed(0) + ' MB');
