import { env, runInDurableObject, SELF } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { BankDO } from '../src/bank-do';
import { api, connect, inviteAndJoin, json, newHouse, ORIGIN, signup, waitFor } from './helpers';

type M = SpaceServerMsg;

describe('house management', () => {
  it('the owner can hand the house to a member and stays on as a moderator', async () => {
    const a = await signup('เจ้าของเดิม');
    const b = await signup('เจ้าของใหม่');
    const c = await signup('สมาชิก');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');

    expect((await api(`/api/houses/${house.id}/transfer`, { body: { to: c.uid }, cookie: b.cookie })).status).toBe(403);
    const stranger = await signup('คนนอก');
    expect(
      (await api(`/api/houses/${house.id}/transfer`, { body: { to: stranger.uid }, cookie: a.cookie })).status,
    ).toBe(404);
    expect((await api(`/api/houses/${house.id}/transfer`, { body: { to: b.uid }, cookie: a.cookie })).status).toBe(200);

    expect(await cb.next('role', (m) => m.uid === b.uid)).toMatchObject({ role: 'owner' });
    expect(await cb.next('role', (m) => m.uid === a.uid)).toMatchObject({ role: 'member' });
    const view = await json<{ house: { owner: string; role: string } }>(
      api(`/api/houses/${house.id}`, { cookie: b.cookie }),
    );
    expect(view.house).toMatchObject({ owner: b.uid, role: 'owner' });
    // the former owner can now leave; the new owner cannot
    expect((await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: b.cookie })).status).toBe(409);
    expect((await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: a.cookie })).status).toBe(200);
  });

  it('deleting a house disconnects everyone and erases the house, its tables, chips and files', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('เพื่อน');
    const house = await newHouse(a.cookie, 'บ้านที่จะลบ');
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const { invite } = await json<{ invite: string }>(
      api(`/api/houses/${house.id}/invite`, { body: {}, cookie: a.cookie }),
    );
    await api(`/api/houses/${house.id}/bank/salary`, { body: {}, cookie: b.cookie });
    const upload = await SELF.fetch(`${ORIGIN}/api/houses/${house.id}/files?name=a.txt`, {
      method: 'POST',
      headers: { Cookie: a.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: 'hello',
    });
    expect(upload.status).toBe(201);
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    const tb = await connect<{ t: string }>(`/api/houses/${house.id}/tables/dum-1/ws`, b.cookie);
    await tb.next('welcome');

    expect((await api(`/api/houses/${house.id}/delete`, { body: { name: 'บ้านที่จะลบ' }, cookie: b.cookie })).status).toBe(
      403,
    );
    expect((await api(`/api/houses/${house.id}/delete`, { body: { name: 'ผิดชื่อ' }, cookie: a.cookie })).status).toBe(
      400,
    );
    expect((await api(`/api/houses/${house.id}/delete`, { body: { name: 'บ้านที่จะลบ' }, cookie: a.cookie })).status).toBe(
      200,
    );

    await cb.next('deleted');
    await tb.next('deleted');
    await waitFor(() => cb.ws.readyState === WebSocket.CLOSED);
    expect((await api(`/api/houses/${house.id}`, { cookie: a.cookie })).status).toBe(404);
    expect((await api(`/api/houses/${house.id}/join`, { body: { invite }, cookie: b.cookie })).status).toBe(404);
    const bank = env.BANK.get(env.BANK.idFromName(house.id));
    await runInDurableObject(bank, (_o: BankDO, state) => {
      expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM entries').one().n).toBe(0);
    });
    expect((await env.FILES.get(env.FILES.idFromName(house.id)).list()).files).toHaveLength(0);
    // the id is free; the old owner has no house there any more
    expect(
      (await api(`/api/houses/${house.id}/ws`, { cookie: a.cookie, headers: { Upgrade: 'websocket' } })).status,
    ).toBe(404);
  });
});
