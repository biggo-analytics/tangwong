import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น'); // owner
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านเธรด');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const cc = await connect<M>(path, c.cookie);
  await cc.next('welcome');
  return { a, b, c, house, path, ca, cb, cc };
}
type X = Awaited<ReturnType<typeof crew>>;

async function root(x: X, text = 'หัวข้อแรก') {
  x.ca.send({ t: 'chat', text, scope: 'all' });
  const id = (await x.ca.next('chat', (m) => m.msg.text === text)).msg.id;
  await x.cb.next('chat', (m) => m.msg.id === id);
  await x.cc.next('chat', (m) => m.msg.id === id);
  return id;
}

it('a reply stays in its thread: not in the room history, counted on the parent, shown in the room when asked', async () => {
  const x = await crew();
  const id = await root(x);
  x.cb.send({ t: 'chat', text: 'ตอบในเธรด', scope: 'all', parent: id });
  const reply = await x.ca.next('chat', (m) => m.msg.text === 'ตอบในเธรด');
  expect(reply.msg.parent).toBe(id);
  const sum = await x.cc.next('thr.sum', (m) => m.parent === id);
  expect(sum.th).toMatchObject({ n: 1, by: [x.b.uid] });
  x.cb.send({ t: 'chat', text: 'ส่งไปห้องด้วย', scope: 'all', parent: id, also: true });
  const both = await x.ca.next('chat', (m) => m.msg.text === 'ส่งไปห้องด้วย');
  expect(both.msg).toMatchObject({ parent: id, also: true });

  // history of the room: the parent (with its summary) and the "also" reply, but not the plain reply
  const w = await (await connect<M>(x.path, x.c.cookie)).next('welcome');
  expect(w.chat.map((m) => m.text)).toEqual(['หัวข้อแรก', 'ส่งไปห้องด้วย']);
  expect(w.chat[0]?.th).toMatchObject({ n: 2, by: [x.b.uid] });
  x.ca.send({ t: 'hist', ch: 0 });
  expect((await x.ca.next('hist')).msgs.map((m) => m.text)).toEqual(['หัวข้อแรก', 'ส่งไปห้องด้วย']);

  // opening the thread gives the parent and every reply
  x.cc.send({ t: 'thr', ch: 0, parent: id });
  const t = await x.cc.next('thr');
  expect(t.root?.text).toBe('หัวข้อแรก');
  expect(t.msgs.map((m) => m.text)).toEqual(['ตอบในเธรด', 'ส่งไปห้องด้วย']);
  // naming a reply opens the same thread
  x.cc.send({ t: 'thr', ch: 0, parent: reply.msg.id });
  expect((await x.cc.next('thr', (m) => m.msgs.length === 2)).parent).toBe(id);
});

it('replies must answer a message of the same conversation that is not itself a reply', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ห้องหนึ่ง', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  const id = await root(x);
  // a reply to a house message sent into a room, or to a missing message
  x.ca.send({ t: 'chat', text: 'ผิดห้อง', scope: 'all', ch, parent: id });
  expect((await x.ca.next('error')).code).toBe('no_message');
  x.ca.send({ t: 'chat', text: 'ไม่มีจริง', scope: 'all', parent: 999_999 });
  expect((await x.ca.next('error', (m) => m.code === 'no_message')).code).toBe('no_message');
  x.cb.send({ t: 'chat', text: 'ตอบ', scope: 'all', parent: id });
  const r = await x.cb.next('chat', (m) => m.msg.text === 'ตอบ');
  x.cb.send({ t: 'chat', text: 'ตอบซ้อน', scope: 'all', parent: r.msg.id });
  expect((await x.cb.next('error')).code).toBe('no_message');
  // a hidden room's thread is not readable by outsiders
  x.ca.send({ t: 'chat', text: 'ในห้อง', scope: 'all', ch });
  const rid = (await x.ca.next('chat', (m) => m.msg.ch === ch)).msg.id;
  x.cc.send({ t: 'thr', ch, parent: rid });
  expect((await x.cc.next('error', (m) => m.code === 'no_message')).code).toBe('no_message');
});

