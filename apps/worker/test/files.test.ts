import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { MAX_FILE_BYTES, type SharedFile, type SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { FileDO } from '../src/file-do';
import { api, connect, inviteAndJoin, json, newHouse, ORIGIN, signup } from './helpers';

type M = SpaceServerMsg;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function upload(
  house: string,
  cookie: string,
  data: BodyInit,
  name: string,
  type = '',
  extra: Record<string, string> = {},
) {
  const q = new URLSearchParams({ name, type });
  return SELF.fetch(`${ORIGIN}/api/houses/${house}/files?${q}`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream', ...extra },
    body: data,
  });
}

describe('shared files', () => {
  it('uploads, announces in chat, serves safely and lists for members only', async () => {
    const a = await signup('แพรว');
    const b = await signup('บอย');
    const stranger = await signup('คนนอก');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');

    const res = await upload(house.id, a.cookie, PNG, 'รูปวง.png', 'image/png');
    expect(res.status).toBe(201);
    const { file } = (await res.json()) as { file: SharedFile };
    expect(file).toMatchObject({ name: 'รูปวง.png', type: 'image/png', size: PNG.length, by: 'แพรว', uid: a.uid });

    // everyone in the house sees the announcement, and it is kept in chat history
    expect((await cb.next('chat')).msg).toMatchObject({ text: 'รูปวง.png', file: { id: file.id } });
    const late = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    expect((await late.next('welcome')).chat.at(-1)?.file?.id).toBe(file.id);

    // images render inline with a locked-down CSP; ?dl forces a download
    const img = await api(`/api/houses/${house.id}/files/${file.id}`, { cookie: b.cookie });
    expect(img.status).toBe(200);
    expect(img.headers.get('Content-Type')).toBe('image/png');
    expect(img.headers.get('Content-Disposition')).toMatch(/^inline; filename\*=UTF-8''/);
    expect(img.headers.get('Content-Security-Policy')).toContain('sandbox');
    expect(img.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(img.headers.get('Cache-Control')).toContain('private');
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(PNG);
    const dl = await api(`/api/houses/${house.id}/files/${file.id}?dl=1`, { cookie: b.cookie });
    expect(dl.headers.get('Content-Disposition')).toMatch(/^attachment/);
    await dl.arrayBuffer();

    const list = await json<{ files: SharedFile[]; used: number }>(
      api(`/api/houses/${house.id}/files`, { cookie: b.cookie }),
    );
    expect(list.files.map((f) => f.id)).toEqual([file.id]);
    expect(list.used).toBe(PNG.length);

    expect((await api(`/api/houses/${house.id}/files/${file.id}`, { cookie: stranger.cookie })).status).toBe(403);
    expect((await upload(house.id, stranger.cookie, PNG, 'x.png')).status).toBe(403);
    expect((await api(`/api/houses/${house.id}/files/nope`, { cookie: a.cookie })).status).toBe(404);
  });

  it('serves HTML and SVG only as downloads', async () => {
    const a = await signup('แพรว');
    const house = await newHouse(a.cookie);
    for (const [name, type] of [
      ['page.html', 'text/html'],
      ['logo.svg', 'image/svg+xml'],
    ] as const) {
      const { file } = (await (await upload(house.id, a.cookie, '<script>alert(1)</script>', name, type)).json()) as {
        file: SharedFile;
      };
      const res = await api(`/api/houses/${house.id}/files/${file.id}`, { cookie: a.cookie });
      expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
      expect(res.headers.get('Content-Disposition')).toMatch(/^attachment/);
      await res.arrayBuffer();
    }
  });

  it('rejects cross-site, non-binary, empty, oversized and badly named uploads', async () => {
    const a = await signup('แพรว');
    const house = await newHouse(a.cookie);
    expect((await upload(house.id, a.cookie, PNG, 'a.png', '', { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await upload(house.id, a.cookie, PNG, 'a.png', '', { 'Content-Type': 'multipart/form-data' })).status).toBe(
      400,
    );
    expect((await upload(house.id, a.cookie, new Uint8Array(0), 'a.png')).status).toBe(400);
    expect((await upload(house.id, a.cookie, PNG, '../etc/passwd')).status).toBe(400);
    expect((await upload(house.id, a.cookie, PNG, '')).status).toBe(400);
    const big = await upload(house.id, a.cookie, new Uint8Array(MAX_FILE_BYTES + 1), 'big.bin');
    expect(big.status).toBe(413);
  });

  it('lets the uploader or staff delete, and removes the chat announcement', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('บอย');
    const c = await signup('ซี');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await ca.next('welcome');
    const { file } = (await (await upload(house.id, b.cookie, 'hello', 'note.txt', 'text/plain')).json()) as {
      file: SharedFile;
    };
    await ca.next('chat');
    expect((await api(`/api/houses/${house.id}/files/${file.id}/delete`, { body: {}, cookie: c.cookie })).status).toBe(
      403,
    );
    expect((await api(`/api/houses/${house.id}/files/${file.id}/delete`, { body: {}, cookie: a.cookie })).status).toBe(
      200,
    );
    expect((await ca.next('file.del')).ids).toEqual([file.id]);
    const again = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    expect((await again.next('welcome')).chat.some((m) => m.file)).toBe(false);
    expect((await api(`/api/houses/${house.id}/files/${file.id}`, { cookie: a.cookie })).status).toBe(404);
  });

  it('chunks large files and refuses an upload that would go over the quota, deleting nothing', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('quota-test'));
    const blob = (n: number, fill: number) => new Uint8Array(n).fill(fill).buffer;
    const base = { uid: 'u1', by: 'x', type: 'application/octet-stream' };
    const big = await stub.put({ ...base, name: 'big', data: blob(2_500_000, 7) });
    if ('error' in big) throw new Error(big.error);
    const got = await stub.get(big.file.id);
    expect(got?.data.byteLength).toBe(2_500_000);
    expect(new Uint8Array(got!.data)[2_499_999]).toBe(7);
    await runInDurableObject(stub, (_o: FileDO, state) => {
      expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM chunks').one().n).toBe(3);
    });
    const old = await stub.put({ ...base, name: 'old', data: blob(10, 1) }, { now: Date.now() - 400 * 86_400_000 });
    if ('error' in old) throw new Error(old.error);
    // 3.4 MB would hold the two files but not a third of 1 MB: refused, and nothing is deleted
    expect(await stub.put({ ...base, name: 'b', data: blob(1_000_000, 2) }, { quota: 3_400_000 })).toEqual({
      error: 'quota_full',
    });
    expect((await stub.list()).files.map((f) => f.name).sort()).toEqual(['big', 'old']);
    expect((await stub.get(big.file.id))?.data.byteLength).toBe(2_500_000);
    // room for it once the quota allows
    const ok = await stub.put({ ...base, name: 'b', data: blob(1_000_000, 2) }, { quota: 3_600_000 });
    expect('file' in ok).toBe(true);
  });

  it('never removes a file because of its age: a year-old file stays while the quota holds', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('keep-test'));
    const blob = (n: number, fill: number) => new Uint8Array(n).fill(fill).buffer;
    const base = { uid: 'u1', by: 'x', type: 'application/octet-stream' };
    const old = await stub.put({ ...base, name: 'old', data: blob(10, 1) }, { now: Date.now() - 400 * 86_400_000 });
    const fresh = await stub.put({ ...base, name: 'new', data: blob(10, 2) });
    if ('error' in old || 'error' in fresh) throw new Error('put failed');
    expect((await stub.list()).files.map((f) => f.name).sort()).toEqual(['new', 'old']);
    expect((await stub.get(old.file.id))?.data.byteLength).toBe(10);
  });

  it('keeps taking a 10 MB upload right up to the quota, and refuses by one byte', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('cap-test'));
    const base = { uid: 'u1', by: 'x', type: 'application/octet-stream' };
    const ten = new Uint8Array(MAX_FILE_BYTES).fill(5).buffer;
    const quota = 25 * 1024 * 1024;
    const first = await stub.put({ ...base, name: '1', data: ten }, { quota });
    const second = await stub.put({ ...base, name: '2', data: ten }, { quota });
    expect('file' in first && 'file' in second).toBe(true);
    // 5 MB left: a 10 MB file does not fit and nothing is removed; a file of exactly what is left does
    expect(await stub.put({ ...base, name: '3', data: ten }, { quota })).toEqual({ error: 'quota_full' });
    expect((await stub.list()).files).toHaveLength(2);
    const left = quota - 2 * MAX_FILE_BYTES;
    expect('file' in (await stub.put({ ...base, name: '4', data: new Uint8Array(left).buffer }, { quota }))).toBe(true);
    expect(await stub.put({ ...base, name: '5', data: new Uint8Array(1).buffer }, { quota })).toEqual({
      error: 'quota_full',
    });
    expect((await stub.get((await stub.list()).files[0]!.id))?.data.byteLength).toBeGreaterThan(0);
  });
});
