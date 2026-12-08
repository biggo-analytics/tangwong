import { env, runInDurableObject } from 'cloudflare:test';
import { DEFAULT_ROLES, type Perm, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, grant, inviteAndJoin, json, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('เจ้าของ');
  const b = await signup('บี');
  const c = await signup('ซี');
  const house = await newHouse(a.cookie, 'บ้านความปลอดภัย');
  for (const u of [b, c]) await inviteAndJoin(a.cookie, u.cookie, house.id);
  const ws = async (cookie: string) => {
    const cl = await connect<M>(`/api/houses/${house.id}/ws`, cookie);
    await cl.next('welcome');
    return cl;
  };
  const role = async (name: string, perms: Perm[]) =>
    (
      await json<{ role: { id: string } }>(
        api(`/api/houses/${house.id}/roles`, { body: { name, color: '#4a4fe0', perms }, cookie: a.cookie }),
      )
    ).role.id;
  const give = (by: string, uid: string, rid: string, on = true) =>
    api(`/api/houses/${house.id}/members/${uid}/roles`, { body: { role: rid, on }, cookie: by });
  return { a, b, c, house, ws, role, give };
}

it('the default decorator role may only decorate', () => {
  expect(DEFAULT_ROLES.find((r) => r.id === 'decorator')?.perms).toEqual(['decor']);
});

it('chat permission alone does not reach a private room: no editing, deleting or adding yourself, until seeall', async () => {
  const { a, b, house, ws, role, give } = await crew();
  const ca = await ws(a.cookie);
  const cb = await ws(b.cookie);
  await give(a.cookie, b.uid, await role('แชท', ['chat']));
  await cb.next('mroles');
  ca.send({ t: 'ch.add', name: 'ห้องลับ', members: [a.uid] });
  const room = (await ca.next('ch')).channel;
  cb.send({ t: 'ch.edit', id: room.id, name: 'ยึด', members: [a.uid, b.uid] });
  expect((await cb.next('error')).code).toBe('no_channel');
  cb.send({ t: 'ch.del', id: room.id });
  expect((await cb.next('error')).code).toBe('no_channel');
  const rows = await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, s) =>
    s.storage.sql.exec<{ name: string; members: string }>('SELECT name, members FROM channels').toArray(),
  );
  expect(rows).toEqual([{ name: 'ห้องลับ', members: JSON.stringify([a.uid]) }]);
  // with seeall the same edit is fine
  await give(a.cookie, b.uid, await role('เห็นหมด', ['seeall']));
  await cb.next('ch');
  cb.send({ t: 'ch.edit', id: room.id, name: 'ห้องลับใหม่', members: [a.uid, b.uid] });
  expect((await ca.next('ch', (m) => m.channel.name === 'ห้องลับใหม่')).channel.members).toEqual([a.uid, b.uid]);
});

it('an assign holder cannot change the roles of someone with more power', async () => {
  const { a, b, c, house, role, give } = await crew();
  const small = await role('เล็ก', ['decor']);
  const kick = await role('เตะ', ['kick']);
  const lead = await role('หัวหน้า', ['assign', 'decor']);
  await give(a.cookie, b.uid, lead);
  await give(a.cookie, c.uid, small);
  // c is within b's permissions: b may add and remove
  expect((await give(b.cookie, c.uid, small, false)).status).toBe(200);
  expect((await give(b.cookie, c.uid, small)).status).toBe(200);
  // once c can kick (more than b), b may not touch c's roles at all, even a role b may hand out
  await give(a.cookie, c.uid, kick);
  expect((await give(b.cookie, c.uid, small, false)).status).toBe(403);
  expect((await give(b.cookie, c.uid, lead)).status).toBe(403);
  expect((await give(a.cookie, c.uid, small, false)).status).toBe(200);
  const held = await runInDurableObject(
    env.SPACE.get(env.SPACE.idFromName(house.id)),
    (_o: SpaceDO, s) =>
      s.storage.sql.exec<{ roles: string }>('SELECT roles FROM members WHERE uid = ?', c.uid).one().roles,
  );
  expect(JSON.parse(held)).toEqual([kick]);
});

it("changing someone else's owned room needs build and seeall together; build alone works on rooms nobody owns", async () => {
  const { a, b, c, ws, role, give } = await crew();
  const ca = await ws(a.cookie);
  const cb = await ws(b.cookie);
  const cc = await ws(c.cookie);
  ca.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await cc.next('layout', (m) => m.did === 'land');
  ca.send({ t: 'room.prefab', prefab: 'private-work', x: 62, y: 2 });
  const room = (await cc.next('layout', (m) => m.did === 'prefab')).room!;
  cb.send({ t: 'room.own', id: room, op: 'claim' });
  await ca.next('layout', (m) => m.did === 'own');
  await give(a.cookie, c.uid, await role('สร้าง', ['build']));
  await cc.next('mroles');
  cc.send({ t: 'room.move', id: room, x: 63, y: 2 });
  expect((await cc.next('error')).code).toBe('room_owned');
  cc.send({ t: 'room.voice', id: room, voice: 'near', autoMute: false });
  expect((await cc.next('error')).code).toBe('not_allowed');
  cc.send({ t: 'room.own', id: room, op: 'release' });
  expect((await cc.next('error')).code).toBe('not_allowed');
  await give(a.cookie, c.uid, await role('เห็นหมด', ['seeall']));
  await cc.next('mroles', (m) => m.roles.length === 2);
  cc.send({ t: 'room.move', id: room, x: 63, y: 2 });
  await ca.next('layout', (m) => m.did === 'room.move');
});

