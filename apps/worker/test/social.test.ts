import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { SocialAction, SocialState, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, inviteAndJoin, LOOK, newHouse, signup } from './helpers';

const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const send = (socket: Client<SpaceServerMsg>, action: SocialAction) => socket.send({ t: 'social', action });
const setup = async () => {
  const a = await signup('คนตั้งวง');
  const b = await signup('คนมาร่วม');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  const welcome = await ca.next('welcome');
  return { a, b, id, ca, welcome };
};
const read = (sql: SqlStorage): SocialState =>
  JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'activities:social'").one().v);

it('delivers gifts to an offline friend, validates identity, keeps bystanders out and purges both directions', async () => {
  const { a, b, id, ca, welcome } = await setup();
  expect(welcome.social?.gifts).toEqual([]);
  const c = await signup('ผู้มาเยือน');
  const gift = { kind: 'gift', to: b.uid, item: 'coffee', note: 'ขอบใจมาก' } as const;
  ca.send({ t: 'social', action: { ...gift, uid: b.uid } });
  expect((await ca.next('error')).code).toBe('bad_message');
  send(ca, { ...gift, to: c.uid });
  expect((await ca.next('activity.error')).message).toBeTruthy();
  send(ca, gift);
  const sent = (await ca.next('social.view')).view.gifts[0]!;
  expect(sent).toMatchObject({ uid: a.uid, note: gift.note, read: false });
  await inviteAndJoin(a.cookie, c.cookie, id);
  const cc = await open(id, c.cookie);
  expect((await cc.next('welcome')).social?.gifts).toEqual([]);
  const cb = await open(id, b.cookie);
  expect((await cb.next('welcome')).social?.gifts).toEqual([sent]);
  send(cb, { kind: 'unwrap', id: sent.id });
  expect((await ca.next('social.view')).view.gifts[0]?.read).toBe(true);
  expect((await cc.next('social.view')).view.gifts).toEqual([]);
  send(cb, { ...gift, to: a.uid });
  expect((await ca.next('social.view')).view.gifts).toHaveLength(2);
  send(cb, { kind: 'capsule', to: a.uid, note: 'ถึงวันพรุ่งนี้', at: Date.now() + 86_400_000 });
  await ca.next('social.view', (m) => m.view.capsules.length > 0);
  expect((await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: b.cookie })).ok).toBe(true);
  expect((await ca.next('social.view')).view).toMatchObject({ gifts: [], capsules: [] });
  await runInDurableObject(stub(id), (_, state) => {
    const data = JSON.stringify(read(state.storage.sql));
    expect(data).not.toContain(b.uid);
    expect(data).not.toContain(gift.note);
  });
});

it('joins an installed table by id and converts only a winning poll into one house calendar event', async () => {
  const { a, b, id, ca, welcome } = await setup();
  const cb = await open(id, b.cookie);
  await cb.next('welcome');
  const table = welcome.tables[0]!;
  send(ca, { kind: 'invite', table: table.table, target: table.seats });
  expect((await cb.next('social.view')).view.invites).toMatchObject([{ table: table.table, uid: a.uid }]);
  const time = Date.now() + 86_400_000;
  const title = 'นัดกันในบ้าน';
  send(ca, { kind: 'poll', title, times: [time, time + 86_400_000] });
  const poll = (await cb.next('social.view')).view.polls[0]!;
  send(cb, { kind: 'vote', id: poll.id, time, yes: true });
  const mine = (await cb.next('social.view')).view.polls[0]!;
  expect(mine.slots[0]).toEqual({ time, voted: true, count: 1 });
  const book = { kind: 'schedule', id: poll.id, time } as const;
  send(cb, book);
  await cb.next('activity.error');
  send(ca, book);
  expect((await cb.next('event')).event).toMatchObject({ game: 'hangout', at: time, note: title, uid: a.uid });
  expect((await cb.next('social.view')).view.polls).toEqual([]);
  send(ca, book);
  await ca.next('activity.error');
  const latest = await (await open(id, b.cookie)).next('welcome');
  expect(latest.events).toHaveLength(1);
  expect(latest.social?.polls).toEqual([]);
});

it('fires one persisted house alarm for both a timed photo and a sealed capsule, including after reconnect', async () => {
  const { a, b, id, ca } = await setup();
  const cb = await open(id, b.cookie);
  await cb.next('welcome');
  const note = 'เปิดพร้อมกัน';
  send(ca, { kind: 'capsule', to: null, note, at: Date.now() + 86_400_000 });
  expect((await cb.next('social.view')).view.capsules[0]).not.toHaveProperty('note');
  expect((await (await open(id, a.cookie)).next('welcome')).social?.capsules[0]).not.toHaveProperty('note');
  send(ca, { kind: 'photo', scene: 'park', pose: 'stand' });
  const camera = (await cb.next('social.view')).view.camera!;
  send(cb, { kind: 'pose', pose: 'jump', id: camera.id });
  expect((await cb.next('social.view')).view.camera?.people[1]).toMatchObject({ uid: b.uid, look: LOOK });
  send(ca, { kind: 'snap', id: camera.id });
  await cb.next('social.view', (m) => !!m.view.camera?.snapAt);
  await runInDurableObject(stub(id), (_, state) => {
    const sql = state.storage.sql;
    const s = read(sql);
    expect(Number(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='activities:next'").one().v)).toBe(
      s.camera?.snapAt,
    );
    const past = Date.now() - 100;
    s.capsules[0]!.opens = past;
    s.camera!.snapAt = past;
    sql.exec("UPDATE kv SET v=? WHERE k='activities:social'", JSON.stringify(s));
    sql.exec("UPDATE kv SET v=? WHERE k='activities:next'", String(past));
  });
  expect(await runDurableObjectAlarm(stub(id))).toBe(true);
  const view = (await cb.next('social.view', (m) => m.view.album.length === 1)).view;
  expect(view.capsules[0]?.note).toBe(note);
  expect(view.album[0]?.people).toHaveLength(2);
  expect(view.camera).toBeNull();
  const rejoined = (await (await open(id, b.cookie)).next('welcome')).social;
  expect(rejoined).toEqual(view);
});
