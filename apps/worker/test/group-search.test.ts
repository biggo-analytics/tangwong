import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup } from './helpers';

it('searches messages and lists files across a hundred visible rooms without exposing other groups', async () => {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const d = await signup('เดียร์');
  const house = await newHouse(a.cookie, 'บ้านกลุ่ม');
  for (const p of [b, c, d]) await inviteAndJoin(a.cookie, p.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<SpaceServerMsg>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<SpaceServerMsg>(path, b.cookie);
  await cb.next('welcome');
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o, state) => {
    for (let i = 0; i < 100; i++)
      state.storage.sql.exec(
        'INSERT INTO channels(name, members, by, at, grp) VALUES (?, ?, ?, 1, 1)',
        `กลุ่ม ${i}`,
        JSON.stringify([b.uid, c.uid, d.uid]),
        b.uid,
      );
  });
  cb.send({ t: 'chat', scope: 'all', ch: 100, text: 'ข้อความกลุ่ม' });
  await cb.next('chat');
  for (const [client, count] of [
    [cb, 1],
    [ca, 0],
  ] as const) {
    client.send({ t: 'search', req: 1, q: 'ข้อความกลุ่ม' });
    expect((await client.next('search')).hits).toHaveLength(count);
  }
  expect((await api(`/api/houses/${house.id}/files`, { cookie: b.cookie })).status).toBe(200);
});
