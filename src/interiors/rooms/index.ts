import type { RoomFile } from '../plan';
import { dorm } from './dorm';
import { office } from './office';
import { cafe } from './cafe';
import { library } from './library';
import { gear } from './gear';
export { SUN_HOURS } from '../plan';
export const ROOMS: RoomFile[] = [dorm, office, cafe, gear, library];
