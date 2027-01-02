import { describe, expect, it } from 'vitest';
import { cash, cashDelta, clean, clock, distance, duration, humanise, initials, length, readMs, speed } from '../src/ui/logic/format';
import { BINDS, glyph, parsePrompt, segments, touchKey } from '../src/ui/logic/keys';
import { applyMat, arch, clampArch, hitAngle, insideArch, NORTH, radarMatrix, radarScale, screenAngle } from '../src/ui/logic/radar';
import { pickNext, type Box } from '../src/ui/logic/focus';
import { CardQueue, Counters, HelpSlots, NoticeFeed, Rolling, SubtitleQueue } from '../src/ui/logic/feeds';
import { BlipRegistry, categoryOf, colourOf, PALETTES, shapeOf, type Category } from '../src/ui/logic/blips';
import { joinError, parseCode, shareLink } from '../src/ui/logic/lobby';
import { steer, stick } from '../src/ui/logic/stick';
import { Messages } from '../src/ui/logic/messages';
import { readUi, UI_DEFAULTS } from '../src/ui/logic/settings';
import { ICON_NAMES, resolveIcon } from '../src/ui/icons';
import { rng } from '../src/core/rng';

describe('formatting', () => {
  it('cash', () => { expect([0, 7, 1234, 1234567, -50, 250000000, NaN].map(cash)).toEqual(['$0', '$7', '$1,234', '$1,234,567', '-$50', '$250.0M', '$0']); expect([cashDelta(50), cashDelta(-1200)]).toEqual(['+$50', '-$1,200']); expect(cash(-.2)).toBe('$0'); });
  it('distance in both units, without jumping format at the seam', () => { expect([4, 304, 994, 996, 1500, 12000].map(m => distance(m, true))).toEqual(['0 m', '300 m', '990 m', '1.0 km', '1.5 km', '12 km']); expect([15, 100, 296, 299, 1609.344, 16100].map(m => distance(m, false))).toEqual(['50 ft', '350 ft', '950 ft', '0.2 mi', '1.0 mi', '10 mi']); expect(distance(Infinity, true)).toBe(''); });
  it('speed, clock, duration', () => { expect([speed(26.82, false), speed(-10, true)]).toEqual([60, 36]); expect([0, 12, 14.25, 23.999, 24.5, -1].map(clock)).toEqual(['12:00 am', '12:00 pm', '2:15 pm', '11:59 pm', '12:30 am', '11:00 pm']); expect([5, 65, 3661, -3].map(duration)).toEqual(['0:05', '1:05', '1:01:01', '0:00']); });
  it('names and untrusted text', () => { expect(humanise('carsStolen')).toBe('Cars stolen'); expect(humanise('best_time')).toBe('Best time'); expect([initials('Dr. Ada  Park'), initials(''), initials('zed')]).toEqual(['DP', '?', 'Z']); expect(clean('a\u202eb\u0000\n c')).toBe('a b c'); expect(clean('x'.repeat(50), 10)).toHaveLength(10); expect(clean(undefined)).toBe(''); expect(clean('<img src=x>')).toBe('<img src=x>'); expect(readMs('hi')).toBe(1800); expect(readMs('x'.repeat(999))).toBe(9000); });
});

describe('prompts', () => {
  it('splits a key from its label', () => { for (const s of ['E: Order a latte', 'E — Order a latte', '[E] Order a latte', 'E - Order a latte']) expect(parsePrompt(s)).toEqual({ key: 'E', text: 'Order a latte' }); expect(parsePrompt('Tip: look both ways').key).toBeNull(); expect(parsePrompt('Order a latte')).toEqual({ key: null, text: 'Order a latte' }); expect(parsePrompt('Space: jump')).toEqual({ key: 'Space', text: 'jump' }); });
  it('names keys for the device in use', () => { expect([glyph('E', 'kbm'), glyph('E', 'pad'), glyph('F', 'pad'), glyph('Space', 'pad', true), glyph('E', 'touch'), glyph('space', 'touch')]).toEqual(['E', 'B', 'Y', 'A', '', '']); });
  it('turns keys into button icons or words on touch', () => { expect([touchKey('E'), touchKey('Space'), touchKey('Space', true), touchKey('left click'), touchKey('Shift'), touchKey('Shift', true)]).toEqual([{ icon: 'hand' }, { icon: 'jump' }, { icon: 'brake' }, { icon: 'wave' }, { text: 'the stick all the way' }, { icon: 'bolt' }]); });
  it('finds key caps inside a tip', () => { expect(segments('Hold [Shift] to run [now]')).toEqual([{ text: 'Hold ' }, { key: 'Shift' }, { text: ' to run [now]' }]); });
  it('lists every action once per situation', () => { const k = BINDS.map(b => b.action + b.where); expect(new Set(k).size).toBe(k.length); });
});

