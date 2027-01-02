import { env } from 'cloudflare:test';
import { CO_OWNER_ROLE_ID, DECORATOR_ROLE_ID, PERMS, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, grant, inviteAndJoin, json, newHouse, signup } from './helpers';

async function setup() {
  const owner = await signup('เจ้าของ');
  const co = await signup('สมาชิก');
  const { id, name } = await newHouse(owner.cookie);
  const path = `/api/houses/${id}`;
  const stub = env.SPACE.get(env.SPACE.idFromName(id));
  const join = (cookie: string) => inviteAndJoin(owner.cookie, cookie, id);
  await join(co.cookie);
  const open = (cookie: string) => connect<SpaceServerMsg>(`${path}/ws`, cookie);
  const appoint = (cookie: string, uid: string, on = true) =>
    api(`${path}/members/${uid}/co-owner`, { cookie, body: { on } });
  const give = (cookie: string, uid: string, role: string, on = true) =>
    api(`${path}/members/${uid}/roles`, { cookie, body: { role, on } });
  const kick = (cookie: string, uid: string) => api(`${path}/members/${uid}/kick`, { cookie, body: {} });
  const change = (cookie: string, route: string, body: unknown) => api(path + route, { method: 'PATCH', cookie, body });
  return { owner, co, id, name, path, stub, join, open, appoint, give, kick, change };
}

it('validates appointments, audits actual changes once and revokes access on connected tabs', async () => {
  const { owner, co, path, stub, open, appoint, give, change } = await setup();
  const other = await signup('นอกบ้าน');
  const route = `${path}/members/${co.uid}/co-owner`;
  for (const body of [{}, { on: 1 }, { on: true, uid: other.uid }])
    expect((await api(route, { cookie: owner.cookie, body })).status).toBe(400);
  for (const uid of [owner.uid, other.uid, 'bad']) expect((await appoint(owner.cookie, uid)).status).toBe(404);
  expect((await appoint(co.cookie, co.uid)).status).toBe(403);
  expect((await give(owner.cookie, co.uid, CO_OWNER_ROLE_ID)).status).toBe(400);
  expect(await stub.setMemberRole(owner.uid, co.uid, CO_OWNER_ROLE_ID, true)).toMatchObject({ code: 'no_role' });
  const tab = await open(co.cookie);
  expect((await tab.next('welcome')).memberRoles).toEqual({});
  for (let i = 0; i < 2; i++) expect(await json(appoint(owner.cookie, co.uid))).toEqual({ ok: true });
  expect(await tab.next('mroles')).toMatchObject({ uid: co.uid, roles: [CO_OWNER_ROLE_ID] });
  expect((await stub.members()).find((m) => m.uid === co.uid)).toMatchObject({
    role: 'member',
    roles: [CO_OWNER_ROLE_ID],
  });
  expect((await change(owner.cookie, '', { name: 'บ้านใหม่' })).status).toBe(200);
  expect((await tab.next('house')).house.name).toBe('บ้านใหม่');
  expect((await change(co.cookie, '/theme', { theme: 'forest' })).status).toBe(200);
  expect((await change(co.cookie, '/festival', { mode: 'cat' })).status).toBe(200);
  const second = await open(co.cookie);
  const welcome = await second.next('welcome');
  expect(welcome.house).toMatchObject({ name: 'บ้านใหม่', theme: 'forest', festival: { mode: 'cat' } });
  expect(welcome.role).toBe('member');
  expect(welcome.memberRoles).toEqual({ [co.uid]: [CO_OWNER_ROLE_ID] });
  expect(welcome.roleDefs?.some((r) => r.id === CO_OWNER_ROLE_ID)).toBe(false);
  for (let i = 0; i < 2; i++) expect((await appoint(owner.cookie, co.uid, false)).status).toBe(200);
  for (const c of [tab, second]) {
    expect(await c.next('mroles')).toMatchObject({ uid: co.uid, roles: [] });
    c.ws.close();
  }
  expect((await change(co.cookie, '/theme', { theme: 'classic' })).status).toBe(403);
  expect((await change(co.cookie, '/festival', { mode: 'off' })).status).toBe(403);
  expect(await stub.setTheme(co.uid, 'classic')).toEqual({ ok: false });
  expect(await stub.setFestival(co.uid, 'off')).toEqual({ ok: false });
  expect(await stub.access(co.uid, { permission: 'kick' })).toMatchObject({ ok: false });
  const event = { actor: owner.uid, role: CO_OWNER_ROLE_ID, target: co.uid };
  expect(await stub.securityLog(owner.uid)).toMatchObject({
    entries: [{ ...event, action: 'role.revoke' }, { action: 'house.rename' }, { ...event, action: 'role.grant' }],
  });
});

