import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { PUSH_MASK_MAX, PUSH_MUTE, type PushInfo, type PushPayload, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromB64url } from '../src/auth';
import { PUSH_GAP_MS, pushCategory, sendPush, vapid } from '../src/push';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, json, newHouse, ORIGIN, signup, sleep, waitFor } from './helpers';
import { fakePushService, type PushCall, readPush, type Subscriber, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const rows = <T>(id: string, q: string, ...args: (string | number)[]) =>
  runInDurableObject(stub(id), (_o: SpaceDO, state) => state.storage.sql.exec(q, ...args).toArray() as T[]);

async function houseOfTwo(name = 'บ้านริมคลอง') {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, name);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  return { a, b, house };
}

const subscribe = (house: string, cookie: string, sub: Subscriber | object) =>
  api(`/api/houses/${house}/push`, { body: 'json' in sub ? sub.json : sub, cookie });

async function owner(house: string, cookie: string) {
  const ws = await connect<M>(`/api/houses/${house}/ws`, cookie);
  await ws.next('welcome');
  return ws;
}

const forSub = (calls: PushCall[], sub: Subscriber) => calls.filter((c) => c.endpoint === sub.endpoint);

describe('Web Push: what gets pushed', () => {
  it('pushes a private message to someone who is away, encrypted for their browser and signed with the server key', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const sub = await subscriberKeys();
    await subscribe(house.id, b.cookie, sub);
    const ws = await owner(house.id, a.cookie);
    ws.send({ t: 'dm', to: b.uid, text: `คืนนี้ว่างไหม\nมาเล่น <@${b.uid}> ด้วยกัน` });
    const call = await waitFor(() => forSub(calls, sub)[0]);
    expect(call.headers['content-encoding']).toBe('aes128gcm');
    expect(call.headers['content-type']).toBe('application/octet-stream');
    expect(call.headers.urgency).toBe('high');
    expect(Number(call.headers.ttl)).toBe(12 * 3600);
    expect(call.headers.topic).toMatch(/^[A-Za-z0-9_-]{32}$/);

    // VAPID: the token is for this push service, from this site, and the server's public key verifies it
    const { key } = await json<PushInfo>(api(`/api/houses/${house.id}/push`, { cookie: b.cookie }));
    const [, t, k] = /^vapid t=(\S+), k=(\S+)$/.exec(call.headers.authorization!)!;
    expect(k).toBe(key);
    const [h, p, s] = t!.split('.');
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(p!))) as { aud: string; sub: string; exp: number };
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.sub).toBe(ORIGIN);
    expect(claims.exp * 1000).toBeGreaterThan(Date.now() + 11 * 3600_000);
    const pub = await crypto.subtle.importKey('raw', fromB64url(key!), { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'verify',
    ]);
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        pub,
        fromB64url(s!),
        new TextEncoder().encode(`${h}.${p}`),
      ),
    ).toBe(true);

    // only the browser's own keys open it: the house name, who, and a short preview (mentions as names)
    expect(await readPush(call, sub)).toEqual({
      v: 1,
      title: 'บ้านริมคลอง',
      body: 'ต้น ส่งข้อความส่วนตัว: คืนนี้ว่างไหม มาเล่น @แพรว ด้วยกัน',
      tag: `${house.id}:d:${a.uid}`,
      url: `/h/${house.id}`,
    });
  });

  it('never pushes to someone who is in the house, on any device', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const sub = await subscriberKeys();
    await subscribe(house.id, b.cookie, sub);
    const wa = await owner(house.id, a.cookie);
    const wb = await owner(house.id, b.cookie);
    wa.send({ t: 'dm', to: b.uid, text: 'อยู่ไหม' });
    await wb.next('dm');
    wa.send({ t: 'chat', text: `<@${b.uid}> มาดูนี่`, scope: 'all' });
    await wb.next('chat');
    await sleep(100);
    expect(calls).toEqual([]);
    expect(await rows(house.id, 'SELECT * FROM push_batch')).toEqual([]);
  });

  it('sends whatever a handler queued once it is done, with no alarm and in one go', async () => {
    const { b, house } = await houseOfTwo();
    const calls = fakePushService();
    const sub = await subscriberKeys();
    await subscribe(house.id, b.cookie, sub);
    await runInDurableObject(stub(house.id), (o: SpaceDO, state) => {
      const host = o as unknown as {
        queuePush(uids: string[], actor: string, payload: PushPayload, ttl: number): void;
        flushPush(): void;
      };
      const flush = vi.spyOn(host, 'flushPush');
      const payload: PushPayload = { v: 1, title: 'บ้าน', body: 'งานใหม่', tag: `${house.id}:tk:1`, url: '/' };
      host.queuePush([b.uid], '', payload, 60);
      host.queuePush([b.uid], '', { ...payload, tag: `${house.id}:tk:2` }, 60);
      expect(flush).not.toHaveBeenCalled();
      expect(state.storage.sql.exec('SELECT 1 FROM push_out').toArray()).toHaveLength(2);
      return Promise.resolve().then(() => expect(flush).toHaveBeenCalledTimes(1));
    });
    await waitFor(() => forSub(calls, sub).length === 2);
    expect(await rows(house.id, 'SELECT * FROM push_out')).toEqual([]);
  });

  it('batches: one push per sender per window, then one more that counts the rest; coming back clears it', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const sub = await subscriberKeys();
    await subscribe(house.id, b.cookie, sub);
    const ws = await owner(house.id, a.cookie);
    ws.send({ t: 'dm', to: b.uid, text: 'หนึ่ง' });
    await waitFor(() => forSub(calls, sub).length === 1);
    ws.send({ t: 'dm', to: b.uid, text: 'สอง' });
    ws.send({ t: 'dm', to: b.uid, text: 'สาม' });
    await ws.next('dm', (m) => m.msg.text === 'สาม');
    await sleep(100);
    expect(forSub(calls, sub)).toHaveLength(1);
    expect(await rows(house.id, 'SELECT pending, total FROM push_batch WHERE uid = ?', b.uid)).toEqual([
      { pending: 2, total: 3 },
    ]);

    // the window is not over: the alarm sends nothing yet
    await runDurableObjectAlarm(stub(house.id));
    await sleep(50);
    expect(forSub(calls, sub)).toHaveLength(1);
    // ...now it is: one notification with the newest message and the count, under the same tag
    await runInDurableObject(stub(house.id), (_o: SpaceDO, state) => {
      state.storage.sql.exec('UPDATE push_batch SET last = last - ?', PUSH_GAP_MS);
      state.storage.setAlarm(Date.now() + 60_000);
    });
    await runDurableObjectAlarm(stub(house.id));
    const second = await waitFor(() => forSub(calls, sub)[1]);
    const p = await readPush(second, sub);
    expect(p.body).toBe('ต้น ส่งข้อความส่วนตัว: สาม\n(ข้อความใหม่ 3 ข้อความ)');
    expect(p.tag).toBe(`${house.id}:d:${a.uid}`);
    expect(second.headers.topic).toBe(forSub(calls, sub)[0]!.headers.topic);

    // B opens the house: what was counted goes; the next message after B leaves is pushed at once
    const wb = await owner(house.id, b.cookie);
    expect(await rows(house.id, 'SELECT * FROM push_batch WHERE uid = ?', b.uid)).toEqual([]);
    wb.ws.close();
    await waitFor(async () => (await rows(house.id, 'SELECT 1 FROM push_batch')).length === 0);
  });

  it('a different sender is a different conversation', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const c = await signup('บอย');
    const house = await newHouse(a.cookie, 'บ้านสามคน');
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    const calls = fakePushService();
    const sub = await subscriberKeys();
    await subscribe(house.id, b.cookie, sub);
    const wa = await owner(house.id, a.cookie);
    const wc = await owner(house.id, c.cookie);
    wa.send({ t: 'dm', to: b.uid, text: 'จากต้น' });
    wc.send({ t: 'dm', to: b.uid, text: 'จากบอย' });
    await waitFor(() => forSub(calls, sub).length === 2);
    const bodies = await Promise.all(forSub(calls, sub).map((x) => readPush(x, sub)));
    expect(bodies.map((x) => x.body).sort()).toEqual(['ต้น ส่งข้อความส่วนตัว: จากต้น', 'บอย ส่งข้อความส่วนตัว: จากบอย']);
  });

  it('pushes mentions and replies in threads someone follows, to them only', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const subA = await subscriberKeys();
    const subB = await subscriberKeys();
    // room messages are pushed too (see push-room-chat.test.ts); this test is about mentions and thread replies only
    await subscribe(house.id, a.cookie, { ...subA.json, muted: PUSH_MUTE.rooms });
    await subscribe(house.id, b.cookie, { ...subB.json, muted: PUSH_MUTE.rooms });
    // B writes a message (and so follows replies to it), then leaves
    const wb = await owner(house.id, b.cookie);
    wb.send({ t: 'chat', text: 'ใครไปตลาดบ้าง', scope: 'all' });
    const root = (await wb.next('chat')).msg;
    wb.ws.close();
    const wa = await owner(house.id, a.cookie);
    await waitFor(async () => (await runInDurableObject(stub(house.id), (o: SpaceDO) => o.adminInfo()))?.online === 1);
    wa.send({ t: 'chat', text: 'ไปด้วย', scope: 'all', parent: root.id });
    const reply = await waitFor(() => forSub(calls, subB)[0]);
    expect(await readPush(reply, subB)).toMatchObject({
      body: 'ต้น ตอบในเธรดที่คุณติดตาม: ไปด้วย',
      tag: `${house.id}:t:${root.id}`,
    });
    // a mention in the house chat
    wa.send({ t: 'chat', text: `<@${b.uid}> ฝากซื้อกล้วย`, scope: 'all' });
    const mention = await waitFor(() => forSub(calls, subB)[1]);
    expect(await readPush(mention, subB)).toMatchObject({
      body: 'ต้น กล่าวถึงคุณ: @แพรว ฝากซื้อกล้วย',
      tag: `${house.id}:m:0:${a.uid}`,
    });
    // an ordinary message (no mention, not a reply) is not pushed; nor is anything to the writer
    wa.send({ t: 'chat', text: 'ฝนตก', scope: 'all' });
    await wa.next('chat', (m) => m.msg.text === 'ฝนตก');
    await sleep(100);
    expect(forSub(calls, subB)).toHaveLength(2);
    expect(forSub(calls, subA)).toHaveLength(0);
  });

  it('deletes a subscription the push service says is gone (404/410), and keeps the person’s other browser', async () => {
    const { a, b, house } = await houseOfTwo();
    const gone = await subscriberKeys();
    const missing = await subscriberKeys();
    const fine = await subscriberKeys();
    const calls = fakePushService((url) => (url === gone.endpoint ? 410 : url === missing.endpoint ? 404 : 201));
    for (const s of [gone, missing, fine]) await subscribe(house.id, b.cookie, s);
    const ws = await owner(house.id, a.cookie);
    ws.send({ t: 'dm', to: b.uid, text: 'ยังอยู่ไหม' });
    await waitFor(() => calls.length === 3);
    await waitFor(async () => (await rows(house.id, 'SELECT 1 FROM push_subs')).length === 1);
    expect(await rows(house.id, 'SELECT endpoint FROM push_subs')).toEqual([{ endpoint: fine.endpoint }]);
  });

  it('reminds of a game 30 minutes ahead without any LINE group, once, and not to people who said no', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const c = await signup('บอย');
    const house = await newHouse(a.cookie, 'บ้านนัด');
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    const calls = fakePushService();
    const [sa, sb, sc] = [await subscriberKeys(), await subscriberKeys(), await subscriberKeys()];
    await subscribe(house.id, a.cookie, sa);
    await subscribe(house.id, b.cookie, sb);
    await subscribe(house.id, c.cookie, sc);
    const wa = await owner(house.id, a.cookie);
    const at = Date.now() + 3 * 3_600_000;
    wa.send({ t: 'event.add', game: 'dummy', at, note: 'ใครแพ้ล้างจาน' });
    const { event } = await wa.next('event');
    const wc = await owner(house.id, c.cookie);
    wc.send({ t: 'event.rsvp', id: event.id, rsvp: 'no' });
    await wc.next('event', (m) => m.event.rsvp[c.uid] === 'no');
    wc.ws.close();
    // a new game hours ahead is not pushed (only its reminder is)
    await sleep(100);
    expect(calls).toEqual([]);

    await runInDurableObject(stub(house.id), (_o: SpaceDO, state) => {
      state.storage.sql.exec('UPDATE events SET at = ?', Date.now() + 20 * 60_000);
    });
    await runDurableObjectAlarm(stub(house.id));
    await waitFor(() => calls.length === 2);
    // the creator gets it too, even with the house open; the one who said no does not
    expect(forSub(calls, sc)).toHaveLength(0);
    const p = await readPush(forSub(calls, sb)[0]!, sb);
    expect(p.body).toMatch(/^⏰ อีก (19|20) นาที วงดัมมี่ /);
    expect(p.body).not.toContain('ล้างจาน'); // the note stays in the house
    expect(p.tag).toBe(`${house.id}:ev:${event.id}`);
    expect(p.url).toBe(`/h/${house.id}?event=${event.id}`);
    expect(Number(forSub(calls, sb)[0]!.headers.ttl)).toBeGreaterThan(19 * 60);
    expect(forSub(calls, sa)).toHaveLength(1);
    // never twice
    await runDurableObjectAlarm(stub(house.id));
    await sleep(100);
    expect(calls).toHaveLength(2);
  });

  it('a game set for within 30 minutes is pushed at once to the others who are away', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const [sa, sb] = [await subscriberKeys(), await subscriberKeys()];
    await subscribe(house.id, a.cookie, sa);
    await subscribe(house.id, b.cookie, sb);
    const wa = await owner(house.id, a.cookie);
    wa.send({ t: 'event.add', game: 'pokdeng', at: Date.now() + 10 * 60_000, note: '' });
    const p = await readPush(await waitFor(() => forSub(calls, sb)[0]), sb);
    expect(p.body).toMatch(/^📅 ต้น นัดวงป๊อกเด้ง .+ \(อีก 10 นาที\)$/);
    expect(forSub(calls, sa)).toHaveLength(0);
  });

  it('tells members who are away when the daily standup time comes, once, and never on a holiday', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const sb = await subscriberKeys();
    await subscribe(house.id, b.cookie, sb);
    const wa = await owner(house.id, a.cookie);
    const wake = async () => {
      await runInDurableObject(stub(house.id), (_o: SpaceDO, state) => state.storage.setAlarm(Date.now() + 60_000));
      await runDurableObjectAlarm(stub(house.id));
    };
    // the daily standup is at the current minute (Bangkok time), every day, and today is a holiday of the house
    const local = new Date(Date.now() + 7 * 3_600_000).toISOString();
    const today = local.slice(0, 10);
    wa.send({ t: 'lv', action: { op: 'hol', days: [{ day: today, name: 'วันหยุดของบ้าน' }], mode: 'skip' } });
    wa.send({ t: 'mt.config', daily: local.slice(11, 16), days: [0, 1, 2, 3, 4, 5, 6], turnSecs: 90 });
    expect((await wa.next('mt')).meet.off).toContain(today);
    await wake();
    await sleep(100);
    expect(forSub(calls, sb)).toHaveLength(0);
    // it works today after all: whoever has the house open hears of it, and those who are away are called
    wa.send({ t: 'lv', action: { op: 'hol.del', day: today } });
    expect((await wa.next('mt')).meet.off ?? []).not.toContain(today);
    await wake();
    const p = await readPush(await waitFor(() => forSub(calls, sb)[0]), sb);
    expect(p).toMatchObject({ body: 'ถึงเวลา Daily standup แล้ว เข้าห้องประชุมได้เลย', tag: `${house.id}:daily` });
    await wake();
    await sleep(100);
    expect(forSub(calls, sb)).toHaveLength(1);
  });
});

