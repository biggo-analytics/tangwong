import { env, runInDurableObject } from 'cloudflare:test';
import type { PushInfo } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertion, FCM_BODY, fcmData, sendFcm, serviceAccount } from '../src/fcm';
import type { SpaceDO } from '../src/space-do';
import { api, inviteAndJoin, json, newHouse, signup } from './helpers';

afterEach(() => vi.restoreAllMocks());

const TOKEN = `${'a'.repeat(22)}:APA91b${'x'.repeat(120)}`;
const ENDPOINT = `fcm:${TOKEN}`;
const payload = { v: 1 as const, title: 'บ้านริมคลอง', body: 'ต้น: ส่งความลับมาให้', tag: 'h1:d:u1', url: '/h/abcdefghij' };

type Call = { url: string; init: RequestInit };
/** Stand in for Google: the OAuth token endpoint and FCM. `send` answers each message. */
function fakeGoogle(send: () => Response = () => new Response('{"name":"m"}', { status: 200 })) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init: init ?? {} });
    if (url === 'https://oauth2.googleapis.com/token')
      return new Response(JSON.stringify({ access_token: `tok-${calls.length}`, expires_in: 3600 }), { status: 200 });
    if (url.startsWith('https://fcm.googleapis.com/v1/projects/')) return send();
    return new Response('{}', { status: 200 });
  });
  return calls;
}
const sends = (calls: Call[]) => calls.filter((c) => c.url.includes('/messages:send'));
const sent = (c: Call) => JSON.parse(c.init.body as string) as { message: Record<string, unknown> };