describe('radar geometry', () => {
  const a = arch(190, 214);
  it('puts what is ahead at the top, and right on the right, for any heading', () => { for (let h = -4; h < 4; h += .37) { const m = radarMatrix(a, 120, -80, h, .8), f = applyMat(m, 120 + Math.cos(h) * 50, -80 + Math.sin(h) * 50), r = applyMat(m, 120 - Math.sin(h) * 50, -80 + Math.cos(h) * 50), c = applyMat(m, 120, -80); expect(c.x).toBeCloseTo(a.cx, 6); expect(c.y).toBeCloseTo(a.cy, 6); const ahead = applyMat(m, 120 + Math.cos(h) * 50, -80 + Math.sin(h) * 50); expect(ahead.x).toBeCloseTo(a.cx, 5); expect(ahead.y).toBeCloseTo(a.cy - 40, 5); void f; const right = applyMat(m, 120 - Math.sin(h) * 50, -80 + Math.cos(h) * 50); expect(right.x).toBeCloseTo(a.cx + 40, 5); expect(right.y).toBeCloseTo(a.cy, 5); void r; } });
  it('is a normal map when north is up', () => { const m = radarMatrix(a, 0, 0, NORTH, 1), e = applyMat(m, 10, 0), s = applyMat(m, 0, 10, { x: 0, y: 0 }); expect(e.x - a.cx).toBeCloseTo(10); expect(s.y - a.cy).toBeCloseTo(10); });
  it('clamps along the ray, exactly onto the inset outline', () => {
    const r = rng(5); for (let i = 0; i < 4000; i++) { const ang = r() * Math.PI * 2, d = r() * 900, x = a.cx + Math.cos(ang) * d, y = a.cy + Math.sin(ang) * d, m = 4 + r() * 10, q = clampArch(a, x, y, m);
      if (insideArch(a, x, y, m)) { expect(q.clamped).toBe(false); continue; } expect(q.clamped).toBe(true); expect(insideArch(a, q.x, q.y, m - 1e-6)).toBe(true); expect(insideArch(a, q.x + Math.cos(ang) * .01, q.y + Math.sin(ang) * .01, m)).toBe(false); expect(Math.abs((q.x - a.cx) * Math.sin(ang) - (q.y - a.cy) * Math.cos(ang))).toBeLessThan(1e-6); }
  });
  it('zooms out with speed', () => { expect(radarScale(95, false, 0)).toBeGreaterThan(radarScale(95, true, 0)); expect(radarScale(95, true, 5)).toBeGreaterThan(radarScale(95, true, 40)); expect(radarScale(95, true, 60)).toBe(radarScale(95, true, 42)); });
  it('damage direction', () => { expect(hitAngle(0, 0, 10, 0, 0)).toBeCloseTo(0); expect(hitAngle(0, 0, 0, 10, 0)).toBeCloseTo(Math.PI / 2); expect(Math.abs(hitAngle(0, 0, -10, 0, 0))).toBeCloseTo(Math.PI); expect(screenAngle(Math.PI * 2.5, 0)).toBeCloseTo(Math.PI / 2); });
});

describe('focus movement', () => {
  const grid: Box[] = Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) * 100, y: Math.floor(i / 3) * 60, w: 90, h: 50 })), from = (i: number, d: 'up' | 'down' | 'left' | 'right') => { const o = grid.filter((_, k) => k !== i), n = pickNext(grid[i], o, d); return n < 0 ? -1 : grid.indexOf(o[n]); };
  it('walks a grid', () => { expect([from(4, 'up'), from(4, 'down'), from(4, 'left'), from(4, 'right')]).toEqual([1, 7, 3, 5]); });
  it('wraps vertically in the same column, never sideways', () => { expect([from(1, 'up'), from(8, 'down'), from(5, 'right'), from(3, 'left')]).toEqual([7, 2, -1, -1]); });
  it('can reach every item from every item', () => { for (let s = 0; s < 9; s++) { const seen = new Set([s]), q = [s]; while (q.length) for (const d of ['up', 'down', 'left', 'right'] as const) { const n = from(q[0], d); if (n >= 0 && !seen.has(n)) { seen.add(n); q.push(n); } if (d === 'right') q.shift(); if (!q.length) break; } expect(seen.size).toBe(9); } });
});

