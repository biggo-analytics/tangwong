import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUSH_GAP_MS } from '../src/push';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, readPush, subscriberKeys } from './push-helpers';

/* How often what one member does may ring the devices of the others, or write in the LINE group of the house. */

afterEach(() => vi.restoreAllMocks());

const HOUR = 3_600_000;
const spaceOf = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const open = async (id: string, cookie: string) => {
  const c = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
  await c.next('welcome');
  return c;
};

/** Somebody away with a phone that takes notices, and a member who is here and busy. */
async function home() {
  const away = await signup('แพรว');
  const busy = await signup('ต้น');
  const { id } = await newHouse(away.cookie, 'บ้านริมคลอง');
  await inviteAndJoin(away.cookie, busy.cookie, id);
  const calls = fakePushService();
  const sub = await subscriberKeys();
  await api(`/api/houses/${id}/push`, { body: sub.json, cookie: away.cookie });
  const c = await open(id, busy.cookie);
  const pushes = () => calls.filter((x) => x.endpoint === sub.endpoint);
  const texts = () => Promise.all(pushes().map(async (x) => (await readPush(x, sub)).body));
  /** The window in which messages are counted instead of pushed is over. */
  const later = async () => {
    await runInDurableObject(spaceOf(id), (_o: SpaceDO, s) => {
      s.storage.sql.exec('UPDATE push_batch SET last = last - ?', PUSH_GAP_MS);
      s.storage.setAlarm(Date.now() + 60_000);
    });
    await runDurableObjectAlarm(spaceOf(id));
    await sleep(150);
  };
  return { id, away, busy, c, sub, pushes, texts, later };
}

