import type { Composer } from '../arrange';
import { dish } from './dish'; import { fountain } from './fountain'; import { lowtide } from './lowtide'; import { office } from './office'; import { palm } from './palm'; import { stacks } from './stacks';

export interface StationDef { id: string; name: string; tagline: string; /** presenter, fictional */ host: string; composer: Composer; /** make-up gain in dB, measured so every station sits near -16 LUFS */ trim: number }
export const STATIONS: StationDef[] = [
  { id: 'palm', name: 'Palm Drive FM', tagline: 'Sunset synths, sensible speeds', host: 'Rex Magenta', composer: palm, trim: 0 },
  { id: 'stacks', name: 'The Stacks', tagline: 'Quiet beats for loud deadlines', host: 'Wren', composer: stacks, trim: 0 },
  { id: 'fountain', name: 'Fountain Hop 99', tagline: 'Disco, funk and wet shoes', host: 'Coach Dolores', composer: fountain, trim: 0 },
  { id: 'dish', name: 'The Dish', tagline: 'Fast drums, distant signals', host: 'Operator Nine', composer: dish, trim: 0 },
  { id: 'office', name: 'Office Hours', tagline: 'Baroque, punctual, slightly disappointed', host: 'Professor Emeritus Thistlewood', composer: office, trim: 0 },
  { id: 'lowtide', name: 'Low Tide 1650', tagline: 'Surf guitar, forty minutes from surf', host: 'Marlo', composer: lowtide, trim: 0 },
];
export const stationById = (id: string | null | undefined): StationDef | undefined => STATIONS.find(s => s.id === id);