it('two people with equal power cannot strip each other: a non-owner never changes the roles of someone who can kick or assign', async () => {
  const { a, b, c, house, role, give } = await crew();
  const lead = await role('หัวหน้า', ['assign', 'decor']);
  const small = await role('เล็ก', ['decor']);
  await give(a.cookie, b.uid, lead);
  await give(a.cookie, c.uid, lead);
  // equal permissions, subset of each other's, yet refused: c holds assign
  expect((await give(b.cookie, c.uid, lead, false)).status).toBe(403);
  expect((await give(b.cookie, c.uid, small)).status).toBe(403);
  expect((await give(c.cookie, b.uid, lead, false)).status).toBe(403);
  // the owner still can, and a non-owner still grants within their own permissions to ordinary members
  expect((await give(a.cookie, c.uid, lead, false)).status).toBe(200);
  expect((await give(b.cookie, c.uid, small)).status).toBe(200);
  const held = await runInDurableObject(
    env.SPACE.get(env.SPACE.idFromName(house.id)),
    (_o: SpaceDO, s) =>
      s.storage.sql.exec<{ roles: string }>('SELECT roles FROM members WHERE uid = ?', c.uid).one().roles,
  );
  expect(JSON.parse(held)).toEqual([small]);
});

it('giving a room to someone who has another room does not let go of that room unless you may override rooms', async () => {
  const { a, b, c, ws, role, give } = await crew();
  const ca = await ws(a.cookie);
  const cb = await ws(b.cookie);
  const cc = await ws(c.cookie);
  ca.send({ t: 'land.add', x: 59, y: 0, w: 40, h: 32 });
  await cc.next('layout', (m) => m.did === 'land');
  ca.send({ t: 'room.prefab', prefab: 'private-work', x: 62, y: 2 });
  const r1 = (await cc.next('layout', (m) => m.did === 'prefab')).room!;
  ca.send({ t: 'room.prefab', prefab: 'private-work', x: 62, y: 18 });
  const r2 = (await cc.next('layout', (m) => m.did === 'prefab' && m.room !== r1)).room!;
  cb.send({ t: 'room.own', id: r1, op: 'claim' });
  await ca.next('layout', (m) => m.did === 'own');
  await give(a.cookie, c.uid, await role('สร้าง', ['build']));
  await cc.next('mroles');
  // c may give the vacant room r2 to b, but b's own room r1 must not be let go on the way
  cc.send({ t: 'room.own', id: r2, op: 'give', to: b.uid, swap: true });
  expect((await cc.next('error')).code).toBe('not_allowed');
  cb.send({ t: 'room.own', id: r1, op: 'lock' });
  await ca.next('layout', (m) => m.did === 'own' && m.layout.rooms.some((r) => r.id === r1 && r.locked === true));
  // with seeall too (so the override) it goes through and r1 is let go
  await give(a.cookie, c.uid, await role('เห็นหมด', ['seeall']));
  await cc.next('mroles', (m) => m.roles.length === 2);
  cc.send({ t: 'room.own', id: r2, op: 'give', to: b.uid, swap: true });
  const l = await ca.next(
    'layout',
    (m) => m.did === 'own' && m.layout.rooms.some((r) => r.id === r2 && r.owner === b.uid),
  );
  expect(l.layout.rooms.find((r) => r.id === r1)?.owner).toBeUndefined();
});

it('kicking: a non-owner kicker cannot remove someone who can kick or assign, or who has more permissions', async () => {
  const { a, b, c, house, role, give } = await crew();
  const kicker = await role('เตะ', ['kick']);
  const assigner = await role('ติด', ['assign']);
  const more = await role('มากกว่า', ['chat']);
  await give(a.cookie, b.uid, kicker);
  const kick = (uid: string) => api(`/api/houses/${house.id}/members/${uid}/kick`, { body: {}, cookie: b.cookie });
  await give(a.cookie, c.uid, assigner);
  expect((await kick(c.uid)).status).toBe(403);
  await give(a.cookie, c.uid, assigner, false);
  await give(a.cookie, c.uid, more);
  expect((await kick(c.uid)).status).toBe(403);
  await give(a.cookie, c.uid, more, false);
  expect((await kick(c.uid)).status).toBe(200);
});
