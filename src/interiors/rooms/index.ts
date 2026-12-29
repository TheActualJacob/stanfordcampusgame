import type { RoomFile } from '../plan';
import { dorm } from './dorm';
import { office } from './office';
export { SUN_HOURS } from '../plan';
export const ROOMS: RoomFile[] = [dorm, office];
