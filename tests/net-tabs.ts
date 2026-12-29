/** Real browser tabs for the net tests: a dev server, Chromium, and a local stand-in for the public matchmaking relays. */
import fs from 'node:fs'; import http from 'node:http'; import type { AddressInfo } from 'node:net'; import type { Browser, BrowserContext, Page } from 'playwright-core';
// @ts-expect-error plain JavaScript tool
import { accept } from '../tools/relay.mjs';

/** The part of a Nostr relay that signalling needs: remember subscriptions, pass matching events on. */
async function signalling() {
  type Filter = { kinds?: number[]; '#x'?: string[] }; const clients = new Map<{ json(o: unknown): void; onText: (s: string) => void; onClose: () => void }, Map<string, Filter[]>>(); let events = 0;
  const s = http.createServer(); s.on('upgrade', (q, socket, head) => {
    const c = accept(q.headers['sec-websocket-key'], socket, head), subs = new Map<string, Filter[]>(); clients.set(c, subs); c.onClose = () => clients.delete(c);
    c.onText = (t: string) => { const [k, a, ...rest] = JSON.parse(t); if (k === 'REQ') { subs.set(a, rest); c.json(['EOSE', a]); } else if (k === 'CLOSE') subs.delete(a); else if (k === 'EVENT') { events++; c.json(['OK', a.id, true, '']); const topic = a.tags.find((x: string[]) => x[0] === 'x')?.[1]; for (const [o, m] of clients) for (const [id, fs] of m) if (fs.some(f => (!f.kinds || f.kinds.includes(a.kind)) && (!f['#x'] || f['#x'].includes(topic)))) o.json(['EVENT', id, a]); } };
  });
  await new Promise<void>(r => s.listen(0, r)); return { url: `ws://localhost:${(s.address() as AddressInfo).port}`, count: () => events, close: () => { s.closeAllConnections(); s.close(); } };
}

/** Without a graphics card, drawing the full game takes more than a second per frame. Everything else runs for real; NET_DRAW=1 draws too. */
const NO_DRAWING = `Object.defineProperty(window, '__game', { configurable: true, set(g) { Object.defineProperty(window, '__game', { value: g, writable: true }); const s = g.shaders; if (s) { s.start = s.warm = () => {}; s.settle = () => 0; } g.render = () => {}; } });`;
export interface Tabs { browser: Browser; base: string; signal: Awaited<ReturnType<typeof signalling>>; errors: string[]; open(context: BrowserContext, query: string): Promise<Page>; context(): Promise<BrowserContext>; close(): Promise<void> }
export async function tabs(o: { publicRelays?: boolean } = {}): Promise<Tabs> {
  const signal = await signalling(); process.env.VITE_NOSTR_RELAYS = o.publicRelays ? '' : signal.url; const { createServer } = await import('vite'), { chromium } = await import('playwright-core');
  const vite = await createServer({ server: { port: 5391, strictPort: false }, logLevel: 'error' }); await vite.listen(); const base = `http://localhost:${(vite.httpServer!.address() as AddressInfo).port}/`, errors: string[] = [], draw = !!process.env.NET_DRAW;
  const at = [process.env.CHROME_PATH, '/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && fs.existsSync(f));
  const browser = await chromium.launch({ ...(at ? { executablePath: at } : {}), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--mute-audio', '--ignore-gpu-blocklist', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'] });
  return { browser, base, signal, errors,
    context: async () => { const c = await browser.newContext({ viewport: { width: 192, height: 108 } }); if (!draw) await c.addInitScript(NO_DRAWING); return c; },
    async open(context, query) {
      const page = await context.newPage(); page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if ((m.type() === 'error' || /^\[net/.test(m.text())) && !/favicon|WebGL|GPU|swiftshader/i.test(m.text())) errors.push(m.text()); });
      await page.goto(`${base}?auto=1&q=low&${/* packing pictures on a graphics chip that is not there takes most of a minute */ draw ? '' : 'rawtex=1&'}${/(^|&)at=/.test(query) ? '' : 'at=-62,-330,1.57&'}${query}`); await page.waitForFunction('window.__ready', null, { timeout: 90_000 }); return page;
    },
    async close() { await browser.close(); await vite.close(); signal.close(); } };
}
export const until = (p: Page, js: string, ms = 30_000) => p.waitForFunction(js, null, { timeout: ms, polling: 100 });
