import { env, runInDurableObject } from 'cloudflare:test';
import { KNOCK_WAIT_MS, PASS_MS, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;
type Who = { uid: string; cookie: string; sid: number; c: Client<M> };

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const kv = (house: { id: string }, k: string) =>
  runInDurableObject(
    stub(house),
    (_o: SpaceDO, state) =>
      state.storage.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v ?? null,
  );

/**
 * One house for every test (sign-ups and invites are rate limited): ต้น owns it, a mod, and two members. Each test
 * starts with an open, empty meeting room and fresh connections.
 */
let shared: { house: { id: string }; users: { cookie: string; uid: string }[] } | undefined;
const open: Client<M>[] = [];
async function setup() {
  if (!shared) {
    const users = [];
    for (const n of ['ต้น', 'แพรว', 'บอย', 'มะลิ']) users.push(await signup(n));
    const house = await newHouse(users[0]!.cookie, 'บ้านห้องประชุมล็อก');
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
    state.storage.sql.exec("DELETE FROM kv WHERE k IN ('meet', 'meetpass')");
    state.storage.sql.exec('DELETE FROM meet_chat');
    const m = o as unknown as Record<string, Map<unknown, unknown>>;
    for (const k of ['meetKnocks', 'meetKnockWait']) m[k]!.clear();
  });
  const people: Who[] = [];
  for (const u of users) people.push(await join(u));
  const [owner, praew, boy, mod] = people as [Who, Who, Who, Who];
  return { house, owner, praew, boy, mod };
}
async function join(u: { cookie: string; uid: string }): Promise<Who> {
  const c = await connect<M>(`/api/houses/${shared!.house.id}/ws`, u.cookie);
  open.push(c);
  return { ...u, sid: (await c.next('welcome')).sid, c };
}

const state = (zone: string, over: Record<string, unknown> = {}) => ({
  t: 'state',
  zone,
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: true,
  lock: false,
  call: false,
  ...over,
});
/** Walk into a zone and wait until `seen` sees it. */
async function walk(w: Who, zone: string, seen: Who) {
  w.c.send(state(zone));
  await seen.c.next('state', (m) => m.sid === w.sid && m.zone === zone);
}
/** แพรว and บอย sit in the meeting room, and แพรว locks it. */
async function lockedMeeting(people: Awaited<ReturnType<typeof setup>>) {
  const { praew, boy, owner } = people;
  await walk(praew, 'meet', owner);
  await walk(boy, 'meet', owner);
  praew.c.send({ t: 'mt.lock', on: true });
  await owner.c.next('mt', (m) => !!m.meet.locked);
}
/** Try to step into the meeting room: refused, and nobody sees me there. */
async function refused(w: Who, seen: Who) {
  w.c.send(state('meet'));
  await w.c.next('mt.denied');
  expect((await seen.c.next('state', (m) => m.sid === w.sid)).zone).not.toBe('meet');
}

it('people inside lock the meeting room and everyone in the house sees it; people outside cannot', async () => {
  const people = await setup();
  const { praew, boy, owner, mod } = people;
  // nobody can lock it from outside, not even the staff
  for (const w of [boy, owner]) {
    w.c.send({ t: 'mt.lock', on: true });
    expect((await w.c.next('error')).code).toBe('mt_not_in_room');
  }
  await walk(praew, 'meet', owner);
  await walk(boy, 'meet', owner);
  praew.c.send({ t: 'mt.lock', on: true });
  for (const w of [praew, boy, owner, mod]) {
    const { locked } = (await w.c.next('mt', (m) => !!m.meet.locked)).meet;
    expect(locked?.by).toEqual({ uid: praew.uid, name: 'แพรว' });
  }
  // someone opening the house later sees it locked too
  const late = await connect<M>(`/api/houses/${people.house.id}/ws`, mod.cookie);
  open.push(late);
  expect((await late.next('welcome')).meet.locked?.by.name).toBe('แพรว');
  // anyone inside opens it again, not only the one who locked it
  boy.c.send({ t: 'mt.lock', on: false });
  expect((await owner.c.next('mt', (m) => !m.meet.locked)).meet.locked).toBeUndefined();
});

it('a locked meeting room takes nobody from outside, staff included, however they come (door or "ประชุมออนไลน์")', async () => {
  const people = await setup();
  const { praew, boy, owner, mod } = people;
  await walk(praew, 'meet', owner);
  praew.c.send({ t: 'mt.lock', on: true });
  await owner.c.next('mt', (m) => !!m.meet.locked);
  // walking through the door and pressing "ประชุมออนไลน์" both step into the zone: both are refused the same way
  for (const w of [boy, owner, mod]) await refused(w, praew);
  // so they hear nothing of it: the room's chat and whiteboard stay closed to them
  boy.c.send({ t: 'mt.chat', text: 'ขอเข้าหน่อย' });
  expect((await boy.c.next('error')).code).toBe('mt_not_in_room');
  praew.c.send({ t: 'mt.chat', text: 'เรื่องลับในห้อง' });
  await praew.c.next('mt.chat');
  await sleep(50);
  expect(boy.c.msgs.some((m) => m.t === 'mt.chat')).toBe(false);
  // a same person's second tab joins them inside without knocking
  const tab = await join({ uid: praew.uid, cookie: praew.cookie });
  tab.c.send(state('meet'));
  expect((await owner.c.next('state', (m) => m.sid === tab.sid)).zone).toBe('meet');
});

