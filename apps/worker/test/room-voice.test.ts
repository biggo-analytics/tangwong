import { env, runInDurableObject } from 'cloudflare:test';
import type { Layout, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;
type Who = { uid: string; cookie: string; sid: number; c: Client<M> };

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const sql = <T>(house: { id: string }, q: string, ...args: (string | number)[]) =>
  runInDurableObject(
    stub(house),
    (_o: SpaceDO, state) => state.storage.sql.exec<Record<string, never>>(q, ...args).toArray() as T[],
  );

/** A house with new land and a private room (room 1) placed by its owner; people: owner, two members and a mod. */
// Sign-ups and invites are rate limited, so the four people share one house; every test starts from a clean map.
let shared: { house: { id: string }; users: { cookie: string; uid: string }[] } | undefined;
const open: Client<M>[] = [];
async function setup(prefab = 'private-work') {
  if (!shared) {
    const users = [];
    for (const n of ['เจ้าของ', 'ต้น', 'แพรว', 'ผู้ดูแล']) users.push(await signup(n));
    const house = await newHouse(users[0]!.cookie, 'บ้านเจ้าของห้อง');
    for (const u of users.slice(1)) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    await api(`/api/houses/${house.id}/members/${users[3]!.uid}/role`, {
      body: { role: 'mod' },
      cookie: users[0]!.cookie,
    });
    shared = { house, users };
  }
  const { house, users } = shared;
  for (const c of open.splice(0)) c.ws.close();
  await sleep(30);
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    for (const t of ['rooms', 'decor', 'walls', 'doors', 'land', 'corridors', 'room_pass'])
      state.storage.sql.exec(`DELETE FROM ${t}`);
    state.storage.sql.exec('UPDATE members SET decor = 0');
    const m = o as unknown as Record<string, Map<unknown, unknown>>;
    for (const k of ['knocks', 'knockWait', 'transfers', 'layoutRate']) m[k]?.clear();
  });
  const people: Who[] = [];
  for (const u of users) {
    const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
    open.push(c);
    people.push({ ...u, sid: (await c.next('welcome')).sid, c });
  }
  const [owner, ton, praew, mod] = people as [Who, Who, Who, Who];
  owner.c.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await ton.c.next('layout', (m) => m.did === 'land');
  owner.c.send({ t: 'room.prefab', prefab, x: 62, y: 2 });
  const lay = await ton.c.next('layout', (m) => m.did === 'prefab');
  await ton.c.next('decor.batch');
  return { house, owner, ton, praew, mod, room: lay.room!, layout: lay.layout };
}
const roomOf = (l: { layout: Layout }, id: number) => l.layout.rooms.find((r) => r.id === id)!;
const owned = (w: Who, id: number, op: string, extra: Record<string, unknown> = {}) =>
  w.c.send({ t: 'room.own', id, op, ...extra });
const voice = (w: Who, id: number, v: string, autoMute: boolean) =>
  w.c.send({ t: 'room.voice', id, voice: v, autoMute } as never);

it('rooms start with the whole-room voice and no auto-mute; the bathroom of the plan mutes on entering', async () => {
  const { room, layout, owner } = await setup();
  expect(roomOf({ layout }, room).voice).toBeUndefined();
  expect(roomOf({ layout }, room).autoMute).toBeUndefined();
  owner.c.send({ t: 'room.prefab', prefab: 'bath', x: 62, y: 16 });
  const l = await owner.c.next('layout', (m) => m.did === 'prefab' && m.room !== room);
  expect(roomOf(l, l.room!)).toMatchObject({ autoMute: true });
  expect(roomOf(l, l.room!).voice).toBeUndefined();
});

it('the owner of a private room sets its voice; the setting is stored and broadcast', async () => {
  const { room, ton, praew, house } = await setup();
  owned(ton, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own');
  voice(ton, room, 'near', true);
  const l = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).voice === 'near');
  expect(roomOf(l, room)).toMatchObject({ voice: 'near', autoMute: true });
  const row = await sql<{ voice: string; auto_mute: number }>(
    house,
    'SELECT voice, auto_mute FROM rooms WHERE id = ?',
    room,
  );
  expect(row[0]).toEqual({ voice: 'near', auto_mute: 1 });
  // back to the defaults: the fields leave the wire again
  voice(ton, room, 'room', false);
  const back = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).voice === undefined);
  expect(roomOf(back, room).autoMute).toBeUndefined();
});

it('staff set the voice of any room (owned, vacant, plain); other members and non-owners are refused', async () => {
  const { room, ton, praew, mod, owner } = await setup();
  // a vacant private room: members cannot, staff can
  voice(praew, room, 'near', false);
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  voice(mod, room, 'near', false);
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).voice === 'near');
  // owned by ต้น: แพรว still cannot, the owner and the staff can
  owned(ton, room, 'claim');
  await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).owner === ton.uid);
  voice(praew, room, 'room', true);
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  voice(owner, room, 'room', true);
  const l = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, room).autoMute === true);
  expect(roomOf(l, room).voice).toBeUndefined();
  // a pantry has no owner: only staff
  owner.c.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 16 });
  const pan = (await owner.c.next('layout', (m) => m.did === 'prefab' && m.room !== room)).room!;
  voice(ton, pan, 'near', false);
  expect((await ton.c.next('error')).code).toBe('not_allowed');
  voice(mod, pan, 'near', false);
  const lp = await praew.c.next('layout', (m) => m.did === 'own' && roomOf(m, pan).voice === 'near');
  expect(roomOf(lp, pan).voice).toBe('near');
});

it('refuses a bad voice, a missing flag, a missing room', async () => {
  const { room, owner } = await setup();
  voice(owner, room, 'loud', false);
  expect((await owner.c.next('error')).code).toBe('bad_message');
  owner.c.send({ t: 'room.voice', id: room, voice: 'near' } as never);
  expect((await owner.c.next('error')).code).toBe('bad_message');
  voice(owner, 9999, 'near', false);
  expect((await owner.c.next('error')).code).toBe('no_room');
});

it('a house from before auto-mute: bathrooms get it on once, other rooms stay off, and a later change sticks', async () => {
  const { house, owner, room } = await setup();
  owner.c.send({ t: 'room.prefab', prefab: 'bath', x: 62, y: 16 });
  const bath = (await owner.c.next('layout', (m) => m.did === 'prefab' && m.room !== room)).room!;
  const rewind = () =>
    runInDurableObject(stub(house), (o: SpaceDO, state) => {
      const v = Number(state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").one().v);
      state.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'schema'", String(v - 5));
      (o as unknown as { migrate(): void }).migrate();
    });
  // turn the house into an old one: the columns are gone
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    for (const col of ['voice', 'auto_mute']) state.storage.sql.exec(`ALTER TABLE rooms DROP COLUMN ${col}`);
  });
  await rewind();
  const get = () => sql<{ id: number; auto_mute: number }>(house, 'SELECT id, auto_mute FROM rooms ORDER BY id');
  expect(await get()).toEqual([
    { id: room, auto_mute: 0 },
    { id: bath, auto_mute: 1 },
  ]);
  // someone turns it off; the step running again (columns already there) leaves it
  await sql(house, 'UPDATE rooms SET auto_mute = 0 WHERE id = ?', bath);
  await rewind();
  expect((await get()).map((r) => r.auto_mute)).toEqual([0, 0]);
});