it('does not repeat a failed delivery or log the endpoint from a network exception', async () => {
  const sub = await subscriberKeys();
  const keys = await vapid(env);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error(`connection failed to ${sub.endpoint}`));
  const status = await sendPush(
    keys!,
    sub,
    { v: 1, title: 'title', body: 'message', tag: 'topic', url: '/' },
    { ttl: 300, subject: ORIGIN },
  );
  expect(status).toBe(0);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(JSON.stringify({ msg: 'push failed', host: new URL(sub.endpoint).host }));
});

describe('Web Push: per-browser settings', () => {
  it('classifies current notification keys including batched replies', () => {
    expect(['c:u1', 'i:u1'].map(pushCategory)).toEqual([PUSH_MUTE.calls, PUSH_MUTE.invites]);
    // a card, and what a meeting put on a board
    expect(['tk:7', 'tk:plan:3'].map(pushCategory)).toEqual([PUSH_MUTE.tasks, PUSH_MUTE.tasks]);
    // an appointment, and the list of the day
    expect(['cal:7', 'cal'].map(pushCategory)).toEqual([PUSH_MUTE.events, PUSH_MUTE.events]);
    expect(['d:u1', 'm:1:u1', 't:9', 'ev:4', 'daily', 'loan:3', 'test'].map(pushCategory)).toEqual([
      PUSH_MUTE.direct,
      PUSH_MUTE.activity,
      PUSH_MUTE.activity,
      PUSH_MUTE.events,
      PUSH_MUTE.daily,
      PUSH_MUTE.loans,
      0,
    ]);
  });

  it('filters before delivery, never sends hidden previews and preserves preferences on old client refresh', async () => {
    const { a, b, house } = await houseOfTwo();
    const calls = fakePushService();
    const muted = await subscriberKeys();
    const privateSub = await subscriberKeys();
    expect((await subscribe(house.id, b.cookie, { ...muted.json, muted: PUSH_MUTE.direct })).ok).toBe(true);
    await subscribe(house.id, b.cookie, muted);
    await subscribe(house.id, b.cookie, { ...privateSub.json, muted: PUSH_MUTE.preview | PUSH_MUTE.activity });
    const ws = await owner(house.id, a.cookie);
    ws.send({ t: 'dm', to: b.uid, text: 'ความลับ' });
    const dm = await waitFor(() => forSub(calls, privateSub)[0]);
    const safe = await readPush(dm, privateSub);
    expect(safe).toMatchObject({ private: true, title: 'ตั้งวง', body: 'มีการแจ้งเตือนใหม่' });
    expect(JSON.stringify(safe)).not.toContain('ความลับ');
    ws.send({ t: 'chat', text: `<@${b.uid}> สวัสดี`, scope: 'all' });
    const other = await waitFor(() => forSub(calls, muted)[0]);
    expect((await readPush(other, muted)).body).toContain('สวัสดี');
    expect(calls).toHaveLength(2);
  });

  it('rejects invalid bits and removes old choices and queued messages after account changes', async () => {
    const { a, b, house } = await houseOfTwo();
    const sub = await subscriberKeys();
    for (const muted of [-1, PUSH_MASK_MAX + 1, 2.5, '3'])
      expect((await subscribe(house.id, b.cookie, { ...sub.json, muted })).status).toBe(400);
    await subscribe(house.id, b.cookie, { ...sub.json, muted: PUSH_MUTE.direct });
    await rows(
      house.id,
      "INSERT INTO push_out(sub, uid, actor, msg, ttl, at) SELECT id, uid, '', '{}', 60, ? FROM push_subs",
      Date.now(),
    );
    expect(await rows(house.id, 'SELECT muted FROM push_preferences')).toEqual([{ muted: PUSH_MUTE.direct }]);
    await subscribe(house.id, a.cookie, sub);
    expect(await rows(house.id, 'SELECT * FROM push_out')).toEqual([]);
    expect(await rows(house.id, 'SELECT * FROM push_preferences')).toEqual([]);
  });

  it('discards a job muted after queueing without dropping the subscription', async () => {
    const { b, house } = await houseOfTwo();
    const sub = await subscriberKeys();
    const calls = fakePushService();
    await subscribe(house.id, b.cookie, sub);
    await rows(
      house.id,
      "INSERT INTO push_out(sub, uid, actor, msg, ttl, at) SELECT id, uid, '', ?, 60, ? FROM push_subs",
      JSON.stringify({ v: 1, title: 'h', body: 'secret', tag: `${house.id}:d:u`, url: '/' }),
      Date.now(),
    );
    await subscribe(house.id, b.cookie, { ...sub.json, muted: PUSH_MUTE.direct });
    await runDurableObjectAlarm(stub(house.id));
    expect(await rows(house.id, 'SELECT * FROM push_out')).toEqual([]);
    expect(await rows(house.id, 'SELECT 1 FROM push_subs')).toHaveLength(1);
    expect(calls).toEqual([]);
  });
});
