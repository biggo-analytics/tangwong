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
  it('a house nobody entered for HOUSE_IDLE_DAYS erases itself with its tables, chips and files', async () => {
    const { a, id } = await houseWithStuff();
    await ageHouse(id, 91);
    expect(await runDurableObjectAlarm(spaceOf(id))).toBe(true);
    await expectErased(id, a.cookie);
  });

  it('a house that was used recently stays, and its idle deadline is set', async () => {
    const { a, id } = await houseWithStuff();
    await ageHouse(id, 30);
    await runDurableObjectAlarm(spaceOf(id));
    expect((await api(`/api/houses/${id}`, { cookie: a.cookie })).status).toBe(200);
    await runInDurableObject(spaceOf(id), async (_o: SpaceDO, state) => {
      const at = await state.storage.getAlarm();
      expect(at).toBeGreaterThan(Date.now() + 50 * DAY);
    });
  });

  it('nobody is erased while someone is inside', async () => {
    const { a, id } = await houseWithStuff();
    const ca = await connect<M>(`/api/houses/${id}/ws`, a.cookie);
    await ca.next('welcome');
    await ageHouse(id, 120);
    expect(await spaceOf(id).expireIfIdle()).toBe(false);
    ca.ws.close();
  });
});

describe('operator tools', () => {
  it('stay hidden without the right token', async () => {
    expect((await api('/api/admin/houses')).status).toBe(401);
    expect((await api('/api/admin/houses', { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await api('/api/admin/houses', { headers: auth })).status).toBe(200);
  });

  it('list houses, show a summary, erase one, and sweep idle ones', async () => {
    const one = await houseWithStuff();
    const two = await houseWithStuff();
    const { houses, idleDays } = await json<{ houses: { id: string; name: string }[]; idleDays: number }>(
      api('/api/admin/houses', { headers: auth }),
    );
    expect(idleDays).toBe(90);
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

    await ageHouse(two.id, 100);
    const sweep = await json<{ erased: string[] }>(api('/api/admin/sweep', { body: {}, headers: auth, origin: null }));
    expect(sweep.erased).toContain(two.id);
    await expectErased(two.id, two.a.cookie);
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