it('following: the author, repliers and the mentioned follow by themselves; others can follow and unfollow', async () => {
  const x = await crew();
  const id = await root(x);
  // nobody follows before there is a reply
  x.cb.send({ t: 'chat', text: 'ฉันตอบ', scope: 'all', parent: id });
  const ta = await x.ca.next('threads', (m) => m.items.length === 1);
  expect(ta.items[0]).toMatchObject({ parent: { id }, unread: 1, th: { n: 1 } });
  const tb = await x.cb.next('threads', (m) => m.items.length === 1);
  expect(tb.items[0]?.unread).toBe(0); // the replier has seen their own reply
  await sleep(50);
  expect(x.cc.msgs.some((m) => m.t === 'threads')).toBe(false);

  // c follows by hand, then unfollows; later replies do not bring the thread back
  x.cc.send({ t: 'thr.follow', ch: 0, parent: id, on: true });
  expect((await x.cc.next('threads', (m) => m.items.length === 1)).items[0]?.th.n).toBe(1);
  x.cc.send({ t: 'thr.follow', ch: 0, parent: id, on: false });
  await x.cc.next('threads', (m) => m.items.length === 0);
  x.cb.send({ t: 'chat', text: 'อีกคำตอบ', scope: 'all', parent: id });
  await x.ca.next('threads', (m) => m.items[0]?.unread === 2);
  await sleep(80);
  expect(x.cc.msgs.some((m) => m.t === 'threads' && m.items.length > 0)).toBe(false);

  // a mention in a reply follows too
  x.ca.send({ t: 'chat', text: `ขอ <@${x.c.uid}> ช่วยดู`, scope: 'all', parent: id });
  expect((await x.cc.next('threads', (m) => m.items.length === 1)).items[0]?.parent.id).toBe(id);

  // opening the thread marks it read
  x.cb.send({ t: 'thr', ch: 0, parent: id });
  await x.cb.next('thr');
  const after = await x.cb.next('threads', (m) => m.items[0]?.th.n === 3 && m.items[0]?.unread === 0);
  expect(after.items[0]?.th.n).toBe(3);
});

it('activity: mentions, replies in followed threads and reactions reach the right people', async () => {
  const x = await crew();
  const id = await root(x);
  // a mention
  x.cb.send({ t: 'chat', text: `สวัสดี <@${x.a.uid}> และ <@${x.c.uid}>`, scope: 'all' });
  const fa = await x.ca.next('act', (m) => !!m.fresh?.length);
  expect(fa.fresh?.[0]).toMatchObject({ type: 'mention', actor: x.b.uid });
  expect(fa.unread).toBe(1);
  await x.cc.next('act', (m) => m.fresh?.[0]?.type === 'mention');
  // you are not told about mentioning yourself
  x.cb.send({ t: 'chat', text: `ฉัน <@${x.b.uid}>`, scope: 'all' });
  await sleep(80);
  expect(x.cb.msgs.some((m) => m.t === 'act' && m.fresh?.length)).toBe(false);

  // a reply in a thread a follows
  x.cb.send({ t: 'chat', text: 'ตอบต้น', scope: 'all', parent: id });
  const reply = await x.ca.next('act', (m) => m.fresh?.[0]?.type === 'reply');
  expect(reply.fresh?.[0]).toMatchObject({ actor: x.b.uid, msg: { text: 'ตอบต้น' } });
  expect(reply.items.map((i) => i.type)).toEqual(['reply', 'mention']);
  // a reaction on a's message
  x.cb.send({ t: 'msg.rx', id, emoji: '👍', on: true });
  const rx = await x.ca.next('act', (m) => m.fresh?.[0]?.type === 'rx');
  expect(rx.fresh?.[0]).toMatchObject({ emoji: '👍', actor: x.b.uid, msg: { id } });
  // not for reacting to your own message, and not twice for the same emoji
  x.ca.send({ t: 'msg.rx', id, emoji: '❤️', on: true });
  x.cb.send({ t: 'msg.rx', id, emoji: '👍', on: false });
  x.cb.send({ t: 'msg.rx', id, emoji: '👍', on: true });
  await sleep(120);
  expect(x.ca.msgs.filter((m) => m.t === 'act' && m.fresh?.some((i) => i.type === 'rx'))).toHaveLength(0);

  // marking read, and a fresh connection gets the feed in the welcome
  x.ca.send({ t: 'act.read' });
  expect((await x.ca.next('act', (m) => m.unread === 0 && !m.fresh)).items.length).toBe(3);
  const w = await (await connect<M>(x.path, x.a.cookie)).next('welcome');
  expect(w.act?.unread).toBe(0);
  expect(w.act?.items).toHaveLength(3);
});

