import { env, runInDurableObject, SELF } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, connect, inviteAndJoin, newHouse, ORIGIN, setSchemaBefore, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น'); // owner, holds seeall
  const people = [await signup('แพรว'), await signup('บอย'), await signup('เดียร์'), await signup('นุ่น')];
  const house = await newHouse(a.cookie, 'บ้านกลุ่ม');
  for (const p of people) await inviteAndJoin(a.cookie, p.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const open = async (cookie: string) => {
    const x = await connect<M>(path, cookie);
    await x.next('welcome');
    return x;
  };
  const [b, c, d, e] = people as [(typeof people)[0], (typeof people)[0], (typeof people)[0], (typeof people)[0]];
  return {
    a,
    b,
    c,
    d,
    e,
    house,
    path,
    ca: await open(a.cookie),
    cb: await open(b.cookie),
    cc: await open(c.cookie),
    cd: await open(d.cookie),
    ce: await open(e.cookie),
  };
}

it('makes a group of 3 to 8, and no one else, not even the owner who sees every room, can read it', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'กลุ่ม', members: [x.c.uid], group: true });
  expect((await x.cb.next('error')).code).toBe('bad_group'); // two people only
  x.cb.send({ t: 'ch.add', name: 'ทริป', members: [x.c.uid, x.d.uid], group: true });
  const g = (await x.cb.next('ch')).channel;
  expect(g).toMatchObject({ name: 'ทริป', group: true, members: [x.b.uid, x.c.uid, x.d.uid] });
  expect((await x.cc.next('ch')).channel.id).toBe(g.id);
  await sleep(100);
  expect(x.ca.msgs.some((m) => m.t === 'ch')).toBe(false);
  expect(x.ce.msgs.some((m) => m.t === 'ch')).toBe(false);

  x.cc.send({ t: 'chat', text: 'ไปไหนดี', scope: 'all', ch: g.id });
  expect((await x.cb.next('chat')).msg.text).toBe('ไปไหนดี');
  await sleep(100);
  expect(x.ca.msgs.some((m) => m.t === 'chat')).toBe(false);
  // the owner (seeall) cannot read, post, or find it by asking
  x.ca.send({ t: 'ch.sync', id: g.id });
  expect((await x.ca.next('error')).code).toBe('not_allowed');
  x.ca.send({ t: 'chat', text: 'แอบอ่าน', scope: 'all', ch: g.id });
  expect((await x.ca.next('error')).code).toBe('not_allowed');
  x.ca.send({ t: 'ch.del', id: g.id });
  expect((await x.ca.next('error')).code).toBe('not_allowed');
  x.ca.send({ t: 'ch.edit', id: g.id, name: 'ยึด', members: [x.a.uid] });
  expect((await x.ca.next('error')).code).toBe('no_channel');
  // a fresh connection of the owner does not list it either
  const again = await connect<M>(x.path, x.a.cookie);
  expect((await again.next('welcome')).channels?.some((c) => c.id === g.id)).toBe(false);
  // nor does an open-rooms list
  x.ca.send({ t: 'ch.browse' });
  expect((await x.ca.next('ch.all')).rooms).toEqual([]);
});