it('keeps private channels, files, ownership, billing and role definitions outside the appointment', async () => {
  const { owner, co, path, name, stub, open, appoint, change } = await setup();
  const tab = await open(owner.cookie);
  await tab.next('welcome');
  tab.send({ t: 'ch.add', name: 'ห้องส่วนตัว', members: [owner.uid] });
  const privateRoom = (await tab.next('ch')).channel;
  expect((await appoint(owner.cookie, co.uid)).status).toBe(200);
  const guest = await open(co.cookie);
  expect((await guest.next('welcome')).channels?.some((c) => c.id === privateRoom.id)).toBe(false);
  expect(await stub.access(co.uid, { files: true })).toMatchObject({ ok: true, rooms: [], staff: false });
  for (const permission of PERMS) {
    const allowed = ['decor', 'build', 'tables', 'desk', 'kick', 'assign'].includes(permission);
    expect((await stub.access(co.uid, { permission })).ok).toBe(allowed);
  }
  const cookie = co.cookie;
  for (const route of ['security-log', 'subscription'])
    expect((await api(`${path}/${route}`, { cookie })).status).toBe(403);
  for (const [route, body] of [
    ['transfer', { to: owner.uid }],
    ['delete', { name }],
    ['roles', { name: 'ทดสอบ', color: '#4a4fe0', perms: ['assign'] }],
    ['roles/decorator/delete', {}],
    ['subscription', {}],
    ['line/link', {}],
    ['line/unlink', {}],
  ] as const)
    expect((await api(`${path}/${route}`, { cookie, body })).status).toBe(403);
  expect((await change(cookie, '', { name: 'บ้านใหม่' })).status).toBe(403);
  expect((await appoint(cookie, co.uid, false)).status).toBe(403);
  expect(await stub.setCoOwner(co.uid, co.uid, false)).toMatchObject({ code: 'owner_only' });
  guest.ws.close();
  tab.ws.close();
});

it('allows routine member management without passing on administrative power or targeting peers', async () => {
  const { owner, co, id, stub, join, appoint, give, kick, change } = await setup();
  const peer = await signup('ผู้ดูแล');
  const member = await signup('เพื่อน');
  await join(peer.cookie);
  await join(member.cookie);
  expect((await appoint(owner.cookie, co.uid)).status).toBe(200);
  const eject = await grant(owner.cookie, id, peer.uid, ['kick']);
  const assign = await grant(owner.cookie, id, peer.uid, ['assign']);
  const privateAccess = await grant(owner.cookie, id, co.uid, ['seeall']);
  expect((await stub.access(co.uid, { permission: 'seeall' })).ok).toBe(true);
  await grant(owner.cookie, id, peer.uid, [...PERMS], 'ครบ');
  expect((await change(peer.cookie, '/theme', { theme: 'forest' })).status).toBe(403);
  expect((await appoint(peer.cookie, member.uid)).status).toBe(403);
  expect((await give(peer.cookie, co.uid, DECORATOR_ROLE_ID)).status).toBe(403);
  expect((await kick(peer.cookie, co.uid)).status).toBe(403);
  expect((await appoint(owner.cookie, peer.uid)).status).toBe(200);
  expect((await appoint(co.cookie, member.uid)).status).toBe(403);
  expect((await kick(co.cookie, owner.uid)).status).toBe(403);
  expect((await kick(peer.cookie, co.uid)).status).toBe(403);
  expect((await give(peer.cookie, co.uid, DECORATOR_ROLE_ID)).status).toBe(403);
  for (const role of [eject, assign, privateAccess, 'helper']) {
    expect((await give(co.cookie, member.uid, role)).status).toBe(403);
    expect((await give(peer.cookie, member.uid, role)).status).toBe(403);
  }
  expect((await stub.access(member.uid, { permission: 'seeall' })).ok).toBe(false);
  expect((await give(co.cookie, member.uid, DECORATOR_ROLE_ID)).status).toBe(200);
  expect((await stub.access(member.uid, { permission: 'decor' })).ok).toBe(true);
  expect((await give(co.cookie, member.uid, DECORATOR_ROLE_ID, false)).status).toBe(200);
  expect((await kick(co.cookie, member.uid)).status).toBe(200);
  expect((await appoint(owner.cookie, member.uid)).status).toBe(404);
});

