import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { b64url, issueSession } from '../src/auth';
import { grantRevoked, revokeSessions } from '../src/http';
import { api, json, LOOK, ORIGIN, signup } from './helpers';

const APP = 'dev.biggo-analytics.tangwong://auth';
const invite = '/h/abcdefgh12?invite=abc123';
const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
const challenge = async () =>
  b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
const accounts = () => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
const sessionOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith('tw_session='))
    ?.split(';')[0];

async function start(cookie = '', next = invite) {
  const response = await api('/api/apple/start', {
    body: { next, provider: 'github', challenge: await challenge() },
    cookie,
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.has('set-cookie')).toBe(false);
  const { path } = await json<{ path: string }>(response);
  expect(path).toMatch(/^\/api\/apple\/authorize\?ticket=[a-zA-Z0-9_-]{43}$/);
  return path;
}

const browser = (path: string, cookie = '') =>
  SELF.fetch(ORIGIN + path, { headers: { Cookie: cookie }, redirect: 'manual' });

/** The page that asks before the provider: the person presses its only link. */
async function authorize(path: string, browserCookie = '') {
  const res = await browser(path, browserCookie);
  expect(res.status).toBe(200);
  expect(res.headers.has('location')).toBe(false);
  const links = [...(await res.text()).matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replaceAll('&amp;', '&'));
  expect(links).toHaveLength(1);
  const url = new URL(links[0]!);
  expect(url.origin).toBe('https://github.com');
  expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/github/callback`);
  expect(url.searchParams.get('code_challenge')).not.toBe(await challenge());
  const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
  expect(cookie.startsWith('tw_oauth=')).toBe(true);
  const callback = `/api/auth/github/callback?code=github-only&state=${url.searchParams.get('state')}`;
  return { cookie, callback };
}

let providerId = 9916;
function mockProvider() {
  const id = ++providerId;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://github.com/login/oauth/access_token') return Response.json({ access_token: 'provider-only' });
    if (url === 'https://api.github.com/user') return Response.json({ id, login: 'tester', name: 'บัญชีใหม่' });
    throw new Error('unexpected provider request');
  });
}

async function exchange(flow: Awaited<ReturnType<typeof authorize>>, browserCookie = '') {
  const res = await browser(flow.callback, [flow.cookie, browserCookie].filter(Boolean).join('; '));
  expect(res.status).toBe(302);
  expect(sessionOf(res)).toBeUndefined();
  expect(res.headers.get('set-cookie')).toContain('tw_oauth=;');
  const location = res.headers.get('location')!;
  expect(location).toMatch(/^dev\.biggo-analytics\.tangwong:\/\/auth\?code=[a-zA-Z0-9_-]{43}$/);
  return new URL(location).searchParams.get('code')!;
}

const finish = (code: string, cookie = '', proof = verifier) =>
  api('/api/apple/finish', { cookie, body: { code, verifier: proof } });

afterEach(() => vi.restoreAllMocks());

describe('Apple app handoff to a separate system browser', () => {
  it('links only the initiating guest, respects the browser session, and consumes each ticket once', async () => {
    const guest = await signup('แอป');
    const safari = await signup('เบราว์เซอร์');
    const path = await start(guest.cookie);
    const flow = await authorize(path, safari.cookie);
    expect((await browser(path, safari.cookie)).status).toBe(403);
    const calls = mockProvider();
    const code = await exchange(flow, safari.cookie);
    expect(calls).toHaveBeenCalledTimes(2);
    expect(await accounts().links(guest.uid)).toEqual([]);
    expect(await accounts().links(safari.uid)).toEqual([]);
    // A different device cannot redeem the code, even if it belongs to the same account.
    const otherSession = await issueSession(env.SESSION_SECRET, { uid: guest.uid, name: 'แอป', look: LOOK });
    for (const bad of [
      await finish(code, `tw_session=${otherSession}`),
      await finish(code, safari.cookie),
      await finish(code),
      await finish(code, guest.cookie, 'x'.repeat(43)),
    ]) {
      expect(bad.status).toBe(403);
      expect(bad.headers.has('set-cookie')).toBe(false);
    }
    const finished = await Promise.all([finish(code, guest.cookie), finish(code, guest.cookie)]);
    expect(finished.map((r) => r.status).sort()).toEqual([200, 403]);
    const success = finished.find((r) => r.status === 200)!;
    expect(await json(success)).toEqual({ next: `${invite}&login=linked` });
    expect(success.headers.get('set-cookie')).toContain('HttpOnly; SameSite=Lax; Secure');
    const cookie = sessionOf(success)!;
    expect(await json(api('/api/me', { cookie }))).toMatchObject({ me: { uid: guest.uid, provider: 'github' } });
    expect(await json(api('/api/me', { cookie: guest.cookie }))).toEqual({ me: null });
    expect(await json(api('/api/me', { cookie: safari.cookie }))).toMatchObject({ me: { uid: safari.uid } });
    expect(await accounts().links(safari.uid)).toEqual([]);
  });

  it('asks the person before handing their identity to an app, on a page that runs and embeds nothing', async () => {
    // any app can open this address, and a provider that knows the person would answer without a question
    const res = await browser(await start());
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=UTF-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    const csp = res.headers.get('content-security-policy')!;
    for (const rule of ["default-src 'none'", "frame-ancestors 'none'", "form-action 'none'", "base-uri 'none'"])
      expect(csp).toContain(rule);
    expect(csp).not.toContain('script-src');
    const page = await res.text();
    expect(page).toContain('แอปตั้งวงในเครื่องนี้ขอเข้าสู่ระบบด้วยบัญชี GitHub ของคุณ');
    expect(page).toContain('ให้ปิดหน้านี้');
    expect(page).not.toMatch(/<script|http-equiv|\son\w+=/i);
  });

  it('signs in on another device without an existing app session, preserving only supported destinations', async () => {
    mockProvider();
    let previous: unknown;
    for (const next of ['//external', '/api/logout', '/?source=app&login=wrong']) {
      const code = await exchange(await authorize(await start('', next)));
      const res = await finish(code);
      expect(res.status).toBe(200);
      const expectedPath = next.startsWith('/?') ? '/?source=app&' : '/?';
      expect(await json(res)).toEqual({ next: `${expectedPath}login=${previous ? 'existing' : 'new'}` });
      const current = await json(api('/api/me', { cookie: sessionOf(res)! }));
      if (previous) expect(current).toEqual(previous);
      previous = current;
      expect((await finish(code)).status).toBe(403);
    }
  });

  it.each(['/api/logout', '/api/logout/all', '/api/me/delete'])('will not link after %s', async (path) => {
    const guest = await signup('ผู้ใช้');
    const flow = await authorize(await start(guest.cookie));
    mockProvider();
    const code = await exchange(flow);
    expect((await api(path, { cookie: guest.cookie, body: {} })).status).toBe(200);
    expect((await finish(code, guest.cookie)).status).toBe(403);
    expect(await accounts().links(guest.uid)).toEqual([]);
  });

  it('checks revocation again before linking after a slow provider response', async () => {
    const guest = await signup('ทดสอบ');
    const res = await browser('/api/auth/github/start', guest.cookie);
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    const state = new URL(res.headers.get('location')!).searchParams.get('state');
    const provider = mockProvider();
    provider.mockImplementationOnce(async () => {
      await revokeSessions(env, guest.uid);
      return Response.json({ access_token: 'quoted' });
    });
    const callback = await browser(`/api/auth/github/callback?code=gh&state=${state}`, `${cookie}; ${guest.cookie}`);
    expect(callback.status).toBe(403);
    expect(sessionOf(callback)).toBeUndefined();
    expect(await accounts().links(guest.uid)).toEqual([]);
    expect(await grantRevoked(env, guest.uid, { sid: 'old', issued: 1, expires: 2 })).toBe(true);
  });

  it('does not exchange a provider code when provider state, browser session, or consent is lost', async () => {
    const guest = await signup('ผู้ใช้');
    const { cookie, callback } = await authorize(await start());
    const calls = mockProvider();
    for (const [path, flow, expected] of [
      [`${callback}x`, cookie, 'failed'],
      [callback, `${cookie}; ${guest.cookie}`, 'expired'],
      [`${callback}&error=denied`, cookie, 'cancelled'],
      ['/api/auth/github/callback', cookie, 'failed'],
    ] as const) {
      const res = await browser(path, flow);
      expect(res.headers.get('location')).toBe(`${APP}?error=${expected}`);
      expect(sessionOf(res)).toBeUndefined();
    }
    expect(calls).not.toHaveBeenCalled();
  });

  it('rejects missing origin, non-HTTPS, invalid provider, malformed tickets and missing verifier', async () => {
    const body = { provider: 'github', challenge: await challenge() };
    expect((await api('/api/apple/start', { body, origin: null })).status).toBe(403);
    expect((await api('/api/apple/start', { body, origin: 'https://another.test' })).status).toBe(403);
    expect((await SELF.fetch('http://tangwong.test/api/apple/authorize?ticket=x')).status).toBe(403);
    expect((await api('/api/apple/start', { body: { ...body, provider: 'unknown' } })).status).toBe(400);
    expect((await api('/api/apple/start', { body: { ...body, challenge: 'plain' } })).status).toBe(400);
    expect((await api('/api/apple/authorize')).status).toBe(400);
    expect((await api('/api/apple/authorize?ticket=invalid')).status).toBe(400);
    expect((await api('/api/apple/finish', { body: { code: 'x'.repeat(43) } })).status).toBe(400);
  });

  it('limits outstanding tickets even if authorization is abandoned', async () => {
    const stub = accounts();
    await runInDurableObject(stub, (_o, state) => {
      state.storage.sql.exec(
        `INSERT INTO apple_login WITH RECURSIVE numbers(n) AS
           (SELECT 1 UNION ALL SELECT n+1 FROM numbers WHERE n < 4096)
         SELECT 'mock-' || n, 'x', ? FROM numbers`,
        Date.now() + 60_000,
      );
    });
    try {
      const body = { provider: 'github', challenge: await challenge() };
      expect((await api('/api/apple/start', { body })).status).toBe(503);
    } finally {
      await runInDurableObject(stub, (_o, state) => {
        state.storage.sql.exec("DELETE FROM apple_login WHERE id LIKE 'mock-%'");
      });
    }
  });

  it('expires unused requests and return codes even before alarm cleanup', async () => {
    mockProvider();
    const code = await exchange(await authorize(await start()));
    const request = await start();
    const stub = accounts();
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, (_o, state) => {
      const sql = state.storage.sql;
      const rows = sql.exec('SELECT * FROM apple_login').toArray();
      // A deliberately abandoned login in another case can still be waiting for its alarm.
      expect(rows.length).toBeGreaterThanOrEqual(2);
      const stored = JSON.stringify(rows);
      for (const privateValue of [code, request.split('=')[1]!, invite, 'provider-only', 'บัญชีใหม่'])
        expect(stored).not.toContain(privateValue);
      sql.exec('UPDATE apple_login SET expires = 0');
    });
    expect((await browser(request)).status).toBe(403);
    expect((await finish(code)).status).toBe(403);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, (_o, state) => {
      expect(state.storage.sql.exec('SELECT * FROM apple_login').toArray()).toHaveLength(0);
    });
  });
});
