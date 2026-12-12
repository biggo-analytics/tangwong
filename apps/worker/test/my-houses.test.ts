import { env, runInDurableObject } from 'cloudflare:test';
import type { Role } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { AccountDO } from '../src/account-do';
import { issueSession, SESSION_COOKIE, sign } from '../src/auth';
import app from '../src/index';
import { clearHouses, forgetHouses, indexedHouses, rememberHouses } from '../src/my-houses';
import type { SpaceDO } from '../src/space-do';
import { api, inviteAndJoin, json, LOOK, newHouse, ORIGIN, signup } from './helpers';

const url = '/api/me/houses';
type Page = { uid: string; houses: { id: string; name: string; role: Role; at: number }[]; next: string | null };
const list = (cookie: string, cursor?: string) => json<Page>(api(cursor ? `${url}?cursor=${cursor}` : url, { cookie }));
const sync = (cookie: string, ids: string[]) => api(`${url}/sync`, { body: { ids }, cookie });

describe('server-side house list', () => {
  it('shows the same houses on a second session with current names and permissions, without touching activity', async () => {
    const a = await signup('เอ');
    const b = await signup('บี');
    const x = await signup('อื่น');
    const h = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, h.id);
    const session = await issueSession(env.SESSION_SECRET, { uid: b.uid, name: 'บีใหม่', look: LOOK });
    const other = `${SESSION_COOKIE}=${session}`;
    expect(other).not.toBe(b.cookie);
    const room = env.SPACE.get(env.SPACE.idFromName(h.id));
    await runInDurableObject(room, (_o: SpaceDO, s) => {
      s.storage.sql.exec("UPDATE kv SET v='1' WHERE k='active'");
    });
    const response = await api(url, { cookie: other });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({
      uid: b.uid,
      houses: [{ id: h.id, name: h.name, role: 'member', at: expect.any(Number) }],
      next: null,
    });
    expect(await list(x.cookie)).toEqual({ uid: x.uid, houses: [], next: null });
    expect((await room.adminInfo())?.active).toBe(1);
    expect((await room.members()).find((m) => m.uid === b.uid)?.name).toBe('บี');
    await room.rename(a.uid, 'เปลี่ยนชื่อ');
    // Simulate a member of an older house that has not yet been indexed.
    await forgetHouses(env, b.uid, [h.id]);
    const transfer = await api(`/api/houses/${h.id}/transfer`, { body: { to: b.uid }, cookie: a.cookie });
    expect(transfer.status).toBe(200);
    expect((await list(other)).houses).toMatchObject([{ id: h.id, name: 'เปลี่ยนชื่อ', role: 'owner' }]);
    expect((await list(a.cookie)).houses[0]?.role).toBe('member');
  });

  it('filters expired memberships and deleted houses while retaining their internal erasure references', async () => {
    const a = await signup('เอ');
    const b = await signup('บี');
    const ids: string[] = [];
    for (const action of ['leave', 'kick', 'delete']) {
      const h = await newHouse(a.cookie);
      ids.unshift(h.id);
      await inviteAndJoin(a.cookie, b.cookie, h.id);
      const path = action === 'kick' ? `members/${b.uid}/kick` : action;
      const res = await api(`/api/houses/${h.id}/${path}`, {
        body: action === 'delete' ? { name: h.name } : {},
        cookie: action === 'leave' ? b.cookie : a.cookie,
      });
      expect(res.status).toBe(200);
    }
    expect(await list(b.cookie)).toEqual({ uid: b.uid, houses: [], next: null });
    expect((await indexedHouses(env, b.uid)).ids).toEqual(ids);
    expect((await list(a.cookie)).houses.map((h) => h.id)).toEqual(ids.slice(1));
  });

  it('migrates verified links only, preserving order and deduplicating retries', async () => {
    const me = await signup('สมาชิก');
    const owner = await signup('หัวหน้า');
    const first = await newHouse(me.cookie);
    const second = await newHouse(me.cookie);
    const foreign = await newHouse(owner.cookie);
    await forgetHouses(env, me.uid, [first.id, second.id]);
    expect((await list(me.cookie)).houses).toEqual([]);
    const ids = [first.id, foreign.id, first.id, second.id, '0000000000'];
    expect(await json(sync(me.cookie, ids))).toEqual({ ok: true, uid: me.uid });
    expect((await sync(me.cookie, ids.reverse())).status).toBe(200);
    expect((await indexedHouses(env, me.uid)).ids).toEqual([first.id, second.id]);
    expect((await api(`/api/houses/${foreign.id}`, { cookie: me.cookie })).status).toBe(403);
    expect((await api(`/api/houses/${first.id}`, { cookie: me.cookie })).status).toBe(200);
    expect((await list(me.cookie)).houses.map((h) => h.id)).toEqual([first.id, second.id]);
    await forgetHouses(env, me.uid, [first.id]);
    await api(`/api/houses/${first.id}`, { cookie: me.cookie });
    expect((await indexedHouses(env, me.uid)).ids).toEqual([first.id, second.id]);
  });

  it('pages over 20 houses, using an immutable cursor even after insertions and deletion of the boundary row', async () => {
    const me = await signup('สมาชิก');
    const ids: string[] = [];
    for (let i = 0; i < 21; i++) ids.unshift((await newHouse(me.cookie)).id);
    const page = await list(me.cookie);
    expect(page.houses.map((h) => h.id)).toEqual(ids.slice(0, 20));
    expect(page.next).toBeTypeOf('string');
    await forgetHouses(env, me.uid, [ids[19]!]);
    await newHouse(me.cookie);
    const rest = await list(me.cookie, page.next!);
    expect(rest.houses.map((h) => h.id)).toEqual(ids.slice(20));
    expect(rest.next).toBeNull();
  }, 15000);

  it('requires a session, validates local links and bounds fan-out', async () => {
    expect((await api(url)).status).toBe(401);
    expect((await sync('', [])).status).toBe(401);
    const { uid, cookie } = await signup('ก');
    for (const cursor of ['-1', '0', '1.2', '1e3', '9999999999999999', 'bogus'])
      expect((await api(`${url}?cursor=${cursor}`, { cookie })).status).toBe(400);
    for (const ids of [['example'], ['1234567890/'], Array(21).fill('1234567890')])
      expect((await sync(cookie, ids)).status).toBe(400);
    expect((await api(`${url}/sync`, { cookie, body: { uid, ids: [] } })).status).toBe(400);
    expect((await sync(cookie, [])).status).toBe(200);
    expect((await sync(cookie, ['0000000000'])).status).toBe(200);
    await expect(indexedHouses(env, uid, undefined, 21)).rejects.toThrow('bad_limit');
  });

  it('blocks deletion while a verified change is in flight and refuses creation and joining after the seal', async () => {
    const a = await signup('เอ');
    const b = await signup('บี');
    const owner = await sign(env.SESSION_SECRET, `homes|${b.uid}`);
    const shard = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(`homes:${owner.slice(0, 2)}`));
    const h = await newHouse(a.cookie);
    const ticket = await shard.beginHomeChange(owner, h.id);
    expect(ticket).toBeTruthy();
    expect(await clearHouses(env, b.uid)).toBe(false);
    await shard.finishHomeChange(owner, ticket!, false);
    expect(await clearHouses(env, b.uid)).toBe(true);
    const { invite } = await json<{ invite: string }>(
      api(`/api/houses/${h.id}/invite`, { cookie: a.cookie, body: {} }),
    );
    expect((await api(`/api/houses/${h.id}/join`, { cookie: b.cookie, body: { invite } })).status).toBe(401);
    expect((await api('/api/houses', { cookie: b.cookie, body: { name: 'บ้าน' } })).status).toBe(401);
    expect(await env.SPACE.get(env.SPACE.idFromName(h.id)).houseSummary(b.uid)).toBeNull();
    expect((await indexedHouses(env, b.uid)).ids).toEqual([]);
  });

  it('recovers an interrupted reservation for erasure without exposing unverified membership', async () => {
    const a = await signup('เอ');
    const b = await signup('บี');
    const owner = await sign(env.SESSION_SECRET, `homes|${b.uid}`);
    const shard = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(`homes:${owner.slice(0, 2)}`));
    const h = await newHouse(a.cookie);
    const ticket = await shard.beginHomeChange(owner, h.id);
    await runInDurableObject(shard, (_o: AccountDO, state) => {
      state.storage.sql.exec('UPDATE pending_homes SET expires = 0 WHERE owner=?', owner);
    });
    expect(await clearHouses(env, b.uid)).toBe(false);
    expect((await indexedHouses(env, b.uid)).ids).toEqual([h.id]);
    expect((await list(b.cookie)).houses).toEqual([]);
    await forgetHouses(env, b.uid, [h.id]);
    expect(await clearHouses(env, b.uid)).toBe(true);
    await shard.finishHomeChange(owner, ticket!, true);
    expect((await indexedHouses(env, b.uid)).ids).toEqual([]);
  });

  it('indexes a successful membership even if the bank is temporarily unavailable', async () => {
    const a = await signup('เอ');
    const b = await signup('บี');
    const h = await newHouse(a.cookie);
    const { invite } = await json<{ invite: string }>(
      api(`/api/houses/${h.id}/invite`, { cookie: a.cookie, body: {} }),
    );
    // Only replace the wallet binding. Membership, authorization and deletion use the real DOs.
    const open = async () => {
      if (await clearHouses(env, b.uid)) throw new Error('sealed while joining');
      throw Object.assign(new Error('bank down'), { overloaded: true });
    };
    const down = { ...env, BANK: { idFromName: () => h.id, get: () => ({ open }) } } as unknown as Env;
    const path = `/api/houses/${h.id}/join`;
    const res = await app.request(
      `${ORIGIN}${path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: b.cookie, Origin: ORIGIN },
        body: JSON.stringify({ invite }),
      },
      down,
    );
    expect(res.status).toBe(503);
    expect((await list(b.cookie)).houses).toMatchObject([{ id: h.id }]);
    expect((await api(path, { cookie: b.cookie, body: { invite: 'expired' } })).status).toBe(200);
    expect((await indexedHouses(env, b.uid)).ids).toEqual([h.id]);
  });

  it('stores opaque account keys only and seals an empty index against delayed migrations', async () => {
    const a = await signup('เอ');
    const owner = await sign(env.SESSION_SECRET, `homes|${a.uid}`);
    const shard = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(`homes:${owner.slice(0, 2)}`));
    const house = await newHouse(a.cookie);
    const extra = await newHouse(a.cookie);
    await runInDurableObject(shard, (_o: AccountDO, state) => {
      const rows = state.storage.sql.exec('SELECT * FROM homes WHERE owner = ? ORDER BY seq', owner).toArray();
      expect(rows).toEqual([house, extra].map(({ id }) => ({ seq: expect.any(Number), owner, id })));
      expect(JSON.stringify(rows)).not.toContain(a.uid);
    });
    expect(await clearHouses(env, a.uid)).toBe(false);
    const { ids, next } = await indexedHouses(env, a.uid, undefined, 1);
    expect(ids).toEqual([extra.id]);
    await forgetHouses(env, a.uid, ids);
    expect((await indexedHouses(env, a.uid, next!, 1)).ids).toEqual([house.id]);
    await forgetHouses(env, a.uid, [house.id]);
    expect(await clearHouses(env, a.uid)).toBe(true);
    expect(await clearHouses(env, a.uid)).toBe(true);
    await rememberHouses(env, a.uid, [house.id, extra.id]);
    expect(await indexedHouses(env, a.uid)).toEqual({ ids: [], next: null });
  });
});
