import { env, runInDurableObject } from 'cloudflare:test';
import { DESK_NOTE_MAX, isDeskItem, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;
type Who = { uid: string; cookie: string; sid: number; c: Client<M> };

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const sql = <T>(house: { id: string }, q: string, ...args: (string | number)[]) =>
  runInDurableObject(
    stub(house),
    (_o: SpaceDO, state) => state.storage.sql.exec<Record<string, never>>(q, ...args).toArray() as T[],
  );

// Sign-ups and invites are rate limited: the same four people share one house, wiped before every test.
let shared: { house: { id: string }; users: { cookie: string; uid: string }[] } | undefined;
const open: Client<M>[] = [];
async function setup() {
  if (!shared) {
    const users = [];
    for (const n of ['เจ้าของ', 'ต้น', 'แพรว', 'ผู้ดูแล']) users.push(await signup(n));
    const house = await newHouse(users[0]!.cookie, 'บ้านโต๊ะประจำ');
    for (const u of users.slice(1)) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    await api(`/api/houses/${house.id}/members/${users[3]!.uid}/role`, {
      body: { role: 'mod' },
      cookie: users[0]!.cookie,
    });
    shared = { house, users };
  }
  const { house, users } = shared;
  for (const c of open.splice(0)) c.ws.close();
  await sleep(30);
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    for (const t of [
      'rooms',
      'decor',
      'walls',
      'doors',
      'land',
      'corridors',
      'room_pass',
      'desks',
      'desk_sit',
      'desk_notes',
    ])
      state.storage.sql.exec(`DELETE FROM ${t}`);
    const m = o as unknown as Record<string, Map<unknown, unknown>>;
    for (const k of ['layoutRate', 'deskTransfers']) m[k]?.clear();
  });
  const people = await Promise.all(users.map((u) => join(house, u)));
  const [owner, ton, praew, mod] = people as [Who, Who, Who, Who];
  owner.c.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await ton.c.next('layout', (m) => m.did === 'land');
  owner.c.send({ t: 'room.prefab', prefab: 'office-8', x: 62, y: 2 });
  const batch = await ton.c.next('decor.batch');
  owner.c.send({ t: 'room.prefab', prefab: 'private-work', x: 62, y: 18 });
  const priv = await ton.c.next('decor.batch');
  const chairs = batch.decor.filter((d) => isDeskItem(d.item)).map((d) => d.id);
  const privChair = priv.decor.find((d) => isDeskItem(d.item))!.id;
  // let the others' copies settle
  await sleep(50);
  for (const w of people) w.c.msgs.length = 0;
  return { house, owner, ton, praew, mod, chairs, privChair, users };
}
async function join(house: { id: string }, u: { cookie: string; uid: string }): Promise<Who> {
  const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
  open.push(c);
  return { ...u, sid: (await c.next('welcome')).sid, c };
}
const own = (w: Who, id: number, op: string, extra: Record<string, unknown> = {}) =>
  w.c.send({ t: 'desk.own', id, op, ...extra });

const note = (w: Who, chair: number, text: string, priv?: boolean) =>
  w.c.send({ t: 'desknote.add', chair, text, ...(priv ? { priv } : {}) });
const rows = (house: { id: string }) =>
  sql<{ id: number; chair: number; uid: string; priv: number; text: string }>(
    house,
    'SELECT id, chair, uid, priv, text FROM desk_notes ORDER BY id',
  );
const seen = (w: Who) => w.c.msgs.filter((m) => m.t === 'desknote' || m.t === 'desknote.del');

