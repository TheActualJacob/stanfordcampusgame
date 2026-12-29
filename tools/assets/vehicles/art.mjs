/** Drawn texture layers: number plates (32 invented ones) and lettering for the working vehicles. All names are made up. */
import sharp from 'sharp';
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`), COND = 'DIN Condensed, Arial Narrow, Helvetica Neue, Helvetica', SANS = 'Helvetica Neue, Helvetica, Arial';
const t = (x, y, s, fill, txt, o = '') => `<text x="${x}" y="${y}" font-family="${SANS}" font-size="${s}" fill="${fill}" ${o}>${txt}</text>`;
/** Pixel rectangles in the 1024² decal layer: [x, y, w, h]. */
export const DECAL = { safety: [0, 0, 512, 128], unit: [512, 0, 256, 128], badge: [768, 0, 128, 128], engine: [0, 128, 512, 128], six: [512, 128, 128, 128], margo: [0, 256, 768, 128], led: [0, 384, 512, 96], dining: [0, 480, 512, 224], gauges: [512, 384, 256, 128], screen: [768, 384, 256, 128], utility: [512, 512, 512, 96], fire: [512, 608, 512, 96], dial: [640, 128, 384, 64], led2: [0, 704, 512, 64], chevrons: [512, 704, 512, 128], scoop: [0, 832, 768, 192], keep: [640, 192, 384, 64], volta: [768, 832, 256, 64] };
const at = (k, body) => `<svg x="${DECAL[k][0]}" y="${DECAL[k][1]}" width="${DECAL[k][2]}" height="${DECAL[k][3]}" viewBox="0 0 ${DECAL[k][2]} ${DECAL[k][3]}">${body}</svg>`;
const led = (w, h) => Array.from({ length: Math.ceil(w / 4) }, (_, i) => `<rect x="${i * 4}" width="1.3" height="${h}" fill="#0b0b0a"/>`).join('') + Array.from({ length: Math.ceil(h / 4) }, (_, i) => `<rect y="${i * 4}" width="${w}" height="1.3" fill="#0b0b0a"/>`).join('');
export const LAYER_ART = {
  async plates() {
    const L = 'ABCDEFGHJKLMNPRSTUVWXYZ', r = (() => { let s = 7; return n => (s = (s * 48271) % 2147483647) % n; })(); let b = '', h = '';
    for (let i = 0; i < 32; i++) { const x = (i % 4) * 256, y = (i >> 2) * 128, work = i >= 28, old = i % 9 === 4, no = work ? `${1 + r(9)}${r(10)}${r(10)}${r(10)}${r(10)}${r(10)}${r(10)}` : `${1 + r(9)}${L[r(23)]}${L[r(23)]}${L[r(23)]}${r(10)}${r(10)}${r(10)}`, bg = old ? '#1d2f63' : '#e9e8e2', ink = old ? '#e4b93a' : work ? '#1c3a2a' : '#1b2a55';
      b += `<g transform="translate(${x} ${y})"><rect width="256" height="128" fill="#77787a"/><rect x="3" y="3" width="250" height="122" rx="11" fill="${bg}"/>${old ? '' : `<rect x="3" y="3" width="250" height="26" rx="11" fill="${work ? '#c9d6c4' : '#dfe6ee'}"/>`}<text x="128" y="25" text-anchor="middle" font-family="Snell Roundhand, Georgia" font-style="italic" font-weight="bold" font-size="23" fill="${old ? '#e4b93a' : work ? '#1c3a2a' : '#a5272c'}">${work ? 'Farm service' : 'Golden Hills'}</text><text x="128" y="97" text-anchor="middle" font-family="${COND}" font-weight="bold" font-size="82" fill="${ink}">${no}</text><text x="128" y="118" text-anchor="middle" font-family="${SANS}" font-size="10" letter-spacing="1.6" fill="${ink}">${work ? 'EXEMPT' : 'LAND OF LONG AFTERNOONS'}</text>${[[14, 16], [242, 16], [14, 112], [242, 112]].map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="#55565a"/>`).join('')}${work ? '' : `<rect x="222" y="106" width="20" height="13" rx="2" fill="${['#c8472f', '#2f7a4a', '#d2a52c'][r(3)]}"/>`}</g>`;
      h += ''; } return { color: sharp(svg(1024, 1024, b)).ensureAlpha(), rm: { create: { width: 512, height: 512, channels: 3, background: { r: 95, g: 0, b: 255 } } } };
  },
  async decals() {
    const G = '#c9a23a', b = [
      at('safety', `<text x="256" y="72" text-anchor="middle" font-family="Arial Rounded MT Bold, Avenir Next, Helvetica" font-size="66" fill="#f2f1ec">Campus Safety</text><text x="256" y="112" text-anchor="middle" font-family="Arial Rounded MT Bold, Avenir Next, Helvetica" font-size="27" fill="#f2f1ec">Walk home? Just wave.</text>`),
      at('unit', t(128, 100, 100, '#f2f1ec', '14', 'text-anchor="middle" font-weight="bold"')),
      at('badge', `<circle cx="64" cy="64" r="58" fill="#3f6f5b"/><circle cx="64" cy="64" r="50" fill="none" stroke="#f0ead8" stroke-width="3"/><path d="M46 88h36l-5-40H51z" fill="#f3c766"/><path d="M44 48h40l-8-12H52z M42 88h44v7H42z M61 24h6v12h-6z" fill="#f0ead8"/><path d="M55 48l-2 40M73 48l2 40" stroke="#3f6f5b" stroke-width="3"/>`),
      at('engine', t(12, 98, 92, '#f4efe0', 'ENGINE 6', 'font-weight="bold"')),
      at('six', t(64, 112, 128, '#f4efe0', '6', 'text-anchor="middle" font-weight="bold"')),
      at('margo', t(8, 84, 88, '#8c1c1c', 'Margo Shuttle', 'font-weight="bold" font-style="italic"') + t(12, 118, 26, '#4c4a46', 'Free to ride. Every stop, most of the time.', 'font-weight="500"')),
      at('led', `<rect width="512" height="96" fill="#0b0b0a"/>` + t(18, 72, 66, '#ffb02a', 'X  OVAL LOOP', 'font-weight="bold"') + led(512, 96)),
      at('led2', `<rect width="512" height="64" fill="#0b0b0a"/>` + t(14, 50, 50, '#ffb02a', 'X  STATION + QUAD', 'font-weight="bold"') + led(512, 64)),
      at('dining', `<path d="M60 112c0-46 30-76 84-84 6 60-18 100-66 104l-14 60h-10l14-64z" fill="#3f6b45"/><path d="M70 130c18-30 34-52 62-86" stroke="#e8e6dc" stroke-width="5" fill="none"/>` + t(168, 118, 58, '#2f3a33', 'Farm Dining', 'font-weight="bold"') + t(170, 156, 19.5, '#5d6a60', 'Hot food, cold salad, warm welcome', '')),
      at('gauges', `<rect width="256" height="128" fill="#08090a"/>` + [66, 190].map((x, k) => `<circle cx="${x}" cy="66" r="52" fill="#101214" stroke="#5a5d60" stroke-width="3"/>` + Array.from({ length: 11 }, (_, i) => { const a = (-220 + i * 26) * Math.PI / 180; return `<line x1="${x + Math.cos(a) * 40}" y1="${66 + Math.sin(a) * 40}" x2="${x + Math.cos(a) * 48}" y2="${66 + Math.sin(a) * 48}" stroke="#e8e8e8" stroke-width="3"/>`; }).join('') + `<line x1="${x}" y1="66" x2="${x + (k ? -30 : -34)}" y2="${k ? 86 : 78}" stroke="#ff5a2a" stroke-width="4"/>`).join('') + `<rect x="112" y="88" width="32" height="20" fill="#22384a"/>`),
      at('screen', `<rect width="256" height="128" rx="6" fill="#0a1016"/><rect x="8" y="8" width="150" height="112" fill="#1b2c33"/><path d="M8 90l40-30 34 14 50-46 26 12" stroke="#e0b04a" stroke-width="6" fill="none"/><path d="M8 40l60 20 30 60" stroke="#4d6a74" stroke-width="5" fill="none"/>` + [20, 52, 84].map(y => `<rect x="170" y="${y}" width="76" height="22" rx="4" fill="#22333c"/>`).join('')),
      at('utility', t(8, 66, 50, '#2c3b33', 'GROUNDS CREW 22', 'font-weight="bold"')),
      at('fire', t(10, 76, 76, '#f4efe0', 'FARM FIRE', 'font-weight="bold"')),
      at('dial', t(6, 46, 40, '#f2f1ec', 'HERE TO HELP', 'font-weight="bold"')),
      at('keep', t(6, 42, 28, '#f2f1ec', 'Walk home with us: 5-0199', 'font-weight="500"')),
      at('chevrons', `<rect width="512" height="128" fill="#b3201a"/>` + Array.from({ length: 9 }, (_, i) => `<path d="M${i * 64 - 32} 128l64-128h32l-64 128z" fill="#e6cf3c"/>`).join('')),
      at('scoop', `<rect width="768" height="192" rx="26" fill="#e8843c"/><rect x="8" y="8" width="752" height="176" rx="20" fill="none" stroke="#f7ead2" stroke-width="6"/><text x="384" y="112" text-anchor="middle" font-family="Cooper Black, Georgia" font-weight="bold" font-size="86" fill="#f9efdc">SCOOP TRUCK</text>` + t(384, 158, 34, '#f9efdc', 'ICE CREAM, MOSTLY', 'text-anchor="middle" letter-spacing="8"')),
      at('volta', t(4, 50, 52, '#d6d7d9', 'VOLTA', 'letter-spacing="16" font-weight="500"')),
    ]; return { color: sharp(svg(1024, 1024, b.join(''))).ensureAlpha(), rm: { create: { width: 512, height: 512, channels: 3, background: { r: 95, g: 0, b: 255 } } } };
  },
};
