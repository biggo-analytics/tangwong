import { describe, expect, it } from 'vitest';
import {
  b64url,
  bangkokDay,
  checkInvite,
  fromB64url,
  issueInvite,
  issueSession,
  newUid,
  readSession,
  sign,
  UID_RE,
} from '../src/auth';
import { api, json, LOOK, newHouse, signup } from './helpers';

const SECRET = 'unit-test-secret-unit-test-secret-0123';

describe('tokens', () => {
  it('round-trips base64url and signs sessions that cannot be forged or replayed after expiry', async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(37));
    expect(fromB64url(b64url(bytes))).toEqual(bytes);
    const uid = newUid();
    expect(uid).toMatch(UID_RE);
    const token = await issueSession(SECRET, { uid, name: 'ต้น', look: LOOK });
    expect((await readSession(SECRET, token))?.session).toEqual({ uid, name: 'ต้น', look: LOOK });
    expect(await readSession('another-secret-another-secret-0123', token)).toBeNull();
    const [body, sig] = token.split('.');
    const forged = b64url(new TextEncoder().encode(JSON.stringify({ v: 1, u: newUid(), n: 'x', l: LOOK, exp: 9e9 })));
    expect(await readSession(SECRET, `${forged}.${sig}`)).toBeNull();
    expect(await readSession(SECRET, `${body}.${sig}.x`)).toBeNull();
    expect(await readSession(SECRET, token, Date.now() + 400 * 86_400_000)).toBeNull();
    expect(await readSession(SECRET, 'garbage')).toBeNull();
  });

  it('issues invites bound to one house that expire', async () => {
    const inv = await issueInvite(SECRET, 'abcdefghij', 2);
    expect(await checkInvite(SECRET, 'abcdefghij', inv)).toBe(1);
    expect(await checkInvite(SECRET, 'zzzzzzzzzz', inv)).toBe(0);
    expect(await checkInvite(SECRET, 'abcdefghij', inv, Date.now() + 3 * 86_400_000)).toBe(0);
    expect(await checkInvite(SECRET, 'abcdefghij', `${inv}x`)).toBe(0);
    expect(bangkokDay(Date.UTC(2026, 0, 1, 18))).toBe('2026-01-02');
  });

  it('signs the batch of an invite, and still reads the links made before there were batches', async () => {
    const exp = Math.floor(Date.now() / 1000) + 86_400;
    const old = `${exp}.${await sign(SECRET, `invite|abcdefghij|${exp}`)}`;
    expect(old).toMatch(/^\d+\.[A-Za-z0-9_-]{43}$/);
    expect(await checkInvite(SECRET, 'abcdefghij', old)).toBe(1);
    const third = await issueInvite(SECRET, 'abcdefghij', 2, 3);
    expect(await checkInvite(SECRET, 'abcdefghij', third)).toBe(3);
    // neither a first link nor the third can be passed off as another batch
    expect(await checkInvite(SECRET, 'abcdefghij', third.replace('.3.', '.4.'))).toBe(0);
    expect(await checkInvite(SECRET, 'abcdefghij', third.replace('.3.', '.'))).toBe(0);
    expect(await checkInvite(SECRET, 'abcdefghij', old.replace('.', '.2.'))).toBe(0);
  });
});

