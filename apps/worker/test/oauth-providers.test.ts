import { SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appSecretProof } from '../src/oauth';
import { api, json, LOOK, ORIGIN, signup } from './helpers';

/** Sign-in with the providers added in ADR 0021: Microsoft (OpenID Connect), Facebook, Discord, GitHub (OAuth 2.0). */

const b64 = (o: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const idToken = (claims: Record<string, unknown>) => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;

async function start(provider: string, cookie = '', next = '/') {
  const res = await SELF.fetch(`${ORIGIN}/api/auth/${provider}/start?next=${encodeURIComponent(next)}`, {
    headers: cookie ? { Cookie: cookie } : {},
    redirect: 'manual',
  });
  expect(res.status).toBe(302);
  const url = new URL(res.headers.get('Location')!);
  const flow = (res.headers.get('Set-Cookie') ?? '').split(';')[0]!;
  return { url, flow, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce') };
}

async function callback(provider: string, flow: string, q: Record<string, string>, cookie = '') {
  return SELF.fetch(`${ORIGIN}/api/auth/${provider}/callback?${new URLSearchParams(q)}`, {
    headers: { Cookie: [flow, cookie].filter(Boolean).join('; ') },
    redirect: 'manual',
  });
}

const sessionOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith('tw_session='))
    ?.split(';')[0];

interface Call {
  url: string;
  method: string;
  body: string;
  headers: Headers;
}

/** Answer the provider's endpoints: each URL prefix gets a status and a JSON body. Records every call. */
function serve(routes: [prefix: string, status: number, body: unknown][]) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: String(init?.body ?? ''),
      headers: new Headers(init?.headers),
    });
    const hit = routes.find(([prefix]) => url.startsWith(prefix));
    if (!hit) return new Response('not found', { status: 404 });
    return new Response(typeof hit[2] === 'string' ? hit[2] : JSON.stringify(hit[2]), { status: hit[1] });
  });
  return calls;
}

const me = async (res: Response) =>
  (await json<{ me: { uid: string; name: string; provider?: string } }>(api('/api/me', { cookie: sessionOf(res)! })))
    .me;

afterEach(() => vi.restoreAllMocks());

describe('Facebook appsecret_proof', () => {
  it('is HMAC-SHA256 in hex', async () => {
    // RFC 4231-style known answer for HMAC-SHA256("key", "The quick brown fox jumps over the lazy dog")
    expect(await appSecretProof('key', 'The quick brown fox jumps over the lazy dog')).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );
  });
});