describe('help slots', () => {
  const step = (h: HelpSlots, f: () => void, n = 1) => { for (let i = 0; i < n; i++) { f(); h.update(1 / 60); } };
  it('keeps a mission tip while the player streams null every frame', () => { const h = new HelpSlots(); step(h, () => h.set(null), 10); h.set('Hold [Shift] to sprint'); step(h, () => h.set(null), 30); expect(h.tip).toBe('Hold [Shift] to sprint'); step(h, () => { h.set(null); h.set(null); }); expect(h.tip).toBeNull(); });
  it('a single null clears both when nobody streams', () => { const h = new HelpSlots(); h.set('Look left'); h.update(.1); h.set('E: Talk'); h.update(.1); expect(h.prompt).toEqual({ key: 'E', text: 'Talk' }); h.set(null); h.update(.1); expect([h.prompt, h.tip]).toEqual([null, null]); });
  it('prompts come and go with the stream, tips expire on time', () => { const h = new HelpSlots(); step(h, () => h.set('E: Talk'), 5); h.set('Nice view', 1000); step(h, () => h.set('E: Talk'), 50); expect(h.tip).toBe('Nice view'); step(h, () => h.set(null), 20); expect(h.prompt).toBeNull(); expect(h.tip).toBeNull(); });
});

describe('timed feeds', () => {
  it('subtitles queue, resolve in order, and one press skips one line', async () => { const q = new SubtitleQueue(), done: number[] = []; void q.push('A', 'one', 1000).then(() => done.push(1)); void q.push('B', 'two', 1000).then(() => done.push(2)); expect(q.current?.text).toBe('one'); expect(q.skip()).toBe(false); q.update(.2); expect(q.skip()).toBe(true); expect(q.skip()).toBe(false); expect(q.current?.text).toBe('two'); q.update(1.1); await Promise.resolve(); expect(done).toEqual([1, 2]); expect(q.current).toBeNull(); });
  it('clearing never leaves a script waiting', async () => { const q = new SubtitleQueue(), p = Promise.all([q.push('A', 'x'), q.push('A', 'y')]); q.clear(); await p; expect(q.current).toBeNull(); });
  it('a repeated wiped-out card upgrades the first instead of stacking', () => { const c = new CardQueue(); c.push('Oops', undefined, 'wasted'); c.push('Wiped out', 'Smoothie $20', 'wasted'); expect(c.current).toMatchObject({ title: 'Wiped out', sub: 'Smoothie $20' }); c.update(5); expect(c.current).toBeNull(); });
  it('being knocked out jumps the queue', () => { const c = new CardQueue(); c.push('Job done', '', 'pass'); c.push('Next', '', 'info'); c.push('Out cold', '', 'wasted'); expect(c.current?.style).toBe('wasted'); c.update(5); expect(c.current).toBeNull(); });
  it('notices merge repeats and stay bounded', () => { const f = new NoticeFeed(4); for (let i = 0; i < 9; i++) f.push('n' + i); expect(f.list).toHaveLength(4); f.push('n3'); expect(f.list[3].count).toBe(2); let most = 0; for (let i = 0; i < 900; i++) { f.update(.1); most = Math.max(most, f.list.length); } expect(most).toBe(4); expect(f.idle).toBe(true); for (let i = 0; i < 99; i++) f.push('m' + i); for (let i = 0; i < 20; i++) f.update(1); expect(new NoticeFeed()['max']).toBe(2); let k = 0; while (!f.idle && k++ < 99) f.update(1); expect(k).toBeLessThan(40); });
  it('notices wait while something bigger has the floor, then come one by one', () => { const f = new NoticeFeed(4); f.push('before'); f.hush = true; f.push('a'); f.push('b'); f.push('b'); f.update(.1); expect(f.list.map(n => n.text)).toEqual(['before']); f.hush = false; f.update(.1); expect(f.list.map(n => n.text)).toEqual(['before', 'a']); f.push('c'); f.update(.5); expect(f.list).toHaveLength(2); for (let i = 0; i < 34; i++) f.update(.1); expect(f.list.map(n => [n.text, n.count])).toEqual([['before', 1], ['a', 1], ['b', 2], ['c', 1]]); expect(f.idle).toBe(false); for (let i = 0; i < 80; i++) f.update(.1); expect(f.idle).toBe(true); });
  it('counters only signal real changes', () => { const c = new Counters(); c.set('t', { label: 'Time', value: '1:00' }); const v = c.version; c.set('t', { label: 'Time', value: '1:00' }); expect(c.version).toBe(v); c.set('t', { label: 'Time', value: '0:59' }); expect(c.version).toBe(v + 1); c.set('zz', null); expect(c.version).toBe(v + 1); c.set('t', null); expect(c.map.size).toBe(0); });
  it('rolling cash lands exactly, up and down', () => { const r = new Rolling(0); for (const t of [1, 987654, 3, -20]) { r.set(t); let prev = r.shown; for (let i = 0; i < 240; i++) { const s = r.update(1 / 60); expect(Math.abs(t - s)).toBeLessThanOrEqual(Math.abs(t - prev)); prev = s; } expect(r.shown).toBe(t); } });
});