it('knock, someone inside lets you in, walk in once; walk out and you knock again', async () => {
  const people = await setup();
  const { praew, boy, owner, mod, house } = people;
  await lockedMeeting(people);
  // only a locked room takes knocks, and only from outside
  praew.c.send({ t: 'mt.knock' });
  expect((await praew.c.next('error')).code).toBe('mt_not_allowed');
  owner.c.send({ t: 'mt.knock' });
  // everyone inside hears it; people outside do not
  for (const w of [praew, boy]) expect(await w.c.next('mt.knock')).toMatchObject({ from: owner.sid, name: 'ต้น' });
  await sleep(50);
  expect(mod.c.msgs.some((m) => m.t === 'mt.knock')).toBe(false);
  // knocking again while waiting does not pile up
  owner.c.send({ t: 'mt.knock' });
  await sleep(80);
  expect(praew.c.msgs.some((m) => m.t === 'mt.knock')).toBe(false);
  // someone outside cannot answer for the room
  mod.c.send({ t: 'mt.answer', sid: owner.sid, allow: true });
  expect((await mod.c.next('error')).code).toBe('mt_not_in_room');
  // บอย lets him in: the first answer counts and every card inside goes away
  boy.c.send({ t: 'mt.answer', sid: owner.sid, allow: true });
  expect(await owner.c.next('mt.reply')).toMatchObject({ result: 'allow', name: 'บอย', ms: PASS_MS });
  for (const w of [praew, boy]) expect((await w.c.next('mt.knock.end')).from).toBe(owner.sid);
  praew.c.send({ t: 'mt.answer', sid: owner.sid, allow: false });
  expect((await praew.c.next('error')).code).toBe('mt_no_knock');
  // asking again tells how long is left
  owner.c.send({ t: 'mt.knock' });
  expect((await owner.c.next('mt.reply')).ms).toBeGreaterThan(PASS_MS - 5000);
  // walks in (the pass is spent) and takes part
  owner.c.send(state('meet'));
  expect((await praew.c.next('state', (m) => m.sid === owner.sid)).zone).toBe('meet');
  expect(await kv(house, 'meetpass')).toBeNull();
  owner.c.send({ t: 'mt.chat', text: 'มาแล้วครับ' });
  expect((await praew.c.next('mt.chat')).msg.text).toBe('มาแล้วครับ');
  // walks out: the way back is shut again
  await walk(owner, 'yard', praew);
  await refused(owner, praew);
});

it('"ไว้ก่อน" and focus mode: the visitor hears it, and may knock again only after a wait', async () => {
  const people = await setup();
  const { praew, boy, mod } = people;
  await lockedMeeting(people);
  mod.c.send({ t: 'mt.knock' });
  await praew.c.next('mt.knock');
  await boy.c.next('mt.knock');
  praew.c.send({ t: 'mt.answer', sid: mod.sid, allow: false });
  expect(await mod.c.next('mt.reply')).toMatchObject({ result: 'deny', name: 'แพรว' });
  expect(KNOCK_WAIT_MS).toBe(60_000);
  mod.c.send({ t: 'mt.knock' });
  const wait = await mod.c.next('error');
  expect(wait.code).toBe('mt_knock_wait');
  expect(Number(wait.reason)).toBeGreaterThan(50);
  expect(Number(wait.reason)).toBeLessThanOrEqual(60);
  await sleep(80);
  expect(boy.c.msgs.some((m) => m.t === 'mt.knock')).toBe(false);
  await refused(mod, praew);

  // everyone inside in focus mode: nobody is disturbed and the visitor is told at once
  await runInDurableObject(stub(people.house), (o: SpaceDO) => {
    (o as unknown as { meetKnockWait: Map<string, number> }).meetKnockWait.clear();
  });
  for (const w of [praew, boy]) {
    w.c.send(state('meet', { status: 'focus' }));
    await mod.c.next('state', (m) => m.sid === w.sid && m.status === 'focus');
  }
  mod.c.send({ t: 'mt.knock' });
  expect(await mod.c.next('mt.reply')).toMatchObject({ result: 'busy' });
  await sleep(50);
  expect(praew.c.msgs.some((m) => m.t === 'mt.knock')).toBe(false);
});

