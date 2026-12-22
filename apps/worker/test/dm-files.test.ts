import { env, runInDurableObject, SELF } from 'cloudflare:test';
import type { SharedFile, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, grant, inviteAndJoin, json, newHouse, ORIGIN, signup, sleep } from './helpers';

type M = SpaceServerMsg;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function upload(house: string, cookie: string, q: Record<string, string>) {
  return SELF.fetch(
    `${ORIGIN}/api/houses/${house}/files?${new URLSearchParams({ name: 'ลับ.png', type: 'image/png', ...q })}`,
    {
      method: 'POST',
      headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: PNG,
    },
  );
}

/** Ton (owner), Praew and Boy in one house, and a staff member who is not part of the private chat. */
async function setup() {
  const owner = await signup('ต้น');
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const staff = await signup('ผู้ดูแล');
  const house = await newHouse(owner.cookie, 'บ้านไฟล์ส่วนตัว');
  for (const x of [a, b, staff]) await inviteAndJoin(owner.cookie, x.cookie, house.id);
  await grant(owner.cookie, house.id, staff.uid, ['board']);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const co = await connect<M>(path, owner.cookie);
  await co.next('welcome');
  return { owner, a, b, staff, house, ca, cb, co };
}

const get = (house: string, cookie: string, fid: string, method = 'GET') =>
  api(`/api/houses/${house}/files/${fid}`, { cookie, method });

it('keeps a private-chat file for its two people: everyone else, staff and the owner get 404', async () => {
  const { owner, a, b, staff, house, ca, cb, co } = await setup();
  const res = await upload(house.id, a.cookie, { dm: b.uid });
  expect(res.status).toBe(201);
  const { file } = (await res.json()) as { file: SharedFile };

  // announced to the two people only, as a private message carrying the file
  expect((await cb.next('dm')).msg).toMatchObject({ uid: a.uid, to: b.uid, text: 'ลับ.png', file: { id: file.id } });
  expect((await ca.next('dm')).msg.file?.id).toBe(file.id);
  await sleep(50);
  expect(co.msgs.some((m) => m.t === 'dm' || (m.t === 'chat' && m.msg.file))).toBe(false);

  for (const who of [a, b]) {
    const r = await get(house.id, who.cookie, file.id);
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toContain('private');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
  }
  // not a third member, not the owner, not staff with the files permission; HEAD and conditional requests too
  for (const who of [owner, staff]) {
    expect((await get(house.id, who.cookie, file.id)).status).toBe(404);
    expect((await get(house.id, who.cookie, file.id, 'HEAD')).status).toBe(404);
    const cond = await api(`/api/houses/${house.id}/files/${file.id}`, {
      cookie: who.cookie,
      headers: { 'If-None-Match': `"${file.id}"` },
    });
    expect(cond.status).toBe(404);
    const del = await api(`/api/houses/${house.id}/files/${file.id}/delete`, { body: {}, cookie: who.cookie });
    expect(del.status).toBe(404);
  }
  // the receiver cannot delete the sender's file either
  expect((await api(`/api/houses/${house.id}/files/${file.id}/delete`, { body: {}, cookie: b.cookie })).status).toBe(
    403,
  );
  expect((await get(house.id, a.cookie, file.id)).status).toBe(200);

  // history shows it to the two people only
  cb.send({ t: 'dm.sync', with: a.uid });
  expect((await cb.next('dm.chats')).msgs.at(-1)?.file?.id).toBe(file.id);
  co.send({ t: 'dm.sync', with: a.uid });
  expect((await co.next('dm.chats')).msgs).toEqual([]);
});

it('leaves a private-chat file out of the library and the room listings', async () => {
  const { owner, a, b, staff, house } = await setup();
  const room = await upload(house.id, a.cookie, {});
  const roomFile = ((await room.json()) as { file: SharedFile }).file;
  const dm = await upload(house.id, a.cookie, { dm: b.uid });
  const dmFile = ((await dm.json()) as { file: SharedFile }).file;
  for (const who of [owner, staff, a, b]) {
    const list = await json<{ files: SharedFile[] }>(api(`/api/houses/${house.id}/files`, { cookie: who.cookie }));
    expect(list.files.map((f) => f.id)).toEqual([roomFile.id]);
  }
  // it still counts against the house quota
  const used = await json<{ used: number }>(api(`/api/houses/${house.id}/files`, { cookie: owner.cookie }));
  expect(used.used).toBe(PNG.length * 2);
  expect(dmFile.id).not.toBe(roomFile.id);
});