describe('FCM: the service account', () => {
  it('reads the secret, and is off when it is unset or not a service account', async () => {
    expect(await serviceAccount(env)).toMatchObject({ project: 'tangwong-test' });
    expect(await serviceAccount({} as Env)).toBeNull();
    expect(await serviceAccount({ FCM_SERVICE_ACCOUNT: 'not json' } as Env)).toBeNull();
    expect(await serviceAccount({ FCM_SERVICE_ACCOUNT: '{"project_id":"x"}' } as Env)).toBeNull();
  });

  it('signs the OAuth assertion with RS256 for the fixed token address', async () => {
    const acc = (await serviceAccount(env))!;
    const jwt = await assertion(acc, 1_700_000_000_000);
    const [h, c, sig] = jwt.split('.') as [string, string, string];
    const dec = (x: string) => JSON.parse(atob(x.replaceAll('-', '+').replaceAll('_', '/')));
    expect(dec(h)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(dec(c)).toEqual({
      iss: 'push@tangwong-test.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });
    expect(sig.length).toBeGreaterThan(300);
  });
});

describe('FCM: sending', () => {
  it('sends data only, with a generic line and no message preview, and reuses the OAuth token', async () => {
    const calls = fakeGoogle();
    expect(await sendFcm(env, ENDPOINT, payload, { ttl: 600 }, 5_000_000)).toBe(200);
    expect(await sendFcm(env, ENDPOINT, payload, { ttl: 600 }, 5_001_000)).toBe(200);
    expect(calls.filter((c) => c.url.includes('oauth2')).length).toBeLessThanOrEqual(1);
    const [first] = sends(calls);
    expect(first!.url).toBe('https://fcm.googleapis.com/v1/projects/tangwong-test/messages:send');
    expect(new Headers(first!.init.headers).get('Authorization')).toMatch(/^Bearer tok-/);
    expect(sent(first!).message).toEqual({
      token: TOKEN,
      data: {
        title: 'บ้านริมคลอง',
        body: FCM_BODY,
        tag: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
        url: '/h/abcdefghij',
      },
      android: { priority: 'HIGH', ttl: '600s' },
    });
    expect(JSON.stringify(sent(first!))).not.toContain('ความลับ');
  });

  it('shows the test text only for the test notification', async () => {
    expect((await fcmData(env, { ...payload, tag: 'h1:test', body: 'ทดสอบ' })).body).toBe('ทดสอบ');
    expect((await fcmData(env, { ...payload, tag: 'h1:test', body: 'ทดสอบ', private: true })).body).toBe(FCM_BODY);
  });

  it('sends no sender or conversation id: an opaque tag, and no room number when the notice is private', async () => {
    const a = await fcmData(env, { ...payload, url: '/h/abcdefghij?ch=3' });
    const b = await fcmData(env, { ...payload, url: '/h/abcdefghij?ch=3' });
    const other = await fcmData(env, { ...payload, tag: 'h1:d:u2' });
    expect(a.tag).toBe(b.tag);
    expect(a.tag).not.toBe(other.tag);
    expect(a.tag).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(JSON.stringify(a)).not.toContain('u1');
    expect(a.url).toBe('/h/abcdefghij?ch=3');
    expect((await fcmData(env, { ...payload, url: '/h/abcdefghij?ch=3', private: true })).url).toBe('/h/abcdefghij');
    // the released apps know no other query, so any other link opens the house
    expect((await fcmData(env, { ...payload, url: '/h/abcdefghij?note=12' })).url).toBe('/h/abcdefghij?note=12');
    for (const query of ['leave=12', 'leave=inbox', 'plan=4'])
      expect((await fcmData(env, { ...payload, url: `/h/abcdefghij?${query}` })).url).toBe('/h/abcdefghij');
  });

  it('answers 410 only for UNREGISTERED, and never 404 or 410 for other errors', async () => {
    fakeGoogle(
      () =>
        new Response('{"error":{"code":404,"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}', {
          status: 404,
        }),
    );
    expect(await sendFcm(env, ENDPOINT, payload, { ttl: 60 })).toBe(410);
    vi.restoreAllMocks();
    fakeGoogle(() => new Response('{"error":{"code":404,"status":"NOT_FOUND"}}', { status: 404 }));
    expect(await sendFcm(env, ENDPOINT, payload, { ttl: 60 })).toBe(502);
    vi.restoreAllMocks();
    fakeGoogle(() => new Response('{}', { status: 503 }));
    expect(await sendFcm(env, ENDPOINT, payload, { ttl: 60 })).toBe(503);
  });

  it('does nothing without a service account', async () => {
    const calls = fakeGoogle();
    expect(await sendFcm({} as Env, ENDPOINT, payload, { ttl: 60 })).toBe(0);
    expect(calls).toHaveLength(0);
  });
});

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const rows = <T>(id: string, q: string) =>
  runInDurableObject(stub(id), (_o: SpaceDO, state) => state.storage.sql.exec(q).toArray() as T[]);

describe('FCM: an Android device as a subscription', () => {
  async function houseOfTwo() {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const house = await newHouse(a.cookie, 'บ้านแอนดรอยด์');
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    return { b, house };
  }
  const subscribe = (house: string, cookie: string, body: object) => api(`/api/houses/${house}/push`, { body, cookie });

  it('says the server can send through FCM, keeps a token, and rejects anything that is not one', async () => {
    const { b, house } = await houseOfTwo();
    expect((await json<PushInfo>(api(`/api/houses/${house.id}/push`, { cookie: b.cookie }))).fcm).toBe(true);
    expect((await subscribe(house.id, b.cookie, { endpoint: ENDPOINT })).status).toBe(200);
    expect((await subscribe(house.id, b.cookie, { endpoint: ENDPOINT, muted: 2 })).status).toBe(200);
    expect(await rows(house.id, 'SELECT uid, endpoint, p256dh, auth FROM push_subs')).toEqual([
      { uid: b.uid, endpoint: ENDPOINT, p256dh: '', auth: '' },
    ]);
    for (const endpoint of ['fcm:short', 'fcm:has space/and+slash'.padEnd(80, 'x'), 'https://example.com/x'])
      expect((await subscribe(house.id, b.cookie, { endpoint })).status).toBe(400);
  });

  it('sends the test notification through FCM, and deletes the token once FCM says UNREGISTERED', async () => {
    const { b, house } = await houseOfTwo();
    await subscribe(house.id, b.cookie, { endpoint: ENDPOINT });
    const calls = fakeGoogle();
    const ok = await api(`/api/houses/${house.id}/push/test`, { body: { endpoint: ENDPOINT }, cookie: b.cookie });
    expect(ok.status).toBe(200);
    expect(sent(sends(calls)[0]!).message.token).toBe(TOKEN);

    vi.restoreAllMocks();
    fakeGoogle(
      () => new Response('{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 }),
    );
    const gone = await api(`/api/houses/${house.id}/push/test`, { body: { endpoint: ENDPOINT }, cookie: b.cookie });
    expect(gone.status).toBe(502);
    expect(await rows(house.id, 'SELECT id FROM push_subs')).toEqual([]);
  });

  it('keeps the device on a plain 404 (for example a wrong project), which is not UNREGISTERED', async () => {
    const { b, house } = await houseOfTwo();
    await subscribe(house.id, b.cookie, { endpoint: ENDPOINT });
    fakeGoogle(() => new Response('{"error":{"code":404,"status":"NOT_FOUND"}}', { status: 404 }));
    const res = await api(`/api/houses/${house.id}/push/test`, { body: { endpoint: ENDPOINT }, cookie: b.cookie });
    expect(res.status).toBe(502);
    expect(await rows(house.id, 'SELECT id FROM push_subs')).toHaveLength(1);
  });

  it('is erased with the person: forget-me deletes the token', async () => {
    const { b, house } = await houseOfTwo();
    await subscribe(house.id, b.cookie, { endpoint: ENDPOINT });
    expect(await rows(house.id, 'SELECT id FROM push_subs')).toHaveLength(1);
    expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: b.cookie })).status).toBe(200);
    expect(await rows(house.id, 'SELECT id FROM push_subs')).toEqual([]);
  });
});
