import { isPrivateZone } from '@tangwong/protocol';

/**
 * Do two people hear each other by where they stand? Private zones (whisper, meeting, built rooms) only hear the same
 * zone; in a built room set to "near" they must also be inside each other's voice circle (`inCircle`, which already
 * includes the two-person rule). Everywhere else it is the circle alone. Pair, group and call talk are not decided here.
 */
export function hearsByPlace(o: { myZone: string; theirZone: string; inCircle: boolean; nearRoom: boolean }): boolean {
  if (!isPrivateZone(o.myZone) && !isPrivateZone(o.theirZone)) return o.inCircle;
  if (o.myZone !== o.theirZone) return false;
  return !o.nearRoom || o.inCircle;
}