it('refuses a private-chat upload to a stranger, to yourself, with a room, or twice-named', async () => {
  const { a, house } = await setup();
  expect((await upload(house.id, a.cookie, { dm: 'nobody' })).status).toBe(403);
  expect((await upload(house.id, a.cookie, { dm: a.uid })).status).toBe(403);
  expect((await upload(house.id, a.cookie, { dm: 'x', ch: '3' })).status).toBe(400);
  const q = `/api/houses/${house.id}/files?name=a.png&type=image%2Fpng&dm=x&dm=y`;
  const r = await SELF.fetch(`${ORIGIN}${q}`, {
    method: 'POST',
    headers: { Cookie: a.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: PNG,
  });
  expect(r.status).toBe(400);
});

it('removes the file when the sender deletes the file or the message', async () => {
  const { a, b, house, ca, cb } = await setup();
  const one = ((await (await upload(house.id, a.cookie, { dm: b.uid })).json()) as { file: SharedFile }).file;
  const two = ((await (await upload(house.id, a.cookie, { dm: b.uid })).json()) as { file: SharedFile }).file;
  const dm2 = await cb.next('dm', (m) => m.msg.file?.id === two.id);
  await cb.next('dm', (m) => m.msg.file?.id === one.id);

  expect((await api(`/api/houses/${house.id}/files/${one.id}/delete`, { body: {}, cookie: a.cookie })).status).toBe(
    200,
  );
  expect((await cb.next('file.del')).ids).toEqual([one.id]);
  expect((await get(house.id, b.cookie, one.id)).status).toBe(404);

  ca.send({ t: 'msg.del', dm: b.uid, id: dm2.msg.id });
  await cb.next('msg.gone', (m) => m.id === dm2.msg.id);
  await expect.poll(async () => (await get(house.id, a.cookie, two.id)).status).toBe(404);
});

it('erases every private-chat file of a person who is forgotten, both directions', async () => {
  const { a, b, staff, house } = await setup();
  const sent = ((await (await upload(house.id, a.cookie, { dm: b.uid })).json()) as { file: SharedFile }).file;
  const back = ((await (await upload(house.id, b.cookie, { dm: a.uid })).json()) as { file: SharedFile }).file;
  const other = ((await (await upload(house.id, b.cookie, { dm: staff.uid })).json()) as { file: SharedFile }).file;
  expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: a.cookie })).status).toBe(200);
  expect((await get(house.id, b.cookie, sent.id)).status).toBe(404);
  expect((await get(house.id, b.cookie, back.id)).status).toBe(404);
  // a chat with someone else is untouched
  expect((await get(house.id, b.cookie, other.id)).status).toBe(200);
});

it('tells no one outside the chat that a private file was erased', async () => {
  const { a, b, staff, house, co } = await setup();
  const priv = ((await (await upload(house.id, a.cookie, { dm: b.uid })).json()) as { file: SharedFile }).file;
  expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: a.cookie })).status).toBe(200);
  await sleep(150);
  expect(co.msgs.some((m) => m.t === 'file.del' && m.ids.includes(priv.id))).toBe(false);
  expect(staff.uid).not.toBe(a.uid);
});

it('keeps a deleted private message’s file queued until the purge succeeds', async () => {
  const { a, b, house, ca, cb } = await setup();
  const one = ((await (await upload(house.id, a.cookie, { dm: b.uid })).json()) as { file: SharedFile }).file;
  const msg = await cb.next('dm', (m) => m.msg.file?.id === one.id);
  ca.send({ t: 'msg.del', dm: b.uid, id: msg.msg.id });
  await expect.poll(async () => (await get(house.id, a.cookie, one.id)).status).toBe(404);
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_i, state) => {
    expect(state.storage.sql.exec("SELECT v FROM kv WHERE k = 'dmpurge'").toArray()).toEqual([]);
  });
});
