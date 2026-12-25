import { env, runInDurableObject } from 'cloudflare:test';
import type { Channel, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, connect, grant, inviteAndJoin, json, newHouse, setSchemaBefore, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น'); // owner
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const d = await signup('เดียร์');
  const house = await newHouse(a.cookie, 'บ้านห้องเปิด');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  await inviteAndJoin(a.cookie, d.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const open = async (cookie: string) => {
    const x = await connect<M>(path, cookie);
    await x.next('welcome');
    return x;
  };
  return {
    a,
    b,
    c,
    d,
    house,
    path,
    ca: await open(a.cookie),
    cb: await open(b.cookie),
    cc: await open(c.cookie),
    cd: await open(d.cookie),
  };
}

it('any member makes an open room, but a private room needs the permission', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'ส่วนตัว', members: [x.b.uid, x.c.uid] });
  expect((await x.cb.next('error')).code).toBe('not_allowed');
  x.cb.send({ t: 'ch.add', name: 'คุยเล่น', members: [], open: true, about: 'ห้องสำหรับคุยเล่นทั่วไป' });
  const made = (await x.cb.next('ch')).channel;
  expect(made).toMatchObject({ name: 'คุยเล่น', open: true, about: 'ห้องสำหรับคุยเล่นทั่วไป', members: [x.b.uid] });
  // members who did not join do not get it in their lists, so an old client never shows a room it cannot use
  await sleep(100);
  expect(x.cc.msgs.some((m) => m.t === 'ch')).toBe(false);
  expect(x.cd.msgs.some((m) => m.t === 'ch')).toBe(false);
  // the owner may still make a private room, and so may a role that was given the permission
  x.ca.send({ t: 'ch.add', name: 'ลับ', members: [x.a.uid, x.c.uid] });
  expect((await x.ca.next('ch', (m) => m.channel.name === 'ลับ')).channel.open).toBeUndefined();
  await grant(x.a.cookie, x.house.id, x.c.uid, ['channels.private']);
  x.cc.send({ t: 'ch.add', name: 'ลับของบอย', members: [x.c.uid] });
  expect((await x.cc.next('ch', (m) => m.channel.name === 'ลับของบอย')).channel.name).toBe('ลับของบอย');
});

it('lists open rooms for everyone, and joining and leaving change who gets the messages', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'คุยเล่น', members: [], open: true });
  const room = (await x.cb.next('ch')).channel;
  x.cc.send({ t: 'ch.browse' });
  expect((await x.cc.next('ch.all')).rooms).toEqual([{ id: room.id, name: 'คุยเล่น', count: 1, joined: false }]);

  // looking inside is allowed, talking is not until joined
  x.cc.send({ t: 'ch.sync', id: room.id });
  expect((await x.cc.next('ch.chats')).id).toBe(room.id);
  x.cc.send({ t: 'chat', text: 'ขอเข้า', scope: 'all', ch: room.id });
  expect((await x.cc.next('error')).code).toBe('not_allowed');

  x.cc.send({ t: 'ch.join', id: room.id });
  expect((await x.cc.next('ch')).channel.members).toEqual([x.b.uid, x.c.uid]);
  expect((await x.cb.next('ch')).channel.members).toEqual([x.b.uid, x.c.uid]);
  x.cc.send({ t: 'chat', text: 'สวัสดี', scope: 'all', ch: room.id });
  expect((await x.cb.next('chat')).msg.text).toBe('สวัสดี');
  await sleep(100);
  expect(x.cd.msgs.some((m) => m.t === 'chat')).toBe(false);

  // leaving drops the unread mark and the room, and the messages stop
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    state.storage.sql.exec('INSERT INTO marks(uid, conv, id) VALUES (?, ?, 1)', x.c.uid, `c:${room.id}`);
  });
  x.cc.send({ t: 'ch.leave', id: room.id });
  expect((await x.cc.next('ch.gone')).id).toBe(room.id);
  expect((await x.cb.next('ch')).channel.members).toEqual([x.b.uid]);
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    expect(state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM marks WHERE uid = ?', x.c.uid).one().n).toBe(
      0,
    );
  });
  x.cc.send({ t: 'chat', text: 'ยังอยู่ไหม', scope: 'all', ch: room.id });
  expect((await x.cc.next('error')).code).toBe('not_allowed');
  // a private room cannot be joined this way
  x.ca.send({ t: 'ch.add', name: 'ลับ', members: [x.a.uid] });
  const secret = (await x.ca.next('ch', (m) => m.channel.name === 'ลับ')).channel;
  x.cc.send({ t: 'ch.join', id: secret.id });
  expect((await x.cc.next('error')).code).toBe('no_channel');
  x.cc.send({ t: 'ch.browse' });
  expect((await x.cc.next('ch.all')).rooms.map((r) => r.id)).toEqual([room.id]);
});

