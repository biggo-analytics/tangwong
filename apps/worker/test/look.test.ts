import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, json, LOOK, newHouse, signup } from './helpers';

const LZ = { body: 2, eyes: 3, outfit: 40, hair: 120, acc: -1 };

it('keeps a layered look through save, session and what other members see', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const res = await api('/api/me', { body: { name: 'แพรว', look: { ...LOOK, lz: LZ } }, cookie: a.cookie });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('Set-Cookie') ?? '').split(';')[0]!;
  expect((await json<{ me: { look: { lz?: unknown } } }>(res)).me.look.lz).toEqual(LZ);
  // the session cookie carries it too
  expect((await json<{ me: { look: { lz?: unknown } } }>(api('/api/me', { cookie }))).me.look.lz).toEqual(LZ);

  const house = await newHouse(cookie);
  await inviteAndJoin(cookie, b.cookie, house.id);
  const cb = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, b.cookie);
  const wb = await cb.next('welcome');
  expect(wb.peers.find((p) => p.uid === a.uid)).toBeUndefined();
  const ca = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, cookie);
  expect((await ca.next('welcome')).peers.map((p) => p.name)).toEqual(['บอย']);
  expect((await cb.next('join')).peer.look.lz).toEqual(LZ);

  // a plain look (no lz) still works
  expect((await api('/api/me', { body: { name: 'แพรว', look: LOOK }, cookie })).status).toBe(200);
});

it('rejects out-of-range layered indexes', async () => {
  for (const bad of [
    { ...LZ, body: 9 },
    { ...LZ, eyes: -1 },
    { ...LZ, outfit: 132 },
    { ...LZ, hair: 200 },
    { ...LZ, acc: 84 },
    { ...LZ, acc: -2 },
    { ...LZ, hair: 1.5 },
  ])
    expect((await api('/api/me', { body: { name: 'x', look: { ...LOOK, lz: bad } } })).status).toBe(400);
});