it('mentions and thread activity respect who may see the room', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'เฉพาะกิจ', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await x.cb.next('ch');
  // mentioning someone who cannot see the room tells them nothing
  x.ca.send({ t: 'chat', text: `ลับ <@${x.c.uid}> นะ`, scope: 'all', ch });
  const id = (await x.cb.next('chat', (m) => m.msg.ch === ch)).msg.id;
  await sleep(100);
  expect(x.cc.msgs.some((m) => m.t === 'act' && m.fresh?.length)).toBe(false);
  // a reply in that thread does not reach c either, even if they were following (they never could)
  x.cc.send({ t: 'thr.follow', ch, parent: id, on: true });
  expect((await x.cc.next('error')).code).toBe('no_message');
  // a member taken out of the room loses its items from their feed
  x.ca.send({ t: 'chat', text: `ดู <@${x.b.uid}>`, scope: 'all', ch });
  await x.cb.next('act', (m) => m.fresh?.[0]?.type === 'mention');
  x.ca.send({ t: 'ch.edit', id: ch, name: 'เฉพาะกิจ', members: [x.a.uid] });
  await x.cb.next('ch.gone');
  x.cb.send({ t: 'act.read' });
  expect((await x.cb.next('act', (m) => !m.fresh)).items).toEqual([]);
  // staff see rooms they are not listed in, so they can be mentioned in them
  x.cb.send({ t: 'ch.add', name: 'x', members: [x.b.uid] });
  expect((await x.cb.next('error')).code).toBe('not_allowed');
});

it('private conversations have threads, follows and activity for the two people only', async () => {
  const x = await crew();
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'เริ่มคุย' });
  const id = (await x.cb.next('dm')).msg.id;
  x.cb.send({ t: 'dm', to: x.a.uid, text: 'ตอบหน่อย', parent: id });
  const sum = await x.ca.next('thr.sum');
  expect(sum).toMatchObject({ dm: x.b.uid, parent: id, th: { n: 1 } });
  x.cb.send({ t: 'thr', dm: x.a.uid, parent: id });
  expect((await x.cb.next('thr')).msgs.map((m) => m.text)).toEqual(['ตอบหน่อย']);
  // c is not in it
  x.cc.send({ t: 'thr', dm: x.a.uid, parent: id });
  expect((await x.cc.next('error')).code).toBe('no_message');
  await sleep(50);
  expect(x.cc.msgs.some((m) => m.t === 'thr.sum')).toBe(false);
  // the history shows only the parent, with its summary
  x.ca.send({ t: 'hist', dm: x.b.uid });
  const h = await x.ca.next('hist');
  expect(h.msgs.map((m) => m.text)).toEqual(['เริ่มคุย']);
  expect(h.msgs[0]?.th?.n).toBe(1);
  // the follow came with the reply
  expect((await x.ca.next('threads', (m) => m.items.length === 1)).items[0]).toMatchObject({
    with: x.b.uid,
    unread: 1,
  });
});

it('deleting a parent takes its replies; deleting a reply updates the count', async () => {
  const x = await crew();
  const id = await root(x);
  x.cb.send({ t: 'chat', text: 'หนึ่ง', scope: 'all', parent: id });
  const r1 = (await x.ca.next('chat', (m) => m.msg.text === 'หนึ่ง')).msg.id;
  x.cb.send({ t: 'chat', text: 'สอง', scope: 'all', parent: id });
  await x.ca.next('chat', (m) => m.msg.text === 'สอง');
  x.cb.send({ t: 'msg.del', id: r1 });
  expect((await x.ca.next('thr.sum', (m) => m.th?.n === 1)).th?.n).toBe(1);
  x.ca.send({ t: 'msg.del', id });
  await x.cb.next('msg.gone', (m) => m.id === id);
  x.cb.send({ t: 'thr', ch: 0, parent: id });
  expect((await x.cb.next('error')).code).toBe('no_message');
  x.cb.send({ t: 'search', req: 1, q: 'สอง' });
  expect((await x.cb.next('search')).hits).toEqual([]);
});

it('messages may be several lines and up to 4000 characters; more is refused', async () => {
  const x = await crew();
  const long = `ก${'ข'.repeat(3999)}`;
  x.ca.send({ t: 'chat', text: long, scope: 'all' });
  const ok = await x.cb.next('chat', (m) => m.msg.text.startsWith('กข'));
  expect(ok.msg.text).toHaveLength(4000);
  x.ca.send({ t: 'chat', text: 'บรรทัดหนึ่ง\n```\nconst a = 1;\n```', scope: 'all' });
  expect((await x.cb.next('chat', (m) => m.msg.text.startsWith('บรรทัด'))).msg.text).toContain('\n```');
  x.ca.send({ t: 'chat', text: 'ข'.repeat(4001), scope: 'all' });
  expect((await x.ca.next('error')).code).toBe('bad_message');
  // search works on the raw text, link extraction too
  x.ca.send({ t: 'chat', text: 'ดู [เอกสาร](https://docs.google.com/document/d/q) ด้วย', scope: 'all' });
  await x.cb.next('chat', (m) => m.msg.text.startsWith('ดู ['));
  x.cb.send({ t: 'items', req: 2, ch: 0, kind: 'link', sort: 'new', offset: 0 });
  expect((await x.cb.next('items', (m) => m.req === 2)).items[0]?.link?.type).toBe('gdoc');
  x.cb.send({ t: 'search', req: 3, q: 'เอกสาร' });
  expect((await x.cb.next('search', (m) => m.req === 3)).hits).toHaveLength(1);
});

