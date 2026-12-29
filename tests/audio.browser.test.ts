/** Real AudioWorklets in headless Chromium. Skipped (with a note) where no browser can be started. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createServer, type ViteDevServer } from 'vite';
import type { Drive, Report } from '../src/audio/dev/render';
import { STATIONS } from '../src/audio/radio/stations';

async function launch(): Promise<Browser | null> {
  const found = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(f => fs.existsSync(f) && fs.statSync(f).isFile()), args = ['--no-sandbox'];
  for (const how of [process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}, { channel: 'chrome' }, ...(found ? [{ executablePath: found }] : [])]) try { return await chromium.launch({ ...how, args, headless: true, timeout: 20000 }); } catch { /* try the next one */ }
  console.warn('no browser found: audio.browser tests skipped'); return null;
}
const browser = await launch();
describe.skipIf(!browser)('rendered in a browser', () => {
  let server: ViteDevServer, page: Page; const errors: string[] = [];
  beforeAll(async () => {
    server = await createServer({ configFile: false, root: path.resolve(__dirname, '..'), cacheDir: path.join(os.tmpdir(), 'farmrun-audio-test'), logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true }, worker: { format: 'es' } }); await server.listen(); const a = server.httpServer!.address() as { port: number };
    page = await browser!.newPage(); page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); await page.goto(`http://127.0.0.1:${a.port}/src/audio/dev/render.html`); await page.waitForFunction('window.ready', null, { timeout: 30000 });
  }, 60000);
  afterAll(async () => { await browser?.close(); await server?.close(); });
  const healthy = (r: Report) => { expect(r.nan).toBe(0); expect(r.peak).toBeLessThan(1); expect(r.dc).toBeLessThan(.01); expect(errors).toEqual([]); };
  it.each(STATIONS.map(s => s.id))('station %s sounds right mid-song', async id => {
    const r = (await page.evaluate(([i]) => (window as any).render.station(i, 11, .42, 8), [id])) as Report; healthy(r); expect(r.lufs).toBeGreaterThan(-21); expect(r.lufs).toBeLessThan(-12.5); expect(r.silence).toBeLessThan(.5); expect(r.stereo).toBeGreaterThan(.003);
    // Every part of the spectrum that matters is present: bass within 14 dB, mids within 20 dB, highs within 45 dB of the total.
    expect(Math.max(...r.bands.slice(0, 3))).toBeGreaterThan(-14); expect(Math.max(...r.bands.slice(3, 6))).toBeGreaterThan(-20); expect(Math.max(...r.bands.slice(6))).toBeGreaterThan(-45); expect(r.cost, 'ms of CPU per second of audio').toBeLessThan(400);
  }, 60000);
  it.each([['sports', .75, 1, 40], ['sedan', .35, .4, 14], ['truck', .5, .9, 12], ['ev', .5, .8, 20], ['bicycle', .5, .5, 7]] as const)('engine %s', async (profile, rpm, load, speed) => {
    const r = (await page.evaluate(d => (window as any).render.engine(d, 3), { profile, rpm, load, speed } satisfies Drive)) as Report; healthy(r); expect(r.lufs).toBeGreaterThan(-42); expect(r.lufs).toBeLessThan(-10); expect(r.cost).toBeLessThan(200);
  }, 60000);
  it('the full mix never clips', async () => { const r = (await page.evaluate(() => (window as any).render.everything(6))) as Report; healthy(r); expect(r.lufs).toBeLessThan(-6); expect(r.silence).toBeLessThan(.3); console.info(`full mix ${r.lufs.toFixed(1)} LUFS, peak ${r.peak.toFixed(2)}, ${r.cost.toFixed(0)} ms per second`); }, 90000);
});
