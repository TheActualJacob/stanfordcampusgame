/**
 * Where people stand when they talk near a story place: x, z, and the direction from the player to the other person.
 * Found by a search with every real building, tree, hedge and prop loaded, and then looked at in pictures.
 */
import type { PlaceId } from '../places';
export const MARKS: Partial<Record<PlaceId, [number, number, number]>> = {
  wilbur: [588.2, 341.4, 1.571],
};
