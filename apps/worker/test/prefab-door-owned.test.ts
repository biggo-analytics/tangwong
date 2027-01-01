// The door a ready-made room or a whole plan brings must not open somebody else's room (its lock would be worth nothing).
import { env, runInDurableObject } from 'cloudflare:test';
import { overlaps, type Perm, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, json, newHouse, signup } from './helpers';

type M = SpaceServerMsg;
const open: { ws: WebSocket }[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.ws.close();
});

/** A house with no first house: the owner, ต้น with a private room of their own, and แพรว who may only build. */
async function setup(at: { x: number; y: number }, land = { x: -20, y: 0, w: 60, h: 40 }) {
  const [a, b, c] = [await signup('บอส'), await signup('ต้น'), await signup('แพรว')];
  const house = await newHouse(a.cookie, 'บ้านประตู', 'v3');
  for (const u of [b, c]) await inviteAndJoin(a.cookie, u.cookie, house.id);
  // a new house comes with a starter plan: clear it for bare ground
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) => {
    for (const t of ['rooms', 'decor', 'walls', 'doors', 'land', 'corridors'])
      state.storage.sql.exec(`DELETE FROM ${t}`);
  });
  const ws = async (cookie: string) => {
    const s = await connect<M>(`/api/houses/${house.id}/ws`, cookie);
    open.push(s);
    await s.next('welcome');
    return s;
  };
  const [owner, ton, praew] = [await ws(a.cookie), await ws(b.cookie), await ws(c.cookie)];
  const perms: Perm[] = ['build'];
  const { role } = await json<{ role: { id: string } }>(
    api(`/api/houses/${house.id}/roles`, { body: { name: 'สร้าง', color: '#4a4fe0', perms }, cookie: a.cookie }),
  );
  await api(`/api/houses/${house.id}/members/${c.uid}/roles`, { body: { role: role.id, on: true }, cookie: a.cookie });
  await praew.next('mroles');
  owner.send({ t: 'land.add', ...land });
  await praew.next('layout', (m) => m.did === 'land');
  owner.send({ t: 'room.prefab', prefab: 'private-c', ...at });
  const room = (await ton.next('layout', (m) => m.did === 'prefab')).room!;
  await praew.next('layout', (m) => m.did === 'prefab');
  ton.send({ t: 'room.own', id: room, op: 'claim' });
  const { layout } = await praew.next('layout', (m) => m.did === 'own');
  return { house, owner, praew, theirs: layout.rooms.find((r) => r.id === room)! };
}
const sql = (house: { id: string }, query: string) =>
  runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) => {
    state.storage.sql.exec(query);
  });
const count = (house: { id: string }, table: 'rooms' | 'doors') =>
  runInDurableObject(
    env.SPACE.get(env.SPACE.idFromName(house.id)),
    (_o: SpaceDO, state) => state.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`).one().n,
  );

it('puts the door of a ready-made room on another wall', async () => {
  const { praew, theirs } = await setup({ x: 4, y: 4 });
  praew.send({ t: 'room.prefab', prefab: 'farm-office', x: 0, y: 10 });
  const { layout } = await praew.next('layout', (m) => m.did === 'prefab');
  expect(layout.doors).toContainEqual(expect.objectContaining({ x: 16, y: 16, w: 1, h: 2 }));
  // only the owned room's own door touches it
  expect(layout.doors!.filter((d) => overlaps(d, theirs))).toHaveLength(1);
});

it('refuses a ready-made room whose only door would open somebody else’s room, unless the builder may overrule', async () => {
  const { house, owner, praew } = await setup({ x: 4, y: 4 });
  const before = [await count(house, 'rooms'), await count(house, 'doors')];
  praew.send({ t: 'room.prefab', prefab: 'farm-meeting', x: 11, y: 1 });
  expect((await praew.next('error')).code).toBe('room_owned');
  expect([await count(house, 'rooms'), await count(house, 'doors')]).toEqual(before);
  owner.send({ t: 'room.prefab', prefab: 'farm-meeting', x: 11, y: 1 });
  await owner.next('layout', (m) => m.did === 'prefab' && m.layout.rooms.length === 2);
});

it('refuses a whole plan with a door into somebody else’s room', async () => {
  // (only the ground under the room: the plan brings the rest of its land itself)
  const { house, owner, praew } = await setup({ x: -5, y: 5 }, { x: -5, y: 5, w: 8, h: 9 });
  const before = [await count(house, 'rooms'), await count(house, 'doors')];
  // the room's own furniture on the shared wall would refuse the plan for another reason
  await sql(house, 'DELETE FROM decor');
  praew.send({ t: 'room.plan', plan: 'office-wing' });
  expect((await praew.next('error')).code).toBe('room_owned');
  expect([await count(house, 'rooms'), await count(house, 'doors')]).toEqual(before);
  owner.send({ t: 'room.plan', plan: 'office-wing' });
  await owner.next('layout', (m) => m.did === 'prefab' && m.layout.rooms.length > 1);
});
