/**
 * Icon set, drawn for this game on a 24 x 24 grid. 's' = 2 px stroke, 'f' = fill (even-odd).
 * Used by DOM (svg) and canvas (Path2D). Unknown names fall back to a dot. Names are listed in docs/notes/ui.md.
 */
type Def = readonly ['s' | 'f', string];
const I = {
  dot: ['f', 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z'],
  star: ['f', 'M12 2.6l2.8 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.8 3.2 1.3-6.5L2.6 9.4l6.6-.8z'],
  pin: ['f', 'M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.800 7-13a7 7 0 0 0-7-7zm0 9.600a2.600 2.600 0 1 1 0-5.200 2.600 2.600 0 0 1 0 5.200z'],
  flag: ['s', 'M5 21V4M5 4.500c4-2 8 2 14 0v9c-6 2-10-2-14 0'],
  arrow: ['f', 'M12 2.500l7.500 18.500L12 16.800 4.500 21z'],
  person: ['s', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 21c.4-4.500 3.300-7 7.500-7s7.100 2.500 7.500 7'],
  people: ['s', 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.3-4 2.800-6 6.500-6s6.200 2 6.500 6M15.500 4.400a3.500 3.500 0 0 1 0 6.200M18 14.500c2.100.9 3.300 2.700 3.500 5.500'],
  car: ['s', 'M3 16.500v-4l2-1.200L7 6.500h10l2 4.800 2 1.200v4zM5 11.500h14M6 16.500V19M18 16.500V19'],
  bike: ['s', 'M6 18.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM18 18.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM6 15l3-7h6l3 7M9.500 8l3 7L15 8M7.500 8h3.500M15 8V5.500h2.500'],
  bus: ['s', 'M4 17V6.500Q4 4 6.500 4h11Q20 4 20 6.500V17zM4 11.500h16M7 17v3M17 17v3M7.500 14.300h.1M16.500 14.300h.1'],
  box: ['s', 'M3.500 7.500L12 3l8.500 4.500v9L12 21l-8.500-4.500zM3.500 7.500L12 12l8.500-4.500M12 12v9'],
  bag: ['s', 'M5 8h14l1 13H4zM8.500 8V7a3.500 3.500 0 0 1 7 0v1'],
  wrench: ['s', 'M14.500 9.500l-9 9a2.100 2.100 0 0 1-3-3l9-9M11.500 6.500A5 5 0 0 1 18 2.700l-3 3 .6 2.700 2.700.6 3-3a5 5 0 0 1-6.800 6.200z'],
  home: ['s', 'M3 11.500L12 4l9 7.500M5.500 9.800V20h13V9.800M10 20v-6h4v6'],
  garage: ['s', 'M3 20V9l9-5 9 5v11M7 20v-8.500h10V20M7 14.500h10M7 17.300h10'],
  food: ['s', 'M7 3v7a2.500 2.500 0 0 1-5 0V3M4.500 3v18M17 21v-7h-3V8c0-3 1.500-5 3-5zM17 3v18'],
  cafe: ['s', 'M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10.500h1.500a2.500 2.500 0 0 1 0 5H17M8 3v2.500M12.500 3v2.500'],
  book: ['s', 'M12 6.500C10 5 7 4.500 3.500 4.500v13.800c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500zM12 6.500v13.800'],
  building: ['s', 'M4 21V10l8-6 8 6v11zM9.500 21v-5a2.500 2.500 0 0 1 5 0v5M8 11.500h.1M16 11.500h.1M12 9.500h.1'],
  ticket: ['s', 'M3 7h18v3.500a1.800 1.800 0 0 0 0 3.500V17H3v-3a1.800 1.800 0 0 0 0-3.500zM14.500 7.500v2M14.500 11.500v1.500M14.500 15v1.500'],
  tree: ['s', 'M12 21v-8M12 15.500l3-2.500M7.500 15a4.500 4.500 0 0 1-1.500-8 6 6 0 0 1 12 0 4.500 4.500 0 0 1-1.500 8z'],
  cap: ['s', 'M2 9.500L12 5l10 4.500L12 14zM6.500 11.800V17c3 2.300 8 2.300 11 0v-5.200M21 10v5.500'],
  fountain: ['s', 'M4 17h16l-1.500 4h-13zM12 17V7M12 7c-1-3.500-5-3-5 1M12 7c1-3.500 5-3 5 1M12 11c-2-2.500-7-1.500-8 2M12 11c2-2.500 7-1.500 8 2'],
  shield: ['s', 'M12 3l7.500 2.500v6c0 4.500-3 7.700-7.500 9.500-4.500-1.800-7.500-5-7.500-9.500v-6zM8.800 11.800l2.300 2.300 4.200-4.400'],
  heart: ['s', 'M12 20S3.500 14.800 3.500 9A4.500 4.500 0 0 1 12 6.800 4.500 4.500 0 0 1 20.500 9C20.500 14.800 12 20 12 20z'],
  bolt: ['f', 'M13.500 2L4.500 13.500h6L9 22l10-12.500h-6.300z'],
  phone: ['s', 'M7 2.500h10v19H7zM10.500 18.500h3'],
  chat: ['s', 'M3.500 5h17v11.500H11L6.500 20.500v-4h-3zM8 9.300h8M8 12.500h5'],
  camera: ['s', 'M3 7.500h4L8.500 5h7L17 7.500h4V19H3zM12 16.500a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400z'],
  radio: ['s', 'M3 9h18v11H3zM6 9l11-5.500M8.500 17a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM14 12.500h4M14 16h4'],
  music: ['s', 'M9 18V5.500L19 3.500V16M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z'],
  gear: ['s', 'M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400zM12 2.800v3M12 18.200v3M2.800 12h3M18.200 12h3M5.500 5.500l2.100 2.100M16.400 16.400l2.100 2.100M18.500 5.500l-2.100 2.100M7.600 16.400l-2.100 2.100'],
  map: ['s', 'M3 6.500l6-2.500 6 2.500 6-2.500v13.500L15 20l-6-2.500L3 20zM9 4v13.500M15 6.500V20'],
  stats: ['s', 'M4 21V12h4v9M10 21V4h4v17M16 21v-6h4v6M2.500 21h19'],
  trophy: ['s', 'M7 4h10v6a5 5 0 0 1-10 0zM7 5.500H3.500C3.500 9 5 10.500 7.200 10.700M17 5.500h3.500c0 3.500-1.500 5-3.700 5.200M12 15v3.500M8 20.500h8'],
  lock: ['s', 'M5 11h14v10H5zM8 11V7.500a4 4 0 0 1 8 0V11M12 15v2.500'],
  key: ['s', 'M8 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zM12.500 12H21v3.500M17.500 12v3'],
  clock: ['s', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.300l3.500 2'],
  cash: ['s', 'M2.500 6.500h19v11h-19zM12 14.700a2.700 2.700 0 1 0 0-5.400 2.700 2.700 0 0 0 0 5.400zM6 12h.1M18 12h.1'],
  check: ['s', 'M4.500 12.500l5 5 10-11'],
  cross: ['s', 'M5.500 5.500l13 13M18.500 5.500l-13 13'],
  plus: ['s', 'M12 5v14M5 12h14'],
  minus: ['s', 'M5 12h14'],
  left: ['s', 'M15 4.500L7.500 12l7.500 7.500'],
  right: ['s', 'M9 4.500l7.500 7.500L9 19.500'],
  up: ['s', 'M4.500 15L12 7.500l7.500 7.500'],
  down: ['s', 'M4.500 9l7.500 7.500L19.500 9'],
  search: ['s', 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L21 21'],
  layers: ['s', 'M12 3.500l9 5-9 5-9-5zM3.500 12.800L12 17.500l8.500-4.700M3.500 16.500l8.500 4.700 8.500-4.700'],
  copy: ['s', 'M8.500 8.500H20V21H8.500zM15.500 8.500V3H4v12.500h4.500'],
  link: ['s', 'M10 14a4 4 0 0 0 5.700 0l3.500-3.500a4 4 0 0 0-5.700-5.700L12 6.300M14 10a4 4 0 0 0-5.700 0l-3.500 3.500a4 4 0 0 0 5.700 5.700l1.500-1.500'],
  target: ['s', 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 2v5M12 17v5M2 12h5M17 12h5'],
  pause: ['f', 'M6.500 4.500h4v15h-4zM13.500 4.500h4v15h-4z'],
  play: ['f', 'M6.500 3.800L20 12 6.500 20.200z'],
  door: ['s', 'M5 21V3.500h11V21M2.500 21h19M12.500 12.500h.1M19 8.500l2.500 2.500-2.500 2.500'],
  jump: ['s', 'M12 15.500V4M6.500 9L12 3.500 17.500 9M5 20.500h14'],
  run: ['s', 'M14.500 5.200a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400zM5.500 9.500l4-2.500 4 .8-2.500 6 4 2.700V22M11 13.800L9.500 17.500 4.500 19M13.500 7.800l2 3 3.500.7'],
  hand: ['s', 'M7.500 12V6.200a1.500 1.500 0 0 1 3 0V11M10.500 10.500V4a1.500 1.500 0 0 1 3 0v6.500M13.500 10.500V5.500a1.500 1.500 0 0 1 3 0V13M7.500 12L6 10.500a1.600 1.600 0 0 0-2.400 2l4 6.500c1.200 1.800 2.500 2.500 4.900 2.500 3.500 0 5.500-2.200 5.500-5.500V8.500a1.500 1.500 0 0 0-1.500-1.500'],
  horn: ['s', 'M3 10v4h4l8.500 5V5L7 10zM18.500 9a4 4 0 0 1 0 6M7.500 14v5.500h3v-3.700'],
  eye: ['s', 'M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  light: ['s', 'M11 5c-5 0-8 2.800-8 7s3 7 8 7zM14.500 7l6-1.500M14.500 12H21M14.500 17l6 1.500'],
  balloon: ['s', 'M12 17c3.800 0 6.500-3.600 6.500-7.500A6.500 6.500 0 0 0 5.500 9.500C5.500 13.400 8.200 17 12 17zM12 17l-1.500 2.500h3zM15 8.500A3 3 0 0 0 12.500 6'],
  cannon: ['s', 'M3 15L16.500 6.500l3 5L6.500 20zM8 21a3.500 3.500 0 1 0 0-7M19 4l2-1.500M21 7.500l2-.5'],
  shirt: ['s', 'M8.500 3.500L2.500 7l2.300 4L7 10v10.500h10V10l2.200 1 2.300-4-6-3.500c-.8 2.700-6.200 2.700-7 0z'],
  foam: ['s', 'M8 20a4.500 4.500 0 0 1-.5-9A5 5 0 0 1 17 9.500 4.500 4.500 0 0 1 16.500 20zM9 5h.1M14.500 4h.1M19.500 6.500h.1'],
  fist: ['s', 'M5 10V7.500a1.700 1.700 0 0 1 3.400 0 1.700 1.700 0 0 1 3.400-.5 1.700 1.700 0 0 1 3.400.3 1.700 1.700 0 0 1 3.300.7v5.500c0 3.500-2.500 6-6.500 6-4.200 0-7-2.300-7-6zM5 10h7.500a1.800 1.800 0 0 1 0 3.600H9.500'],
  crown: ['s', 'M4 18.500L2.500 7.500l5.500 4 4-7 4 7 5.500-4-1.500 11z'],
  info: ['s', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.500M12 7.500h.1'],
  warning: ['s', 'M12 3.500L22 20.500H2zM12 10v5M12 17.800h.1'],
  sound: ['s', 'M4 9.500v5h3.500L13 19V5L7.500 9.500zM16.500 9a4.500 4.500 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11'],
  expand: ['s', 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'],
  mask: ['s', 'M3 7c5-2.500 13-2.500 18 0 0 6-2 10-5.500 10-1.700 0-2-1.500-3.500-1.500S10.200 17 8.500 17C5 17 3 13 3 7zM7 10.500h3M14 10.500h3'],
  hourglass: ['s', 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9'],
  steer: ['s', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM3.300 10.500l6.700 1M20.700 10.500l-6.700 1M12 14v7'],
  brake: ['s', 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 9v3.500M12 15h.1M4 5a10.500 10.500 0 0 0 0 14M20 5a10.500 10.500 0 0 1 0 14'],
} satisfies Record<string, Def>;
export type IconName = keyof typeof I;
/** Names other systems are likely to use. */
const ALIAS: Record<string, IconName> = { mission: 'star', job: 'star', story: 'star', side: 'star', activity: 'ticket', race: 'flag', checkpoint: 'flag', finish: 'flag', delivery: 'box', package: 'box', parcel: 'box', shop: 'bag', store: 'bag', cloth: 'shirt', clothing: 'shirt', clothes: 'shirt', tshirt: 'shirt', mechanic: 'wrench', repair: 'wrench', safehouse: 'home', house: 'home', dorm: 'home', bed: 'home', snack: 'food', restaurant: 'food', coffee: 'cafe', police: 'shield', cop: 'shield', safety: 'shield', officer: 'shield', waypoint: 'pin', marker: 'pin', objective: 'target', destination: 'pin', goal: 'pin', player: 'arrow', friend: 'person', contact: 'person', giver: 'person', vehicle: 'car', dealer: 'car', taxi: 'car', truck: 'bus', shuttle: 'bus', bicycle: 'bike', golfcart: 'car', cart: 'car', collectible: 'eye', collect: 'eye', photo: 'camera', stunt: 'jump', drift: 'steer', health: 'heart', hospital: 'heart', money: 'cash', settings: 'gear', multiplayer: 'people', message: 'chat', messages: 'chat', contacts: 'person', jobs: 'star', timer: 'clock', time: 'clock', gadget: 'balloon', waterballoon: 'balloon', water: 'balloon', water_balloon: 'balloon', tshirt_cannon: 'cannon', foam_blaster: 'foam', fists: 'fist', punch: 'fist', weather: 'info', music_note: 'music', save: 'check', error: 'warning', library: 'book', school: 'cap', campus: 'building', tower: 'building' };
export function resolveIcon(name: string | undefined | null): IconName { const k = String(name ?? '').toLowerCase(); if (Object.hasOwn(I, k)) return k as IconName; if (Object.hasOwn(ALIAS, k)) return ALIAS[k]; const q = Object.keys(ALIAS).find(a => a.length > 3 && k.includes(a)); return q ? ALIAS[q] : 'dot'; }
export const iconDef = (n: string): Def => I[resolveIcon(n)];
export const ICON_NAMES = Object.keys(I) as IconName[];

/** SVG element for DOM code. */
export function iconEl(name: string, cls = 'ic'): SVGSVGElement {
  const [mode, d] = iconDef(name), NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `${cls} ic-${mode}`); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s;
}
const paths = new Map<string, Path2D>();
/** Draws an icon centred on (x, y) in the current transform. */
export function drawIcon(c: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, colour: string, rot = 0, weight = 2.4) {
  const n = resolveIcon(name), [mode, d] = I[n] as Def; let p = paths.get(n); if (!p) paths.set(n, (p = new Path2D(d)));
  c.save(); c.translate(x, y); if (rot) c.rotate(rot); const s = size / 24; c.scale(s, s); c.translate(-12, -12);
  if (mode === 'f') { c.fillStyle = colour; c.fill(p, 'evenodd'); } else { c.strokeStyle = colour; c.lineWidth = weight; c.lineCap = c.lineJoin = 'round'; c.stroke(p); } c.restore();
}
