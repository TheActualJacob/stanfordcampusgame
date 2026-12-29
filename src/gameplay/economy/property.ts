import type { PlaceId } from '../places';
/** Homes save, heal, store vehicles and earn. Ventures only earn. Amounts are per in-game day. */
export interface Property { id: string; name: string; place: PlaceId; price: number; perDay: number; slots: number; kind: 'home' | 'venture'; blurb: string }
export const PROPERTIES: Property[] = [
  { id: 'wilbur', name: 'Wilbur double', place: 'wilbur', price: 0, perDay: 0, slots: 3, kind: 'home', blurb: 'Two beds, one window, one roommate who runs the numbers' },
  { id: 'coop', name: 'Co-op room', place: 'synergy', price: 2000, perDay: 300, slots: 3, kind: 'home', blurb: 'Includes chores and a vote on the lentils' },
  { id: 'evgr', name: 'Escondido Village flat', place: 'evgr', price: 9000, perDay: 1200, slots: 5, kind: 'home', blurb: 'A lift, a lock and somebody else doing the dishes' },
  { id: 'row', name: 'House on the Row', place: 'rowTop', price: 28000, perDay: 3200, slots: 7, kind: 'home', blurb: 'Eleven housemates, all of whom pay you rent, some on time' },
  { id: 'hill', name: 'Faculty house on the hill', place: 'hanna', price: 60000, perDay: 6200, slots: 12, kind: 'home', blurb: 'No right angles. A view of everyone you used to deliver to' },
  { id: 'cart', name: 'Coffee cart', place: 'claw', price: 5000, perDay: 700, slots: 0, kind: 'venture', blurb: 'One machine, one queue, no lids' },
  { id: 'laundry', name: 'Laundry round', place: 'stern', price: 12000, perDay: 1550, slots: 0, kind: 'venture', blurb: 'People will pay not to know what is in the bag' },
  { id: 'kitchen', name: 'Kitchen with a door', place: 'hq', price: 30000, perDay: 3500, slots: 0, kind: 'venture', blurb: 'Dot has wanted a door for years' },
];
/** Daily share if the player kept Farm Run as a co-op at the end of the story. */ export const COOP_SHARE = 2000;
