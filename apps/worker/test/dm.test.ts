import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function threeInHouse() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านข้อความส่วนตัว');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const cc = await connect<M>(path, c.cookie);
  await cc.next('welcome');
  return { a, b, c, house, ca, cb, cc };
}

it('delivers a private message to the two people only and keeps it out of everyone else’s reach', async () => {
  const { a, b, c, ca, cb, cc } = await threeInHouse();
  ca.send({ t: 'dm', to: b.uid, text: 'เรื่องลับ' });
  expect((await cb.next('dm')).msg).toMatchObject({ uid: a.uid, to: b.uid, text: 'เรื่องลับ' });
  expect((await ca.next('dm')).msg.text).toBe('เรื่องลับ'); // the sender's own screens get it with its id
  await sleep(50);
  expect(cc.msgs.some((m) => m.t === 'dm')).toBe(false);

  // the third person asking for that history gets nothing: a history is always "me with X"
  cc.send({ t: 'dm.sync', with: a.uid });
  expect((await cc.next('dm.chats')).msgs).toEqual([]);
  cc.send({ t: 'dm.sync', with: b.uid });
  expect((await cc.next('dm.chats')).msgs).toEqual([]);
  cb.send({ t: 'dm.sync', with: a.uid });
  expect((await cb.next('dm.chats')).msgs.map((m) => m.text)).toEqual(['เรื่องลับ']);
  expect(c.uid).not.toBe(a.uid);
});

it('rejects a private message to a non-member, to yourself, or to someone who was removed', async () => {
  const { a, c, house, ca } = await threeInHouse();
  ca.send({ t: 'dm', to: 'nobody', text: 'ใคร' });
  expect((await ca.next('error')).code).toBe('no_member');
  ca.send({ t: 'dm', to: a.uid, text: 'คุยกับตัวเอง' });
  expect((await ca.next('error')).code).toBe('no_member');
  expect((await api(`/api/houses/${house.id}/members/${c.uid}/kick`, { body: {}, cookie: a.cookie })).status).toBe(200);
  ca.send({ t: 'dm', to: c.uid, text: 'ยังอยู่ไหม' });
  expect((await ca.next('error')).code).toBe('no_member');
});

it('counts unread private messages per person until they are read, and lists them on welcome', async () => {
  const { a, b, house, ca, cb } = await threeInHouse();
  ca.send({ t: 'dm', to: b.uid, text: 'หนึ่ง' });
  ca.send({ t: 'dm', to: b.uid, text: 'สอง' });
  await cb.next('dm', (m) => m.msg.text === 'สอง');

  const again = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const w = await again.next('welcome');
  expect(w.dms).toHaveLength(1);
  expect(w.dms?.[0]).toMatchObject({ peer: a.uid, unread: 2, last: { text: 'สอง' } });
  // the sender has read their own side
  const wa = await (await connect<M>(`/api/houses/${house.id}/ws`, a.cookie)).next('welcome');
  expect(wa.dms?.[0]).toMatchObject({ peer: b.uid, unread: 0 });

  cb.send({ t: 'dm.read', with: a.uid });
  await sleep(50);
  const after = await (await connect<M>(`/api/houses/${house.id}/ws`, b.cookie)).next('welcome');
  expect(after.dms?.[0]).toMatchObject({ peer: a.uid, unread: 0 });
  ca.send({ t: 'dm', to: b.uid, text: 'สาม' });
  await cb.next('dm', (m) => m.msg.text === 'สาม');
  const last = await (await connect<M>(`/api/houses/${house.id}/ws`, b.cookie)).next('welcome');
  expect(last.dms?.[0]?.unread).toBe(1);
});

it('remembers the first unread desk note across ordinary DMs until that conversation is read', async () => {
  const { a, b, c, house, ca, cb, cc } = await threeInHouse();
  const summaries = async (cookie: string) => {
    const tab = await connect<M>(`/api/houses/${house.id}/ws`, cookie);
    const welcome = await tab.next('welcome');
    tab.ws.close();
    return welcome.dms ?? [];
  };
  try {
    const first = '📌 ฝากที่โต๊ะ\nรบกวนตรวจไฟล์';
    const last = 'ข้อความปกติ';
    for (const text of ['ทักทาย', first, '📌 ฝากที่โต๊ะ\nดูผลทดสอบด้วย', last]) ca.send({ t: 'dm', to: b.uid, text });
    const note = (await cb.next('dm', (m) => m.msg.text === first)).msg;
    await cb.next('dm', (m) => m.msg.text === last);
    expect(await summaries(b.cookie)).toMatchObject([
      { peer: a.uid, unread: 4, deskId: note.id, last: { text: last } },
    ]);
    expect((await summaries(a.cookie))[0]).not.toHaveProperty('deskId');
    expect(await summaries(c.cookie)).toEqual([]);

    cb.send({ t: 'dm.read', with: a.uid });
    cb.send({ t: 'dm.sync', with: a.uid });
    await cb.next('dm.chats');
    const read = (await summaries(b.cookie))[0];
    expect(read?.unread).toBe(0);
    expect(read).not.toHaveProperty('deskId');
    ca.send({ t: 'dm', to: b.uid, text: '📌 ฝากที่โต๊ะ\nเรื่องใหม่' });
    const fresh = (await cb.next('dm', (m) => m.msg.text.endsWith('เรื่องใหม่'))).msg;
    expect(await summaries(b.cookie)).toMatchObject([{ unread: 1, deskId: fresh.id }]);
  } finally {
    for (const client of [ca, cb, cc]) client.ws.close();
  }
});

it('erases private messages and read markers when a person leaves and erases their data', async () => {
  const { a, b, house, ca, cb, cc } = await threeInHouse();
  ca.send({ t: 'dm', to: b.uid, text: 'ก่อนลบ' });
  await cb.next('dm');
  cb.send({ t: 'dm', to: a.uid, text: 'ตอบ' });
  await ca.next('dm', (m) => m.msg.text === 'ตอบ');
  cb.send({ t: 'dm.read', with: a.uid });
  await sleep(50);
  await api(`/api/houses/${house.id}/forget-me`, { method: 'POST', body: {}, cookie: b.cookie });
  await cc.next('purge', (m) => m.uid === b.uid);
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) => {
    const sql = state.storage.sql;
    expect(sql.exec('SELECT COUNT(*) AS n FROM dm').one().n).toBe(0);
    expect(sql.exec('SELECT COUNT(*) AS n FROM dm_read').one().n).toBe(0);
  });
});
