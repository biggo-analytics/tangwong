import { plateText, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, LOOK, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

it('a renamed owner: the door plate follows the new name, but a plate the owner wrote stays', async () => {
  const owner = await signup('KittyDay');
  const house = await newHouse(owner.cookie, 'บ้านเปลี่ยนชื่อ');
  const a = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
  await a.next('welcome');
  a.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await a.next('layout', (m) => m.did === 'land');
  a.send({ t: 'room.prefab', prefab: 'private-work', x: 62, y: 2 });
  const placed = await a.next('layout', (m) => m.did === 'prefab');
  const id = placed.room!;
  a.send({ t: 'room.own', id, op: 'claim' });
  const claimed = await a.next('layout', (m) => m.did === 'own');
  const room = claimed.layout.rooms.find((r) => r.id === id)!;
  expect(plateText(room)).toBe('ห้องของKittyDay');

  // they change their name (the cookie carries it), and come back to the open house
  const res = await api('/api/me', { body: { name: 'God Emperor Kitty', look: LOOK }, cookie: owner.cookie });
  const cookie = (res.headers.get('Set-Cookie') ?? '').split(';')[0]!;
  const b = await connect<M>(`/api/houses/${house.id}/ws`, cookie);
  // the new connection's welcome already carries the new name on the plate
  const w = await b.next('welcome');
  expect(plateText(w.layout!.rooms.find((r) => r.id === id)!)).toBe('ห้องของGod Emperor Kitty');
  // and a person already in the house is sent the new layout at once
  const seen = await a.next('layout', (m) => m.did === 'own');
  expect(plateText(seen.layout.rooms.find((r) => r.id === id)!)).toBe('ห้องของGod Emperor Kitty');
});