it('a note goes only on a desk that has an owner', async () => {
  const { chairs, privChair, ton, praew } = await setup();
  note(praew, chairs[0]!, 'ไม่มีเจ้าของ');
  expect((await praew.c.next('error')).code).toBe('desknote_no_owner');
  note(praew, 999_999, 'ไม่ใช่โต๊ะ');
  expect((await praew.c.next('error')).code).toBe('no_desk');
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  note(praew, chairs[0]!, 'ถึงต้น');
  expect((await ton.c.next('desknote')).note).toMatchObject({
    chair: chairs[0],
    uid: praew.uid,
    name: 'แพรว',
    text: 'ถึงต้น',
  });
  // a desk in a private room nobody owns has no owner either
  note(praew, privChair, 'ห้องส่วนตัว');
  expect((await praew.c.next('error', (m) => m.code === 'desknote_no_owner')).code).toBe('desknote_no_owner');
});

it('anyone may leave a public note on another desk; everyone sees it, and a newcomer too', async () => {
  const { house, chairs, ton, praew, mod, users } = await setup();
  own(ton, chairs[0]!, 'claim');
  await mod.c.next('desks');
  note(praew, chairs[0]!, 'พรุ่งนี้ส่งงาน');
  for (const w of [ton, praew, mod]) expect((await w.c.next('desknote')).note.text).toBe('พรุ่งนี้ส่งงาน');
  const late = await connect<M>(`/api/houses/${house.id}/ws`, users[1]!.cookie);
  open.push(late);
  expect((await late.next('welcome')).deskNotes).toHaveLength(1);
});

it('a private note reaches only its writer: never another socket, not even in a later welcome', async () => {
  const { house, chairs, ton, praew, mod, users } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  for (const w of [ton, praew, mod]) w.c.msgs.length = 0;
  // two tabs of the writer both get it
  const tab2 = await connect<M>(`/api/houses/${house.id}/ws`, users[2]!.cookie);
  open.push(tab2);
  await tab2.next('welcome');
  note(praew, chairs[0]!, 'ของฉันคนเดียว', true);
  expect((await praew.c.next('desknote')).note).toMatchObject({ priv: true, text: 'ของฉันคนเดียว' });
  expect((await tab2.next('desknote')).note.priv).toBe(true);
  await sleep(80);
  // the desk's owner and everyone else hear nothing
  expect(seen(ton)).toHaveLength(0);
  expect(seen(mod)).toHaveLength(0);
  // a new screen of the owner learns nothing of it; the writer's own new screen does
  const tonAgain = await connect<M>(`/api/houses/${house.id}/ws`, users[1]!.cookie);
  open.push(tonAgain);
  expect((await tonAgain.next('welcome')).deskNotes ?? []).toEqual([]);
  const praewAgain = await connect<M>(`/api/houses/${house.id}/ws`, users[2]!.cookie);
  open.push(praewAgain);
  expect((await praewAgain.next('welcome')).deskNotes).toMatchObject([{ priv: true, text: 'ของฉันคนเดียว' }]);
  // and the owner cannot take it down
  ton.c.send({ t: 'desknote.del', id: (await rows(house))[0]!.id });
  expect((await ton.c.next('error')).code).toBe('not_allowed');
  expect(await rows(house)).toHaveLength(1);
});

const pin = (w: Who, id: number, on: boolean) => w.c.send({ t: 'desknote.pin', id, on });