it('lets members rename and add people up to 8, and leave; the last one out removes it', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'ทริป', members: [x.c.uid, x.d.uid], group: true });
  const g = (await x.cb.next('ch')).channel;
  // an outsider cannot edit or leave it
  x.ce.send({ t: 'ch.edit', id: g.id, name: 'x', members: [x.e.uid] });
  expect((await x.ce.next('error')).code).toBe('no_channel');
  x.ce.send({ t: 'ch.leave', id: g.id });
  expect((await x.ce.next('error')).code).toBe('no_channel');
  x.ce.send({ t: 'ch.join', id: g.id });
  expect((await x.ce.next('error')).code).toBe('no_channel');

  x.cc.send({ t: 'ch.edit', id: g.id, name: 'ทริปเชียงใหม่', members: [x.e.uid] });
  const edited = (await x.cc.next('ch', (m) => m.channel.name === 'ทริปเชียงใหม่')).channel;
  expect(edited.members).toEqual([x.b.uid, x.c.uid, x.d.uid, x.e.uid]);
  // editing cannot remove anyone
  x.cc.send({ t: 'ch.edit', id: g.id, name: 'ทริปเชียงใหม่', members: [] });
  await sleep(100);
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    expect(
      JSON.parse(
        state.storage.sql.exec<{ members: string }>('SELECT members FROM channels WHERE id = ?', g.id).one().members,
      ),
    ).toHaveLength(4);
  });

  // people who are not members of the house are ignored when a group is made
  x.cb.send({ t: 'ch.add', name: 'อีกกลุ่ม', members: [x.c.uid, x.d.uid, 'nobody'], group: true });
  expect((await x.cb.next('ch', (m) => m.channel.name === 'อีกกลุ่ม')).channel.members).toEqual([
    x.b.uid,
    x.c.uid,
    x.d.uid,
  ]);
  x.cd.send({ t: 'ch.leave', id: g.id });
  expect((await x.cd.next('ch.gone')).id).toBe(g.id);
  x.cb.send({ t: 'chat', text: 'เหลือสาม', scope: 'all', ch: g.id });
  expect((await x.cc.next('chat')).msg.text).toBe('เหลือสาม');
  x.cd.send({ t: 'chat', text: 'ออกแล้ว', scope: 'all', ch: g.id });
  expect((await x.cd.next('error')).code).toBe('not_allowed');
  for (const cl of [x.cb, x.cc, x.ce]) cl.send({ t: 'ch.leave', id: g.id });
  await sleep(300);
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    const sql = state.storage.sql;
    expect(sql.exec<{ n: number }>('SELECT COUNT(*) n FROM channels WHERE id = ?', g.id).one().n).toBe(0);
    expect(sql.exec<{ n: number }>('SELECT COUNT(*) n FROM chat WHERE ch = ?', g.id).one().n).toBe(0);
  });
});

it('an older house gets the grp column once and its rooms stay ordinary rooms', async () => {
  const x = await crew();
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    const sql = state.storage.sql;
    sql.exec('ALTER TABLE channels DROP COLUMN grp');
    sql.exec("INSERT INTO channels(name, members, by, at) VALUES ('เก่า', '[]', 'old', 1)");
    setSchemaBefore(sql, 'groupChats');
    migrateHouse(state.storage);
    migrateHouse(state.storage);
    expect(sql.exec<{ grp: number }>("SELECT grp FROM channels WHERE name = 'เก่า'").one().grp).toBe(0);
    // the last step is this one: a house at the open-channels schema (40) ends at the newest, and reads its channels
    expect(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").one().v).toBe('41');
  });
  const w = await (await connect<M>(x.path, x.a.cookie)).next('welcome');
  expect(w.channels?.find((c) => c.name === 'เก่า')).toBeDefined();
});

it('forget-me removes the person and their messages from a group; the others keep it; the last one out deletes it', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'ทริป', members: [x.c.uid, x.d.uid], group: true });
  const g = (await x.cb.next('ch')).channel;
  x.cb.send({ t: 'chat', text: 'ของแพรว', scope: 'all', ch: g.id });
  x.cc.send({ t: 'chat', text: 'ของบอย', scope: 'all', ch: g.id });
  await x.cd.next('chat', (m) => m.msg.text === 'ของบอย');

  expect((await api(`/api/houses/${x.house.id}/forget-me`, { body: {}, cookie: x.b.cookie })).status).toBe(200);
  const state = () =>
    runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, st) => {
      const sql = st.storage.sql;
      return {
        members: sql
          .exec<{ members: string }>('SELECT members FROM channels WHERE id = ?', g.id)
          .toArray()
          .map((r) => JSON.parse(r.members) as string[])[0],
        texts: sql
          .exec<{ text: string }>('SELECT text FROM chat WHERE ch = ?', g.id)
          .toArray()
          .map((r) => r.text),
      };
    });
  // their message is gone, the others' stays, and the group lives on with the two left
  expect(await state()).toEqual({ members: [x.c.uid, x.d.uid], texts: ['ของบอย'] });
  const later = await connect<M>(x.path, x.c.cookie);
  const w = await later.next('welcome');
  expect(w.channels?.find((c) => c.id === g.id)?.members).toEqual([x.c.uid, x.d.uid]);
  expect(JSON.stringify(w)).not.toContain('ของแพรว');

  // one more leaves: a group of one stays for the last person; when they erase themselves it is deleted with its messages
  x.cd.send({ t: 'ch.leave', id: g.id });
  await sleep(200);
  expect((await state()).members).toEqual([x.c.uid]);
  expect((await api(`/api/houses/${x.house.id}/forget-me`, { body: {}, cookie: x.c.cookie })).status).toBe(200);
  expect(await state()).toEqual({ members: undefined, texts: [] });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

