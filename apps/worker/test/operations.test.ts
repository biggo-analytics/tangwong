import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DirectoryDO } from '../src/directory-do';
import { api, json, newHouse, signup } from './helpers';

const headers = { Authorization: 'Bearer admin-test-token-that-is-long-enough-0123456789' };
const overview = '/api/admin/overview';
const flags = '/api/admin/features';
const path = '/api/reports';
const report = { category: 'bug', message: '  ช่วยตรวจสอบหน้าจอ  ' };
const directory = () => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));
const set = (name: string, enabled: boolean) => api(flags, { headers, body: { name, enabled } });
describe('private operator controls', () => {
  beforeEach(async () => {
    await runInDurableObject(directory(), async (_o: DirectoryDO, state) => {
      for (const table of ['reports', 'houses', 'disabled', 'report_erasure'])
        state.storage.sql.exec(`DELETE FROM ${table}`);
      await state.storage.deleteAlarm();
    });
  });
  it('requires a distinct admin bearer token and checks pagination and feature names', async () => {
    const { cookie } = await signup('สมาชิก');
    expect((await api(overview, { cookie })).status).toBe(401);
    expect((await api(flags, { cookie, body: { name: 'reports', enabled: false } })).status).toBe(401);
    expect((await api('/api/admin/reports/bad/close', { cookie, body: {} })).status).toBe(401);
    expect((await api(`${overview}?after=bad`, { headers })).status).toBe(400);
    expect((await set('not-a-flag', true)).status).toBe(400);
    expect((await api(path, { body: report })).status).toBe(401);
    for (const body of [
      { ...report, message: ' ' },
      { ...report, category: 'other' },
      { ...report, message: 'x'.repeat(601) },
      { ...report, uid: 'other' },
    ]) {
      expect((await api(path, { cookie, body })).status).toBe(400);
    }
  });
  it('pauses and resumes creation and reporting, keeping existing houses available', async () => {
    const { cookie, uid } = await signup('เจ้าของ');
    for (const name of ['newHouses', 'reports', 'musicSearch']) expect((await set(name, false)).status).toBe(200);
    expect((await api('/api/houses', { cookie, body: { name: 'บ้านใหม่' } })).status).toBe(503);
    expect((await api(path, { cookie, body: report })).status).toBe(503);
    expect(await json(api(overview, { headers }))).toMatchObject({
      total: 0,
      flags: { newHouses: false, reports: false, musicSearch: false },
    });
    await set('newHouses', true);
    const house = await newHouse(cookie);
    await set('newHouses', false);
    expect((await api(`/api/houses/${house.id}`, { cookie })).status).toBe(200);
    await set('reports', true);
    const res = await api(path, { cookie, body: report });
    expect(res.status).toBe(201);
    const { id } = await json<{ id: string }>(res);
    const overviewRes = await api(overview, { headers });
    expect(overviewRes.headers.get('cache-control')).toContain('no-store');
    const result = await json(overviewRes);
    expect(result).toMatchObject({
      total: 1,
      houses: [{ id: house.id, online: 0, onlineUsers: 0 }],
      pending: 1,
      reports: [{ id, message: report.message.trim(), category: report.category }],
    });
    expect(JSON.stringify(result)).not.toContain(uid);
    expect(JSON.stringify(result)).not.toContain('sender');
    const close = () => api(`/api/admin/reports/${id}/close`, { headers, body: {} });
    expect((await close()).status).toBe(200);
    expect((await close()).status).toBe(404);
    expect((await api('/api/admin/reports/bad/close', { headers, body: {} })).status).toBe(404);
    expect((await directory().overview('')).pending).toBe(0);
  });
  it('isolates reporters, enforces a rolling limit and erases their reports with the account', async () => {
    const { cookie } = await signup('คนหนึ่ง');
    for (let i = 0; i < 5; i++) expect((await api(path, { cookie, body: report })).status).toBe(201);
    expect((await api(path, { cookie, body: report })).status).toBe(429);
    const other = await signup('คนสอง');
    expect((await api(path, { cookie: other.cookie, body: report })).status).toBe(201);
    expect((await api('/api/me/delete', { cookie, body: {} })).status).toBe(200);
    expect((await directory().overview('')).pending).toBe(1);
  });
  it('expires old submissions, re-arms the alarm and caps the operator page', async () => {
    const dir = directory();
    for (let i = 0; i < 27; i++) await dir.report(String(i), String(i), 'bug', 'msg', Date.now());
    await runInDurableObject(dir, (_o: DirectoryDO, state) => {
      state.storage.sql.exec("UPDATE reports SET created = 1 WHERE id = '0'");
    });
    expect((await dir.overview('')).pending).toBe(26);
    expect((await dir.overview('')).reports).toHaveLength(25);
    expect(await runDurableObjectAlarm(dir)).toBe(true);
    await runInDurableObject(dir, async (_o: DirectoryDO, state) => {
      expect(state.storage.sql.exec('SELECT COUNT(*) n FROM reports').one().n).toBe(26);
      expect(await state.storage.getAlarm()).toBeGreaterThan(Date.now());
      state.storage.sql.exec('UPDATE reports SET created=1');
    });
    expect(await runDurableObjectAlarm(dir)).toBe(true);
    expect((await dir.overview('')).pending).toBe(0);
  });
  it('rejects delayed writes after administrator erasure and expires opaque erasure markers', async () => {
    const { uid, cookie } = await signup('ผู้แจ้ง');
    const dir = directory();
    const receivedAt = Date.now();
    expect((await api(path, { cookie, body: report })).status).toBe(201);
    const sender = await runInDurableObject(
      dir,
      (_o: DirectoryDO, state) => state.storage.sql.exec<{ sender: string }>('SELECT sender FROM reports').one().sender,
    );
    expect((await api(`/api/admin/accounts/${uid}/forget`, { body: {}, headers })).status).toBe(200);
    expect(await dir.report('delay', sender, 'privacy', 'omit', receivedAt)).toBe('erased');
    expect((await dir.overview('')).pending).toBe(0);
    await runInDurableObject(dir, (_o: DirectoryDO, state) => {
      state.storage.sql.exec('UPDATE report_erasure SET expires=1');
    });
    expect(await runDurableObjectAlarm(dir)).toBe(true);
    expect(await dir.report('late', sender, 'bug', 'ignore', 1)).toBe('erased');
    await runInDurableObject(dir, (_o: DirectoryDO, state) => {
      expect(state.storage.sql.exec('SELECT COUNT(*) n FROM report_erasure').one().n).toBe(0);
    });
  });
  it('advances past stale entries even for a page without live house data', async () => {
    const dir = directory();
    for (let i = 0; i < 21; i++) await dir.touch({ id: `abcdef00${10 + i}`, created: 1, active: 2, name: 'stale' });
    const page = await dir.overview('');
    expect(page.ids).toHaveLength(20);
    expect(page.next).toBe('abcdef0029');
    expect(await dir.overview(page.next!)).toMatchObject({ ids: ['abcdef0030'], next: null, total: 21 });
    expect(await json(api(overview, { headers }))).toMatchObject({
      houses: [],
      unavailable: page.ids,
      next: 'abcdef0029',
    });
  });
});