it('a public note is pinned by its writer or the desk owner, one per desk; a private one never; others are refused', async () => {
  const { house, chairs, ton, praew, mod } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  note(praew, chairs[0]!, 'หนึ่ง');
  note(mod, chairs[0]!, 'สอง');
  note(praew, chairs[0]!, 'ลับ', true);
  await sleep(150);
  const [first, second, secret] = (await rows(house)).map((r) => r.id) as [number, number, number];
  for (const w of [ton, praew, mod]) w.c.msgs.length = 0;
  // someone who wrote neither and does not own the desk may not
  pin(praew, second, true);
  expect((await praew.c.next('error')).code).toBe('not_allowed');
  // a private note never shows on the map
  pin(praew, secret, true);
  expect((await praew.c.next('error', (m) => m.code === 'desknote_private')).code).toBe('desknote_private');
  pin(ton, 999_999, true);
  expect((await ton.c.next('error')).code).toBe('no_note');
  // the writer pins theirs: everybody hears it
  pin(praew, first, true);
  for (const w of [ton, praew, mod])
    expect((await w.c.next('desknote')).note).toMatchObject({ id: first, pinned: true });
  // the desk's owner pins the other one: the first comes off, the second goes on
  for (const w of [ton, praew, mod]) w.c.msgs.length = 0;
  pin(ton, second, true);
  const heard = [await mod.c.next('desknote'), await mod.c.next('desknote')].map((m) => ({
    id: m.note.id,
    pinned: !!m.note.pinned,
  }));
  expect(heard).toEqual(
    expect.arrayContaining([
      { id: first, pinned: false },
      { id: second, pinned: true },
    ]),
  );
  expect(await sql(house, 'SELECT id FROM desk_notes WHERE pinned = 1')).toEqual([{ id: second }]);
  // taking it off (and asking again to do the same changes nothing)
  pin(mod, second, false);
  expect((await ton.c.next('desknote', (m) => m.note.id === second && !m.note.pinned)).note.pinned).toBeUndefined();
  pin(mod, second, false);
  await sleep(60);
  expect(await sql(house, 'SELECT id FROM desk_notes WHERE pinned = 1')).toEqual([]);
});

it('keeps notes to 200 characters, 10 public per desk, 10 private per desk per person, 30 per person', {
  timeout: 60_000,
}, async () => {
  const { house, owner, chairs, ton, praew, mod } = await setup();
  const people = [ton, mod, owner, praew];
  for (const [i, w] of people.entries()) own(w, chairs[i]!, 'claim');
  await sleep(100);
  for (const w of people) w.c.msgs.length = 0;
  // too long (or empty) never reaches storage
  note(praew, chairs[0]!, 'ก'.repeat(DESK_NOTE_MAX + 1));
  note(praew, chairs[0]!, '   ');
  await sleep(80);
  expect(await rows(house)).toHaveLength(0);
  praew.c.msgs.length = 0;
  const burst = async (n: number, f: (i: number) => void) => {
    for (let i = 0; i < n; i++) {
      f(i);
      if (i % 4 === 3) await sleep(250);
    }
    await sleep(250);
  };
  // 200 characters exactly is fine; 10 public on one desk from anyone together, the eleventh is refused
  note(praew, chairs[0]!, 'ก'.repeat(DESK_NOTE_MAX));
  await burst(9, (i) => note(i % 2 ? mod : praew, chairs[0]!, `n${i}`));
  note(praew, chairs[0]!, 'สิบเอ็ด');
  expect((await praew.c.next('error')).code).toBe('desknote_full');
  expect((await rows(house)).filter((r) => r.chair === chairs[0] && !r.priv)).toHaveLength(10);
  // 10 private on one desk for one person, and the public wall does not count against them
  await burst(10, (i) => note(mod, chairs[0]!, `p${i}`, true));
  note(mod, chairs[0]!, 'p10', true);
  expect((await mod.c.next('error')).code).toBe('desknote_full');
  // up to 30 in all for one person: praew has 6 public here, then fills two more desks (10 each) and 4 private ones
  for (const c of [1, 2]) await burst(10, (i) => note(praew, chairs[c]!, `x${c}${i}`));
  await burst(4, (i) => note(praew, chairs[0]!, `q${i}`, true));
  expect((await rows(house)).filter((r) => r.uid === praew.uid)).toHaveLength(30);
  praew.c.msgs.length = 0;
  note(praew, chairs[3]!, 'เกิน', true);
  expect((await praew.c.next('error')).code).toBe('desknote_quota');
});

