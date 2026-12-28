import { env, runInDurableObject } from 'cloudflare:test';
import type { PushInfo, SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromB64url } from '../src/auth';
import app from '../src/index';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, json, newHouse, ORIGIN, signup, sleep, waitFor } from './helpers';
import { fakePushService, readPush, type Subscriber, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const rows = <T>(id: string, q: string, ...args: (string | number)[]) =>
  runInDurableObject(stub(id), (_o: SpaceDO, state) => state.storage.sql.exec(q, ...args).toArray() as T[]);

async function houseOfTwo(name = 'บ้านริมคลอง') {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, name);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  return { a, b, house };
}

const subscribe = (house: string, cookie: string, sub: Subscriber | object) =>
  api(`/api/houses/${house}/push`, { body: 'json' in sub ? sub.json : sub, cookie });

async function owner(house: string, cookie: string) {
  const ws = await connect<M>(`/api/houses/${house}/ws`, cookie);
  await ws.next('welcome');
  return ws;
}

describe('Web Push: subscribing', () => {
  it('says it is on with the server key, and keeps a valid subscription from a member', async () => {
    const { b, house } = await houseOfTwo();
    const info = await json<PushInfo>(api(`/api/houses/${house.id}/push`, { cookie: b.cookie }));
    expect(info.on).toBe(true);
    expect(info.key).toMatch(/^B[A-Za-z0-9_-]{86}$/);
    expect(fromB64url(info.key!)).toHaveLength(65);

    const sub = await subscriberKeys();
    expect((await subscribe(house.id, b.cookie, sub)).status).toBe(200);
    // the same browser again only refreshes it
    expect((await subscribe(house.id, b.cookie, sub)).status).toBe(200);
    const kept = await rows<{ uid: string; endpoint: string }>(house.id, 'SELECT uid, endpoint FROM push_subs');
    expect(kept).toEqual([{ uid: b.uid, endpoint: sub.endpoint }]);
  });

  it('checks the subscription, the push service, membership and the origin', async () => {
    const { b, house } = await houseOfTwo();
    const outsider = await signup('คนนอก');
    const sub = await subscriberKeys();
    const bad = async (body: object, cookie = b.cookie) => {
      const res = await subscribe(house.id, cookie, body);
      return { status: res.status, error: ((await res.json()) as { error: string }).error };
    };
    expect(await bad({ ...sub.json, keys: { ...sub.json.keys, p256dh: 'short' } })).toEqual({
      status: 400,
      error: 'bad_keys',
    });
    expect(await bad({ ...sub.json, keys: { ...sub.json.keys, auth: '' } })).toEqual({
      status: 400,
      error: 'bad_keys',
    });
    expect(await bad({ ...sub.json, endpoint: 'not a url' })).toEqual({ status: 400, error: 'bad_endpoint' });
    // any address that is not a browser push service is refused, so a member cannot aim the house at it
    for (const endpoint of [
      'https://example.com/hook',
      'http://fcm.googleapis.com/fcm/send/x',
      `${ORIGIN}/api/e2e/push/box`,
    ])
      expect(await bad({ ...sub.json, endpoint })).toEqual({ status: 400, error: 'push_service' });
    expect((await bad(sub.json, outsider.cookie)).status).toBe(403);
    const cross = await api(`/api/houses/${house.id}/push`, {
      body: sub.json,
      cookie: b.cookie,
      origin: 'https://evil.example',
    });
    expect(cross.status).toBe(403);
    expect(await rows(house.id, 'SELECT * FROM push_subs')).toEqual([]);
  });

  it(`keeps each person's newest 4 browsers and lets one browser belong to one person`, async () => {
    const { a, b, house } = await houseOfTwo();
    const subs = [];
    for (let i = 0; i < 5; i++) {
      const s = await subscriberKeys();
      subs.push(s);
      expect((await subscribe(house.id, b.cookie, s)).status).toBe(200);
      await sleep(2);
    }
    const kept = await rows<{ endpoint: string }>(house.id, 'SELECT endpoint FROM push_subs WHERE uid = ?', b.uid);
    expect(kept.map((r) => r.endpoint).sort()).toEqual(
      subs
        .slice(1)
        .map((s) => s.endpoint)
        .sort(),
    );
    // someone else signs in on that browser: it is theirs now
    expect((await subscribe(house.id, a.cookie, subs[4]!)).status).toBe(200);
    const last = await rows<{ uid: string }>(
      house.id,
      'SELECT uid FROM push_subs WHERE endpoint = ?',
      subs[4]!.endpoint,
    );
    expect(last).toEqual([{ uid: a.uid }]);
  });

  it('is off without VAPID_PRIVATE_KEY: no key to subscribe with, and subscribing is refused', async () => {
    const { b, house } = await houseOfTwo();
    const off = { ...env, VAPID_PRIVATE_KEY: undefined, FCM_SERVICE_ACCOUNT: undefined } as unknown as Env;
    const call = (path: string, init: RequestInit = {}) =>
      app.request(`${ORIGIN}${path}`, { ...init, headers: { Cookie: b.cookie, Origin: ORIGIN, ...init.headers } }, off);
    expect(await (await call(`/api/houses/${house.id}/push`)).json()).toEqual({ on: false, key: null, fcm: false });
    const sub = await subscriberKeys();
    const res = await call(`/api/houses/${house.id}/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sub.json),
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'push_off' });
    // turning it off still works, so nothing is left behind
    const del = await call(`/api/houses/${house.id}/push/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
    expect(del.status).toBe(200);
  });
});

describe('Web Push: test, turning off and erasure', () => {
  it('sends a test to the asking browser only, and says when the push service refuses', async () => {
    const { b, house } = await houseOfTwo();
    const gone = await subscriberKeys();
    const sub = await subscriberKeys();
    const calls = fakePushService((url) => (url === gone.endpoint ? 410 : 201));
    await subscribe(house.id, b.cookie, sub);
    await subscribe(house.id, b.cookie, gone);
    const test = (endpoint: string) =>
      api(`/api/houses/${house.id}/push/test`, { body: { endpoint }, cookie: b.cookie });
    expect((await test(sub.endpoint)).status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(await readPush(calls[0]!, sub)).toMatchObject({ title: 'บ้านริมคลอง', tag: `${house.id}:test` });
    expect(Number(calls[0]!.headers.ttl)).toBe(120);
    const refused = await test(gone.endpoint);
    expect(refused.status).toBe(502);
    expect(await refused.json()).toEqual({ error: 'push_failed', status: 410 });
    expect(await rows(house.id, 'SELECT endpoint FROM push_subs')).toEqual([{ endpoint: sub.endpoint }]);
    expect((await test('https://fcm.googleapis.com/fcm/send/someone-else')).status).toBe(404);
  });

  it('turning off stops the pushes', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const sub = await subscriberKeys();
    await subscribe(house.id, b.cookie, sub);
    const del = await api(`/api/houses/${house.id}/push/delete`, {
      body: { endpoint: sub.endpoint },
      cookie: b.cookie,
    });
    expect(del.status).toBe(200);
    const ws = await owner(house.id, a.cookie);
    ws.send({ t: 'dm', to: b.uid, text: 'ยังได้ยินไหม' });
    await ws.next('dm');
    await sleep(100);
    expect(calls).toEqual([]);
  });

  it('leaving, being removed and erasing take the subscriptions and the waiting previews with them', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const c = await signup('บอย');
    const house = await newHouse(a.cookie, 'บ้านลบ');
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    fakePushService();
    const [sa, sb, sc] = [await subscriberKeys(), await subscriberKeys(), await subscriberKeys()];
    await subscribe(house.id, a.cookie, sa);
    await subscribe(house.id, b.cookie, sb);
    await subscribe(house.id, c.cookie, sc);
    // B writes to A twice (one pushed, one counted with B's words in it)
    const wb = await owner(house.id, b.cookie);
    wb.send({ t: 'dm', to: a.uid, text: 'หนึ่ง' });
    wb.send({ t: 'dm', to: a.uid, text: 'ความลับ' });
    await wb.next('dm', (m) => m.msg.text === 'ความลับ');
    await waitFor(async () => (await rows(house.id, 'SELECT 1 FROM push_batch WHERE pending = 1')).length === 1);
    wb.ws.close();
    // B erases: their browsers and the preview of their words go
    expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: b.cookie })).status).toBe(200);
    expect(await rows(house.id, 'SELECT * FROM push_subs WHERE uid = ?', b.uid)).toEqual([]);
    expect(await rows(house.id, 'SELECT * FROM push_batch')).toEqual([]);
    // C is removed by the owner
    expect((await api(`/api/houses/${house.id}/members/${c.uid}/kick`, { body: {}, cookie: a.cookie })).status).toBe(
      200,
    );
    expect(await rows(house.id, 'SELECT uid FROM push_subs')).toEqual([{ uid: a.uid }]);
  });
});
