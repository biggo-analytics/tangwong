import { env, runInDurableObject, SELF } from 'cloudflare:test';
import type { SubscriptionView } from '@tangwong/protocol/plans';
import { expect, it } from 'vitest';
import { enrollHouse } from '../src/subscriptions';
import { api, inviteAndJoin, json, newHouse, ORIGIN, signup } from './helpers';

const enroll = { action: 'enroll', revision: 0 };
const offer = { plan: 'team', addons: [], cycle: 'month' };

async function fixture(managed = true) {
  const owner = await signup('เจ้าของ');
  const { id } = await newHouse(owner.cookie);
  // Seed the creation-time state directly. No HTTP action can convert an existing house.
  if (managed)
    await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_, state) => enrollHouse(state.storage.sql));
  const root = `/api/houses/${id}`;
  const path = `${root}/subscription`;
  const operator = `/api/admin/houses/${id}/subscription`;
  const headers = { Authorization: `Bearer ${(env as Env).ADMIN_TOKEN}` };
  const manage = (body?: unknown) => api(operator, { body, headers });
  const view = (body?: unknown) => api(path, { cookie: owner.cookie, body });
  return { owner, id, root, path, operator, manage, view };
}

async function read(response: Promise<Response>) {
  const result = await response;
  expect(result.status).toBe(200);
  expect(result.headers.get('Cache-Control')).toBe('no-store');
  return json<SubscriptionView>(result);
}

it('separates room administrators, house owners and operators, including requests from other sites', async () => {
  const { owner, id, root, path, operator, manage, view } = await fixture(false);
  const member = await signup('ผู้ดูแลห้อง');
  await inviteAndJoin(owner.cookie, member.cookie, id);
  expect(
    (
      await api(`${root}/team/meet`, {
        cookie: owner.cookie,
        body: { revision: 0, action: { kind: 'access', uid: member.uid, role: 'admin' } },
      })
    ).status,
  ).toBe(200);
  expect((await api(path)).status).toBe(401);
  expect((await api(path, { cookie: member.cookie })).status).toBe(403);
  const trial = { action: 'trial', revision: 0 };
  expect((await api(path, { cookie: member.cookie, body: trial })).status).toBe(403);
  expect((await api(path, { cookie: owner.cookie, body: trial, origin: 'https://other.test' })).status).toBe(403);
  expect((await api(operator, { cookie: owner.cookie, body: enroll })).status).toBe(401);
  expect((await view(enroll)).status).toBe(400);
  expect((await manage(trial)).status).toBe(400);
  expect((await view(trial)).status).toBe(403);
  expect(await read(view())).toMatchObject({ managed: false, revision: 0 });
  expect((await manage(enroll)).status).toBe(400);
  expect(
    (await manage({ action: 'approve', id: crypto.randomUUID(), revision: 0, amount: 790, promo: false })).status,
  ).toBe(403);
  expect(await read(manage())).toMatchObject({ managed: false, revision: 0, usage: { members: 2, rooms: 0 } });
  expect((await view({ ...trial, revision: 1, amount: 1 })).status).toBe(400);
});

it('prices requests on the server and rejects altered totals, wrong orders and repeated approvals', async () => {
  const { owner, root, manage, view } = await fixture();
  const { revision } = await read(manage());
  const request = { action: 'request', offer, revision };
  expect((await view({ ...request, offer: { ...offer, total: 1 } })).status).toBe(400);
  const waiting = await read(view(request));
  expect(waiting).toMatchObject({ current: { plan: 'free' }, pending: { offer: { plan: 'team', total: 790 } } });
  const approve = {
    action: 'approve',
    id: waiting.pending!.id,
    revision: waiting.revision,
    amount: 790,
    promo: false,
  };
  expect((await view(approve)).status).toBe(400);
  expect((await manage({ ...approve, amount: 1 })).status).toBe(400);
  expect((await manage({ ...approve, id: crypto.randomUUID() })).status).toBe(409);
  expect((await view({ action: 'cancel', revision })).status).toBe(409);
  expect((await read(manage())).pending).toEqual(waiting.pending);
  const team = (enabled: string[]) =>
    api(`${root}/team/meet`, {
      cookie: owner.cookie,
      body: { revision: 0, action: { kind: 'configure', name: 'ทดสอบ', enabled } },
    });
  expect((await team(['work', 'trello'])).status).toBe(403);
  const approved = await read(manage(approve));
  expect(approved.current).toMatchObject({ plan: 'team', members: 50, rooms: 5 });
  expect(approved.pending).toBeUndefined();
  expect((await manage(approve)).status).toBe(409);
  expect((await team(['work', 'trello'])).status).toBe(200);
  const active = await read(view());
  expect(active.usage.rooms).toBe(1);
  expect(active.history.filter((e) => e.kind === 'approve')).toHaveLength(1);
});

