import { env as testEnv } from 'cloudflare:test';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { issueSession, newUid, SESSION_COOKIE } from '../src/auth';
import { type App, forward, installHttp, limit, limitNetwork } from '../src/http';

const origin = 'https://app.example';
const secret = 's'.repeat(32);
const bindings = (overrides: Partial<Env> = {}) =>
  ({ SESSION_SECRET: secret, ALLOWED_ORIGINS: '', ...overrides }) as Env;
const write = (headers: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: '{"note":"private message"}',
});

// Exercise the shared HTTP boundary under workerd with a local session store and no external service.
const app = new Hono<App>();
installHttp(app);
app.all('/api/check/:id', (c) => c.json({ ok: true }));
app.post('/api/protected/:id', async (c) => {
  await limit(c, 'protected');
  return c.json({ ok: true });
});
app.post('/api/shared/:id', async (c) => {
  await limitNetwork(c, 'shared');
  return c.json({ ok: true });
});
app.get('/api/socket/:id', (c) => {
  const proxied = forward(c, { 'x-tw-uid': 'verified', 'x-tw-bin': '1' });
  return c.json({ url: proxied.url, headers: Object.fromEntries(proxied.headers) });
});
app.get('/api/busy/:id', (c) => {
  const headers = new Headers();
  if (c.req.param('id') === 'explicit') headers.set('Retry-After', '12');
  return new Response('busy', { status: 503, headers });
});

const check = `${origin}/api/check/value`;
const protectedUrl = `${origin}/api/protected/private-id?token=private-token`;
const assertHeaders = (res: Response) => {
  expect(res.headers.get('Cache-Control')).toBe('no-store');
  expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
};

afterEach(() => vi.restoreAllMocks());

describe('environment guards', () => {
  it('rejects empty, padded short and copied example secrets even on a local host', async () => {
    const example = 'replace-with-at-least-32-random-characters';
    for (const value of ['', ' '.repeat(32), ` ${secret.slice(1)} `, example, `  ${example}  `]) {
      const res = await app.request('http://localhost/api/check/value', {}, bindings({ SESSION_SECRET: value }));
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_misconfigured' });
      assertHeaders(res);
    }
  });

  it('refuses test fixtures on a public host', async () => {
    for (const env of [
      { SESSION_SECRET: `e2e-only-${secret}` },
      { SESSION_SECRET: ` test-secret-${secret} ` },
      { E2E_FAKE_YOUTUBE: '1' },
      { E2E_FAKE_PUSH: '1' },
      { E2E_FAKE_TEAM: '1' },
      { E2E_FAKE_MAIL: '1' },
      { E2E_OLD_MAP: '1' },
    ]) {
      const res = await app.request(check, {}, bindings(env));
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_misconfigured' });
    }
  });

  it('allows test fixtures only at the declared local/test hosts, regardless of the port', async () => {
    const env = bindings({ E2E_OLD_MAP: '1', SESSION_SECRET: `test-secret-${secret}` });
    for (const host of ['127.0.0.1:8788', 'localhost:5173', '[::1]:8787', 'tangwong.test']) {
      expect((await app.request(`http://${host}/api/check/value`, {}, env)).status).toBe(200);
    }
    expect((await app.request('https://localhost.example/api/check/value', {}, env)).status).toBe(500);
  });
});

describe('origins and socket forwarding', () => {
  const allowed = 'https://trusted.example:444';
  const env = bindings({ ALLOWED_ORIGINS: `*, null, https://preview.example, ${allowed} ` });

  it('checks exact origins for writes and browser upgrades', async () => {
    for (const value of [
      origin,
      allowed,
      'https://preview.example',
      'https://trusted.example',
      'http://trusted.example:444',
      'https://other.example',
      '*',
      'null',
    ]) {
      const expected = [origin, allowed, 'https://preview.example'].includes(value) ? 200 : 403;
      for (const init of [write({ Origin: value }), { headers: { Origin: value, Upgrade: 'WebSocket' } }]) {
        const res = await app.request(check, init, env);
        expect(res.status, value).toBe(expected);
        assertHeaders(res);
        if (expected === 403) expect(await res.json()).toEqual({ error: 'bad_origin' });
      }
    }
  });

  it('allows a CLI write without Origin, but rejects a cross-site write or WebSocket without it', async () => {
    expect((await app.request(check, write(), env)).status).toBe(200);
    for (const init of [write({ 'Sec-Fetch-Site': 'cross-site' }), { headers: { Upgrade: 'websocket' } }]) {
      const res = await app.request(check, init, env);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'bad_origin' });
    }
  });

  it('forwards only the selected identity and capabilities, dropping cookies, credentials and query parameters', async () => {
    const path = `${origin}/api/socket/house`;
    const headers = {
      Origin: origin,
      Upgrade: 'websocket',
      Cookie: 'private=value',
      Authorization: 'Bearer private-token',
      'x-tw-uid': 'unverified',
      'x-tw-admin': '1',
      'Sec-WebSocket-Protocol': 'private',
    };
    const res = await app.request(`${path}?invite=private&bin=0`, { headers }, env);
    expect(await res.json()).toEqual({
      url: path,
      headers: { upgrade: 'websocket', 'x-tw-uid': 'verified', 'x-tw-bin': '1' },
    });
  });

  it('sets backoff for a rejected upgrade and respects a longer upstream delay', async () => {
    const headers = { Origin: origin, Upgrade: 'websocket' };
    for (const [id, delay] of [
      ['default', '5'],
      ['explicit', '12'],
    ]) {
      const res = await app.request(`${origin}/api/busy/${id}`, { headers }, env);
      expect(res.status).toBe(503);
      expect(res.headers.get('Retry-After')).toBe(delay);
      assertHeaders(res);
      expect(await res.text()).toBe('busy');
    }
  });
});

