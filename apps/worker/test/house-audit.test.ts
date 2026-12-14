import { env, runInDurableObject } from 'cloudflare:test';
import { type AuditEntry, HELPER_ROLE_ID, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import {
  AUDIT_LIMIT,
  AUDIT_RETENTION_MS,
  dailyVisitors,
  recentChanges,
  recordChange,
  recordVisit,
} from '../src/house-audit';
import type { SpaceDO } from '../src/space-do';
import { api, connect, grant, inviteAndJoin, newHouse, signup } from './helpers';

async function setup() {
  const owner = await signup('เจ้าของ');
  const guest = await signup('กิ่ง');
  const { id } = await newHouse(owner.cookie);
  await inviteAndJoin(owner.cookie, guest.cookie, id);
  const log = (cookie: string) => api(`/api/houses/${id}/security-log`, { cookie });
  const stub = env.SPACE.get(env.SPACE.idFromName(id));
  return { owner, guest, id, stub, log };
}

it('restricts the security log to the current owner, records successful changes once, and erases both sides of a transfer', async () => {
  const { owner, guest, id, stub, log } = await setup();
  expect((await log('')).status).toBe(401);
  const role = await grant(owner.cookie, id, guest.uid, ['seeall', 'kick'], 'private role name');
  expect((await log(guest.cookie)).status).toBe(403);
  expect(await stub.securityLog(guest.uid)).toMatchObject({ ok: false });
  expect(await stub.setMemberRole(owner.uid, guest.uid, role, true)).toMatchObject({ ok: true });
  expect(await stub.rename(guest.uid, 'rejected')).toMatchObject({ ok: false });
  expect(await stub.rename(owner.uid, 'private name')).toMatchObject({ ok: true });
  expect(await stub.transfer(owner.uid, guest.uid)).toMatchObject({ ok: true });
  expect((await log(owner.cookie)).status).toBe(403);
  const r = await log(guest.cookie);
  expect(r.status).toBe(200);
  expect(r.headers.get('Cache-Control')).toContain('no-store');
  const { entries } = await r.json<{ entries: AuditEntry[] }>();
  expect(entries.map((e) => e.action)).toEqual(['house.transfer', 'house.rename', 'role.grant', 'role.create']);
  expect(entries[2]).toMatchObject({ actor: owner.uid, target: guest.uid, role });
  expect(JSON.stringify(entries)).not.toContain('private');
  expect(await stub.forget(owner.uid)).toMatchObject({ ok: true });
  expect(await stub.securityLog(guest.uid)).toEqual({ ok: true, entries: [] });
});

it('expires idle history on the shared alarm and bounds storage even when records share a timestamp', async () => {
  const { owner, guest, stub } = await setup();
  await stub.setMemberRole(owner.uid, guest.uid, HELPER_ROLE_ID, true);
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const now = Date.now();
    const [first] = recentChanges(sql, now);
    expect(await state.storage.getAlarm()).toBe(first!.at + AUDIT_RETENTION_MS);
    for (let i = 0; i < AUDIT_LIMIT; i++) recordChange(sql, { action: 'house.rename', actor: owner.uid }, now);
    const entries = recentChanges(sql, now);
    expect(entries).toHaveLength(AUDIT_LIMIT);
    expect(entries.at(-1)!.id).toBe(first!.id + 1);
    expect(recentChanges(sql, now + AUDIT_RETENTION_MS)).toEqual([]);
    sql.exec('UPDATE house_audit SET at=?', now - AUDIT_RETENTION_MS);
    await o.alarm();
    expect(sql.exec('SELECT id FROM house_audit').toArray()).toEqual([]);
  });
});

it('counts UTC entries separately from live tabs, drops queued messages from kicked members, and honors erasure', async () => {
  const { owner, guest, id, stub } = await setup();
  const open = (cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
  const tabs = await Promise.all([open(guest.cookie), open(guest.cookie), open(owner.cookie)]);
  try {
    await Promise.all(tabs.map((t) => t.next('welcome')));
    const stats = await stub.adminInfo();
    expect(stats).toMatchObject({ daily: 2, online: 3, onlineUsers: 2 });
    expect(stats!.storageBytes).toBeGreaterThan(0);
    await runInDurableObject(stub, async (o: SpaceDO, state) => {
      const ws = state.getWebSockets(`uid:${guest.uid}`)[0]!;
      expect(await o.remove(owner.uid, guest.uid, true)).toEqual({ ok: true });
      await o.webSocketMessage(ws, JSON.stringify({ v: 1, t: 'chat', scope: 'all', text: 'ignored' }));
      expect(state.storage.sql.exec('SELECT uid FROM chat').toArray()).toEqual([]);
    });
    expect(await stub.securityLog(owner.uid)).toMatchObject({
      entries: [{ action: 'member.kick', target: guest.uid }],
    });
    expect(await stub.adminForget(guest.uid)).toEqual({ ok: true });
    expect(await stub.securityLog(owner.uid)).toEqual({ ok: true, entries: [] });
    expect(await stub.adminInfo()).toMatchObject({ daily: 1, onlineUsers: 1 });
    await runInDurableObject(stub, (_o: SpaceDO, state) => {
      const sql = state.storage.sql;
      const tomorrow = Date.now() + 86_400_000;
      expect(dailyVisitors(sql, tomorrow)).toBe(0);
      recordVisit(sql, guest.uid, tomorrow);
      expect(sql.exec('SELECT uid FROM house_visit').toArray()).toEqual([{ uid: guest.uid }]);
    });
  } finally {
    for (const tab of tabs) tab.ws.close();
  }
});

it('refreshes room visibility on all tabs when transferring a house without a helper role', async () => {
  const { owner, guest, id, stub } = await setup();
  expect(await stub.deleteRole(owner.uid, HELPER_ROLE_ID)).toEqual({ ok: true });
  const room = await runInDurableObject(
    stub,
    (_o: SpaceDO, state) =>
      state.storage.sql
        .exec<{ id: number }>(
          "INSERT INTO channels(name,members,by,at) VALUES ('private','[]',?,?) RETURNING id",
          owner.uid,
          Date.now(),
        )
        .one().id,
  );
  const open = (cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
  const [a, b, c] = await Promise.all([open(owner.cookie), open(guest.cookie), open(guest.cookie)]);
  try {
    expect((await a.next('welcome')).channels).toHaveLength(1);
    expect((await b.next('welcome')).channels).toHaveLength(0);
    expect((await c.next('welcome')).channels).toHaveLength(0);
    expect(await stub.transfer(owner.uid, guest.uid)).toEqual({ ok: true });
    expect((await a.next('ch.gone')).id).toBe(room);
    expect((await b.next('ch')).channel.id).toBe(room);
    expect((await c.next('ch')).channel.id).toBe(room);
  } finally {
    for (const tab of [a, b, c]) tab.ws.close();
  }
});
