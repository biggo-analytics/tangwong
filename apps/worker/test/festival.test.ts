import { env, runInDurableObject } from 'cloudflare:test';
import type { HouseInfo, HouseView, SpaceServerMsg } from '@tangwong/protocol';
import { activeFestival } from '@tangwong/protocol/festival';
import { describe, expect, it } from 'vitest';
import { api, connect, grant, inviteAndJoin, json, newHouse, signup } from './helpers';

async function setup(map: 'v1' | 'v2' = 'v2') {
  const a = await signup('เจ้าของ');
  const b = await signup('สมาชิก');
  const house = await newHouse(a.cookie, 'บ้านทดสอบ', map);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const root = `/api/houses/${house.id}`;
  const path = `${root}/festival`;
  const mode = (mode: string, cookie = a.cookie) => api(path, { cookie, method: 'PATCH', body: { mode } });
  const key = activeFestival('xmas', Date.now(), house.created)!.key;
  const add = (item: number, cookie = b.cookie) => api(path, { cookie, body: { key, item } });
  const read = async () => (await json<{ house: HouseView }>(api(root, { cookie: a.cookie }))).house.festival;
  return { a, b, house, stub, root, path, mode, key, add, read };
}

describe('house celebration', () => {
  it.each(['v1', 'v2'] as const)(
    'shares three choices once and keeps the %s house intact after disabling',
    async (map) => {
      const { a, b, root, mode, key, add, read } = await setup(map);
      const client = await connect<SpaceServerMsg>(`${root}/ws`, b.cookie);
      const initial = await client.next('welcome');
      expect(initial.house.festival).toBeUndefined();
      expect((await add(0)).status).toBe(409);
      expect(await json(mode('xmas'))).toEqual({ ok: true });
      expect((await client.next('house')).house).toEqual({ ...initial.house, festival: { mode: 'xmas' } });
      expect((await mode('xmas')).status).toBe(200);
      expect(await json(add(1))).toEqual({ ok: true });
      expect((await client.next('house')).house.festival?.progress).toEqual({ [key]: 2 });
      const results = await Promise.all([add(1), add(2), add(0, a.cookie)]);
      for (const response of results) expect(await response.json()).toEqual({ ok: true });
      // Exactly two new choices were broadcast. A duplicate would shift the following messages.
      expect([3, 6]).toContain((await client.next('house')).house.festival?.progress?.[key]);
      const progress = { [key]: 7 };
      expect((await client.next('house')).house.festival).toEqual({ mode: 'xmas', progress });
      expect((await mode('off')).status).toBe(200);
      expect((await client.next('house')).house.festival).toEqual({ mode: 'off', progress });
      expect((await add(1)).status).toBe(409);
      client.ws.close();
      expect((await mode('auto')).status).toBe(200);
      expect(await read()).toEqual({ mode: 'auto', progress });
      expect((await mode('xmas')).status).toBe(200);
      await api(`${root}/theme`, { cookie: a.cookie, method: 'PATCH', body: { theme: 'forest' } });
      const back = await connect<SpaceServerMsg>(`${root}/ws`, b.cookie);
      const welcome = await back.next('welcome');
      expect(welcome.house).toEqual({ ...initial.house, theme: 'forest', festival: { mode: 'xmas', progress } });
      expect(welcome.decor).toEqual(initial.decor);
      expect(welcome.layout).toEqual(initial.layout);
      back.ws.close();
    },
  );

  it('keeps "off" for a house that never chose, so its New Year countdown can be ended', async () => {
    const { b, root, mode, read } = await setup();
    const client = await connect<SpaceServerMsg>(`${root}/ws`, b.cookie);
    expect((await client.next('welcome')).house.festival).toBeUndefined();
    expect((await mode('off', b.cookie)).status).toBe(403);
    expect(await json(mode('off'))).toEqual({ ok: true });
    expect((await client.next('house')).house.festival).toEqual({ mode: 'off' });
    expect(await read()).toEqual({ mode: 'off' });
    // Switching it off again changes nothing, so the next message is the next real choice.
    expect((await mode('off')).status).toBe(200);
    expect((await mode('auto')).status).toBe(200);
    expect((await client.next('house')).house.festival).toEqual({ mode: 'auto' });
    client.ws.close();
  });

  it('checks current ownership and membership in both the Worker and the object', async () => {
    const { a, b, house, stub, root, mode, key, add } = await setup();
    const outsider = await signup('ผู้มาเยือน');
    await grant(a.cookie, house.id, b.uid, ['build', 'decor']);
    expect((await mode('games', '')).status).toBe(401);
    expect((await mode('games', b.cookie)).status).toBe(403);
    expect((await stub.setFestival(b.uid, 'games')).ok).toBe(false);
    expect((await mode('xmas')).status).toBe(200);
    expect((await add(0, '')).status).toBe(401);
    expect((await add(0, outsider.cookie)).status).toBe(403);
    expect((await stub.addFestivalItem(outsider.uid, key, 0)).ok).toBe(false);
    expect((await api(`${root}/transfer`, { cookie: a.cookie, body: { to: b.uid } })).status).toBe(200);
    expect((await stub.setFestival(a.uid, 'off')).ok).toBe(false);
    expect((await mode('off', b.cookie)).status).toBe(200);
    expect((await mode('xmas', b.cookie)).status).toBe(200);
    expect((await add(0, a.cookie)).status).toBe(200);
    expect((await api(`${root}/members/${a.uid}/kick`, { cookie: b.cookie, body: {} })).status).toBe(200);
    expect((await add(1, a.cookie)).status).toBe(403);
    expect((await stub.addFestivalItem(a.uid, key, 1)).ok).toBe(false);
  });

  it('refuses untrusted state, stale keys and invalid item indices', async () => {
    const { a, b, path, key, mode, read } = await setup();
    for (const body of [{}, { mode: 'unknown' }, { mode: 'off', progress: {} }, { mode: null }])
      expect((await api(path, { cookie: a.cookie, method: 'PATCH', body })).status).toBe(400);
    await mode('xmas');
    const post = (body: unknown) => api(path, { cookie: b.cookie, body });
    for (const body of [{ key }, { key, item: 0, uid: a.uid }, { key: '__proto__', item: 1 }, { key, item: '0' }])
      expect((await post(body)).status).toBe(400);
    for (const item of [-1, 0.5, 3, 32]) expect((await post({ key, item })).status).toBe(400);
    for (const stale of ['1999-xmas', '2000-lunar']) {
      const response = await post({ key: stale, item: 2 });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: 'festival_inactive' });
    }
    expect(await read()).toEqual({ mode: 'xmas' });
  });

  it('expires the oldest occurrence when the next contribution fills a 33rd slot', async () => {
    const { stub, key, add, read } = await setup();
    const full = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`${1980 + i}-cat`, 7]));
    await runInDurableObject(stub, (_, state) => {
      const sql = state.storage.sql;
      const row = sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='house'").one();
      const house: HouseInfo = JSON.parse(row.v);
      house.festival = { mode: 'xmas', progress: full };
      sql.exec("UPDATE kv SET v=? WHERE k='house'", JSON.stringify(house));
    });
    expect((await add(2)).status).toBe(200);
    expect((await add(0)).status).toBe(200);
    const result = (await read())!.progress!;
    expect(Object.keys(result)).toHaveLength(32);
    expect(result['1980-cat']).toBeUndefined();
    expect(result['1981-cat']).toBe(7);
    expect(result[key]).toBe(5);
  });
});
