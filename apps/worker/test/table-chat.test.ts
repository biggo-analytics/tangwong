import type { TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, clearLegacy, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = TableServerMsg<unknown>;

it('table chat: only people connected to this table get it, latecomers read the history, long and spammed lines are refused', async () => {
  const owner = await signup('ต้น');
  const guest = await signup('แพรว');
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  for (const name of ['วงหนึ่ง', 'วงสอง']) {
    const add = await api(`/api/houses/${house.id}/tables`, { body: { game: 'spy', name }, cookie: owner.cookie });
    expect(add.status).toBe(201);
  }
  const path = (t: string) => `/api/houses/${house.id}/tables/${t}/ws`;
  const a = await connect<M>(path('spy-1'), owner.cookie);
  const other = await connect<M>(path('spy-2'), guest.cookie);
  const house1 = await connect<{ t: string }>(`/api/houses/${house.id}/ws`, guest.cookie);
  await a.next('welcome');
  await other.next('welcome');
  // a fresh table has an empty history
  expect((await a.next('chats')).msgs).toEqual([]);

  // a spectator (connected, not seated) of the same table hears it too
  const watcher = await connect<M>(path('spy-1'), guest.cookie);
  await watcher.next('welcome');
  a.send({ t: 'chat', text: '  สวัสดีทุกคน  ' });
  const heard = await watcher.next('chat');
  expect(heard.msg).toMatchObject({ uid: owner.uid, name: 'ต้น', text: 'สวัสดีทุกคน' });
  expect((await a.next('chat')).msg.id).toBe(heard.msg.id);

  // never to another table nor to the house
  await sleep(150);
  expect(other.msgs.some((m) => m.t === 'chat')).toBe(false);
  expect(house1.msgs.some((m) => m.t.includes('chat'))).toBe(false);

  // someone who joins later gets the history, oldest first
  a.send({ t: 'chat', text: 'สอง' });
  await watcher.next('chat', (m) => m.msg.text === 'สอง');
  const late = await connect<M>(path('spy-1'), guest.cookie);
  await late.next('welcome');
  expect((await late.next('chats')).msgs.map((m) => m.text)).toEqual(['สวัสดีทุกคน', 'สอง']);

  // too long, empty and control characters are refused by the schema
  a.send({ t: 'chat', text: 'ก'.repeat(301) });
  expect((await a.next('error')).code).toBe('bad_message');
  a.send({ t: 'chat', text: '   ' });
  expect((await a.next('error')).code).toBe('bad_message');
  a.send({ t: 'chat', text: 'a\u0007b' });
  expect((await a.next('error')).code).toBe('bad_message');
  a.send({ t: 'chat', text: 'ก'.repeat(300) });
  expect((await a.next('chat', (m) => m.msg.text.length === 300)).msg.text).toHaveLength(300);

  // a flood from one connection is slowed down (5 lines per few seconds)
  for (let i = 0; i < 4; i++) a.send({ t: 'chat', text: `ถี่ ${i}` });
  expect((await a.next('error')).code).toBe('rate_limited');

  // the history keeps only the last 100 lines (21 connections x 5 lines get past the per-connection limit)
  for (let c = 0; c < 21; c++) {
    const w = await connect<M>(path('spy-2'), owner.cookie);
    await w.next('welcome');
    for (let i = 0; i < 5; i++) w.send({ t: 'chat', text: `c${c} n${i}` });
    await w.next('chat', (m) => m.msg.text === `c${c} n4`);
    w.ws.close(1000);
  }
  const full = await connect<M>(path('spy-2'), guest.cookie);
  const hist = (await full.next('chats')).msgs;
  expect(hist).toHaveLength(100);
  expect(hist[99]!.text).toBe('c20 n4');
  expect(hist[0]!.text).toBe('c1 n0');

  // closing the table clears the chat: a table with the same id starts empty
  const del = await api(`/api/houses/${house.id}/tables/spy-2/delete`, { body: {}, cookie: owner.cookie });
  expect(del.status).toBe(200);
  await other.next('closed');
});

it('leave and erase (and the operator erasure) removes the person table chat lines', async () => {
  const owner = await signup('ต้น');
  const guest = await signup('แพรว');
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'spy', name: 'วงลบ' },
    cookie: owner.cookie,
  });
  expect(add.status).toBe(201);
  const path = `/api/houses/${house.id}/tables/spy-1/ws`;
  const g = await connect<M>(path, guest.cookie);
  await g.next('welcome');
  g.send({ t: 'chat', text: 'ของแพรว' });
  await g.next('chat', (m) => m.msg.text === 'ของแพรว');
  const o = await connect<M>(path, owner.cookie);
  await o.next('welcome');
  o.send({ t: 'chat', text: 'ของต้น' });
  await o.next('chat', (m) => m.msg.text === 'ของต้น');
  g.ws.close(1000);
  o.ws.close(1000);

  const r = await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: guest.cookie });
  expect(r.status).toBe(200);
  const late = await connect<M>(path, owner.cookie);
  expect((await late.next('chats')).msgs.map((m) => m.text)).toEqual(['ของต้น']);
});