it('transfer clears every appointment, preserves ordinary roles and synchronizes connected members', async () => {
  const { owner, co, path, stub, join, open, appoint, give } = await setup();
  const other = await signup('อีกคน');
  await join(other.cookie);
  expect((await give(owner.cookie, other.uid, DECORATOR_ROLE_ID)).status).toBe(200);
  for (const target of [co, other]) expect((await appoint(owner.cookie, target.uid)).status).toBe(200);
  const tab = await open(other.cookie);
  const initial = await tab.next('welcome');
  expect(initial.memberRoles?.[other.uid]).toEqual([DECORATOR_ROLE_ID, CO_OWNER_ROLE_ID]);
  expect((await api(`${path}/transfer`, { cookie: owner.cookie, body: { to: co.uid } })).status).toBe(200);
  expect((await tab.next('mroles', (m) => m.uid === co.uid)).roles).toEqual([]);
  expect((await tab.next('mroles', (m) => m.uid === other.uid)).roles).toEqual([DECORATOR_ROLE_ID]);
  expect((await tab.next('role', (m) => m.uid === co.uid)).role).toBe('owner');
  expect((await tab.next('house')).house).toEqual({ ...initial.house, owner: co.uid });
  expect(await stub.setCoOwner(owner.uid, other.uid, true)).toMatchObject({ code: 'owner_only' });
  expect(await stub.setFestival(other.uid, 'cat')).toEqual({ ok: false });
  expect((await stub.access(other.uid, { permission: 'assign' })).ok).toBe(false);
  const fresh = await open(co.cookie);
  const welcome = await fresh.next('welcome');
  expect(welcome.memberRoles).toEqual({ [owner.uid]: ['helper'], [other.uid]: [DECORATOR_ROLE_ID] });
  expect(welcome.house.owner).toBe(co.uid);
  expect((await appoint(co.cookie, other.uid)).status).toBe(200);
  tab.ws.close();
  fresh.ws.close();
});

it('keeps legacy role changes separate and does not restore appointments on rejoining or erasure', async () => {
  const { owner, co, path, stub, join, open, appoint, give, kick } = await setup();
  expect((await appoint(owner.cookie, co.uid)).status).toBe(200);
  expect((await give(owner.cookie, co.uid, DECORATOR_ROLE_ID)).status).toBe(200);
  expect((await api(`${path}/members/${co.uid}/role`, { cookie: owner.cookie, body: { role: 'member' } })).status).toBe(
    200,
  );
  const tab = await open(owner.cookie);
  expect((await tab.next('welcome')).memberRoles?.[co.uid]).toEqual([CO_OWNER_ROLE_ID]);
  for (const route of ['leave', 'forget-me']) {
    expect((await api(`${path}/${route}`, { cookie: co.cookie, body: {} })).status).toBe(200);
    expect(await tab.next('mroles')).toMatchObject({ uid: co.uid, roles: [] });
    if (route === 'forget-me') expect(await stub.securityLog(owner.uid)).toEqual({ ok: true, entries: [] });
    await join(co.cookie);
    expect((await stub.access(co.uid, { appearance: true })).ok).toBe(false);
    expect((await appoint(owner.cookie, co.uid)).status).toBe(200);
    expect((await tab.next('mroles')).roles).toEqual([CO_OWNER_ROLE_ID]);
  }
  expect((await kick(owner.cookie, co.uid)).status).toBe(200);
  expect((await tab.next('mroles')).roles).toEqual([]);
  expect(await stub.setTheme(co.uid, 'forest')).toEqual({ ok: false });
  tab.ws.close();
});
