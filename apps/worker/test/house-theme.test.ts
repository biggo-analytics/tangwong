import { env } from 'cloudflare:test';
import type { HouseView, SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { api, connect, grant, inviteAndJoin, json, newHouse, signup } from './helpers';

describe('house theme', () => {
  it('persists one choice across renames and reconnects and does not resend the same theme', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('สมาชิก');
    const house = await newHouse(a.cookie, 'บ้านเดิม', 'v2');
    const path = `/api/houses/${house.id}`;
    const apply = (theme: string) => api(`${path}/theme`, { method: 'PATCH', cookie: a.cookie, body: { theme } });
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const cb = await connect<SpaceServerMsg>(`${path}/ws`, b.cookie);
    const initial = await cb.next('welcome');
    expect(initial.house.theme).toBeUndefined();
    expect((await apply('forest')).status).toBe(200);
    expect((await cb.next('house')).house).toEqual({ ...initial.house, theme: 'forest' });
    expect((await apply('forest')).status).toBe(200);
    expect((await api(path, { method: 'PATCH', cookie: a.cookie, body: { name: 'บ้านใหม่' } })).status).toBe(200);
    const after = { ...initial.house, theme: 'forest', name: 'บ้านใหม่' };
    expect((await cb.next('house')).house).toEqual(after);
    cb.ws.close();

    expect((await json<{ house: HouseView }>(api(path, { cookie: b.cookie }))).house).toMatchObject(after);
    const returned = await connect<SpaceServerMsg>(`${path}/ws`, b.cookie);
    const welcome = await returned.next('welcome');
    expect(welcome.house).toEqual(after);
    expect(welcome.layout).toEqual(initial.layout);
    expect(welcome.decor).toEqual(initial.decor);
    expect((await apply('classic')).status).toBe(200);
    expect((await returned.next('house')).house.theme).toBe('classic');
    returned.ws.close();
  });

  it('refuses unknown presets and only accepts the current owner at the Worker and the object', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('ผู้ช่วย');
    const x = await signup('คนนอก');
    const house = await newHouse(a.cookie);
    const path = `/api/houses/${house.id}`;
    const readHouse = async () => (await json<{ house: HouseView }>(api(path, { cookie: a.cookie }))).house;
    const apply = (cookie: string, body: unknown = { theme: 'coast' }) =>
      api(`${path}/theme`, { method: 'PATCH', cookie, body });
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await grant(a.cookie, house.id, b.uid, ['build', 'decor']);
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    for (const body of [{}, { theme: 'unknown' }, { theme: null }, { theme: 1 }, { theme: 'classic', owner: b.uid }])
      expect((await apply(a.cookie, body)).status).toBe(400);
    expect((await apply('')).status).toBe(401);
    expect((await apply(x.cookie)).status).toBe(403);
    expect((await apply(b.cookie)).status).toBe(403);
    expect((await stub.setTheme(b.uid, 'blossom')).ok).toBe(false);
    expect((await readHouse()).theme).toBeUndefined();
    expect((await apply(a.cookie)).status).toBe(200);
    expect((await api(`${path}/transfer`, { cookie: a.cookie, body: { to: b.uid } })).status).toBe(200);
    expect((await apply(a.cookie)).status).toBe(403);
    expect((await stub.setTheme(a.uid, 'forest')).ok).toBe(false);
    expect(await readHouse()).toMatchObject({ theme: 'coast', owner: b.uid });
    expect((await apply(b.cookie, { theme: 'blossom' })).status).toBe(200);
    expect(await readHouse()).toMatchObject({ theme: 'blossom', owner: b.uid });
  });
});