it('lets the maker edit and delete their open room, limits how many, and keeps others out', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'หนึ่ง', members: [], open: true });
  const one = (await x.cb.next('ch')).channel;
  x.cc.send({ t: 'ch.edit', id: one.id, name: 'ของบอย', members: [] });
  expect((await x.cc.next('error')).code).toBe('not_allowed');
  x.cb.send({ t: 'ch.edit', id: one.id, name: 'หนึ่งใหม่', members: [x.a.uid, x.c.uid], about: 'บรรทัดใหม่' });
  const edited = (await x.cb.next('ch')).channel;
  // the people of an open room are the ones who joined, whatever the edit lists
  expect(edited).toMatchObject({ name: 'หนึ่งใหม่', about: 'บรรทัดใหม่', members: [x.b.uid], open: true });
  x.cb.send({ t: 'ch.edit', id: one.id, name: 'หนึ่งใหม่', members: [], about: '' });
  expect((await x.cb.next('ch')).channel.about).toBeUndefined();

  for (const n of ['สอง', 'สาม']) {
    x.cb.send({ t: 'ch.add', name: n, members: [], open: true });
    await x.cb.next('ch');
  }
  x.cb.send({ t: 'ch.add', name: 'สี่', members: [], open: true });
  expect((await x.cb.next('error')).code).toBe('too_many_open_channels');
  // chat managers are not held to the limit
  x.ca.send({ t: 'ch.add', name: 'ของเจ้าของ', members: [], open: true });
  expect((await x.ca.next('ch')).channel.open).toBe(true);

  x.cb.send({ t: 'ch.del', id: one.id });
  expect((await x.cb.next('ch.gone')).id).toBe(one.id);
  x.cc.send({ t: 'ch.add', name: 'ยาวเกิน', members: [], open: true, about: 'ก'.repeat(121) });
  expect((await x.cc.next('error')).code).toBeDefined();
});

it('gives roles that could manage chat the new permission when an older house is upgraded', async () => {
  const x = await crew();
  const helper = await json<{ role: { id: string } }>(
    api(`/api/houses/${x.house.id}/roles`, {
      cookie: x.a.cookie,
      body: { name: 'ดูแลแชท', color: '#4a4fe0', perms: ['chat'] },
    }),
  );
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    const sql = state.storage.sql;
    sql.exec('ALTER TABLE channels DROP COLUMN open');
    sql.exec('ALTER TABLE channels DROP COLUMN about');
    sql.exec("INSERT INTO channels(name, members, by, at) VALUES ('เก่า', '[]', 'old', 1)");
    setSchemaBefore(sql, 'openChannels');
    migrateHouse(state.storage);
    migrateHouse(state.storage);
    const roles = JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'roles'").one().v) as {
      id: string;
      perms: string[];
    }[];
    // it is added to the role with chat once, and not to one that had no chat
    expect(roles.find((r) => r.id === helper.role.id)?.perms).toEqual(['chat', 'channels.private']);
    expect(roles.find((r) => r.id === 'decorator')?.perms).toEqual(['decor']);
    expect(sql.exec<{ open: number }>("SELECT open FROM channels WHERE name = 'เก่า'").one().open).toBe(0);
  });
  const w = await connect<M>(x.path, x.a.cookie);
  const welcome = await w.next('welcome');
  expect(welcome.channels?.find((c: Channel) => c.name === 'เก่า')).toMatchObject({ members: [] });
});
