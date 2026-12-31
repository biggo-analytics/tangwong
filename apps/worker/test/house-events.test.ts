import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, type Client, connect, inviteAndJoin, newHouse, setSchemaBefore, signup } from './helpers';

const WEEK_MS = 7 * 86400000;
const clients: Client<SpaceServerMsg>[] = [];
afterEach(() => {
  for (const c of clients.splice(0)) c.ws.close();
});

async function setup() {
  const owner = await signup('เจ้าของ');
  const { id } = await newHouse(owner.cookie);
  const open = async (cookie: string) => {
    const c = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
    clients.push(c);
    const welcome = await c.next('welcome');
    return { c, welcome };
  };
  const friend = async (name: string) => {
    const user = await signup(name);
    await inviteAndJoin(owner.cookie, user.cookie, id);
    return { ...user, ...(await open(user.cookie)) };
  };
  const { c, welcome } = await open(owner.cookie);
  const at = Date.now() + 3600000;
  const add = { t: 'event.add', game: 'meeting', target: { meet: 'meet' }, note: 'ไทย', at };
  return { id, c, owner, add, friend, welcome };
}

it('creates all weeks or none, verifies destinations and restricts cancelling a series to the host or staff', async () => {
  const { c, add, friend, welcome } = await setup();
  c.send({ ...add, weeks: 8, at: add.at + 3 * WEEK_MS });
  expect((await c.next('error')).code).toBe('bad_time');
  c.send({ ...add, target: { meet: 'rm9999' } });
  expect((await c.next('error')).code).toBe('bad_destination');
  const table = welcome.tables.find((t) => t.game === 'dummy')!.table;
  c.send({ ...add, target: { table } });
  expect((await c.next('error')).code).toBe('bad_destination');
  c.send({ ...add, weeks: 3, target: { table }, game: 'dummy' });
  const { event: a } = await c.next('event');
  const { event: b } = await c.next('event');
  const { event: d } = await c.next('event');
  expect(d).toMatchObject({ target: { table }, series: { id: a.id, week: 3, weeks: 3 }, at: add.at + 2 * WEEK_MS });
  const f = await friend('เพื่อน');
  expect(f.welcome.events).toHaveLength(3);
  f.c.send({ t: 'event.del', id: a.id, future: true });
  expect((await f.c.next('error')).code).toBe('not_allowed');
  c.send({ t: 'event.del', id: b.id, future: true });
  await c.next('event.del', (m) => m.id === b.id);
  await c.next('event.del', (m) => m.id === d.id);
  const late = await friend('มาสาย');
  expect(late.welcome.events).toEqual([a]);
});

it('keeps one FIFO queue per occurrence, ignores repeated yes, and promotes on cancellation and erasure', async () => {
  const { c, add, friend, id, owner } = await setup();
  c.send({ ...add, weeks: 2, capacity: 1 });
  const { event: first } = await c.next('event');
  const { event: second } = await c.next('event');
  const a = await friend('กบ');
  const b = await friend('นก');
  const send = async (client: Client<SpaceServerMsg>, rsvp = 'yes') => {
    client.send({ t: 'event.rsvp', id: first.id, rsvp });
    return (await c.next('event')).event;
  };
  expect((await send(a.c)).waiting).toEqual([a.uid]);
  expect((await send(b.c)).waiting).toEqual([a.uid, b.uid]);
  expect((await send(a.c)).waiting).toEqual([a.uid, b.uid]);
  expect(await send(c, 'no')).toMatchObject({ waiting: [b.uid], rsvp: { [owner.uid]: 'no', [a.uid]: 'yes' } });
  expect((await api(`/api/houses/${id}/forget-me`, { cookie: a.cookie, body: {} })).status).toBe(200);
  const { event } = await c.next('event');
  expect(event.rsvp).toEqual({ [owner.uid]: 'no', [b.uid]: 'yes' });
  expect(event.waiting).toBeUndefined();
  const f = await friend('ใหม่');
  expect(f.welcome.events).toEqual([event, second]);
});

it('upgrades legacy dates once without changing responses or rearming sent reminders', async () => {
  const { id, owner, friend, add } = await setup();
  const stub = env.SPACE.get(env.SPACE.idFromName(id));
  const old = {
    id: 17,
    at: add.at,
    name: 'เจ้าของ',
    uid: owner.uid,
    game: 'dummy',
    note: 'เดิม',
    rsvp: { [owner.uid]: 'yes' },
  };
  await runInDurableObject(stub, (_object, { storage }) => {
    const { sql } = storage;
    sql.exec('ALTER TABLE events DROP COLUMN details');
    sql.exec(
      'INSERT INTO events(id, at, name, uid, game, note, rsvp, reminded) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
      old.id,
      old.at,
      old.name,
      old.uid,
      old.game,
      old.note,
      JSON.stringify(old.rsvp),
    );
    setSchemaBefore(sql, 'eventDetails');
    migrateHouse(storage);
    migrateHouse(storage);
    expect(sql.exec('SELECT details, reminded FROM events').one()).toEqual({ details: '{}', reminded: 1 });
  });
  const member = await friend('เพื่อน');
  expect(member.welcome.events).toEqual([old]);
  member.c.send({ t: 'event.rsvp', id: old.id, rsvp: 'maybe' });
  expect((await member.c.next('event')).event).toEqual({ ...old, rsvp: { ...old.rsvp, [member.uid]: 'maybe' } });
  member.c.send({ ...add, capacity: 1, weeks: 2 });
  expect((await member.c.next('event')).event).toMatchObject({ id: 18, series: { id: 18, week: 1, weeks: 2 } });
});