it('the writer takes down their own; the desk owner clears the public ones on their desk; nobody else may', async () => {
  const { house, chairs, ton, praew, mod } = await setup();
  own(ton, chairs[0]!, 'claim');
  await mod.c.next('desks');
  note(praew, chairs[0]!, 'a');
  note(praew, chairs[0]!, 'b');
  const ids = [(await ton.c.next('desknote')).note.id, (await ton.c.next('desknote')).note.id];
  mod.c.send({ t: 'desknote.del', id: ids[0]! });
  expect((await mod.c.next('error')).code).toBe('not_allowed');
  ton.c.send({ t: 'desknote.del', id: ids[0]! });
  expect((await praew.c.next('desknote.del')).ids).toEqual([ids[0]]);
  praew.c.send({ t: 'desknote.del', id: ids[1]! });
  expect((await ton.c.next('desknote.del', (m) => m.ids[0] === ids[1])).ids).toEqual([ids[1]]);
  praew.c.send({ t: 'desknote.del', id: ids[1]! });
  expect((await praew.c.next('error')).code).toBe('no_note');
  expect(await rows(house)).toHaveLength(0);
});

it('letting a desk go clears the notes on it; handing it over keeps them', async () => {
  const { house, chairs, ton, praew } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  note(praew, chairs[0]!, 'x');
  await praew.c.next('desknote');
  own(ton, chairs[0]!, 'transfer', { to: praew.uid });
  own(praew, chairs[0]!, 'accept');
  await praew.c.next('desks', (m) => m.desks[0]?.owner === praew.uid);
  expect(await rows(house)).toHaveLength(1);
  own(praew, chairs[0]!, 'release');
  expect((await ton.c.next('desknote.del')).ids).toHaveLength(1);
  expect(await rows(house)).toHaveLength(0);
});

it('deleting the desk hides its notes, undo brings them back, and they go for good when the undo time is up', async () => {
  const { house, owner, chairs, ton, praew } = await setup();
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks');
  note(praew, chairs[0]!, 'อยู่ที่โต๊ะ');
  await praew.c.next('desknote');
  owner.c.send({ t: 'decor.del', id: chairs[0]! });
  await ton.c.next('decor.gone', (m) => m.id === chairs[0]);
  // hidden with the desk: kept in storage so undo has them
  expect(await rows(house)).toHaveLength(1);
  owner.c.send({ t: 'decor.undo' });
  await ton.c.next('decor.batch', (m) => m.decor.some((d) => d.id === chairs[0]));
  expect(await rows(house)).toHaveLength(1);
  const again = await connect<M>(`/api/houses/${house.id}/ws`, ton.cookie);
  open.push(again);
  expect((await again.next('welcome')).deskNotes).toHaveLength(1);
  // deleted again and left alone past the undo window: forgotten for good
  owner.c.send({ t: 'decor.del', id: chairs[0]! });
  await again.next('decor.gone', (m) => m.id === chairs[0]);
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    state.storage.sql.exec('UPDATE decor SET gone_at = 1 WHERE gone_with = 0');
    (o as unknown as { forgetOldRooms(now: number): void }).forgetOldRooms(Date.now());
  });
  expect(await rows(house)).toHaveLength(0);
});

// last: it removes a person from the house the other tests share
it('leaving the house erases what the person wrote, private ones too, and the notes on the desk they give up', async () => {
  const { house, chairs, ton, praew, mod } = await setup();
  own(mod, chairs[1]!, 'claim');
  own(ton, chairs[0]!, 'claim');
  await praew.c.next('desks', (m) => m.desks.length === 2);
  note(ton, chairs[1]!, 'ต้นเขียน');
  note(ton, chairs[1]!, 'ต้นเขียนส่วนตัว', true);
  note(praew, chairs[0]!, 'แพรวเขียนบนโต๊ะต้น');
  note(praew, chairs[1]!, 'แพรวเขียนบนโต๊ะผู้ดูแล');
  await sleep(200);
  expect(await rows(house)).toHaveLength(4);
  const left = await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: ton.cookie });
  expect(left.status).toBe(200);
  await praew.c.next('desknote.del', (m) => m.ids.length >= 1);
  await sleep(100);
  // ton's two notes and the one on ton's desk are gone; only praew's note on the other desk stays
  expect((await rows(house)).map((r) => r.text)).toEqual(['แพรวเขียนบนโต๊ะผู้ดูแล']);
});
