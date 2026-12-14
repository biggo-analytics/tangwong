import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { issueSession, SESSION_COOKIE } from '../src/auth';
import type { DirectoryDO } from '../src/directory-do';
import { forgetHouses, indexedHouses, rememberHouses } from '../src/my-houses';
import type { SpaceDO } from '../src/space-do';
import { api, inviteAndJoin, json, LOOK, newHouse, signup } from './helpers';

const headers = { Authorization: 'Bearer admin-test-token-that-is-long-enough-0123456789' };
const path = '/api/admin/index-houses';
const erasePath = '/api/me/erase-houses';
const erase = (cookie: string, uid: string) => api(erasePath, { cookie, body: { uid } });
const close = (cookie: string, uid: string) => api('/api/me/delete', { cookie, body: { uid } });
const space = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const dir = () => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));

describe('cross-device erasure', () => {
  it('checks both the signed account and ownership even with a stale or empty local list', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('อีกคน');
    const h = await newHouse(a.cookie);
    expect((await api(erasePath, { body: { uid: a.uid } })).status).toBe(401);
    expect((await api(erasePath, { cookie: a.cookie, body: { uid: a.uid, id: h.id } })).status).toBe(400);
    expect((await erase(a.cookie, b.uid)).status).toBe(409);
    expect((await close(b.cookie, a.uid)).status).toBe(409);
    expect(await json(erase(a.cookie, a.uid))).toEqual({ error: 'owner_cannot_leave' });
    expect(await json(close(a.cookie, a.uid))).toEqual({ error: 'houses_pending' });
    expect((await space(h.id).houseSummary(a.uid))?.role).toBe('owner');
    expect(await json(erase(b.cookie, b.uid))).toEqual({ ok: true, more: false });
  });

  it('erases across sessions, resumes after a lost response, anonymizes bans and retires all credentials', async () => {
    const owner = await signup('เจ้าของ');
    const b = await signup('ผู้ขอลบ');
    const second = `${SESSION_COOKIE}=${await issueSession(env.SESSION_SECRET, { uid: b.uid, name: 'อีกเครื่อง', look: LOOK })}`;
    const h = await newHouse(owner.cookie);
    const k = await newHouse(owner.cookie);
    for (const id of [h.id, k.id]) await inviteAndJoin(owner.cookie, b.cookie, id);
    expect((await api(`/api/houses/${k.id}/members/${b.uid}/kick`, { cookie: owner.cookie, body: {} })).status).toBe(
      200,
    );
    expect(await json(erase(second, b.uid))).toEqual({ ok: true, more: true });
    await runInDurableObject(space(k.id), (_o: SpaceDO, state) => {
      expect(state.storage.sql.exec('SELECT name, banned FROM members WHERE uid=?', b.uid).one()).toEqual({
        name: 'ลบข้อมูลแล้ว',
        banned: 1,
      });
    });
    expect((await close(second, b.uid)).status).toBe(409);
    expect(await json(erase(b.cookie, b.uid))).toEqual({ ok: true, more: false });
    expect(await space(h.id).houseSummary(b.uid)).toBeNull();
    expect((await space(h.id).houseSummary(owner.uid))?.role).toBe('owner');
    expect((await close(second, b.uid)).status).toBe(200);
    expect(await json(api('/api/me', { cookie: b.cookie }))).toEqual({ me: null });
    await rememberHouses(env, b.uid, [k.id]);
    expect((await indexedHouses(env, b.uid)).ids).toEqual([]);
  });

  it('lets an operator resolve a stale reference after a house has been deleted', async () => {
    const user = await signup('ผู้ใช้');
    const house = await newHouse(user.cookie);
    const forgetAccount = () => api(`/api/admin/accounts/${user.uid}/forget`, { body: {}, headers });
    expect((await api(`/api/admin/houses/${house.id}/delete`, { body: {}, headers })).status).toBe(200);
    expect(await json(forgetAccount())).toEqual({ error: 'houses_pending' });
    const forget = await api(`/api/admin/houses/${house.id}/members/${user.uid}/forget`, { body: {}, headers });
    expect(await forget.json()).toEqual({ ok: true, files: 0, houseMissing: true });
    expect((await forgetAccount()).status).toBe(200);
  });

  it('safely removes a stale reference when the house no longer exists', async () => {
    const user = await signup('ผู้ใช้');
    await rememberHouses(env, user.uid, ['zzzzzzzzzz']);
    expect(await json(erase(user.cookie, user.uid))).toEqual({ ok: true, more: false });
    expect((await close(user.cookie, user.uid)).status).toBe(200);
  });
});

describe('operator backfill', () => {
  it('authorizes before reading and rejects an invalid cursor', async () => {
    expect((await api(path, { body: {} })).status).toBe(401);
    for (const cursor of ['bad', 'aaaaaaaaaa.00', 'aaaaaaaaaa.9007199254740992']) {
      expect((await api(path, { headers, body: { cursor } })).status).toBe(400);
    }
  });
  it('indexes legacy houses in bounded pages without returning user identity, including after a retry', async () => {
    await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
      state.storage.sql.exec('DELETE FROM houses');
    });
    const owner = await signup('เดิม');
    const h = await newHouse(owner.cookie);
    await forgetHouses(env, owner.uid, [h.id]);
    const uids = Array.from({ length: 20 }, (_, i) => `u${String(i).padStart(20, '0')}`);
    await runInDurableObject(space(h.id), (_o: SpaceDO, state) => {
      const sql = state.storage.sql;
      for (const uid of uids)
        sql.exec(
          "INSERT INTO members(uid, name, look, role, joined) VALUES(?, ?, ?, 'member', ?)",
          uid,
          'เพื่อน',
          JSON.stringify(LOOK),
          Date.now(),
        );
    });
    const page = (cursor = '') =>
      json<{ ok: boolean; processed: number; next: string }>(api(path, { headers, body: { cursor } }));
    const start = await page();
    expect(start).toEqual({ ok: true, processed: 20, next: `${h.id}.20` });
    expect(await page()).toEqual(start);
    expect((await indexedHouses(env, owner.uid)).ids).toEqual([h.id]);
    const rest = await page(start.next);
    expect(rest).toEqual({ ok: true, processed: 1, next: `${h.id}.0` });
    expect((await indexedHouses(env, uids[19]!)).ids).toEqual([h.id]);
    expect(await page(rest.next)).toEqual({ ok: true, processed: 0, next: null });
  });
});
