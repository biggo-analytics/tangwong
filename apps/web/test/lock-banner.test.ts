import type { Room } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { lockedHere } from '../src/ui/Rooms';

const room = (id: number, o: Partial<Room> = {}): Room => ({
  id,
  name: `r${id}`,
  x: 0,
  y: 0,
  w: 4,
  h: 4,
  floor: 0,
  wall: 0,
  ...o,
});

it('the lock reminder is about my locked room, and only while I am in it', () => {
  const rooms = [
    room(1, { owner: 'me', locked: true }),
    room(2, { owner: 'me' }),
    room(3, { owner: 'you', locked: true }),
  ];
  expect(lockedHere(rooms, 'me', 'rm1').map((r) => r.id)).toEqual([1]);
  // elsewhere on the map, or in a room that is not locked or not mine: nothing
  expect(lockedHere(rooms, 'me', 'garden')).toEqual([]);
  expect(lockedHere(rooms, 'me', 'rm2')).toEqual([]);
  expect(lockedHere(rooms, 'me', 'rm3')).toEqual([]);
});
