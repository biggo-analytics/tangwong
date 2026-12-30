import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DirectoryDO } from '../src/directory-do';
import { api, json, ORIGIN, signup } from './helpers';

const admin = { Authorization: 'Bearer admin-test-token-that-is-long-enough-0123456789' };
const directory = () => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));
/** A tiny JPEG-looking body made in code (the server checks the first bytes and the size, not the picture). */
const jpeg = (fill = 7, extra = 8) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(extra).fill(fill)]);
const file = (bytes: Uint8Array, type = 'image/jpeg') => new File([bytes], 'p.jpg', { type });
const newReport = async (cookie: string) =>
  (await json<{ id: string }>(api('/api/reports', { cookie, body: { category: 'bug', message: 'ข้อความเดิม' } }))).id;
const close = (id: string, images: File[], meta: unknown = { status: 'fixed', reply: 'แก้แล้ว' }) => {
  const form = new FormData();
  form.set('meta', typeof meta === 'string' ? meta : JSON.stringify(meta));
  for (const f of images) form.append('image', f);
  return SELF.fetch(`${ORIGIN}/api/admin/reports/${id}/close`, { method: 'POST', headers: admin, body: form });
};
const count = () =>
  runInDurableObject(
    directory(),
    (_o: DirectoryDO, state) =>
      state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM report_reply_images').one().n,
  );
const read = (cookie: string, id: string, n: number) =>
  SELF.fetch(`${ORIGIN}/api/reports/${id}/reply-images/${n}`, { headers: { Cookie: cookie } });

describe('pictures on the reply of a closed report', () => {
  beforeEach(async () => {
    await runInDurableObject(directory(), async (_o: DirectoryDO, state) => {
      for (const table of ['reports', 'report_images', 'report_outcomes', 'report_reply_images', 'report_erasure'])
        state.storage.sql.exec(`DELETE FROM ${table}`);
      await state.storage.deleteAlarm();
    });
  });

  it('closes with up to two pictures in one request; only the reporter reads them', async () => {
    const one = await signup('ผู้แจ้ง');
    const two = await signup('คนอื่น');
    const id = await newReport(one.cookie);
    expect((await close(id, [file(jpeg(1)), file(jpeg(2))])).status).toBe(200);
    expect(await count()).toBe(2);
    const list = await json<{ reports: { id: string; status: string; reply: string; replyImages: number }[] }>(
      api('/api/reports/mine', { cookie: one.cookie }),
    );
    expect(list.reports[0]).toMatchObject({ id, status: 'fixed', reply: 'แก้แล้ว', replyImages: 2 });
    const first = await read(one.cookie, id, 0);
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('image/jpeg');
    expect(first.headers.get('cache-control')).toContain('no-store');
    expect(first.headers.get('x-content-type-options')).toBe('nosniff');
    expect(first.headers.get('content-security-policy')).toContain('sandbox');
    expect(new Uint8Array(await first.arrayBuffer())[4]).toBe(1);
    expect((await read(one.cookie, id, 1)).status).toBe(200);
    expect((await read(one.cookie, id, 2)).status).toBe(404);
    expect((await read(two.cookie, id, 0)).status).toBe(404);
    expect((await SELF.fetch(`${ORIGIN}/api/reports/${id}/reply-images/0`)).status).toBe(401);
  });

  it('refuses more than two, a wrong type, a bad signature or a big picture, and leaves the report open', async () => {
    const { cookie } = await signup('ผู้แจ้ง');
    const id = await newReport(cookie);
    expect((await close(id, [file(jpeg()), file(jpeg()), file(jpeg())])).status).toBe(400);
    expect((await close(id, [file(jpeg(), 'image/png')])).status).toBe(400);
    expect((await close(id, [file(new Uint8Array([1, 2, 3, 4, 5]))])).status).toBe(400);
    expect((await close(id, [file(jpeg(1, 600_001))])).status).toBe(400);
    expect((await close(id, [file(jpeg(1, 700_000)), file(jpeg(2, 700_000))])).status).toBe(413);
    expect((await close(id, [file(jpeg())], 'not json')).status).toBe(400);
    expect((await close(id, [file(jpeg())], { status: 'nope' })).status).toBe(400);
    expect(await count()).toBe(0);
    expect((await directory().overview('')).pending).toBe(1);
    // the plain JSON closing still works, with no pictures
    expect((await api(`/api/admin/reports/${id}/close`, { headers: admin, body: { reply: 'ok' } })).status).toBe(200);
    const list = await json<{ reports: { replyImages: number }[] }>(api('/api/reports/mine', { cookie }));
    expect(list.reports[0]?.replyImages).toBe(0);
  });

  it('answers 404 for a report that does not exist and keeps nothing', async () => {
    expect((await close('abcdefghij012345', [file(jpeg())])).status).toBe(404);
    expect(await count()).toBe(0);
  });

  it('is erased after 30 days and by the reporter’s erasure', async () => {
    const one = await signup('ผู้แจ้ง');
    const two = await signup('อีกคน');
    const a = await newReport(one.cookie);
    const b = await newReport(two.cookie);
    await close(a, [file(jpeg())]);
    await close(b, [file(jpeg())]);
    expect(await count()).toBe(2);
    await runInDurableObject(directory(), (_o: DirectoryDO, state) => {
      state.storage.sql.exec('UPDATE report_outcomes SET created = 1 WHERE id = ?', a);
      state.storage.sql.exec('UPDATE report_reply_images SET created = 1 WHERE report_id = ?', a);
    });
    await runDurableObjectAlarm(directory());
    expect(await count()).toBe(1);
    expect((await read(two.cookie, b, 0)).status).toBe(200);
    expect((await api('/api/me/delete', { cookie: two.cookie, body: {} })).status).toBe(200);
    expect(await count()).toBe(0);
  });
});
