import type { SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { api, connect, inviteAndJoin, json, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

describe('renaming a house', () => {
  it('the owner renames it: it persists, connected members see it live, and others are refused', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('สมาชิก');
    const m = await signup('ผู้ช่วย');
    const house = await newHouse(a.cookie, 'บ้านเก่า');
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, m.cookie, house.id);
    expect(
      (await api(`/api/houses/${house.id}/members/${m.uid}/role`, { body: { role: 'mod' }, cookie: a.cookie })).status,
    ).toBe(200);
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');

    for (const who of [b, m]) {
      const r = await api(`/api/houses/${house.id}`, { method: 'PATCH', body: { name: 'บ้านใหม่' }, cookie: who.cookie });
      expect(r.status).toBe(403);
      expect(await json<{ error: string }>(r)).toMatchObject({ error: 'not_allowed' });
    }
    const ok = await api(`/api/houses/${house.id}`, {
      method: 'PATCH',
      body: { name: '  บ้านใหม่  ' },
      cookie: a.cookie,
    });
    expect(ok.status).toBe(200);
    expect(await json<{ house: { name: string } }>(ok)).toMatchObject({ house: { name: 'บ้านใหม่' } });

    expect(await cb.next('house')).toMatchObject({ house: { id: house.id, name: 'บ้านใหม่', owner: a.uid } });
    for (const who of [a, b]) {
      const v = await json<{ house: { name: string } }>(api(`/api/houses/${house.id}`, { cookie: who.cookie }));
      expect(v.house.name).toBe('บ้านใหม่');
    }
    cb.ws.close();
  });

  it('refuses an empty or too long name and a stranger', async () => {
    const a = await signup('เจ้าของ');
    const x = await signup('คนนอก');
    const house = await newHouse(a.cookie, 'บ้านเดิม');
    for (const name of ['', '   ', 'ก'.repeat(41), 'a\nb']) {
      const r = await api(`/api/houses/${house.id}`, { method: 'PATCH', body: { name }, cookie: a.cookie });
      expect(r.status).toBe(400);
    }
    expect(
      (await api(`/api/houses/${house.id}`, { method: 'PATCH', body: { name: 'ก'.repeat(40) }, cookie: a.cookie }))
        .status,
    ).toBe(200);
    expect(
      (await api(`/api/houses/${house.id}`, { method: 'PATCH', body: { name: 'x' }, cookie: x.cookie })).status,
    ).toBe(403);
    expect((await api(`/api/houses/${house.id}`, { method: 'PATCH', body: { name: 'x' } })).status).toBe(401);
  });
});
