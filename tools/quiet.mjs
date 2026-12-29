#!/usr/bin/env node
/**
 * Holds every shared test-browser slot so nothing else uses the graphics chip.
 *   node tools/quiet.mjs --minutes 15          a quiet Mac for playing
 *   node tools/quiet.mjs -- <command ...>      a quiet Mac while a command runs
 */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const a = process.argv.slice(2), L = path.join(os.tmpdir(), 'farmrun-shots'), mine = [], sleep = ms => new Promise(r => setTimeout(r, ms)), alive = p => { try { process.kill(p, 0); return true; } catch { return false; } }; fs.mkdirSync(L, { recursive: true });
process.on('exit', () => { for (const f of mine) fs.rmSync(f, { force: true }); }); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1)); const t0 = Date.now();
while (mine.length < 3 && Date.now() - t0 < 300000) { for (let i = 0; i < 3; i++) { const f = path.join(L, 's' + i); if (mine.includes(f)) continue; try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); mine.push(f); } catch { const p = +(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 0); if (p && !alive(p)) fs.rmSync(f, { force: true }); } } if (mine.length < 3) await sleep(15); }
console.log(`quiet after ${((Date.now() - t0) / 1000).toFixed(0)} s (${mine.length} of 3 slots), load ${os.loadavg()[0].toFixed(1)}`); const c = a.indexOf('--');
if (c >= 0) process.exitCode = await new Promise(r => spawn(a[c + 1], a.slice(c + 2), { stdio: 'inherit' }).on('exit', r)); else await sleep(+(a[a.indexOf('--minutes') + 1] || 15) * 60000);
process.exit();
