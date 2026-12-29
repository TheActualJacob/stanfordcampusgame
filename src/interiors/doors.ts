/** Where the rooms are entered in the real world. Doors were read from the building and landmark systems; `site`: gameplay has the prompt at this door, under this name (src/gameplay/town/doors.ts), and decides who may go in. */
export interface Entry { /** prompt and door name */ name: string; room: string; door: { x: number; z: number; heading: number }; site?: string }
export const ENTRIES: Record<string, Entry> = {
  dorm: { name: 'Dorm room', room: 'dorm', door: { x: 634.65, z: 346.13, heading: -1.31 }, site: 'prop:wilbur' },
  office: { name: 'Farm Run office', room: 'office', door: { x: 93.78, z: 492.16, heading: 1.12 } },
  cafe: { name: 'Corner cafe', room: 'cafe', door: { x: 59.96, z: 282.49, heading: -2.89 } },
  gear: { name: 'The machine shop', room: 'gear', door: { x: -152.82, z: 282.54, heading: 1.82 }, site: 'shop:gadgets' },
  outfit: { name: 'Second thoughts', room: 'outfit', door: { x: 56.83, z: 294.61, heading: -2.89 }, site: 'shop:clothes' },
  tower: { name: 'The bell tower', room: 'tower', door: { x: 245.18, z: -33.67, heading: -1.3097 } },
  flat: { name: 'Village flat', room: 'flat', door: { x: 911.42, z: 307.7, heading: 2.02 }, site: 'prop:evgr' },
  garage: { name: 'Garage', room: 'garage', door: { x: 554.77, z: 323.09, heading: -1.31 } },
  library: { name: 'The old reading room', room: 'library', door: { x: 146.33, z: 54.48, heading: -2.8805 } },
};
