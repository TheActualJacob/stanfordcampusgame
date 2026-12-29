/** Where the rooms are entered in the real world. Doors were read from the building and landmark systems; `site` names the gameplay prompt that belongs to the room (src/gameplay/sites.ts). */
export interface Entry { /** prompt and door name */ name: string; room: string; door: { x: number; z: number; heading: number }; site?: string; /** no prompt of our own: the gameplay site opens the room */ quiet?: boolean }
export const ENTRIES: Record<string, Entry> = {
  dorm: { name: 'Dorm room', room: 'dorm', door: { x: 634.65, z: 346.13, heading: -1.31 }, site: 'prop:wilbur' },
  office: { name: 'Farm Run office', room: 'office', door: { x: 93.78, z: 492.16, heading: 1.12 } },
  cafe: { name: 'Corner cafe', room: 'cafe', door: { x: 59.96, z: 282.49, heading: -2.89 } },
  library: { name: 'The old reading room', room: 'library', door: { x: 146.33, z: 54.48, heading: -2.8805 } },
};