describe('sign in with GitHub', () => {
  it('asks for no scope, uses PKCE, and reads the public profile with the access token once', async () => {
    const s = await start('github');
    expect(s.url.origin + s.url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(s.url.searchParams.get('client_id')).toBe('github-test-client');
    expect(s.url.searchParams.has('scope')).toBe(false);
    expect(s.url.searchParams.has('nonce')).toBe(false);
    expect(s.url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(s.url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/github/callback`);

    const calls = serve([
      ['https://github.com/login/oauth/access_token', 200, { access_token: 'gho_test', token_type: 'bearer' }],
      ['https://api.github.com/user', 200, { id: 1234, login: 'octo', name: 'Octo Cat' }],
    ]);
    const r = await callback('github', s.flow, { code: 'c', state: s.state });
    expect(r.headers.get('Location')).toBe('/?login=new');
    expect(calls[0]).toMatchObject({ url: 'https://github.com/login/oauth/access_token', method: 'POST' });
    expect(calls[0]!.body).toContain('code_verifier=');
    expect(calls[0]!.body).toContain('client_secret=github-test-secret');
    expect(calls[1]!.url).toBe('https://api.github.com/user');
    expect(calls[1]!.headers.get('Authorization')).toBe('Bearer gho_test');
    expect(calls[1]!.headers.get('User-Agent')).toBe('TangWong');
    expect(await me(r)).toMatchObject({ name: 'Octo Cat', provider: 'github' });
  });

  it('uses the login when there is no display name, and finds the same account again', async () => {
    const first = await start('github');
    serve([
      ['https://github.com/login/oauth/access_token', 200, { access_token: 't1' }],
      ['https://api.github.com/user', 200, { id: 77, login: 'nameless', name: null }],
    ]);
    const r1 = await callback('github', first.flow, { code: 'c', state: first.state });
    const one = await me(r1);
    expect(one.name).toBe('nameless');

    vi.restoreAllMocks();
    const again = await start('github');
    serve([
      ['https://github.com/login/oauth/access_token', 200, { access_token: 't2' }],
      ['https://api.github.com/user', 200, { id: 77, login: 'renamed', name: null }],
    ]);
    const r2 = await callback('github', again.flow, { code: 'c', state: again.state });
    expect(r2.headers.get('Location')).toBe('/?login=existing');
    expect((await me(r2)).uid).toBe(one.uid);
  });

  it('fails cleanly when the token or the profile is refused', async () => {
    const cases: [string, number, unknown, string, number, unknown][] = [
      // token endpoint answers 200 with an error, as GitHub does
      ['https://github.com/login/oauth/access_token', 200, { error: 'bad_verification_code' }, 'x', 200, {}],
      ['https://github.com/login/oauth/access_token', 500, {}, 'x', 200, {}],
      ['https://github.com/login/oauth/access_token', 200, 'not json', 'x', 200, {}],
      [
        'https://github.com/login/oauth/access_token',
        200,
        { access_token: 't' },
        'https://api.github.com/user',
        401,
        {},
      ],
      [
        'https://github.com/login/oauth/access_token',
        200,
        { access_token: 't' },
        'https://api.github.com/user',
        200,
        { id: 'not-a-number', login: 'x' },
      ],
    ];
    for (const [tokenUrl, tokenStatus, tokenBody, userUrl, userStatus, userBody] of cases) {
      vi.restoreAllMocks();
      const s = await start('github');
      serve([
        [tokenUrl, tokenStatus, tokenBody],
        [userUrl, userStatus, userBody],
      ]);
      const r = await callback('github', s.flow, { code: 'c', state: s.state });
      expect(r.headers.get('Location')).toBe('/?login=failed');
      expect(sessionOf(r)).toBeUndefined();
    }
  });

  it('refuses a callback whose state does not match', async () => {
    const s = await start('github');
    const calls = serve([]);
    const r = await callback('github', s.flow, { code: 'c', state: 'forged' });
    expect(r.headers.get('Location')).toBe('/?login=failed');
    expect(calls).toHaveLength(0);
  });
});

describe('sign in with Discord', () => {
  it('asks for identify only and prefers the global display name', async () => {
    const s = await start('discord');
    expect(s.url.origin + s.url.pathname).toBe('https://discord.com/oauth2/authorize');
    expect(s.url.searchParams.get('scope')).toBe('identify');
    expect(s.url.searchParams.has('code_challenge')).toBe(false);
    expect(s.url.searchParams.get('prompt')).toBe('none');
    const calls = serve([
      ['https://discord.com/api/oauth2/token', 200, { access_token: 'd1', token_type: 'Bearer' }],
      ['https://discord.com/api/users/@me', 200, { id: '80351110224678912', username: 'nelly', global_name: 'Nelly' }],
    ]);
    const r = await callback('discord', s.flow, { code: 'c', state: s.state });
    expect(calls[0]!.body).not.toContain('code_verifier');
    expect(calls[1]!.headers.get('Authorization')).toBe('Bearer d1');
    expect(await me(r)).toMatchObject({ name: 'Nelly', provider: 'discord' });
  });

  it('knows a person by their id, not their username', async () => {
    const sign = async (id: string, username: string) => {
      vi.restoreAllMocks();
      const s = await start('discord');
      serve([
        ['https://discord.com/api/oauth2/token', 200, { access_token: 'd' }],
        ['https://discord.com/api/users/@me', 200, { id, username, global_name: null }],
      ]);
      const r = await callback('discord', s.flow, { code: 'c', state: s.state });
      return { how: r.headers.get('Location'), uid: (await me(r)).uid };
    };
    const a = await sign('500', 'same-name');
    const renamed = await sign('500', 'new-name');
    const other = await sign('501', 'same-name');
    expect(a.how).toBe('/?login=new');
    expect(renamed).toEqual({ how: '/?login=existing', uid: a.uid });
    expect(other.how).toBe('/?login=new');
    expect(other.uid).not.toBe(a.uid);
  });

  it('falls back to the username', async () => {
    const s = await start('discord');
    serve([
      ['https://discord.com/api/oauth2/token', 200, { access_token: 'd2' }],
      ['https://discord.com/api/users/@me', 200, { id: '42', username: 'plain', global_name: null }],
    ]);
    expect((await me(await callback('discord', s.flow, { code: 'c', state: s.state }))).name).toBe('plain');
  });

  it('fails without an access token, even if the profile would answer', async () => {
    const s = await start('discord');
    serve([
      ['https://discord.com/api/oauth2/token', 200, { token_type: 'Bearer' }],
      ['https://discord.com/api/users/@me', 200, { id: '43', username: 'someone' }],
    ]);
    expect((await callback('discord', s.flow, { code: 'c', state: s.state })).headers.get('Location')).toBe(
      '/?login=failed',
    );
  });
});

describe('sign in with Facebook', () => {
  it('asks for public_profile, exchanges the code by GET and proves the app secret', async () => {
    const s = await start('facebook');
    expect(s.url.origin + s.url.pathname).toBe('https://www.facebook.com/dialog/oauth');
    expect(s.url.searchParams.get('scope')).toBe('public_profile');
    expect(s.url.searchParams.get('client_id')).toBe('facebook-test-app');
    const calls = serve([
      ['https://graph.facebook.com/oauth/access_token', 200, { access_token: 'fb-token', expires_in: 5000 }],
      ['https://graph.facebook.com/me', 200, { id: '10158', name: 'ฟ้า ใส' }],
    ]);
    const r = await callback('facebook', s.flow, { code: 'fbcode', state: s.state });
    const token = new URL(calls[0]!.url);
    expect(calls[0]!.method).toBe('GET');
    expect(token.searchParams.get('code')).toBe('fbcode');
    expect(token.searchParams.get('client_secret')).toBe('facebook-test-secret');
    const profile = new URL(calls[1]!.url);
    expect(profile.searchParams.get('fields')).toBe('id,name');
    expect(profile.searchParams.get('appsecret_proof')).toBe(await appSecretProof('facebook-test-secret', 'fb-token'));
    expect(await me(r)).toMatchObject({ name: 'ฟ้า ใส', provider: 'facebook' });
  });

  it('links Facebook to the guest on this device', async () => {
    const guest = await signup('ฟ้า');
    const s = await start('facebook', guest.cookie, '/');
    serve([
      ['https://graph.facebook.com/oauth/access_token', 200, { access_token: 'fb2' }],
      ['https://graph.facebook.com/me', 200, { id: '20001', name: 'Fah' }],
    ]);
    const r = await callback('facebook', s.flow, { code: 'c', state: s.state }, guest.cookie);
    expect(r.headers.get('Location')).toBe('/?login=linked');
    expect(await me(r)).toEqual({ uid: guest.uid, name: 'ฟ้า', look: LOOK, provider: 'facebook' });
    const { links } = await json<{ links: { provider: string; label: string | null; email: string | null }[] }>(
      api('/api/me/links', { cookie: sessionOf(r)! }),
    );
    expect(links.map((l) => [l.provider, l.label, l.email])).toEqual([['facebook', 'Fah', null]]);
  });
});

describe('sign in with Microsoft', () => {
  const PERSONAL = '9188040d-6c67-4c5b-b112-36a304b66dad';
  const claims = (nonce: string | null, over: Record<string, unknown> = {}) => ({
    iss: `https://login.microsoftonline.com/${PERSONAL}/v2.0`,
    tid: PERSONAL,
    aud: 'microsoft-test-client',
    sub: 'AAAAAAAAAAAAAAAAAAAAAIkzqFVrSaSaFHy782bbtaQ',
    exp: Date.now() / 1000 + 600,
    nonce,
    name: 'Mint',
    ...over,
  });

  it('uses OpenID Connect with PKCE and accepts the tenant-specific issuer', async () => {
    const s = await start('microsoft');
    expect(s.url.origin + s.url.pathname).toBe('https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
    expect(s.url.searchParams.get('scope')).toBe('openid profile');
    expect(s.url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(s.nonce).toBeTruthy();
    const calls = serve([
      ['https://login.microsoftonline.com/common/oauth2/v2.0/token', 200, { id_token: idToken(claims(s.nonce)) }],
    ]);
    const r = await callback('microsoft', s.flow, { code: 'c', state: s.state });
    expect(calls[0]!.body).toContain('code_verifier=');
    expect(await me(r)).toMatchObject({ name: 'Mint', provider: 'microsoft' });
  });

  it('refuses an issuer that does not match the tenant, or no tenant at all', async () => {
    const other = '72f988bf-86f1-41af-91ab-2d7cd011db47';
    const bad: Record<string, unknown>[] = [
      { tid: other },
      { tid: undefined },
      { tid: 'not-a-tenant', iss: 'https://login.microsoftonline.com/not-a-tenant/v2.0' },
      { iss: 'https://sts.windows.net/9188040d-6c67-4c5b-b112-36a304b66dad/' },
    ];
    for (const over of bad) {
      vi.restoreAllMocks();
      const s = await start('microsoft');
      serve([
        [
          'https://login.microsoftonline.com/common/oauth2/v2.0/token',
          200,
          { id_token: idToken(claims(s.nonce, over)) },
        ],
      ]);
      const r = await callback('microsoft', s.flow, { code: 'c', state: s.state });
      expect(r.headers.get('Location')).toBe('/?login=failed');
    }
  });
});

describe('providers that are not configured', () => {
  it('answer 404 for an unknown provider', async () => {
    const res = await SELF.fetch(`${ORIGIN}/api/auth/apple/start`, { redirect: 'manual' });
    expect(res.status).toBe(404);
  });
});

it('expires the flow and redirects without a session or secret-bearing logs when the token exchange times out', async () => {
  const s = await start('facebook');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    throw new Error(`Timed out requesting ${url}`);
  });
  const r = await callback('facebook', s.flow, { code: 'private-code', state: s.state });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(r.headers.get('Location')).toBe('/?login=failed');
  expect(r.headers.get('Set-Cookie')).toContain('Max-Age=0');
  expect(sessionOf(r)).toBeUndefined();
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/private-code|facebook-test-secret/);
});
