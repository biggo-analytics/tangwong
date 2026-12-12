import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { BankDO } from '../src/bank-do';
import type { DirectoryDO } from '../src/directory-do';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, json, newHouse, ORIGIN, signup } from './helpers';

type M = SpaceServerMsg;
const TOKEN = 'admin-test-token-that-is-long-enough-0123456789';
const auth = { Authorization: `Bearer ${TOKEN}` };
const DAY = 86_400_000;
const spaceOf = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));

/** Pretend the last member visit was `days` ago (in the house and in the directory, as a real visit would). */
async function ageHouse(id: string, days: number) {
  const at = Date.now() - days * DAY;
  await runInDurableObject(spaceOf(id), (_o: SpaceDO, state) => {
    state.storage.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('active', ?)", String(at));
  });
  await runInDurableObject(env.DIRECTORY.get(env.DIRECTORY.idFromName('directory')), (_o: DirectoryDO, state) => {
    state.storage.sql.exec('UPDATE houses SET active = ? WHERE id = ?', at, id);
  });
}

async function houseWithStuff() {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านเงียบ');
  await api(`/api/houses/${house.id}/bank/salary`, { body: {}, cookie: a.cookie });
  const up = await SELF.fetch(`${ORIGIN}/api/houses/${house.id}/files?name=a.txt`, {
    method: 'POST',
    headers: { Cookie: a.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: 'hello',
  });
  expect(up.status).toBe(201);
  return { a, id: house.id };
}

async function expectErased(id: string, cookie: string) {
  expect((await api(`/api/houses/${id}`, { cookie })).status).toBe(404);
  await runInDurableObject(env.BANK.get(env.BANK.idFromName(id)), (_o: BankDO, state) => {
    expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM entries').one().n).toBe(0);
  });
  expect((await env.FILES.get(env.FILES.idFromName(id)).list()).files).toHaveLength(0);
  const { houses } = await json<{ houses: { id: string }[] }>(api('/api/admin/houses', { headers: auth }));
  expect(houses.some((h) => h.id === id)).toBe(false);
}

describe('idle houses', () => {
  it('a house nobody entered for a year is never erased: the alarm leaves it alone and no idle alarm is set', async () => {
    const { a, id } = await houseWithStuff();
    await ageHouse(id, 400);
    await runDurableObjectAlarm(spaceOf(id));
    expect((await api(`/api/houses/${id}`, { cookie: a.cookie })).status).toBe(200);
    expect((await env.FILES.get(env.FILES.idFromName(id)).list()).files).toHaveLength(1);
    await runInDurableObject(spaceOf(id), async (_o: SpaceDO, state) => {
      expect(await state.storage.getAlarm()).toBeNull();
    });
  });

  it('the operator sweep is gone, and idle houses are still listed (and survive)', async () => {
    const { a, id } = await houseWithStuff();
    await ageHouse(id, 400);
    expect((await api('/api/admin/sweep', { body: {}, headers: auth, origin: null })).status).toBe(404);
    const { houses } = await json<{ houses: { id: string }[] }>(api('/api/admin/houses', { headers: auth }));
    expect(houses.some((h) => h.id === id)).toBe(true);
    expect((await api(`/api/houses/${id}`, { cookie: a.cookie })).status).toBe(200);
  });
});

describe('operator tools', () => {
  it('stay hidden without the right token', async () => {
    expect((await api('/api/admin/houses')).status).toBe(401);
    expect((await api('/api/admin/houses', { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await api('/api/admin/houses', { headers: auth })).status).toBe(200);
  });

  it('list houses, show a summary and erase one', async () => {
    const one = await houseWithStuff();
    const { houses } = await json<{ houses: { id: string; name: string }[] }>(
      api('/api/admin/houses', { headers: auth }),
    );
    expect(houses.find((h) => h.id === one.id)?.name).toBe('บ้านเงียบ');
    const { house } = await json<{ house: { members: number; online: number } }>(
      api(`/api/admin/houses/${one.id}`, { headers: auth }),
    );
    expect(house).toMatchObject({ members: 1, online: 0 });

    expect((await api(`/api/admin/houses/${one.id}/delete`, { body: {}, headers: auth, origin: null })).status).toBe(
      200,
    );
    await expectErased(one.id, one.a.cookie);
    expect((await api(`/api/admin/houses/${one.id}/delete`, { body: {}, headers: auth, origin: null })).status).toBe(
      404,
    );
  });

  it('erase what a removed member wrote, keeping the ban under a neutral name', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('คนที่ถูกเชิญออก');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    cb.send({ t: 'chat', text: 'ข้อความของบี', scope: 'all' });
    await cb.next('chat');
    expect((await api(`/api/houses/${house.id}/members/${b.uid}/kick`, { body: {}, cookie: a.cookie })).status).toBe(
      200,
    );
    // B can no longer reach the house to erase it themselves
    expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: b.cookie })).status).toBe(403);

    const r = await api(`/api/admin/houses/${house.id}/members/${b.uid}/forget`, { body: {}, headers: auth });
    expect(r.status).toBe(200);
    await runInDurableObject(spaceOf(house.id), (_o: SpaceDO, state) => {
      const sql = state.storage.sql;
      expect(sql.exec('SELECT COUNT(*) AS n FROM chat WHERE uid = ?', b.uid).one().n).toBe(0);
      expect(sql.exec('SELECT name, banned FROM members WHERE uid = ?', b.uid).one()).toEqual({
        name: 'ลบข้อมูลแล้ว',
        banned: 1,
      });
    });
    // still banned
    const { invite } = await json<{ invite: string }>(
      api(`/api/houses/${house.id}/invite`, { body: {}, cookie: a.cookie }),
    );
    expect((await api(`/api/houses/${house.id}/join`, { body: { invite }, cookie: b.cookie })).status).toBe(403);
    // the owner cannot be erased this way
    expect(
      (await api(`/api/admin/houses/${house.id}/members/${a.uid}/forget`, { body: {}, headers: auth })).status,
    ).toBe(409);
  });
});

describe('house music after an operator erasure', () => {
  it('takes the removed member’s name off the queue on every open screen at once', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('คนเปิดเพลง');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await ca.next('welcome');
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    cb.send({ t: 'music.add', vid: 'dQw4w9WgXcQ', title: 'เพลงของบี', channel: '' });
    await ca.next('music');
    expect((await api(`/api/houses/${house.id}/members/${b.uid}/kick`, { body: {}, cookie: a.cookie })).status).toBe(
      200,
    );
    const r = await api(`/api/admin/houses/${house.id}/members/${b.uid}/forget`, { body: {}, headers: auth });
    expect(r.status).toBe(200);
    const m = await ca.next('music', (mm) => mm.st.queue[0]?.uid === '');
    expect(m.st.queue[0]).toMatchObject({ vid: 'dQw4w9WgXcQ', uid: '', name: '' });
  });
});

it('revokes account credentials on administrator erasure', async () => {
  const { uid, cookie } = await signup('ใบเตย');
  const path = `/api/admin/accounts/${uid}/forget`;
  expect((await api(path, { body: {}, cookie })).status).toBe(401);
  expect((await api(path, { body: {}, headers: auth })).status).toBe(200);
  expect(await json(api('/api/me', { cookie }))).toEqual({ me: null });
});