it('cancels a pending request when ownership changes', async () => {
  const { owner, id, root, path, manage, view } = await fixture();
  const next = await signup('เจ้าของใหม่');
  await inviteAndJoin(owner.cookie, next.cookie, id);
  const { revision } = await read(manage());
  const pending = await read(view({ action: 'request', offer, revision }));
  expect((await api(`${root}/transfer`, { cookie: owner.cookie, body: { to: next.uid } })).status).toBe(200);
  expect((await view()).status).toBe(403);
  const current = await read(api(path, { cookie: next.cookie }));
  expect(current.pending).toBeUndefined();
  expect(current.history[0]?.kind).toBe('cancel');
  expect(
    (
      await manage({
        action: 'approve',
        revision: pending.revision,
        id: pending.pending!.id,
        amount: 790,
        promo: false,
      })
    ).status,
  ).toBe(409);
});

it('serializes competing invites for the eighth seat, retains existing members and admits the ninth after a trial', async () => {
  const { owner, root, manage, view } = await fixture();
  const { revision } = await read(manage());
  const invite = await json<{ invite: string }>(api(`${root}/invite`, { cookie: owner.cookie, body: {} }));
  const join = (cookie: string) => api(`${root}/join`, { cookie, body: { invite: invite.invite } });
  for (let n = 1; n <= 6; n++) expect((await join((await signup(`สมาชิก${n}`)).cookie)).status).toBe(200);
  const users = [await signup('คนแรก'), await signup('คนถัดไป')];
  const results = await Promise.all(users.map((u) => join(u.cookie)));
  expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
  const rejected = results.findIndex((r) => r.status === 403);
  expect(await json(results[rejected]!)).toEqual({ error: 'plan_members_full' });
  expect((await read(view())).usage.members).toBe(8);
  expect((await join(users[1 - rejected]!.cookie)).status).toBe(200);
  const trial = await read(view({ action: 'trial', revision }));
  expect(trial).toMatchObject({ trial: true, current: { plan: 'lite', members: 25 } });
  expect((await join(users[rejected]!.cookie)).status).toBe(200);
  expect((await read(view())).usage.members).toBe(9);
});

it('checks the current file ledger when changing plans and enforces quota on uploads', async () => {
  const { owner, root, id, manage, view } = await fixture();
  const files = env.FILES.get(env.FILES.idFromName(id));
  // Model a nearly full house without allocating a 100 MB upload.
  const usage = (bytes: number) =>
    runInDurableObject(files, (_, state) => {
      state.storage.sql.exec('UPDATE file_usage SET used=?', bytes);
    });
  await usage(500_000_001);
  expect((await view({ action: 'trial', revision: 1 })).status).toBe(409);
  await usage(99_999_999);
  const free = await read(manage());
  expect(free.usage.bytes).toBe(99_999_999);
  const upload = () =>
    SELF.fetch(`${ORIGIN}${root}/files?name=test.txt`, {
      method: 'POST',
      headers: { Cookie: owner.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array([1]),
    });
  expect((await upload()).status).toBe(201);
  const rejected = await upload();
  expect(rejected.status).toBe(409);
  expect(await json(rejected)).toEqual({ error: 'quota_full' });
  expect(await json(api(`${root}/files`, { cookie: owner.cookie }))).toMatchObject({
    quota: 100_000_000,
    used: 100_000_000,
  });
  await read(view({ action: 'trial', revision: free.revision }));
  expect((await upload()).status).toBe(201);
  expect((await read(view())).usage.bytes).toBe(100_000_001);
});

it('bounds the introductory allocation globally even for simultaneous enrollments', async () => {
  const dir = env.DIRECTORY.get(env.DIRECTORY.idFromName(crypto.randomUUID()));
  const slots = await Promise.all(Array.from({ length: 28 }, () => dir.takeIntroSlot()));
  expect(slots.filter(Boolean)).toHaveLength(25);
  expect(await dir.takeIntroSlot()).toBe(false);
});
