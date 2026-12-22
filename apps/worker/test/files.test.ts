import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { MAX_FILE_BYTES, type SharedFile, type SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { FileDO } from '../src/file-do';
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

  it('checks raster signatures before announcing an image, including compatible AVIF brands', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('image-checks'));
    const enc = new TextEncoder();
    for (const [type, data] of [
      ['image/jpeg', new Uint8Array([0xff, 0xd8, 0xff])],
      ['image/gif', enc.encode('GIF89a')],
      ['image/webp', enc.encode('RIFF1234WEBP')],
      ['image/avif', enc.encode('\0\0\0\x14ftypmif1\0\0\0\0avif')],
    ] as const) {
      const stored = await stub.put({ uid: 'u', by: 'x', name: 'test', type, data: data.slice().buffer });
      expect(stored).toMatchObject({ file: { type } });
    }
    const stored = await stub.put({ uid: 'u', by: 'x', name: 'claim', type: 'image/jpeg', data: PNG.buffer });
    if ('error' in stored) throw new Error(stored.error);
    expect(stored.file.type).toBe('application/octet-stream');
    await runInDurableObject(stub, (_object, state) => {
      state.storage.sql.exec("UPDATE files SET type = 'image/jpeg' WHERE id = ?", stored.file.id);
    });
    for (const meta of [true, false]) {
      expect((await stub.get(stored.file.id, [], meta))?.file.type).toBe('application/octet-stream');
    }
  });

  it('serves HTML, SVG and mislabeled images only as downloads', async () => {
    const a = await signup('แพรว');
    const house = await newHouse(a.cookie);
    for (const [name, type] of [
      ['page.html', 'text/html'],
      ['logo.svg', 'image/svg+xml'],
      ['claimed.png', 'image/png'],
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
    for (const name of ['.', '..', 'fake\u202epng.exe', 'fake\u2066name']) {
      expect((await upload(house.id, a.cookie, PNG, name)).status).toBe(400);
    }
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

  it('checks visibility before returning metadata or bytes, and applies the list limit after room filtering', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('file-visibility'));
    const put = async (ch: number, now: number) => {
      const r = await stub.put({ uid: 'u', by: 'x', name: 'a.png', type: 'image/png', data: PNG.buffer, ch }, { now });
      if ('error' in r) throw new Error(r.error);
      return r.file;
    };
    const common = await put(0, 10);
    const own = await put(2, 20);
    const other = await put(3, 30);
    expect(await stub.get(own.id, [], true)).toBeNull();
    expect(await stub.get(own.id, [3])).toBeNull();
    expect(await stub.get(own.id, [2], true)).toEqual({ file: own, data: null });
    expect(await stub.get(own.id, null, true)).toEqual({ file: own, data: null });
    expect(await stub.get(own.id, [2])).toEqual({ file: own, data: PNG.buffer });
    expect(await stub.list(1, [2])).toEqual({ files: [own], used: 3 * PNG.length });
    expect((await stub.list(2, [2])).files).toEqual([own, common]);
    expect((await stub.list(1)).files).toEqual([common]);
    expect((await stub.list(1, null)).files).toEqual([other]);
    expect((await stub.list(0, null)).files).toEqual([]);
  });

  it('counts existing files once, keeps quota consistent across erasure and wipe, and preserves legacy file bytes', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('files-before-channels'));
    await runInDurableObject(stub, (_o: FileDO, state) => {
      // This house predates the room column and the quota counter. Exercise a further cold start too.
      const sql = state.storage.sql;
      sql.exec(`DROP TABLE files;
        DROP TABLE file_usage;
        CREATE TABLE files(id TEXT PRIMARY KEY, uid TEXT, by TEXT, name TEXT, type TEXT, size INTEGER, at INTEGER);
        INSERT INTO files VALUES('legacy', 'u1', 'x', 'old.png', 'image/png', ${PNG.length}, 0);`);
      sql.exec("INSERT INTO chunks VALUES('legacy', 0, ?)", PNG.buffer);
      new FileDO(state, env);
      new FileDO(state, env);
    });
    expect((await stub.list()).used).toBe(PNG.length);
    expect((await stub.get('legacy'))?.data).toEqual(PNG.buffer);
    const base = { uid: 'u1', by: 'x', name: 'new.png', type: 'image/png', data: PNG.buffer };
    const added = await stub.put(base);
    const kept = await stub.put({ ...base, uid: 'u2', ch: 7 });
    if ('error' in added || 'error' in kept) throw new Error('put failed');
    expect(await stub.remove(kept.file.id, 'u1', false, [7])).toEqual({ ok: false, code: 'not_allowed' });
    expect((await stub.list()).used).toBe(3 * PNG.length);
    expect((await stub.removeBy('u1')).ids.sort()).toEqual(['legacy', added.file.id].sort());
    expect(await stub.list(100, null)).toEqual({ files: [kept.file], used: PNG.length });
    expect(await stub.removeBy('u1')).toEqual({ ids: [], private: [] });
    expect(await stub.remove(kept.file.id, 'u2', false, [7])).toEqual({ ok: true });
    expect((await stub.list()).used).toBe(0);
    await runInDurableObject(stub, (_o: FileDO, state) => {
      expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM chunks').one().n).toBe(0);
    });
    expect('file' in (await stub.put(base, { quota: PNG.length }))).toBe(true);
    await stub.wipe();
    expect(await stub.list()).toEqual({ files: [], used: 0 });
    expect('file' in (await stub.put(base, { quota: PNG.length }))).toBe(true);
    expect((await stub.list()).used).toBe(PNG.length);
  });

  it('serializes concurrent uploads at the quota boundary and frees space on deletion', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('quota-race'));
    const upload = (uid: string) =>
      stub.put({ uid, by: 'x', name: 'a.png', type: 'image/png', data: PNG.buffer }, { quota: PNG.length });
    const writes = await Promise.all(['a', 'b', 'c'].map(upload));
    expect(writes.filter((r) => 'error' in r)).toEqual([{ error: 'quota_full' }, { error: 'quota_full' }]);
    const { files, used } = await stub.list();
    expect(used).toBe(PNG.length);
    expect(files).toHaveLength(1);
    await stub.remove(files[0]!.id, files[0]!.uid, false);
    expect('file' in (await upload('d'))).toBe(true);
  });

  it('rolls back metadata, chunk writes and quota together on a failed upload', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('chunk-write-failure'));
    await runInDurableObject(stub, async (o: FileDO, state) => {
      const sql = state.storage.sql;
      sql.exec(`CREATE TRIGGER reject_second BEFORE INSERT ON chunks WHEN NEW.n = 1 BEGIN
        SELECT RAISE(ABORT, 'write failed');
      END;`);
      const data = new ArrayBuffer(1_000_001);
      await expect(
        o.put({ uid: 'u', by: 'x', name: 'test', type: 'application/octet-stream', data }),
      ).rejects.toThrow();
      expect(sql.exec('SELECT COUNT(*) AS n FROM chunks').one().n).toBe(0);
      expect(await o.list()).toEqual({ files: [], used: 0 });
    });
  });

  it('chunks large files and refuses an upload that would go over the quota, deleting nothing', async () => {
    const stub = env.FILES.get(env.FILES.idFromName('quota-test'));
    const blob = (n: number, fill: number) => new Uint8Array(n).fill(fill).buffer;
    const base = { uid: 'u1', by: 'x', type: 'application/octet-stream' };
    const big = await stub.put({ ...base, name: 'big', data: blob(2_500_000, 7) });
    if ('error' in big) throw new Error(big.error);
    const got = await stub.get(big.file.id);
    expect(got?.data?.byteLength).toBe(2_500_000);
    expect(new Uint8Array(got!.data!)[2_499_999]).toBe(7);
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
    expect((await stub.get(big.file.id))?.data?.byteLength).toBe(2_500_000);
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
    expect((await stub.get(old.file.id))?.data?.byteLength).toBe(10);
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
    expect((await stub.get((await stub.list()).files[0]!.id))?.data?.byteLength).toBeGreaterThan(0);
  });
});
