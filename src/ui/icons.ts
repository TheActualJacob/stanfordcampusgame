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
  gear: ['s', 'M21.43 10.19L21.43 13.81L18.69 14.07L18.19 15.27L19.95 17.38L17.38 19.95L15.27 18.19L14.07 18.69L13.81 21.43L10.19 21.43L9.93 18.69L8.73 18.19L6.62 19.95L4.05 17.38L5.81 15.27L5.31 14.07L2.57 13.81L2.57 10.19L5.31 9.93L5.81 8.73L4.05 6.62L6.62 4.05L8.73 5.81L9.93 5.31L10.19 2.57L13.81 2.57L14.07 5.31L15.27 5.81L17.38 4.05L19.95 6.62L18.19 8.73L18.69 9.93zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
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
  target: ['s', 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.1'],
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
  crown: ['s', 'M4 18.500L2.500 7.500l5.500 4 4-7 4 7 5.500-4-1.500 11z'],
  info: ['s', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.500M12 7.500h.1'],
  warning: ['s', 'M12 3.500L22 20.500H2zM12 10v5M12 17.800h.1'],
  sound: ['s', 'M4 9.500v5h3.500L13 19V5L7.500 9.500zM16.500 9a4.500 4.500 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11'],
  expand: ['s', 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'],
  mask: ['s', 'M3 7c5-2.500 13-2.500 18 0 0 6-2 10-5.500 10-1.700 0-2-1.500-3.500-1.500S10.200 17 8.500 17C5 17 3 13 3 7zM7 10.500h3M14 10.500h3'],
  hourglass: ['s', 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9'],
  steer: ['s', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM3.300 10.500l6.700 1M20.700 10.500l-6.700 1M12 14v7'],
  brake: ['s', 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 9v3.500M12 15h.1M4 5a10.500 10.500 0 0 0 0 14M20 5a10.500 10.500 0 0 1 0 14'],
  clipboard: ['f', 'M8.5 2.500h7V5H18a1.500 1.500 0 0 1 1.500 1.500v13.500a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 20V6.500A1.500 1.500 0 0 1 6 5h2.500zM8 7.500V9h8V7.500zM8 11.500v1.700h8v-1.700zM8 15.500v1.700h5.500v-1.700z'],
  wave: ['s', 'M7.500 12V6.200a1.500 1.500 0 0 1 3 0V11M10.500 10.500V4a1.500 1.500 0 0 1 3 0v6.500M13.500 10.500V5.500a1.500 1.500 0 0 1 3 0V13M7.500 12L6 10.500a1.600 1.600 0 0 0-2.400 2l4 6.500c1.200 1.800 2.500 2.500 4.900 2.500 3.500 0 5.500-2.200 5.500-5.500V8.500a1.500 1.500 0 0 0-1.500-1.500M20 2.500a6.500 6.500 0 0 1 2 4.500M4.500 2.500a6.500 6.500 0 0 0-2 4.500'],
  sun: ['f', 'M12 7.2a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6zM22.8 12L18.43 13.5L18.43 10.5zM19.64 19.64L15.48 17.61L17.61 15.48zM12 22.8L10.5 18.43L13.5 18.43zM4.36 19.64L6.39 15.48L8.52 17.61zM1.2 12L5.57 10.5L5.57 13.5zM4.36 4.36L8.52 6.39L6.39 8.52zM12 1.2L13.5 5.57L10.5 5.57zM19.64 4.36L17.61 8.52L15.48 6.39z'],
  swirl: ['s', 'M12 12.500c.8-1.600 3-.5 2.600 1.200-.7 2.500-4.600 2.300-5.700-.4-1.400-3.700 2-7.300 5.700-6.300 5 1.300 6.200 7.500 2.900 10.800-4 4-11.300 2.900-13.300-2.800-1-3 .1-6.500 2.300-8.500'],
  flow: ['s', 'M3 8.500h11a3 3 0 1 0-3-3M3 12.500h15a3 3 0 1 1-3 3M3 16.500h6.500A2.500 2.500 0 1 1 7 19'],
  picture: ['s', 'M3 5h18v14H3zM3 15.500l5-5 4.500 4.500 3-3 5.500 5M15.500 9h.1'],
  disc: ['s', 'M12 7c5 0 9 1.700 9 3.900s-4 3.900-9 3.900-9-1.700-9-3.900S7 7 12 7zM3 11v2.200c0 2.200 4 3.900 9 3.900s9-1.700 9-3.900V11M8 10.500c1-.6 2.400-.9 4-.9s3 .3 4 .9'],
  duck: ['s', 'M8.500 9.500a3.700 3.700 0 1 1 6.500 2.300c2.600.3 4.500-.6 6-2.300.8 5-2.300 9.500-8 9.500-5.800 0-9.500-2.800-9.500-6.300 1.700.8 3.500.7 5.200-.4M8.500 8.500H5.200M12.200 7.800h.1'],
  grid: ['s', 'M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z'],
  party: ['s', 'M3 21l5-12.500 7.500 7.500zM13.500 3c1.200 1.500.8 3.200-1 4.500M21 10.500c-1.500-1.200-3.200-.8-4.500 1M15.500 8.500L19 5M20.500 3.500h.1M17.500 2.500h.1M21.500 7h.1'],
  throw: ['s', 'M3.500 19C5 9.500 11.500 5 19 7.500M19.500 7.700L14.800 6M19.500 7.700l-2.300 4.500M20 20h.1M15.500 20h.1'],
  leaf: ['s', 'M5.500 18.500C4.500 9.500 9.500 4.500 20 4.500c0 10.500-5 15.500-14.500 14zM4 21c1.800-5.500 5.200-9 10-11'],
  kite: ['s', 'M12 2.500l6 6.500-6 9-6-9zM12 2.500V18M6 9h12M12 18c-1.800 1.300 1.500 2.200 0 3.800'],
  glider: ['s', 'M2.500 10C6 4.500 18 4.500 21.500 10 17 8.500 7 8.500 2.500 10zM5 9.400l7 9.100 7-9.100M12 18.500v3'],
  keyboard: ['s', 'M2.500 6h19v12h-19zM6 10h.1M10 10h.1M14 10h.1M18 10h.1M7.500 14h9'],
  locate: ['s', 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 2v3M12 19v3M2 12h3M19 12h3M12 12h.1'],
  hotair: ['s', 'M12 2.500c-4.200 0-7.500 3.100-7.500 7 0 3.300 3 5.600 5 7.500h5c2-1.900 5-4.200 5-7.500 0-3.900-3.300-7-7.500-7zM12 2.500c-2 1.700-3 4.200-3 7s1 5.300 2 7.500M12 2.500c2 1.700 3 4.200 3 7s-1 5.300-2 7.500M9.800 19.500h4.400V22H9.800z'],
  doorway: ['s', 'M4 21V4.500h9.500V21M2.500 21h19M13.500 4.500l5 2V21M10.500 13h.1'],
  viewpoint: ['s', 'M2.500 19.500L9 8l4 7M11 11.800l2.500-4 8 11.700M2.500 19.500h19M17.500 5.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  drop: ['s', 'M12 3c3.500 4.300 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2.500-6.700 6-11zM9.200 14.500a2.900 2.900 0 0 0 2.600 2.800'],
  more: ['f', 'M5 10.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600zM12 10.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600zM19 10.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600z'],
} satisfies Record<string, Def>;
export type IconName = keyof typeof I;
/** Names other systems are likely to use. */
const ALIAS: Record<string, IconName> = { hotairballoon: 'hotair', 'hot-air balloon': 'hotair', 'hot-air-balloon': 'hotair', hot_air_balloon: 'hotair', room: 'doorway', interior: 'doorway', entrance: 'doorway', view: 'viewpoint', lookout: 'viewpoint', vista: 'viewpoint', deck: 'viewpoint', paraglider: 'glider', launch: 'glider', basket: 'disc', fist: 'wave', fists: 'wave', hands: 'wave', wanted: 'clipboard', trouble: 'clipboard', goodwill: 'sun', gate: 'flag', pickup: 'box', venture: 'building', enemy: 'eye', guard: 'eye', racer: 'flag', daily: 'clock', album: 'picture', golf: 'disc', prank: 'duck', collection: 'grid', calm: 'leaf', mission: 'star', job: 'star', story: 'star', side: 'star', activity: 'ticket', race: 'flag', checkpoint: 'flag', finish: 'flag', delivery: 'box', package: 'box', parcel: 'box', shop: 'bag', store: 'bag', cloth: 'shirt', clothing: 'shirt', clothes: 'shirt', tshirt: 'shirt', mechanic: 'wrench', repair: 'wrench', safehouse: 'home', house: 'home', dorm: 'home', bed: 'home', snack: 'food', restaurant: 'food', coffee: 'cafe', police: 'shield', cop: 'shield', safety: 'shield', officer: 'shield', waypoint: 'pin', marker: 'pin', objective: 'target', destination: 'pin', goal: 'pin', player: 'arrow', friend: 'person', contact: 'person', giver: 'person', vehicle: 'car', dealer: 'car', taxi: 'car', truck: 'bus', shuttle: 'bus', bicycle: 'bike', golfcart: 'car', cart: 'car', collectible: 'eye', collect: 'eye', photo: 'camera', stunt: 'jump', drift: 'steer', health: 'heart', hospital: 'heart', money: 'cash', settings: 'gear', multiplayer: 'people', paint: 'layers', sleep: 'home', upgrade: 'wrench', note: 'book', punch: 'wave', message: 'chat', messages: 'chat', contacts: 'person', jobs: 'star', timer: 'clock', time: 'clock', gadget: 'balloon', waterballoon: 'balloon', water: 'balloon', water_balloon: 'balloon', tshirt_cannon: 'cannon', foam_blaster: 'foam', weather: 'info', music_note: 'music', save: 'check', error: 'warning', library: 'book', school: 'cap', campus: 'building', tower: 'building' };
export function resolveIcon(name: string | undefined | null): IconName { const k = String(name ?? '').toLowerCase(); if (Object.hasOwn(I, k)) return k as IconName; if (Object.hasOwn(ALIAS, k)) return ALIAS[k]; const q = Object.keys(ALIAS).find(a => a.length > 3 && k.includes(a)); return q ? ALIAS[q] : 'dot'; }
/** On the map a balloon is one you ride and a door is one you go through; in the hand and on buttons they are the water balloon and the way out. A drop is a drop-off there, and water here. */
export const mapIcon = (name: string) => ({ balloon: 'hotair', door: 'doorway', drop: 'box' }[name.toLowerCase()] ?? name);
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