it('opens by itself when the last person leaves, and a lock left over after a restart never sticks', async () => {
  const people = await setup();
  const { praew, boy, owner, house } = people;
  await lockedMeeting(people);
  // บอย walks out: แพรว is still inside, so it stays locked
  await walk(boy, 'yard', owner);
  await sleep(50);
  expect(owner.c.msgs.some((m) => m.t === 'mt' && !m.meet.locked)).toBe(false);
  // แพรว closes the house: nobody is left, so it opens
  praew.c.ws.close();
  expect((await owner.c.next('mt', (m) => !m.meet.locked)).meet.locked).toBeUndefined();
  owner.c.send(state('meet'));
  expect((await boy.c.next('state', (m) => m.sid === owner.sid)).zone).toBe('meet');
  await walk(owner, 'yard', boy);

  // a lock saved while nobody is inside (the house restarted under a meeting) opens before anyone sees it
  await runInDurableObject(stub(house), (_o: SpaceDO, st) => {
    st.storage.sql.exec(
      "INSERT OR REPLACE INTO kv(k, v) VALUES ('meet', ?)",
      JSON.stringify({ seq: 0, lock: { by: { uid: praew.uid, name: 'แพรว' }, at: 1 } }),
    );
  });
  const back = await connect<M>(`/api/houses/${house.id}/ws`, praew.cookie);
  open.push(back);
  expect((await back.next('welcome')).meet.locked).toBeUndefined();
  back.send(state('meet'));
  expect((await owner.c.next('state', (m) => m.zone === 'meet')).zone).toBe('meet');
});

it('staff open it from anywhere; members outside cannot; a waiting knock is dropped', async () => {
  const people = await setup();
  const { praew, boy, owner, mod } = people;
  await lockedMeeting(people);
  owner.c.send({ t: 'mt.knock' });
  await praew.c.next('mt.knock');
  // a member outside cannot open it
  const lone = await join(shared!.users[2]!);
  await walk(lone, 'yard', mod);
  lone.c.send({ t: 'mt.lock', on: false });
  expect((await lone.c.next('error')).code).toBe('mt_not_in_room');
  // the mod (staff) opens it from the yard: the knock card inside goes, and the door takes anyone
  mod.c.send({ t: 'mt.lock', on: false });
  expect((await owner.c.next('mt', (m) => !m.meet.locked)).meet.locked).toBeUndefined();
  expect((await praew.c.next('mt.knock.end')).from).toBe(owner.sid);
  owner.c.send(state('meet'));
  expect((await boy.c.next('state', (m) => m.sid === owner.sid)).zone).toBe('meet');
});

it('people inside keep everything while it is locked, and come back in after a dropped connection', async () => {
  const people = await setup();
  const { praew, boy, owner, house } = people;
  await lockedMeeting(people);
  // mic, camera and screen share go on inside without being sent out
  praew.c.send(state('meet', { mic: true, cam: true, share: true }));
  expect(await boy.c.next('state', (m) => m.sid === praew.sid && m.share)).toMatchObject({ zone: 'meet', mic: true });
  expect(praew.c.msgs.some((m) => m.t === 'mt.denied')).toBe(false);
  // the whiteboard, the chat, raised hands and the standup
  praew.c.send({ t: 'mt.stroke', stroke: { c: 1, w: 4, e: false, p: [1, 1, 9, 9] } });
  await boy.c.next('mt.stroke');
  boy.c.send({ t: 'mt.hand', up: true });
  await praew.c.next('mt', (m) => m.meet.hands.length === 1);
  praew.c.send({ t: 'mt.start', shuffle: false, secs: 90 });
  const st = (await boy.c.next('mt', (m) => m.meet.standup !== null)).meet;
  expect(st.standup?.order.map((t) => t.name)).toEqual(['แพรว', 'บอย']);
  expect(st.locked?.by.name).toBe('แพรว');

  // บอย's connection drops: he comes straight back in (a reload or a blip), still locked for everyone else
  boy.c.ws.close();
  await praew.c.next('leave', (m) => m.sid === boy.sid);
  expect(JSON.parse((await kv(house, 'meetpass'))!)).toHaveProperty(boy.uid);
  const again = await connect<M>(`/api/houses/${house.id}/ws`, boy.cookie);
  open.push(again);
  const sid = (await again.next('welcome')).sid;
  expect((await again.next('mt.pass')).ms).toBeGreaterThan(PASS_MS - 5000);
  again.send(state('meet'));
  expect((await praew.c.next('state', (m) => m.sid === sid)).zone).toBe('meet');
  await refused(owner, praew);
});

it('opens the lock and drops the person when the last one inside goes to another area', async () => {
  const people = await setup();
  const { praew, boy, owner, house } = people;
  await lockedMeeting(people);
  await walk(boy, 'yard', owner);
  owner.c.send({ t: 'area.add', name: 'สวนผัก', icon: 'sprout', size: 's', door: 's', floor: 'grass' });
  await praew.c.next('areas');
  praew.c.send({ t: 'area.go', id: 1 });
  await praew.c.next('area.in');
  await sleep(50);
  expect(await kv(house, 'meet')).not.toContain('"lock":{');
});