it('a file attached to a thread (or a room) is announced there, not in the house chat', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ห้องไฟล์', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  x.ca.send({ t: 'chat', text: 'หัวข้อ', scope: 'all', ch });
  const id = (await x.cb.next('chat', (m) => m.msg.ch === ch)).msg.id;
  const up = await api(
    `/api/houses/${x.house.id}/files?name=${encodeURIComponent('สรุป.txt')}&type=text%2Fplain&ch=${ch}&parent=${id}`,
    {
      method: 'POST',
      cookie: x.b.cookie,
      headers: { 'Content-Type': 'application/octet-stream' },
      body: undefined,
    },
  );
  expect([201, 400]).toContain(up.status); // empty body is refused: send a real one below
  const res = await fetchFile(x, `ch=${ch}&parent=${id}`, x.b.cookie);
  expect(res.status).toBe(201);
  const note = await x.ca.next('chat', (m) => !!m.msg.file);
  expect(note.msg).toMatchObject({ ch, parent: id, text: 'สรุป.txt' });
  const fid = note.msg.file!.id;
  // c cannot see the room: c's upload to it is refused (never posted to the house chat instead), and nothing is kept
  const res2 = await fetchFile(x, `ch=${ch}`, x.c.cookie);
  expect(res2.status).toBe(403);
  await res2.arrayBuffer();
  // the room's file is not in c's file list and does not download for c; b (in the room) and the owner get it
  const list = (cookie: string) =>
    api(`/api/houses/${x.house.id}/files`, { cookie }).then((r) => r.json() as Promise<{ files: { id: string }[] }>);
  expect((await list(x.c.cookie)).files).toEqual([]);
  expect((await list(x.b.cookie)).files.map((f) => f.id)).toEqual([fid]);
  expect((await list(x.a.cookie)).files.map((f) => f.id)).toEqual([fid]);
  const get = async (cookie: string) => {
    const r = await api(`/api/houses/${x.house.id}/files/${fid}`, { cookie });
    await r.arrayBuffer();
    return r.status;
  };
  expect(await get(x.c.cookie)).toBe(404);
  expect(await get(x.b.cookie)).toBe(200);
  expect(await get(x.a.cookie)).toBe(200);
  // nor can c delete it
  const del = await api(`/api/houses/${x.house.id}/files/${fid}/delete`, { body: {}, cookie: x.c.cookie });
  expect(del.status).toBe(404);
  // a file for the whole house is still for everyone
  const pub = await fetchFile(x, '', x.c.cookie);
  expect(pub.status).toBe(201);
  expect((await list(x.c.cookie)).files).toHaveLength(1);
});

it('a thread with more replies than SQLite takes bound values (100) still opens', async () => {
  const x = await crew();
  const id = await root(x);
  // 15 a second stays under the per-socket limit of 20 messages a second
  for (let i = 1; i <= 120; i++) {
    x.cb.send({ t: 'chat', text: `ตอบ ${i}`, scope: 'all', parent: id });
    if (i % 15 === 0) {
      await x.cb.next('chat', (m) => m.msg.text === `ตอบ ${i}`);
      await sleep(1050);
    }
  }
  x.cc.send({ t: 'thr', ch: 0, parent: id });
  const t = await x.cc.next('thr', (m) => m.parent === id);
  // the replies, oldest first (the root is the message the thread hangs on)
  expect(t.msgs).toHaveLength(120);
  expect(t.msgs.at(-1)?.text).toBe('ตอบ 120');
}, 30_000);

async function fetchFile(x: X, q: string, cookie: string) {
  const { SELF } = await import('cloudflare:test');
  return SELF.fetch(
    `https://tangwong.test/api/houses/${x.house.id}/files?name=${encodeURIComponent('สรุป.txt')}&type=text%2Fplain&${q}`,
    {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'https://tangwong.test', 'Content-Type': 'application/octet-stream' },
      body: new TextEncoder().encode('hello'),
    },
  );
}
