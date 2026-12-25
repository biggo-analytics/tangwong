import type { RoleDef, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, json, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น'); // owner
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านกลุ่ม');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  return { a, b, c, house, path, ca, cb };
}

const roleOf = async (cookie: string, house: string, body: object) =>
  (await json<{ role: RoleDef }>(api(`/api/houses/${house}/roles`, { body, cookie }))).role;
const told = (c: { msgs: M[] }, from: number) =>
  c.msgs.slice(from).some((m) => m.t === 'act' && m.fresh?.some((i) => i.type === 'mention'));

it('@ออนไลน์ tells the members who are connected and can read the room, not the writer or the absent', async () => {
  const x = await crew();
  const beforeA = x.ca.msgs.length;
  const beforeB = x.cb.msgs.length;
  x.cb.send({ t: 'chat', text: 'ใครอยู่ <@here>', scope: 'all' });
  await x.ca.next('act', (m) => m.fresh?.[0]?.type === 'mention');
  await sleep(100);
  expect(told(x.cb, beforeB)).toBe(false);
  // บอย joins later: a mention is not sent to someone who was not connected when it was written
  const cc = await connect<M>(x.path, x.c.cookie);
  await cc.next('welcome');
  expect(told(cc, 0)).toBe(false);
  // a room without บอย: only a and b are connected readers anyway, and the owner still hears it
  x.ca.send({ t: 'ch.add', name: 'สองคน', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await x.cb.next('ch');
  const mark = cc.msgs.length;
  x.cb.send({ t: 'chat', text: 'ลับ <@here>', scope: 'all', ch });
  await x.ca.next('act', (m) => m.fresh?.[0]?.type === 'mention' && m.fresh[0].msg.text.includes('ลับ'));
  await sleep(100);
  expect(told(cc, mark)).toBe(false);
  expect(beforeA).toBeGreaterThan(0);
});

it('a mentionable role tells its members who may read the room; a role that is not mentionable tells nobody', async () => {
  const x = await crew();
  const cc = await connect<M>(x.path, x.c.cookie);
  await cc.next('welcome');
  const open = await roleOf(x.a.cookie, x.house.id, { name: 'ทีมครัว', color: '#4a4fe0', perms: [], mentionable: true });
  const closed = await roleOf(x.a.cookie, x.house.id, { name: 'ทีมลับ', color: '#4a4fe0', perms: [] });
  expect(open.mentionable).toBe(true);
  expect(closed.mentionable).toBeUndefined();
  for (const r of [open, closed])
    expect(
      (
        await api(`/api/houses/${x.house.id}/members/${x.c.uid}/roles`, {
          body: { role: r.id, on: true },
          cookie: x.a.cookie,
        })
      ).status,
    ).toBe(200);

  const mark = cc.msgs.length;
  x.cb.send({ t: 'chat', text: `ครัว <@r_${closed.id}>`, scope: 'all' });
  await sleep(150);
  expect(told(cc, mark)).toBe(false);
  x.cb.send({ t: 'chat', text: `ครัว <@r_${open.id}> <@r_${open.id}>`, scope: 'all' });
  const act = await cc.next('act', (m) => m.fresh?.[0]?.type === 'mention');
  expect(act.fresh).toHaveLength(1);
  expect(act.fresh?.[0]).toMatchObject({ type: 'mention', actor: x.b.uid });
  await sleep(100);
  // the writer and people without the role hear nothing
  expect(told(x.cb, 0)).toBe(false);
  expect(told(x.ca, 0)).toBe(false);

  // inside a room the member is not in, the role mention reaches nobody
  x.ca.send({ t: 'ch.add', name: 'สองคน', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await x.cb.next('ch');
  const before = cc.msgs.length;
  x.cb.send({ t: 'chat', text: `ลับ <@r_${open.id}>`, scope: 'all', ch });
  await sleep(150);
  expect(told(cc, before)).toBe(false);
});

it('a direct mention wins over a group, and a role can be switched off again', async () => {
  const x = await crew();
  const cc = await connect<M>(x.path, x.c.cookie);
  await cc.next('welcome');
  const role = await roleOf(x.a.cookie, x.house.id, { name: 'ทีมครัว', color: '#4a4fe0', perms: [], mentionable: true });
  await api(`/api/houses/${x.house.id}/members/${x.c.uid}/roles`, {
    body: { role: role.id, on: true },
    cookie: x.a.cookie,
  });
  x.cb.send({ t: 'chat', text: `<@${x.c.uid}> <@r_${role.id}> <@here>`, scope: 'all' });
  const act = await cc.next('act', (m) => m.fresh?.[0]?.type === 'mention');
  expect(act.fresh).toHaveLength(1);
  const off = await json<{ role: RoleDef }>(
    api(`/api/houses/${x.house.id}/roles/${role.id}`, {
      body: { name: 'ทีมครัว', color: '#4a4fe0', perms: [], mentionable: false },
      cookie: x.a.cookie,
    }),
  );
  expect(off.role.mentionable).toBeUndefined();
  const mark = cc.msgs.length;
  x.cb.send({ t: 'chat', text: `อีกที <@r_${role.id}>`, scope: 'all' });
  await sleep(150);
  expect(told(cc, mark)).toBe(false);
});
