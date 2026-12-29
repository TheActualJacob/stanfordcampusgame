/**
 * Where people stand when they talk near a story place: x, z, and the direction from the player to the other person.
 * Found by a search with every real building, tree, hedge and prop loaded, and then looked at in pictures.
 */
import type { PlaceId } from '../places';
export const MARKS: Partial<Record<PlaceId, [number, number, number]>> = {
  wilbur: [609.5, 316, 1.833],
  hq: [90.2, 513.9, 1.571],
  safety: [-179.8, 277.5, 2.094],
  memhall: [240.9, -174.7, 2.618],
  tresidder: [-116.6, 371.6, 2.094],
  lagunita: [-562.4, 366.3, 1.571],
  oval: [-51.3, -318.6, 2.094],
  claw: [54, 277.3, 1.571],
  gsb: [584.1, -106, 1.571],
  knoll: [-240.1, 725.9, 1.571],
  redBarn: [-1326, 307.8, 2.094],
  hoover: [248.7, -41.1, 2.618],
  stadium: [693.1, -646.6, 2.094],
  huang: [-418.2, -53.8, 2.618],
  mirrielees: [836.1, 456.6, 2.618],
  stern: [380.5, 338, 2.094],
  bookstore: [100.4, 334.5, 2.618],
};