describe('rate limits and operational errors', () => {
  it('fails closed on a protected route when the rate limiter is unavailable', async () => {
    const res = await app.request(protectedUrl, write(), bindings());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_misconfigured' });
    assertHeaders(res);
  });

  it('requires the revocation store only for an authenticated request and throttles files before routing', async () => {
    const token = await issueSession(secret, { uid: newUid(), name: 'ทดสอบ', look: DEFAULT_LOOK });
    const Cookie = `${SESSION_COOKIE}=${token}`;
    expect((await app.request(check, write({ Cookie }), bindings())).status).toBe(500);
    expect((await app.request(check, write({ Cookie: 'tw_session=bad' }), bindings())).status).toBe(200);
    const env = bindings({ ACCOUNTS: testEnv.ACCOUNTS, LIMITER: { limit: async () => ({ success: false }) } });
    const init = write({ Cookie, 'Content-Type': 'application/octet-stream' });
    expect((await app.request(`${origin}/api/houses/abcdefghij/files`, init, env)).status).toBe(429);
  });

  it('limits by signed uid first, then IP, and signals when to try again', async () => {
    const consume = vi.fn(async () => ({ success: false }));
    const env = bindings({ LIMITER: { limit: consume }, ACCOUNTS: testEnv.ACCOUNTS });
    const uid = newUid();
    const token = await issueSession(secret, { uid, name: 'ทดสอบ', look: DEFAULT_LOOK });
    const ip = '192.0.2.1';
    for (const cookie of [`${SESSION_COOKIE}=${token}`, '']) {
      const res = await app.request(protectedUrl, write({ 'CF-Connecting-IP': ip, Cookie: cookie }), env);
      expect(res.status).toBe(429);
      expect(res.headers.get('Retry-After')).toBe('60');
      expect(await res.json()).toEqual({ error: 'rate_limited' });
      assertHeaders(res);
    }
    expect(consume.mock.calls).toEqual([[{ key: `protected:${uid}` }], [{ key: `protected:${ip}` }]]);
  });

  it('gives a whole IPv6 /64 one budget, and accounts no budget of their own where a place is shared', async () => {
    const consume = vi.fn(async () => ({ success: true }));
    const env = bindings({ LIMITER: { limit: consume }, ACCOUNTS: testEnv.ACCOUNTS });
    const token = await issueSession(secret, { uid: newUid(), name: 'ทดสอบ', look: DEFAULT_LOOK });
    for (const ip of ['2001:db8:1:2::9', '2001:db8:1:2:ffff:ffff:ffff:ffff'])
      await app.request(protectedUrl, write({ 'CF-Connecting-IP': ip }), env);
    await app.request(
      `${origin}/api/shared/x`,
      write({ 'CF-Connecting-IP': '2001:db8:1:2::9', Cookie: `${SESSION_COOKIE}=${token}` }),
      env,
    );
    expect(consume.mock.calls).toEqual([
      [{ key: 'protected:2001:db8:1:2::/64' }],
      [{ key: 'protected:2001:db8:1:2::/64' }],
      [{ key: 'shared:2001:db8:1:2::/64' }],
    ]);
  });

  it.each([
    { flags: { overloaded: true }, status: 503 },
    { flags: { retryable: true }, status: 503 },
    { flags: { retryable: false }, status: 500 },
  ])('maps $flags to $status without replaying a write or logging input', async ({ flags, status }) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const consume = vi.fn(async () => {
      throw Object.assign(new Error(`private details ${secret}`), flags);
    });
    const res = await app.request(
      protectedUrl,
      write({ Authorization: 'Bearer private' }),
      bindings({ LIMITER: { limit: consume } }),
    );
    expect(consume).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(status);
    expect(res.headers.get('Retry-After')).toBe(status === 503 ? '5' : null);
    expect(await res.json()).toEqual({ error: status === 503 ? 'temporarily_unavailable' : 'internal' });
    assertHeaders(res);
    expect(log.mock.calls).toEqual([
      [JSON.stringify({ msg: 'api_error', method: 'POST', route: '/api/protected/:id', status })],
    ]);
  });
});
