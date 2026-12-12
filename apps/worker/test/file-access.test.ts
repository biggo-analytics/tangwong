import { env } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, fetchFile, inviteAndJoin, newHouse, signup } from './helpers';

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<SpaceServerMsg>(path, a.cookie);
  const cb = await connect<SpaceServerMsg>(path, b.cookie);
  await Promise.all([ca.next('welcome'), cb.next('welcome')]);
  return { a, b, house, ca, cb };
}

it('revalidates private files even with an ETag, including after a room membership change', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ห้องไฟล์', members: [x.a.uid, x.b.uid] });
  const ch = (await x.cb.next('ch')).channel.id;
  const uploaded = await fetchFile(x, `ch=${ch}`, x.a.cookie);
  expect(uploaded.status).toBe(201);
  const { file } = await uploaded.json<{ file: { id: string } }>();
  const url = `/api/houses/${x.house.id}/files/${file.id}?v=2`;
  const cookie = x.b.cookie;
  const head = await api(url, { cookie, method: 'HEAD' });
  expect(head.status).toBe(200);
  expect(await head.text()).toBe('');
  expect(head.headers.get('Content-Length')).toBe('5');
  const tag = head.headers.get('ETag');
  expect(tag).toBe(`"${file.id}"`);
  const cached = (etag: string, method = 'GET') => api(url, { cookie, method, headers: { 'If-None-Match': etag } });
  const miss = await cached('"stale"');
  expect(miss.status).toBe(200);
  expect(new TextDecoder().decode(await miss.arrayBuffer())).toBe('hello');
  for (const etag of [tag!, `"stale", W/${tag}`, '*']) {
    const hit = await cached(etag);
    expect(hit.status).toBe(304);
    expect(hit.headers.get('Cache-Control')).toBe('private, no-cache, must-revalidate');
    expect(hit.headers.get('Vary')).toBe('Cookie');
    expect(hit.headers.get('ETag')).toBe(tag);
    expect(await hit.text()).toBe('');
  }
  x.ca.send({ t: 'ch.edit', id: ch, name: 'ห้องไฟล์', members: [x.a.uid] });
  await x.cb.next('ch.gone');
  for (const method of ['GET', 'HEAD']) {
    const denied = await cached(tag!, method);
    expect(denied.status).toBe(404);
    expect(denied.headers.has('ETag')).toBe(false);
    expect(denied.headers.get('Cache-Control')).toBe('no-store');
  }
});

it('rejects ambiguous, missing and mismatched file destinations before a file can be listed', async () => {
  const x = await crew();
  x.ca.send({ t: 'chat', text: 'หัวข้อ', scope: 'all' });
  const id = (await x.cb.next('chat')).msg.id;
  x.ca.send({ t: 'ch.add', name: 'ห้องไฟล์', members: [x.a.uid, x.b.uid] });
  const ch = (await x.cb.next('ch')).channel.id;
  for (const q of [
    'ch=',
    'ch=-1',
    'ch=2.5',
    'ch=oops',
    'ch=0&ch=1',
    'parent=0',
    'parent=1&parent=2',
    'parent=9007199254740992',
  ]) {
    const rejected = await fetchFile(x, q, x.b.cookie);
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toEqual({ error: 'bad_destination' });
  }
  for (const q of [`ch=${ch}&parent=${id}`, 'parent=999999', 'ch=999999']) {
    const rejected = await fetchFile(x, q, x.a.cookie);
    expect(rejected.status).toBe(403);
    expect(await rejected.json()).toEqual({ error: 'not_allowed' });
  }
  const list = await api(`/api/houses/${x.house.id}/files`, { cookie: x.a.cookie });
  expect(await list.json()).toEqual({ files: [], used: 0 });
});

it('rechecks the sender when announcing an upload that was in flight while they left', async () => {
  const x = await crew();
  const house = env.SPACE.get(env.SPACE.idFromName(x.house.id));
  const target = { ch: 0 };
  expect(await house.canShareFile(x.b.uid, target)).toBe(true);
  const file = {
    id: 'f000000000000000',
    uid: x.b.uid,
    by: 'แพรว',
    name: 'notes.txt',
    size: 5,
    at: Date.now(),
    type: 'text/plain',
  };
  const leave = await api(`/api/houses/${x.house.id}/leave`, { body: {}, cookie: x.b.cookie });
  expect(leave.status).toBe(200);
  expect(await house.shareFile(file, target)).toBe(false);
});