describe('HTTP API', () => {
  it('reports health and applies security headers', async () => {
    const res = await api('/api/health');
    const health = (await res.json()) as { ok: boolean; app: string; version: { id: string; tag: string } };
    expect(health).toMatchObject({ ok: true, app: 'ตั้งวง' });
    expect(typeof health.version.id).toBe('string');
    expect(typeof health.version.tag).toBe('string');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect((await api('/api/nope')).status).toBe(404);
  });

  it('tells the time, never from a cache', async () => {
    const before = Date.now();
    const res = await api('/api/time');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const { now } = (await res.json()) as { now: number };
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });

  it('matches the JSON media type exactly and protects rejected writes too', async () => {
    const post = (type: string) => api('/api/logout', { method: 'POST', headers: { 'Content-Type': type } });
    expect((await post('Application/JSON; charset=utf-8')).status).toBe(200);
    const res = await post('application/json-seq');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'json_required' });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('creates guest sessions with HttpOnly cookies and lets people rename themselves', async () => {
    expect(await json(api('/api/me'))).toEqual({ me: null });
    const res = await api('/api/me', { body: { name: '  แพรว  ', look: LOOK } });
    const set = res.headers.get('Set-Cookie') ?? '';
    expect(set).toContain('HttpOnly');
    expect(set).toContain('SameSite=Lax');
    expect(set).toContain('Secure');
    const cookie = set.split(';')[0]!;
    const { me } = await json<{ me: { uid: string; name: string } }>(res);
    expect(me.name).toBe('แพรว');
    const renamed = await json<{ me: { uid: string; name: string } }>(
      api('/api/me', { body: { name: 'แพรวา', look: LOOK }, cookie }),
    );
    expect(renamed.me).toMatchObject({ uid: me.uid, name: 'แพรวา' });
    expect((await api('/api/me', { body: { name: '', look: LOOK } })).status).toBe(400);
    expect((await api('/api/me', { body: { name: 'x', look: { ...LOOK, skin: 99 } } })).status).toBe(400);
  });

  it('blocks cross-site writes, non-JSON writes and oversized bodies', async () => {
    const { cookie } = await signup('บอย');
    expect((await api('/api/houses', { body: { name: 'x' }, cookie, origin: 'https://evil.example' })).status).toBe(
      403,
    );
    const form = await api('/api/houses', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expect(form.status).toBe(400);
    const big = await api('/api/me', { body: { name: 'x'.repeat(9000), look: LOOK } });
    expect(big.status).toBe(413);
    expect((await api('/api/houses', { body: { name: 'x' } })).status).toBe(401);
  });

  it('runs houses with invites, roles, kicks and bans', async () => {
    const owner = await signup('เจ๊หน่อย');
    const friend = await signup('ต้น');
    const stranger = await signup('คนแปลกหน้า');
    const house = await newHouse(owner.cookie, 'บ้านปากซอย');
    expect(house).toMatchObject({ name: 'บ้านปากซอย', owner: owner.uid, role: 'owner' });
    expect(house.id).toMatch(/^[a-z0-9]{10}$/);

    expect((await api(`/api/houses/${house.id}`, { cookie: friend.cookie })).status).toBe(403);
    expect((await api('/api/houses/zzzzzzzzzz', { cookie: friend.cookie })).status).toBe(404);
    expect((await api(`/api/houses/${house.id}/join`, { body: { invite: '1.x' }, cookie: friend.cookie })).status).toBe(
      403,
    );
    const { invite, url } = await json<{ invite: string; url: string }>(
      api(`/api/houses/${house.id}/invite`, { body: { days: 3 }, cookie: owner.cookie }),
    );
    expect(url).toBe(`https://tangwong.test/h/${house.id}?invite=${invite}`);
    const joined = await json<{ house: { role: string; members: unknown[] } }>(
      api(`/api/houses/${house.id}/join`, { body: { invite }, cookie: friend.cookie }),
    );
    expect(joined.house.role).toBe('member');
    expect(joined.house.members).toHaveLength(2);

    // a member cannot kick; the owner can promote, and a mod can kick a member (which bans them)
    await api(`/api/houses/${house.id}/join`, { body: { invite }, cookie: stranger.cookie });
    expect(
      (await api(`/api/houses/${house.id}/members/${stranger.uid}/kick`, { body: {}, cookie: friend.cookie })).status,
    ).toBe(403);
    expect(
      (await api(`/api/houses/${house.id}/members/${friend.uid}/role`, { body: { role: 'mod' }, cookie: owner.cookie }))
        .status,
    ).toBe(200);
    expect(
      (await api(`/api/houses/${house.id}/members/${owner.uid}/kick`, { body: {}, cookie: friend.cookie })).status,
    ).toBe(403);
    expect(
      (await api(`/api/houses/${house.id}/members/${stranger.uid}/kick`, { body: {}, cookie: friend.cookie })).status,
    ).toBe(200);
    expect((await api(`/api/houses/${house.id}`, { cookie: stranger.cookie })).status).toBe(403);
    const again = await api(`/api/houses/${house.id}/join`, { body: { invite }, cookie: stranger.cookie });
    expect(await again.json()).toEqual({ error: 'banned' });

    expect((await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: owner.cookie })).status).toBe(409);
    expect((await api(`/api/houses/${house.id}/audit`, { cookie: friend.cookie })).status).toBe(403);
    expect(await json(api(`/api/houses/${house.id}/audit`, { cookie: owner.cookie }))).toMatchObject({ sum: 0 });
  });

  it('ends every earlier link when somebody is kicked, so a fresh account does not bring them back', async () => {
    const owner = await signup('เจ้าของ');
    const friend = await signup('เพื่อน');
    const pest = await signup('คนกวน');
    const house = await newHouse(owner.cookie);
    const path = `/api/houses/${house.id}`;
    const link = async (cookie: string) =>
      (await json<{ invite: string }>(api(`${path}/invite`, { body: { days: 30 }, cookie }))).invite;
    const join = (invite: string, cookie: string) => api(`${path}/join`, { body: { invite }, cookie });
    const first = await link(owner.cookie);
    expect((await join(first, friend.cookie)).status).toBe(200);
    expect((await join(first, pest.cookie)).status).toBe(200);
    // they put a link of their own aside before they are kicked
    const spare = await link(pest.cookie);
    expect((await api(`${path}/members/${pest.uid}/kick`, { body: {}, cookie: owner.cookie })).status).toBe(200);
    const again = await signup('ชื่อใหม่');
    for (const invite of [first, spare]) {
      const refused = await join(invite, again.cookie);
      expect(refused.status).toBe(403);
      expect(await refused.json()).toEqual({ error: 'bad_invite' });
    }
    // members come and go as before, and a new link works for whoever it is sent to
    expect((await join(first, friend.cookie)).status).toBe(200);
    const fresh = await link(friend.cookie);
    expect(fresh).toMatch(/^\d+\.2\.[A-Za-z0-9_-]{43}$/);
    expect((await join(fresh, (await signup('คนใหม่')).cookie)).status).toBe(200);
    // leaving by oneself is no reason to end anybody's link
    expect((await api(`${path}/leave`, { body: {}, cookie: friend.cookie })).status).toBe(200);
    expect((await join(fresh, friend.cookie)).status).toBe(200);
  });

  it('admits concurrent tabs once, and never lets a stale invitation re-admit a member who left', async () => {
    const owner = await signup('นัท');
    const friend = await signup('นิด');
    const house = await newHouse(owner.cookie);
    const path = `/api/houses/${house.id}`;
    const { invite } = await json<{ invite: string }>(api(`${path}/invite`, { body: {}, cookie: owner.cookie }));
    const join = (token: string) => api(`${path}/join`, { body: { invite: token }, cookie: friend.cookie });
    const tabs = await Promise.all(Array.from({ length: 8 }, () => join(invite)));
    for (const tab of tabs) {
      expect(tab.status).toBe(200);
      expect((await json<{ house: { members: unknown[] } }>(tab)).house.members).toHaveLength(2);
    }
    // Existing members can reopen the house from saved links even after the invite expires.
    expect((await join('expired')).status).toBe(200);
    const wallet = await json<{ history: unknown[] }>(api(`${path}/bank`, { cookie: friend.cookie }));
    expect(wallet.history).toHaveLength(1);
    expect((await api(`${path}/leave`, { body: {}, cookie: friend.cookie })).status).toBe(200);
    expect(await json(join('expired'))).toEqual({ error: 'bad_invite' });
    expect((await api(path, { cookie: friend.cookie })).status).toBe(403);
  });

  it('hands out ICE servers to members only', async () => {
    const a = await signup('ไอซ์');
    const house = await newHouse(a.cookie);
    const ice = await json<{ iceServers: { urls: string }[] }>(
      api(`/api/houses/${house.id}/ice`, { cookie: a.cookie }),
    );
    expect(ice.iceServers[0]?.urls).toBe('stun:stun.cloudflare.com:3478');
    const b = await signup('คนนอก');
    expect((await api(`/api/houses/${house.id}/ice`, { cookie: b.cookie })).status).toBe(403);
  });

  it('pays a daily salary once, transfers chips between members and builds the league', async () => {
    const a = await signup('ลุงชาญ');
    const b = await signup('มายด์');
    const house = await newHouse(a.cookie);
    const { invite } = await json<{ invite: string }>(
      api(`/api/houses/${house.id}/invite`, { body: {}, cookie: a.cookie }),
    );
    await api(`/api/houses/${house.id}/join`, { body: { invite }, cookie: b.cookie });

    const bank0 = await json<{ balance: number; salaryToday: boolean }>(
      api(`/api/houses/${house.id}/bank`, { cookie: a.cookie }),
    );
    expect(bank0).toMatchObject({ balance: 1000, salaryToday: false });
    expect((await api(`/api/houses/${house.id}/bank/salary`, { body: {}, cookie: a.cookie })).status).toBe(200);
    // the second claim on the same day returns the first result instead of paying again
    await api(`/api/houses/${house.id}/bank/salary`, { body: {}, cookie: a.cookie });
    const bank1 = await json<{ balance: number; salaryToday: boolean }>(
      api(`/api/houses/${house.id}/bank`, { cookie: a.cookie }),
    );
    expect(bank1).toMatchObject({ balance: 1200, salaryToday: true });

    const t = { to: b.uid, amount: 150, key: 'transfer-0001', memo: 'ค่าน้ำแข็ง' };
    expect((await api(`/api/houses/${house.id}/bank/transfer`, { body: t, cookie: a.cookie })).status).toBe(200);
    expect((await api(`/api/houses/${house.id}/bank/transfer`, { body: t, cookie: a.cookie })).status).toBe(200);
    const over = { to: b.uid, amount: 999_999, key: 'transfer-0002' };
    expect((await api(`/api/houses/${house.id}/bank/transfer`, { body: over, cookie: a.cookie })).status).toBe(409);
    const stranger = await signup('x');
    const balance = `/api/houses/${house.id}/bank?view=balance`;
    expect(await json(api(balance, { cookie: a.cookie }))).toEqual({ balance: 1050 });
    expect(await json(api(balance, { cookie: b.cookie }))).toEqual({ balance: 1150 });
    expect((await api(balance)).status).toBe(401);
    expect((await api(balance, { cookie: stranger.cookie })).status).toBe(403);
    const toStranger = { to: stranger.uid, amount: 1, key: 'transfer-0003' };
    expect((await api(`/api/houses/${house.id}/bank/transfer`, { body: toStranger, cookie: a.cookie })).status).toBe(
      404,
    );

    const { league } = await json<{ league: { uid: string; balance: number }[] }>(
      api(`/api/houses/${house.id}/league`, { cookie: b.cookie }),
    );
    expect(league.map((r) => [r.uid, r.balance])).toEqual([
      [b.uid, 1150],
      [a.uid, 1050],
    ]);
  });
});
