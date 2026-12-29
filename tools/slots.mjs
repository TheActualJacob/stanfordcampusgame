/**
 * The test browsers of this Mac are shared: four slots, one file each. shot.mjs takes one. Measurements take all of them with `takeAll`, and only one
 * measurement may collect slots at a time: two that each held a half waited for each other.
 */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const N = 4, dir = path.join(os.tmpdir(), 'farmrun-shots'), sleep = ms => new Promise(r => setTimeout(r, ms)), alive = p => { try { process.kill(p, 0); return true; } catch { return false; } };
export async function takeAll(patience = 300000) {
  fs.mkdirSync(dir, { recursive: true }); const mine = []; process.on('exit', () => { for (const f of mine) try { if (+fs.readFileSync(f, 'utf8') === process.pid) fs.rmSync(f, { force: true }); } catch { /* gone */ } }); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
  const grab = f => { try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); mine.push(f); return true; } catch { let p = 0; try { p = +fs.readFileSync(f, 'utf8'); } catch { return false; } if (p && !alive(p)) fs.rmSync(f, { force: true }); return false; } };
  const t0 = Date.now(), turn = path.join(dir, 'measuring'); while (!grab(turn)) { if (Date.now() - t0 > 900000) throw new Error('another measurement has been running for 15 minutes'); await sleep(500); }
  const t1 = Date.now(), slots = Array.from({ length: N }, (_, i) => path.join(dir, 's' + i)), left = () => slots.filter(f => !mine.includes(f)); while (left().length && Date.now() - t1 < patience) { for (const f of left()) grab(f); if (left().length) await sleep(15); }
  console.log(`quiet after ${((Date.now() - t0) / 1000).toFixed(0)} s (${N - left().length} of ${N} slots), load ${os.loadavg()[0].toFixed(1)}`); return N - left().length;
}