describe('blips', () => {
  it('sorts likely icon names into legend groups', () => { const t: [string, Category][] = [['mission', 'job'], ['delivery', 'delivery'], ['race', 'race'], ['bike_shop', 'shop'], ['mechanic', 'shop'], ['home', 'home'], ['garage', 'vehicle'], ['police', 'police'], ['golf', 'activity'], ['objective', 'target'], ['friend', 'people'], ['??', 'place']]; for (const [i, c] of t) expect([i, categoryOf(i)]).toEqual([i, c]); });
  it('old handles cannot touch a newer blip with the same id', () => { const r = new BlipRegistry(), a = r.add({ id: 'x', pos: { x: 0, z: 0 }, icon: 'shop', route: true }), b = r.add({ id: 'x', pos: { x: 5, z: 5 }, icon: 'race' }); a.update({ label: 'no' }); a.remove(); expect(r.all.get('x')?.label).toBeUndefined(); b.update({ route: true }); expect(r.routed()?.pos.x).toBe(5); b.update({ hidden: true }); expect(r.routed()).toBeNull(); b.remove(); expect(r.all.size).toBe(0); });
  it('leads to the nearest of several drops, without jumping about', () => { const r = new BlipRegistry(), add = (id: string, x: number) => r.add({ id, pos: { x, z: 0 }, icon: 'objective' }), a = add('a', 0), b = add('b', 100); r.add({ id: 's', pos: { x: 49, z: 0 }, icon: 'shop' }); expect(r.goal(40, 0)?.id).toBe('a'); expect(r.goal(55, 0)?.id).toBe('a'); expect(r.goal(80, 0)?.id).toBe('b'); a.remove(); b.update({ hidden: true }); expect(r.goal(0, 0)).toBeNull(); r.add({ id: 'c', pos: { x: 900, z: 0 }, icon: 'job', route: true }); expect(r.goal(0, 0)?.id).toBe('c'); });
  it('categories that share a shape stay apart in the colour-blind palettes', () => {
    const lin = (v: number) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), rgb = (h: string) => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255)), mul = (m: number[], v: number[]) => [0, 1, 2].map(r => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
    const lab = (v: number[]) => { const f = (t: number) => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), x = f((.4124 * v[0] + .3576 * v[1] + .1805 * v[2]) / .9505), y = f(.2126 * v[0] + .7152 * v[1] + .0722 * v[2]), z = f((.0193 * v[0] + .1192 * v[1] + .9505 * v[2]) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
    const SIM = { redgreen: [[.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998], [.367322, .860646, -.227968, .280085, .672501, .047413, -.01182, .04294, .968881]], blueyellow: [[1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .3039]] };
    const cats = Object.keys(PALETTES.standard) as Category[]; for (const mode of ['redgreen', 'blueyellow'] as const) for (const m of SIM[mode]) for (const a of cats) for (const b of cats) if (a < b && shapeOf(a) === shapeOf(b)) { const p = lab(mul(m, rgb(PALETTES[mode][a]))), q = lab(mul(m, rgb(PALETTES[mode][b]))), d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); expect([mode, a, b, d > 12]).toEqual([mode, a, b, true]); }
  });
  it('caller colours apply in standard mode only', () => { const b = { color: '#123456', cat: 'race' as Category }; expect(colourOf(b, 'standard')).toBe('#123456'); expect(colourOf(b, 'redgreen')).toBe(PALETTES.redgreen.race); });
  it('on the map a balloon is for riding and a door for going in', () => { const r = new BlipRegistry(), add = (icon: string) => { r.add({ id: icon, pos: { x: 0, z: 0 }, icon }); const b = r.all.get(icon)!; return [resolveIcon(b.icon), b.cat]; }; expect([add('balloon'), add('door'), add('viewpoint'), add('hot-air balloon'), add('room')]).toEqual([['hotair', 'activity'], ['doorway', 'place'], ['viewpoint', 'activity'], ['hotair', 'activity'], ['doorway', 'place']]); expect(resolveIcon('balloon')).toBe('balloon'); });
  it('a golf hole is not rounded', () => expect([length(55, false), length(55, true), distance(55, false)]).toEqual(['180 ft', '55 m', '200 ft']));
  it('icon names resolve, unknown ones to a dot', () => { expect(ICON_NAMES.length).toBeGreaterThan(50); expect([resolveIcon('mechanic'), resolveIcon('Water_Balloon'), resolveIcon('constructor'), resolveIcon(undefined), resolveIcon('\u{1F697}')]).toEqual(['wrench', 'balloon', 'dot', 'dot', 'dot']); });
});

