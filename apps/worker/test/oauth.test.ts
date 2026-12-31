import { SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeNext } from '../src/oauth';
import { api, json, LOOK, newHouse, ORIGIN, signup, waitFor } from './helpers';

const b64 = (o: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const idToken = (claims: Record<string, unknown>) => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;

/** Start a sign-in and return what the browser would carry to the callback. */
async function start(provider: 'google' | 'line', cookie = '', next = '/h/abcdefghij') {
  const res = await SELF.fetch(`${ORIGIN}/api/auth/${provider}/start?next=${encodeURIComponent(next)}`, {
    headers: cookie ? { Cookie: cookie } : {},
    redirect: 'manual',
  });
  expect(res.status).toBe(302);
  const url = new URL(res.headers.get('Location')!);
  const flow = (res.headers.get('Set-Cookie') ?? '').split(';')[0]!;
  return { url, flow, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')! };
}

function provide(claims: Record<string, unknown>, status = 200) {
  const calls: { url: string; body: string }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, body: String(init?.body ?? '') });
    return new Response(JSON.stringify({ id_token: idToken(claims), access_token: 'x' }), { status });
  });
  return calls;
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

/** Link a Google account to whoever has this cookie, or sign in with it when there is none. */
async function google(sub: string, name: string, cookie: string) {
  const st = await start('google', cookie, '/');
  vi.restoreAllMocks();
  provide({
    iss: 'https://accounts.google.com',
    aud: 'google-test-client',
    sub,
    exp: Date.now() / 1000 + 600,
    nonce: st.nonce,
    name,
    email: `${sub}@example.com`,
  });
  return callback('google', st.flow, { code: 'c', state: st.state }, cookie);
}

afterEach(() => vi.restoreAllMocks());

