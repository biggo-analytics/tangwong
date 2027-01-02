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
const count = (house: { id: string }, table: 'rooms' | 'doors' | 'corridors') =>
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

it('refuses a hand-made door in a shared wall that is also somebody else’s, from the other room’s side', async () => {
  const { house, owner, praew } = await setup({ x: 4, y: 4 });
  // a plain room to the west sharing the owned room's west column, made to come first in the layout: the tapped tile then
  // counts as the plain room's, and the rule still has to see the owned one
  owner.send({ t: 'room.add', x: -3, y: 4, w: 8, h: 7 });
  await praew.next('layout', (m) => m.did === 'room');
  await sql(house, 'UPDATE rooms SET id = id + 1000 WHERE owner IS NOT NULL');
  const doors = await count(house, 'doors');
  praew.send({ t: 'door.toggle', x: 4, y: 6 });
  expect((await praew.next('error')).code).toBe('room_owned');
  expect(await count(house, 'doors')).toBe(doors);
  owner.send({ t: 'door.toggle', x: 4, y: 6 });
  await owner.next('layout', (m) => m.did === 'door');
  praew.send({ t: 'door.toggle', x: 4, y: 6 });
  expect((await praew.next('error')).code).toBe('room_owned');
  expect(await count(house, 'doors')).toBe(doors + 1);
});

// Doorways a corridor makes by itself, with no door in the message.
/** A corridor below the owned room that stops short of it: a room built between them opens the wall they share. */
const below = { t: 'corridor.add', x: 6, y: 12, w: 2, h: 8 };
const between = { x: 4, y: 10, w: 8, h: 10 };
type Client = Awaited<ReturnType<typeof setup>>['praew'];
const refused = async (who: Client, message: Record<string, unknown>) => {
  who.send(message);
  expect((await who.next('error')).code).toBe('room_owned');
};
const done = async (who: Client, message: Record<string, unknown>, did: string) => {
  who.send(message);
  return who.next('layout', (m) => m.did === did);
};

it('refuses a corridor that would open somebody else’s room', async () => {
  const { house, owner, praew } = await setup({ x: 4, y: 4 });
  const into = { t: 'corridor.add', x: 11, y: 6, w: 6, h: 2 };
  await refused(praew, into);
  expect(await count(house, 'corridors')).toBe(0);
  await done(owner, into, 'corridor');
});

it('refuses a new or ready-made room that lets a corridor open the shared wall', async () => {
  const { house, praew } = await setup({ x: 4, y: 4 });
  await done(praew, below, 'corridor');
  await refused(praew, { t: 'room.add', ...between });
  await refused(praew, { t: 'room.prefab', prefab: 'private-c', x: 4, y: 10 });
  expect(await count(house, 'rooms')).toBe(1);
});

it('refuses to move, resize or bring back a room where it would open somebody else’s', async () => {
  const { owner, praew } = await setup({ x: 4, y: 4 });
  await done(praew, below, 'corridor');
  const id = (await done(praew, { t: 'room.add', ...between, x: 20 }, 'room')).room!;
  await refused(praew, { t: 'room.move', id, x: 4, y: 10 });
  await refused(praew, { t: 'room.edit', id, ...between });
  await done(owner, { t: 'room.move', id, x: 4, y: 10 }, 'room.move');
  // (deleting it is the owner's: the owned room has a door on the shared wall)
  await done(owner, { t: 'room.del', id }, 'room.del');
  // (a restore says why the way it says every other reason)
  praew.send({ t: 'room.undo', id });
  expect(await praew.next('error')).toMatchObject({ code: 'layout_invalid', reason: 'room_owned' });
});

it('refuses a whole plan whose corridor would open somebody else’s room', async () => {
  const { house, owner, praew } = await setup({ x: -10, y: -9 }, { x: -10, y: -9, w: 8, h: 9 });
  await sql(house, 'DELETE FROM decor');
  await refused(praew, { t: 'room.plan', plan: 'office-wing' });
  expect(await count(house, 'corridors')).toBe(0);
  await done(owner, { t: 'room.plan', plan: 'office-wing' }, 'prefab');
});

it('does not bring somebody else’s deleted room back for a builder: a corridor laid since would open it', async () => {
  const { house, owner, praew, theirs } = await setup({ x: 4, y: 4 });
  await done(owner, { t: 'room.del', id: theirs.id }, 'room.del');
  await done(praew, { t: 'corridor.add', x: 11, y: 6, w: 6, h: 2 }, 'corridor');
  praew.send({ t: 'room.undo', id: theirs.id });
  expect(await praew.next('error')).toMatchObject({ code: 'layout_invalid', reason: 'room_owned' });
  expect(await count(house, 'corridors')).toBe(1);
  await done(owner, { t: 'room.undo', id: theirs.id }, 'room.undo');
});
