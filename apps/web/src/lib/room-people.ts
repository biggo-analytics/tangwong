import type { PeerInfo } from '@tangwong/protocol';

/** Someone to show in a room: a friend from the roster, or me (no `sid` needed, I never speak to myself). */
export type Occupant = Pick<PeerInfo, 'uid' | 'name' | 'look'> & { sid?: number; mic?: boolean };

/**
 * The people in each room. Friends go to the room their zone belongs to (`roomOf`), I go first in the room I am in
 * (`here`). Rooms nobody is in have no entry.
 */
export function groupByRoom(
  roster: readonly PeerInfo[],
  roomOf: (zone: string) => string,
  here: string,
  self: Occupant | null,
): Map<string, Occupant[]> {
  const rooms = new Map<string, Occupant[]>();
  const add = (id: string, who: Occupant, first = false) => {
    const list = rooms.get(id) ?? [];
    if (first) list.unshift(who);
    else list.push(who);
    rooms.set(id, list);
  };
  for (const peer of roster) add(roomOf(peer.zone), peer);
  if (self) add(here, self, true);
  return rooms;
}

/** How many portraits show before "+N", and how many names. */
export const ROOM_FACES = 5;
export const ROOM_NAMES = 3;