it('deletes the files of a group when its last member leaves, and a staff member never saw them', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'ทริป', members: [x.c.uid, x.d.uid], group: true });
  const g = (await x.cb.next('ch')).channel;
  const up = await SELF.fetch(
    `${ORIGIN}/api/houses/${x.house.id}/files?${new URLSearchParams({ name: 'ลับ.png', type: 'image/png', ch: String(g.id) })}`,
    {
      method: 'POST',
      headers: { Cookie: x.b.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: PNG,
    },
  );
  expect(up.status).toBe(201);
  const files = () =>
    runInDurableObject(
      env.FILES.get(env.FILES.idFromName(x.house.id)),
      (_o, st) => st.storage.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM files WHERE ch = ?', g.id).one().n,
    );
  expect(await files()).toBe(1);
  // the owner, who sees every room, does not get the file in the list
  const list = (await (await api(`/api/houses/${x.house.id}/files`, { cookie: x.a.cookie })).json()) as {
    files: { name: string }[];
  };
  expect(list.files.map((f) => f.name)).not.toContain('ลับ.png');
  for (const cl of [x.cb, x.cc, x.cd]) cl.send({ t: 'ch.leave', id: g.id });
  await sleep(500);
  expect(await files()).toBe(0);

  // while a deleted group still waits for its purge, staff do not get "every room" (null) from access()
  const house = env.SPACE.get(env.SPACE.idFromName(x.house.id));
  type Access = { access(u: string, f: object): Promise<{ rooms: number[] | null }> };
  const rooms = () =>
    runInDurableObject(house, async (o) => (await (o as unknown as Access).access(x.a.uid, { files: true })).rooms);
  expect(await rooms()).toBeNull();
  await runInDurableObject(house, (_o, st) => {
    st.storage.sql.exec(
      "INSERT INTO kv(k, v) VALUES ('grppurge', '[999]') ON CONFLICT(k) DO UPDATE SET v = excluded.v",
    );
  });
  expect(await rooms()).toEqual([]);
});

it('one person makes at most 20 groups, and a member who is kicked or leaves the house is taken out of their groups', async () => {
  const x = await crew();
  x.cb.send({ t: 'ch.add', name: 'ทริป', members: [x.c.uid, x.d.uid], group: true });
  const g = (await x.cb.next('ch')).channel;
  // 19 more made earlier (the socket's message rate limit is not what this test is about)
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, st) => {
    for (let i = 0; i < 19; i++)
      st.storage.sql.exec(
        'INSERT INTO channels(name, members, by, at, grp) VALUES (?, ?, ?, 1, 1)',
        `กลุ่ม ${i}`,
        JSON.stringify([x.b.uid, x.a.uid, x.c.uid]),
        x.b.uid,
      );
  });
  x.cb.send({ t: 'ch.add', name: 'เกิน', members: [x.c.uid, x.a.uid], group: true });
  expect((await x.cb.next('error')).code).toBe('too_many_channels');

  const kick = await api(`/api/houses/${x.house.id}/members/${x.d.uid}/kick`, { body: {}, cookie: x.a.cookie });
  expect(kick.status).toBe(200);
  const two = await x.cb.next('ch', (m) => m.channel.id === g.id && m.channel.members.length === 2);
  expect(two.channel.members).toEqual([x.b.uid, x.c.uid]);
  const left = await api(`/api/houses/${x.house.id}/leave`, { body: {}, cookie: x.c.cookie });
  expect(left.status).toBe(200);
  const one = await x.cb.next('ch', (m) => m.channel.id === g.id && m.channel.members.length === 1);
  expect(one.channel.members).toEqual([x.b.uid]);
});
