import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { PUSH_MUTE, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { PUSH_GAP_MS } from '../src/push';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, readPush, type Subscriber, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const subscribe = (house: string, cookie: string, sub: Subscriber, muted?: number) =>
  api(`/api/houses/${house}/push`, { body: muted ? { ...sub.json, muted } : sub.json, cookie });
async function online(house: string, cookie: string) {
  const ws = await connect<M>(`/api/houses/${house}/ws`, cookie);
  await ws.next('welcome');
  return ws;
}
const hereCount = (house: string) =>
  runInDurableObject(stub(house), (o: SpaceDO) => o.adminInfo()).then((i) => i?.online);

/** b wrote a note, c and a are the others; b and c are away with push on. */
async function world(muteB = 0) {
  const a = await signup('ต้น');
  const [b, c] = [await signup('แพรว'), await signup('ใบเตย')];
  const house = await newHouse(a.cookie, 'บ้านริมคลอง');
  for (const m of [b, c]) await inviteAndJoin(a.cookie, m.cookie, house.id);
  const calls = fakePushService();
  const [sb, sc] = [await subscriberKeys(), await subscriberKeys()];
  await subscribe(house.id, b.cookie, sb, muteB);
  await subscribe(house.id, c.cookie, sc);
  const wb = await online(house.id, b.cookie);
  wb.send({ t: 'note.add', text: 'นัดกินข้าวปีใหม่', color: 0 });
  const note = (await wb.next('note')).note;
  wb.ws.close();
  const wa = await online(house.id, a.cookie);
  await waitFor(async () => (await hereCount(house.id)) === 1);
  const mine = (s: Subscriber) => calls.filter((x) => x.endpoint === s.endpoint);
  const flush = async () => {
    await runInDurableObject(stub(house.id), (_o: SpaceDO, s) => {
      s.storage.sql.exec('UPDATE push_batch SET last = last - ?', PUSH_GAP_MS);
      s.storage.setAlarm(Date.now() + 60_000);
    });
    await runDurableObjectAlarm(stub(house.id));
    await sleep(150);
  };
  return { a, b, c, house, note, wa, sb, sc, mine, flush };
}

it('pushes a comment to the writer of the note and a reply to the writer of the comment, once each, with a deep link', async () => {
  const w = await world();
  w.wa.send({ t: 'note.comment.add', id: w.note.id, text: 'ว่างค่ะ เอาขนมไปด้วย' });
  const got = await waitFor(() => w.mine(w.sb)[0]);
  expect(await readPush(got, w.sb)).toEqual({
    v: 1,
    title: 'บ้านริมคลอง',
    body: 'ต้น แสดงความคิดเห็นในโน้ตของคุณ: ว่างค่ะ เอาขนมไปด้วย',
    tag: `${w.house.id}:n:${w.note.id}`,
    url: `/h/${w.house.id}?note=${w.note.id}`,
  });
  // c is not involved
  await sleep(150);
  expect(w.mine(w.sc)).toHaveLength(0);

  // c comments (c is away so c's own comment pushes nobody but b), then a replies to c: c hears a reply, b a comment
  const wc = await online(w.house.id, w.c.cookie);
  wc.send({ t: 'note.comment.add', id: w.note.id, text: 'เจอกัน' });
  const cm = (await wc.next('note.comment')).c;
  wc.ws.close();
  await waitFor(async () => (await hereCount(w.house.id)) === 1);
  w.wa.send({ t: 'note.comment.add', id: w.note.id, text: 'ได้เลย', replyTo: cm.id });
  const reply = await waitFor(() => w.mine(w.sc)[0]);
  expect((await readPush(reply, w.sc)).body).toBe('ต้น ตอบกลับความคิดเห็นของคุณ: ได้เลย');
});

it('counts more comments on one note into one notification; the people who turned the switch off get nothing', async () => {
  const w = await world(PUSH_MUTE.notes);
  w.wa.send({ t: 'note.comment.add', id: w.note.id, text: 'หนึ่ง' });
  await sleep(200);
  expect(w.mine(w.sb)).toHaveLength(0);

  const w2 = await world();
  for (const t of ['หนึ่ง', 'สอง', 'สาม']) w2.wa.send({ t: 'note.comment.add', id: w2.note.id, text: t });
  await waitFor(() => w2.mine(w2.sb).length === 1);
  await w2.flush();
  const second = await waitFor(() => w2.mine(w2.sb)[1]);
  expect((await readPush(second, w2.sb)).body).toBe('"นัดกินข้าวปีใหม่" มีความคิดเห็นใหม่ 3');
});

it('drops a counted notification when the note is gone', async () => {
  const w = await world();
  for (const t of ['หนึ่ง', 'สอง']) w.wa.send({ t: 'note.comment.add', id: w.note.id, text: t });
  await waitFor(() => w.mine(w.sb).length === 1);
  await sleep(150);
  await runInDurableObject(stub(w.house.id), (_o: SpaceDO, s) => {
    s.storage.sql.exec('DELETE FROM notes WHERE id = ?', w.note.id);
  });
  await w.flush();
  expect(w.mine(w.sb)).toHaveLength(1);
  const left = await runInDurableObject(stub(w.house.id), (_o: SpaceDO, s) =>
    s.storage.sql.exec('SELECT uid FROM push_batch WHERE pending = 1').toArray(),
  );
  expect(left).toEqual([]);
});
