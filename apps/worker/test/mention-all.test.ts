import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น'); // owner
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านเธรด');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const cc = await connect<M>(path, c.cookie);
  await cc.next('welcome');
  return { a, b, c, house, path, ca, cb, cc };
}

it('@ทุกคน tells everyone who can read the room, not the writer, not a room they are outside of', async () => {
  const x = await crew();
  x.cb.send({ t: 'chat', text: 'ประชุม <@all> นะ', scope: 'all' });
  for (const c of [x.ca, x.cc]) {
    const a = await c.next('act', (m) => m.fresh?.[0]?.type === 'mention');
    expect(a.fresh?.[0]).toMatchObject({ type: 'mention', actor: x.b.uid });
  }
  await sleep(80);
  expect(x.cb.msgs.some((m) => m.t === 'act' && m.fresh?.length)).toBe(false);
  // a room with only a and b: c hears nothing, and a private chat has no everyone
  x.ca.send({ t: 'ch.add', name: 'สองคน', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await x.cb.next('ch');
  const before = x.cc.msgs.length;
  x.ca.send({ t: 'chat', text: 'ลับ <@all>', scope: 'all', ch });
  await x.cb.next('act', (m) => m.fresh?.[0]?.type === 'mention');
  await sleep(100);
  expect(x.cc.msgs.slice(before).some((m) => m.t === 'act')).toBe(false);
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'หวัดดี <@all>' });
  await x.cb.next('dm');
  await sleep(80);
  expect(x.cc.msgs.slice(before).some((m) => m.t === 'act')).toBe(false);
});
