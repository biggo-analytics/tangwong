import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DirectoryDO } from '../src/directory-do';
import { api, json, ORIGIN, signup } from './helpers';

const admin = { Authorization: 'Bearer admin-test-token-that-is-long-enough-0123456789' };
const directory = () => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));
/** A tiny JPEG-looking body made in code (the server checks the first bytes and the size, not the picture). */
const jpeg = (extra = 8, fill = 7) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(extra).fill(fill)]);
const put = (cookie: string | undefined, id: string, body: Uint8Array | string, type = 'image/jpeg') =>
  SELF.fetch(`${ORIGIN}/api/reports/${id}/images`, {
    method: 'PUT',
    headers: { 'Content-Type': type, Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) },
    body,
  });
const newReport = async (cookie: string, category = 'idea') =>
  (await json<{ id: string }>(api('/api/reports', { cookie, body: { category, message: 'อยากได้ปุ่มใหม่' } }))).id;
const countImages = () =>
  runInDurableObject(
    directory(),
    (_o: DirectoryDO, state) => state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM report_images').one().n,
  );

describe('pictures on a report', () => {
  beforeEach(async () => {
    await runInDurableObject(directory(), async (_o: DirectoryDO, state) => {
      for (const table of ['report_images', 'reports', 'report_erasure'])
        state.storage.sql.exec(`DELETE FROM ${table}`);
      await state.storage.deleteAlarm();
    });
  });

  it('takes the new category, up to three pictures, and shows the operator a count and the bytes', async () => {
    const { cookie } = await signup('ผู้แจ้ง');
    const id = await newReport(cookie);
    for (let i = 0; i < 3; i++) expect((await put(cookie, id, jpeg(8, i + 1))).status).toBe(201);
    expect((await put(cookie, id, jpeg())).status).toBe(429);
    expect(await countImages()).toBe(3);

    const seen = await json<{ reports: { id: string; category: string; images: number }[] }>(
      api('/api/admin/overview', { headers: admin }),
    );
    expect(seen.reports).toMatchObject([{ id, category: 'idea', images: 3 }]);
    const res = await api(`/api/admin/reports/${id}/images/1`, { headers: admin });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
    expect([...new Uint8Array(await res.arrayBuffer())].slice(4)).toEqual(new Array(8).fill(2));
    expect((await api(`/api/admin/reports/${id}/images/3`, { headers: admin })).status).toBe(404);
  });

  it('keeps pictures for the sender and the operator only, and checks what is sent', async () => {
    const { cookie } = await signup('คนแรก');
    const other = await signup('คนสอง');
    const id = await newReport(cookie);
    expect((await put(undefined, id, jpeg())).status).toBe(401);
    expect((await put(other.cookie, id, jpeg())).status).toBe(404);
    expect((await put(cookie, 'nope', jpeg())).status).toBe(400);
    expect((await put(cookie, 'abcdefghij012345', jpeg())).status).toBe(404);
    expect((await put(cookie, id, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]), 'image/png')).status).toBe(400);
    expect((await put(cookie, id, jpeg(600_000))).status).toBe(413);
    expect((await put(cookie, id, new Uint8Array())).status).toBe(400);
    expect(await countImages()).toBe(0);
    // a member, not the operator, cannot read one
    expect((await put(cookie, id, jpeg())).status).toBe(201);
    expect((await api(`/api/admin/reports/${id}/images/0`, { cookie })).status).toBe(401);
    expect((await api(`/api/admin/reports/${id}/images/0`)).status).toBe(401);
  });

  it('stops taking pictures while reports are paused, and sweeps a picture left without its report', async () => {
    const { cookie } = await signup('ผู้แจ้ง');
    const id = await newReport(cookie);
    await api('/api/admin/features', { headers: admin, body: { name: 'reports', enabled: false } });
    expect((await put(cookie, id, jpeg())).status).toBe(503);
    await api('/api/admin/features', { headers: admin, body: { name: 'reports', enabled: true } });
    expect((await put(cookie, id, jpeg())).status).toBe(201);
    await runInDurableObject(directory(), (_o: DirectoryDO, state) => {
      state.storage.sql.exec('DELETE FROM reports');
      state.storage.sql.exec('UPDATE report_images SET created = 1');
    });
    expect(await runDurableObjectAlarm(directory())).toBe(true);
    expect(await countImages()).toBe(0);
  });

  it('removes the pictures with the report: closed, erased with the account, or after 30 days', async () => {
    const a = await signup('ปิดเรื่อง');
    const closed = await newReport(a.cookie);
    await put(a.cookie, closed, jpeg());
    expect((await api(`/api/admin/reports/${closed}/close`, { headers: admin, body: {} })).status).toBe(200);
    expect(await countImages()).toBe(0);

    const b = await signup('ลบบัญชี');
    const gone = await newReport(b.cookie);
    await put(b.cookie, gone, jpeg());
    expect(await countImages()).toBe(1);
    expect((await api('/api/me/delete', { cookie: b.cookie, body: {} })).status).toBe(200);
    expect(await countImages()).toBe(0);

    const c = await signup('หมดอายุ');
    const old = await newReport(c.cookie);
    await put(c.cookie, old, jpeg());
    await runInDurableObject(directory(), (_o: DirectoryDO, state) => {
      state.storage.sql.exec('UPDATE report_images SET created = 1');
      state.storage.sql.exec('UPDATE reports SET created = 1');
    });
    expect(await runDurableObjectAlarm(directory())).toBe(true);
    expect(await countImages()).toBe(0);
  });
});