describe('new events', () => {
  it('are announced a few times in a row, and one that is over already is not', async () => {
    const { id, c, pushes } = await home();
    const line = () =>
      vi
        .mocked(globalThis.fetch)
        .mock.calls.filter(([to]) => String(to instanceof Request ? to.url : to).startsWith('https://api.line.me/'))
        .length;
    await runInDurableObject(spaceOf(id), (o: SpaceDO) => o.setLineGroup('Cgroup123'));
    for (let i = 0; i < 4; i++)
      c.send({ t: 'event.add', game: 'dummy', at: Date.now() - HOUR / 2, note: `เลยแล้ว ${i}` });
    await waitFor(() => c.msgs.filter((m) => m.t === 'event').length === 4);
    await sleep(100);
    expect([line(), pushes().length]).toEqual([0, 0]);
    // (within the time in which a new event is a reminder too)
    for (let i = 0; i < 12; i++)
      c.send({ t: 'event.add', game: 'dummy', at: Date.now() + 60_000 * (i + 5), note: `${i}` });
    await waitFor(() => c.msgs.filter((m) => m.t === 'event').length === 16);
    await waitFor(() => line() >= 5 && pushes().length >= 5);
    await sleep(150);
    expect([line(), pushes().length]).toEqual([5, 5]);
  });

  it('that are over do not push a plan off the list', async () => {
    const { id, away, c } = await home();
    const plan = await open(id, away.cookie);
    plan.send({ t: 'event.add', game: 'dummy', at: Date.now() + 24 * HOUR, note: 'นัดจริง' });
    await plan.next('event');
    // as many as a member could add over an evening
    await runInDurableObject(spaceOf(id), (_o: SpaceDO, s) => {
      s.storage.sql.exec(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 40)
         INSERT INTO events(uid, name, game, at, note, rsvp) SELECT 'x', 'x', 'dummy', ?, 'ขยะ', '{}' FROM n`,
        Date.now() - 2 * HOUR,
      );
    });
    plan.ws.close();
    const again = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, away.cookie);
    const { events } = await again.next('welcome');
    expect(events.some((e) => e.note === 'นัดจริง')).toBe(true);
    expect(events.map((e) => e.at)).toEqual(events.map((e) => e.at).sort((a, b) => a - b));
    // and there is an end to how many of them can be added
    for (let i = 0; i < 40; i++) {
      c.send({ t: 'event.add', game: 'dummy', at: Date.now() - HOUR / 2, note: `ขยะ ${i}` });
      if (i % 15 === 14) await sleep(1000);
    }
    await waitFor(() => c.msgs.some((m) => m.t === 'error' && m.code === 'too_many_events'));
  });
});

describe('messages waiting to be pushed', () => {
  it('are forgotten when they are deleted, and pushed as they are after an edit', async () => {
    const { away, c, texts, later } = await home();
    const say = async (text: string) => {
      c.send({ t: 'chat', text, scope: 'all' });
      return (await c.next('chat', (m) => m.msg.text === text)).msg.id;
    };
    await say('หนึ่ง');
    await waitFor(async () => (await texts()).length === 1);
    // sent to the wrong room, and taken back before the next notice goes out
    const wrong = await say('รหัสวายฟาย 1234');
    c.send({ t: 'msg.del', id: wrong });
    await c.next('msg.gone', (m) => m.id === wrong);
    const edited = await say('เงินเดือน 99999');
    c.send({ t: 'msg.edit', id: edited, text: 'แก้แล้ว' });
    await sleep(100);
    await later();
    const all = (await texts()).join('\n');
    expect(all).not.toMatch(/1234|99999/);
    expect(away.uid).toBeTruthy();
  });

  it('in many threads ring a few times, not once for every thread', async () => {
    const { away, c, pushes, later } = await home();
    for (let i = 0; i < 16; i++) {
      c.send({ t: 'chat', text: `หัวข้อ ${i}`, scope: 'all' });
      const { msg } = await c.next('chat', (m) => m.msg.text === `หัวข้อ ${i}`);
      c.send({ t: 'chat', text: `<@${away.uid}> รบกวน ${i}`, scope: 'all', parent: msg.id });
      await sleep(110);
    }
    await sleep(200);
    // one for the room, one each for the first threads, and one for all the others
    expect(pushes().length).toBeGreaterThanOrEqual(3);
    expect(pushes().length).toBeLessThanOrEqual(8);
    const before = pushes().length;
    await later();
    // what did not ring is in the notices of the next window, not lost
    expect(pushes().length).toBeGreaterThan(before);
  });
});

describe('what somebody does with boards and days off', () => {
  it('rings a number of times in a row, and the bell lists all of it', async () => {
    const { id, away, c, pushes } = await home();
    c.send({ t: 'tk.board.add', name: 'งาน', initialLists: ['ก'], members: [away.uid], ref: 'b' });
    const { board } = await c.next('tk.board.created', (m) => m.ref === 'b');
    c.send({ t: 'tk.open', board });
    const { lists } = await c.next('tk.board', (m) => m.board.id === board);
    for (let i = 0; i < 26; i++) {
      c.send({ t: 'tk.card.add', list: lists[0]!.id, title: `ให้แพรว ${i}`, who: [away.uid] });
      if (i % 9 === 8) await sleep(600);
    }
    await waitFor(() => c.msgs.filter((m) => m.t === 'tk.card').length >= 26);
    await waitFor(() => pushes().length >= 20);
    await sleep(200);
    expect(pushes().length).toBeLessThanOrEqual(21);
    const me = await open(id, away.cookie);
    me.send({ t: 'tk.notices' });
    expect((await me.next('tk.notices')).items.length).toBe(26);
  });
});

describe('the activity feed', () => {
  it('keeps no more than it shows, so a reaction never searches through years of it', async () => {
    const { id, away, busy, c } = await home();
    const her = await open(id, away.cookie);
    her.send({ t: 'chat', text: 'หวัดดี', scope: 'all' });
    const first = (await c.next('chat')).msg.id;
    const rows = (uid: string) =>
      runInDurableObject(
        spaceOf(id),
        (_o: SpaceDO, s) =>
          s.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM activity WHERE uid = ?', uid).one().n,
      );
    await runInDurableObject(spaceOf(id), (_o: SpaceDO, s) => {
      // the last of them is number 1998, and every twentieth new one tidies up
      for (const uid of ['somebody', away.uid])
        s.storage.sql.exec(
          `INSERT INTO activity(id, uid, type, kind, mid, actor, at, read)
           WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 450)
           SELECT i + ?, ?, 'mention', 'c', ?, ?, ?, 1 FROM n`,
          uid === away.uid ? 1548 : 1000,
          uid,
          first,
          busy.uid,
          Date.now(),
        );
    });
    expect(await rows(away.uid)).toBe(450);
    for (const emoji of ['👍', '❤️']) c.send({ t: 'msg.rx', id: first, emoji, on: true });
    const feed = await her.next('act', (m) => m.fresh?.[0]?.emoji === '❤️');
    expect(feed.items).toHaveLength(100);
    expect(feed.items.slice(0, 3).map((i) => [i.type, i.emoji])).toEqual([
      ['rx', '❤️'],
      ['rx', '👍'],
      ['mention', undefined],
    ]);
    expect([await rows(away.uid), await rows('somebody')]).toEqual([100, 450]);
    // and the same reaction again is still not news
    for (const on of [false, true]) c.send({ t: 'msg.rx', id: first, emoji: '👍', on });
    await sleep(150);
    expect(await rows(away.uid)).toBe(100);
  });
});
