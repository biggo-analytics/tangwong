import type { PeerInfo } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { groupByRoom } from '../src/lib/room-people';

const look = { skin: 1, hair: 1, style: 'short', shirt: 1, pattern: 'none' } as never;
const peer = (sid: number, name: string, zone: string) =>
  ({ sid, uid: `u${sid}`, name, look, zone }) as unknown as PeerInfo;
const roomOf = (z: string) => (z.startsWith('rm') ? 'office' : z);

it('groups friends by the room their zone belongs to and puts me first where I am', () => {
  const roster = [peer(1, 'ตุ่น', 'rm1'), peer(2, 'Warin', 'yard'), peer(3, 'Big', 'rm2')];
  const rooms = groupByRoom(roster, roomOf, 'office', { uid: 'me', name: 'ฉัน', look });
  expect(rooms.get('office')?.map((o) => o.name)).toEqual(['ฉัน', 'ตุ่น', 'Big']);
  expect(rooms.get('yard')?.map((o) => o.name)).toEqual(['Warin']);
});

it('leaves a room nobody is in without an entry', () => {
  const rooms = groupByRoom([peer(1, 'ตุ่น', 'yard')], roomOf, 'office', null);
  expect(rooms.has('meet')).toBe(false);
  expect(rooms.has('office')).toBe(false);
  expect(rooms.get('yard')).toHaveLength(1);
});

it('counts only me when I am alone', () => {
  const rooms = groupByRoom([], roomOf, 'yard', { uid: 'me', name: 'ฉัน', look });
  expect(rooms.get('yard')).toHaveLength(1);
});
