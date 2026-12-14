import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { b64url, issueSession, readSession, SESSION_COOKIE, SESSION_TTL_S, sign } from '../src/auth';
import { api, json, LOOK, newHouse, signup } from './helpers';

const secret = env.SESSION_SECRET;
const sameAccount = async (uid: string) =>
  `${SESSION_COOKIE}=${await issueSession(secret, { uid, name: 'ใหม่', look: LOOK })}`;

describe('session revocation', () => {
  it('revokes every profile copy of one login, including future WebSocket upgrades, while retaining a different login', async () => {
    const { cookie, uid } = await signup('กอด');
    const house = await newHouse(cookie);
    const second = await sameAccount(uid);
    const updated = await api('/api/me', { cookie, body: { name: 'กอดใหม่', look: LOOK } });
    const renamed = updated.headers.get('Set-Cookie')!.split(';')[0]!;
    expect(renamed).not.toBe(cookie);
    const out = await api('/api/logout', { cookie: renamed, body: {} });
    expect(out.status).toBe(200);
    expect(out.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^tw_session=;.*Max-Age=0/),
      expect.stringMatching(/^tw_oauth=;.*Max-Age=0/),
    ]);
    for (const prior of [cookie, renamed]) {
      expect(await json(api('/api/me', { cookie: prior }))).toEqual({ me: null });
      expect((await api('/api/me/links', { cookie: prior })).status).toBe(401);
      for (const path of ['ws', 'tables/pok-1/ws']) {
        const result = await api(`/api/houses/${house.id}/${path}`, {
          cookie: prior,
          headers: { Upgrade: 'websocket' },
        });
        expect(result.status).toBe(401);
      }
    }
    expect((await api('/api/logout', { cookie, body: {} })).status).toBe(200);
    expect((await api('/api/me/links', { cookie: second })).status).toBe(200);
  });

  it('signs out all devices on request and on erasure, without affecting other accounts or future logins', async () => {
    const { cookie, uid } = await signup('นุ่น');
    const other = await signup('คนอื่น');
    const second = await sameAccount(uid);
    expect((await api('/api/logout/all', { body: {} })).status).toBe(401);
    expect((await api('/api/logout/all', { body: {}, cookie })).status).toBe(200);
    for (const prior of [cookie, second]) {
      expect((await api('/api/me/links', { cookie: prior })).status).toBe(401);
    }
    const replacement = await sameAccount(uid);
    expect((await api('/api/me/links', { cookie: replacement })).status).toBe(200);
    const third = await sameAccount(uid);
    expect((await api('/api/me/delete', { body: {}, cookie: replacement })).status).toBe(200);
    expect((await api('/api/me/links', { cookie: third })).status).toBe(401);
    expect((await api('/api/me/links', { cookie: other.cookie })).status).toBe(200);
  });

  it('keeps legacy cookies compatible, binds a refresh to the original expiry and removes expired markers', async () => {
    const { uid } = await signup('ก้อย');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const legacy = { v: 1, u: uid, n: 'ก้อย', l: LOOK, exp };
    const body = b64url(new TextEncoder().encode(JSON.stringify(legacy)));
    const token = `${body}.${await sign(secret, `session|${body}`)}`;
    const login = (await readSession(secret, token))!;
    expect(login.grant.issued).toBe((exp - SESSION_TTL_S) * 1000);
    const next = await issueSession(secret, login.session, Date.now(), login.grant);
    expect((await readSession(secret, next))?.grant).toEqual(login.grant);
    expect(await readSession(secret, next, exp * 1000)).toBeNull();
    expect((await api('/api/logout', { cookie: `${SESSION_COOKIE}=${next}`, body: {} })).status).toBe(200);
    expect(await json(api('/api/me', { cookie: `${SESSION_COOKIE}=${token}` }))).toEqual({ me: null });
    const owner = await sign(secret, `session-owner|${uid}`);
    const shard = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(`sessions:${owner.slice(0, 2)}`));
    expect(await runDurableObjectAlarm(shard)).toBe(true);
    expect(await shard.revoked(owner, login.grant)).toBe(true);
    await runInDurableObject(shard, (_object, state) => {
      state.storage.sql.exec('UPDATE revoked SET expires = 0 WHERE owner = ?', owner);
    });
    expect(await runDurableObjectAlarm(shard)).toBe(true);
    expect(await shard.revoked(owner, login.grant)).toBe(false);
  });
});