describe('sign in with Google or LINE', () => {
  it('lists configured providers', async () => {
    expect(await json(api('/api/auth/providers'))).toEqual({
      line: true,
      google: true,
      facebook: true,
      discord: true,
      microsoft: true,
      github: true,
    });
  });

  it('redirects to the provider with PKCE, state and nonce, asking for openid profile only', async () => {
    const { url, flow } = await start('line');
    expect(url.origin + url.pathname).toBe('https://access.line.me/oauth2/v2.1/authorize');
    expect(url.searchParams.get('scope')).toBe('openid profile');
    expect((await start('google')).url.searchParams.get('scope')).toBe('openid profile email');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/line/callback`);
    expect(url.searchParams.get('client_id')).toBe('1650000000');
    expect(flow).toMatch(/^tw_oauth=/);
  });

  it('links the guest on this device, then signs in on a new device as the same account', async () => {
    const guest = await signup('แพรว');
    const house = await newHouse(guest.cookie, 'บ้านของแพรว');
    const s1 = await start('google', guest.cookie, `/h/${house.id}`);
    const calls = provide({
      iss: 'https://accounts.google.com',
      aud: 'google-test-client',
      sub: 'google-user-1',
      exp: Date.now() / 1000 + 600,
      nonce: s1.nonce,
      name: 'Praew G',
    });
    const r1 = await callback('google', s1.flow, { code: 'abc', state: s1.state }, guest.cookie);
    expect(r1.status).toBe(302);
    expect(r1.headers.get('Location')).toBe(`/h/${house.id}?login=linked`);
    expect(calls[0]!.url).toBe('https://oauth2.googleapis.com/token');
    expect(calls[0]!.body).toContain('code_verifier=');
    expect(await json(api('/api/me', { cookie: guest.cookie }))).toEqual({ me: null });
    const linked = sessionOf(r1)!;
    const me1 = await json<{ me: { uid: string; name: string; provider: string } }>(api('/api/me', { cookie: linked }));
    expect(me1.me).toEqual({ uid: guest.uid, name: 'แพรว', look: LOOK, provider: 'google' });

    // a profile change on a linked account follows it to other devices
    await api('/api/me', { body: { name: 'แพรวา', look: LOOK }, cookie: linked });

    // a second device with no session
    const s2 = await start('google');
    vi.restoreAllMocks();
    provide({
      iss: 'accounts.google.com',
      aud: ['google-test-client'],
      sub: 'google-user-1',
      exp: Date.now() / 1000 + 600,
      nonce: s2.nonce,
    });
    const r2 = await callback('google', s2.flow, { code: 'def', state: s2.state });
    const me2 = await json<{ me: { uid: string; name: string } }>(api('/api/me', { cookie: sessionOf(r2)! }));
    expect(me2.me.uid).toBe(guest.uid);
    expect(me2.me.name).toBe('แพรวา');
    expect((await api(`/api/houses/${house.id}`, { cookie: sessionOf(r2)! })).status).toBe(200);
  });

  it('creates a new account for a first sign-in without a guest session', async () => {
    const s = await start('line');
    provide({
      iss: 'https://access.line.me',
      aud: '1650000000',
      sub: 'U123',
      exp: Date.now() / 1000 + 60,
      nonce: s.nonce,
      name: 'บอย',
    });
    const r = await callback('line', s.flow, { code: 'c', state: s.state });
    const me = await json<{ me: { uid: string; name: string; provider: string } }>(
      api('/api/me', { cookie: sessionOf(r)! }),
    );
    expect(me.me).toMatchObject({ name: 'บอย', provider: 'line' });
    expect(me.me.uid).toMatch(/^u[A-Za-z0-9]{20}$/);
  });

  it('rejects a wrong state, nonce, audience or issuer, and a missing flow cookie', async () => {
    const base = { iss: 'https://access.line.me', aud: '1650000000', sub: 'U9', exp: Date.now() / 1000 + 60 };
    const cases: [Record<string, unknown>, (s: Awaited<ReturnType<typeof start>>) => Record<string, string>][] = [
      [{ ...base }, () => ({ code: 'c', state: 'not-the-state' })],
      [{ ...base, nonce: 'wrong' }, (s) => ({ code: 'c', state: s.state })],
      [{ ...base, aud: 'someone-else' }, (s) => ({ code: 'c', state: s.state })],
      [{ ...base, iss: 'https://evil.example' }, (s) => ({ code: 'c', state: s.state })],
    ];
    for (const [claims, q] of cases) {
      const s = await start('line');
      vi.restoreAllMocks();
      provide({ nonce: s.nonce, ...claims });
      const r = await callback('line', s.flow, q(s));
      expect(r.headers.get('Location')).toBe('/?login=failed');
      expect(sessionOf(r)).toBeUndefined();
    }
    const s = await start('line');
    const r = await callback('line', '', { code: 'c', state: s.state });
    expect(r.headers.get('Location')).toBe('/?login=expired');
  });

  it('abandons linking after a session change, before contacting a provider', async () => {
    const a = await signup('คนแรก');
    const b = await signup('คนที่สอง');
    const s = await start('google', a.cookie);
    const calls = provide({});
    for (const cookie of [b.cookie, '']) {
      const result = await callback('google', s.flow, { code: 'ok', state: s.state }, cookie);
      expect(result.headers.get('Location')).toBe('/?login=expired');
    }
    expect(calls).toHaveLength(0);
  });

  it('returns to the consent screen after sign-in with the original state and challenge', async () => {
    const next = `/connect?client_id=mc_test&redirect_uri=https%3A%2F%2Fexample.org%2Fcallback&state=${'s'.repeat(500)}&code_challenge=${'x'.repeat(43)}`;
    const s = await start('google', '', next);
    provide({
      iss: 'accounts.google.com',
      aud: 'google-test-client',
      sub: 'mcp-user',
      exp: Date.now() / 1000 + 600,
      nonce: s.nonce,
    });
    const r = await callback('google', s.flow, { code: 'ok', state: s.state });
    expect(r.headers.get('Location')).toBe(`${next}&login=new`);
    expect(safeNext(`/connect?state=${'x'.repeat(2300)}`)).toBe('/');
  });

  it('only redirects back to same-site paths', async () => {
    expect(safeNext('/\t/other.example')).toBe('/');
    expect(safeNext('/h/abc\\name')).toBe('/');
    const s = await start('line', '', '//evil.example/x');
    provide({
      iss: 'https://access.line.me',
      aud: '1650000000',
      sub: 'U5',
      exp: Date.now() / 1000 + 60,
      nonce: s.nonce,
    });
    const r = await callback('line', s.flow, { code: 'c', state: s.state });
    expect(r.headers.get('Location')).toBe('/?login=new');
  });

  it('lists the sign-ins linked to an account and unlinks one at a time', async () => {
    const guest = await signup('สองบัญชี');
    // link two Google accounts to the same person
    const r1 = await google('g-first', 'บัญชีแรก', guest.cookie);
    const c1 = sessionOf(r1)!;
    const r2 = await google('g-second', 'บัญชีสอง', c1);
    expect(r2.headers.get('Location')).toBe('/?login=linked');
    const c2 = sessionOf(r2)!;
    const { links } = await json<{
      links: { id: string; provider: string; label: string | null; email: string | null }[];
    }>(api('/api/me/links', { cookie: c2 }));
    expect(links.map((l) => [l.provider, l.label, l.email])).toEqual([
      ['google', 'บัญชีแรก', 'g-first@example.com'],
      ['google', 'บัญชีสอง', 'g-second@example.com'],
    ]);

    // someone else cannot unlink them, and a made-up id is refused
    const other = await signup('คนอื่น');
    expect((await api(`/api/me/links/${links[0]!.id}/delete`, { body: {}, cookie: other.cookie })).status).toBe(404);
    expect((await api('/api/me/links/not-an-id/delete', { body: {}, cookie: c2 })).status).toBe(404);

    // unlink the first: one left, still a linked account
    const u1 = await json<{ left: number }>(api(`/api/me/links/${links[0]!.id}/delete`, { body: {}, cookie: c2 }));
    expect(u1.left).toBe(1);
    // that Google account now makes a new person instead of signing in as this one
    const again = await google('g-first', 'บัญชีแรก', '');
    expect(again.headers.get('Location')).toBe('/?login=new');

    // unlink the last: the account stays on this device, without a provider
    const u2 = await api(`/api/me/links/${links[1]!.id}/delete`, { body: {}, cookie: c2 });
    expect(((await u2.json()) as { left: number }).left).toBe(0);
    const me = await json<{ me: { uid: string; provider?: string } }>(api('/api/me', { cookie: sessionOf(u2)! }));
    expect(me.me.uid).toBe(guest.uid);
    expect(me.me.provider).toBeUndefined();
  });

  it('offers the address of a linked sign-in for mail, and mails about every link that is made or undone', async () => {
    type Mail = { mails: { subject: string; text: string }[] };
    const guest = await signup('มีอีเมล');
    const c1 = sessionOf(await google('g-mail', 'บัญชีแรก', guest.cookie))!;
    const address = 'g-mail@example.com';
    // the address is only a proposal: nothing went there, and nothing does before it is confirmed
    expect(await json(api('/api/me/email', { cookie: c1 }))).toMatchObject({ address: null, suggest: address });
    const mails = async () => (await json<Mail>(api(`/api/e2e/mail?to=${address}`))).mails;
    expect(await mails()).toEqual([]);

    expect((await api('/api/me/email', { cookie: c1, body: { address } })).status).toBe(200);
    const code = /\d{6}/.exec((await mails())[0]!.subject)![0];
    expect((await api('/api/me/email/confirm', { cookie: c1, body: { code } })).status).toBe(200);
    const about = (words: string) => waitFor(async () => (await mails()).find((m) => m.subject.includes(words)), 8000);

    const c2 = sessionOf(await google('g-other', 'บัญชีสอง', c1))!;
    expect((await about('ผูกบัญชี Google แล้ว')).text).toContain('ลงชื่อออกทุกอุปกรณ์');
    const { links } = await json<{ links: { id: string }[] }>(api('/api/me/links', { cookie: c2 }));
    expect((await api(`/api/me/links/${links[1]!.id}/delete`, { body: {}, cookie: c2 })).status).toBe(200);
    expect((await about('ยกเลิกผูกบัญชีแล้ว')).text).toContain('อีก 1 บัญชี');
  });

  it('starts only from this site or the address bar, never because another site sent the browser here', async () => {
    const go = (site?: string) =>
      SELF.fetch(`${ORIGIN}/api/auth/google/start?next=%2F`, {
        headers: site ? { 'Sec-Fetch-Site': site } : {},
        redirect: 'manual',
      });
    const refused = await go('cross-site');
    expect(refused.status).toBe(302);
    expect(refused.headers.get('Location')).toBe('/');
    expect(refused.headers.has('Set-Cookie')).toBe(false);
    // older browsers send no such header, and a typed address says "none"
    for (const site of ['same-origin', 'none', undefined]) {
      const res = await go(site);
      expect(res.headers.get('Location')).toMatch(/^https:\/\/accounts\.google\.com\//);
      expect(res.headers.get('Set-Cookie')).toMatch(/^tw_oauth=/);
    }
  });

  it('returns 404 for unknown providers', async () => {
    expect((await api('/api/auth/facebook/start')).status).toBe(404);
  });
});