describe('lobby', () => {
  it('reads codes from whatever people paste', () => { for (const s of ['abcde', ' AB-CDE ', 'ab cde', 'https://x.app/?join=ABCDE', 'x.app/?a=1&join=abcde#top']) expect(parseCode(s)).toBe('ABCDE'); expect(parseCode('')).toBe(''); expect(parseCode('%E0%A4%A')).toBe('E0A4A'); });
  it('share links drop everything else', () => { expect(shareLink('https://x.app/play?auto=1&at=0,0#z', 'QRST')).toBe('https://x.app/play?join=QRST'); expect(parseCode(shareLink('http://localhost:5199/', 'W2X9'))).toBe('W2X9'); });
  it('errors are sentences for people', () => { for (const e of [new Error('Room is full'), 'timeout', new Error('ICE failed'), undefined, { message: 'peer version mismatch' }]) expect(joinError(e)).toMatch(/^[A-Z].*\.$/); expect(joinError(new Error('Room is full'))).toContain('full'); });
});

describe('touch stick', () => {
  it('dead zone, full travel, forward is up', () => { expect(stick(3, 2, 50)).toMatchObject({ x: 0, y: 0 }); const f = stick(0, -50, 50); expect(f.y).toBeCloseTo(1); expect(Math.abs(f.x)).toBeLessThan(1e-9); const far = stick(400, 0, 50); expect(far.x).toBeCloseTo(1); expect(far.knobX).toBeCloseTo(50); });
  it('sprints only when pushed forward past the rim', () => { expect([stick(0, -70, 50).sprint, stick(0, 70, 50).sprint, stick(70, 0, 50).sprint, stick(0, -52, 50).sprint]).toEqual([true, false, false, false]); });
  it('steering is soft near the centre and complete at the end', () => { expect(steer(.2)).toBeLessThan(.1); expect(steer(1)).toBe(1); expect(steer(-1)).toBe(-1); });
});

describe('saved data', () => {
  const store = (init: Record<string, unknown> = {}) => ({ d: init, get<T>(k: string, def: T): T { return (this.d[k] as T) ?? def; }, set(k: string, v: unknown) { this.d[k] = JSON.parse(JSON.stringify(v)); } });
  it('messages survive a reload, group by sender, and stay bounded', () => { const s = store(), m = new Messages(s); m.add('Ana', 'hi', 9); m.add('Bo', 'yo', 10); m.add('Ana', 'again', 11); m.add('Ana', 'again', 11); expect(m.unread).toBe(3); const r = new Messages(s); expect(r.threads().map(t => [t.from, t.items.length, t.unread])).toEqual([['Ana', 2, 2], ['Bo', 1, 1]]); r.markRead('Ana'); expect(new Messages(s).unread).toBe(1); for (let i = 0; i < 200; i++) r.add('Spam', String(i), 0); expect(new Messages(s).items.length).toBe(80); });
  it('damaged saves fall back to defaults', () => { expect(new Messages(store({ 'ui.messages': { a: 1 } })).items).toEqual([]); expect(new Messages(store({ 'ui.messages': [null, 3, { from: 'A', text: 'ok', tod: 1, read: true }] })).items).toHaveLength(1); expect(readUi({ textSize: 'big', hudSize: 99, blipColours: 'x', motion: 7 })).toEqual({ ...UI_DEFAULTS, hudSize: 1.5 }); expect(readUi({})).toEqual(UI_DEFAULTS); });
});
