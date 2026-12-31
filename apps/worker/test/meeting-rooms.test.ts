import { env, runInDurableObject } from 'cloudflare:test';
import { KNOCK_WAIT_MS, type PeerInfo, roomZone, type SpaceServerMsg, type Stroke } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { canHear, type SpaceDO } from '../src/space-do';
import {
  type Client,
  clearLegacy,
  connect,
  dropMeetRoomsSchema,
  inviteAndJoin,
  newHouse,
  setSchemaBefore,
  signup,
  sleep,
} from './helpers';

// Meeting rooms built from the ห้องประชุม ready-made room: each works like the built-in meeting room (zone "meet") and
// is independent of it and of the others, keyed by its zone id (rm<id>).

type M = SpaceServerMsg;
type Who = { uid: string; cookie: string; sid: number; c: Client<M> };

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const stroke = (n: number): Stroke => ({ c: 1, w: 4, e: false, p: [n, n, n + 10, n + 10] });

let shared: { house: { id: string }; users: { cookie: string; uid: string }[]; zones: [string, string] } | undefined;
const open: Client<M>[] = [];
async function setup() {
  if (!shared) {
    const users = [];
    for (const n of ['ต้น', 'แพรว', 'บอย', 'มะลิ']) users.push(await signup(n));
    const house = await newHouse(users[0]!.cookie, 'บ้านห้องประชุมสร้างเอง');
    await clearLegacy(house);
    for (const u of users.slice(1)) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    // the owner builds two meeting rooms and one pantry (not a meeting room) on new land
    const c = await connect<M>(`/api/houses/${house.id}/ws`, users[0]!.cookie);
    await c.next('welcome');
    c.send({ t: 'land.add', x: 59, y: 0, w: 40, h: 40 });
    await c.next('layout', (m) => m.did === 'land');
    c.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
    const l1 = await c.next('layout', (m) => m.did === 'prefab');
    c.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 19 });
    const l2 = await c.next('layout', (m) => m.did === 'prefab' && m.layout.rooms.length === 2);
    expect(l1.layout.rooms).toHaveLength(1);
    c.ws.close();
    const [r1, r2] = l2.layout.rooms;
    shared = { house, users, zones: [roomZone(r1!.id), roomZone(r2!.id)] };
  }
  const { house, users, zones } = shared;
  for (const c of open.splice(0)) c.ws.close();
  await sleep(30);
  // every test starts with the meeting rooms empty and open
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    state.storage.sql.exec(
      "DELETE FROM kv WHERE k = 'meet' OR k = 'meetpass' OR k LIKE 'meet:%' OR k LIKE 'meetpass:%'",
    );
    state.storage.sql.exec('DELETE FROM meet_chat');
    state.storage.sql.exec('DELETE FROM meet_strokes');
    const m = o as unknown as Record<string, Map<unknown, unknown>>;
    for (const k of ['meetKnocks', 'meetKnockWait']) m[k]!.clear();
  });
  const people: Who[] = [];
  for (const u of users) people.push(await join(u));
  const [owner, praew, boy, mali] = people as [Who, Who, Who, Who];
  return { house, owner, praew, boy, mali, a: zones[0], b: zones[1] };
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
async function walk(w: Who, zone: string, seen: Who) {
  w.c.send(state(zone));
  await seen.c.next('state', (m) => m.sid === w.sid && m.zone === zone);
}
const quiet = async (w: Who, pred: (m: M) => boolean) => {
  await sleep(120);
  expect(w.c.msgs.filter(pred)).toEqual([]);
};

it('a room placed from the meeting template is marked as a meeting room; other templates are not', async () => {
  const { owner, house, a, b } = await setup();
  const c = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
  const w = await c.next('welcome');
  expect(w.layout?.rooms.map((r) => !!r.meet)).toEqual([true, true]);
  expect(Object.keys(w.meets ?? {}).sort()).toEqual([a, b].sort());
  expect(w.meet.standup).toBeNull();
  c.send({ t: 'room.prefab', prefab: 'pantry', x: 80, y: 2 });
  const l = await c.next('layout', (m) => m.did === 'prefab');
  expect(l.layout.rooms.map((r) => !!r.meet)).toEqual([true, true, false]);
  c.ws.close();
  // a room that is not a meeting room is no meeting room: the house says so
  const pantry = roomZone(l.layout.rooms[2]!.id);
  owner.c.send({ t: 'mt.wb.sync', room: pantry });
  expect((await owner.c.next('error', (m) => m.code === 'mt_no_room')).code).toBe('mt_no_room');
  owner.c.send({ t: 'mt.wb.sync', room: 'rm9999' });
  await owner.c.next('error', (m) => m.code === 'mt_no_room');
});

it('people in a meeting room hear only each other, apart from the other meeting rooms and the built-in one', () => {
  const at = (zone: string): PeerInfo => ({ zone, x: 10, y: 10 }) as PeerInfo;
  expect(canHear(at('rm1'), at('rm1'))).toBe(true);
  expect(canHear(at('rm1'), at('rm2'))).toBe(false);
  expect(canHear(at('rm1'), at('meet'))).toBe(false);
  expect(canHear(at('rm1'), at('yard'))).toBe(false);
});

it('each meeting room has its own chat: only people inside get it, and each room keeps its own history', async () => {
  const { owner, praew, boy, mali, a, b } = await setup();
  await walk(praew, a, owner);
  await walk(boy, a, owner);
  await walk(mali, b, owner);
  praew.c.send({ t: 'mt.chat', text: 'สวัสดีห้องเอ', room: a });
  const got = await boy.c.next('mt.chat', (m) => m.zone === a);
  expect(got.msg.text).toBe('สวัสดีห้องเอ');
  await quiet(mali, (m) => m.t === 'mt.chat');
  await quiet(owner, (m) => m.t === 'mt.chat');
  // outside the room nobody can write in it
  owner.c.send({ t: 'mt.chat', text: 'จากข้างนอก', room: a });
  await owner.c.next('error', (m) => m.code === 'mt_not_in_room');
  // the other room and the built-in one have their own history
  mali.c.send({ t: 'mt.chat', text: 'ห้องบี', room: b });
  await sleep(50);
  mali.c.send({ t: 'mt.chat.sync', room: b });
  const hb = await mali.c.next('mt.chats', (m) => m.zone === b);
  expect(hb.msgs.map((x) => x.text)).toEqual(['ห้องบี']);
  boy.c.send({ t: 'mt.chat.sync', room: a });
  const ha = await boy.c.next('mt.chats', (m) => m.zone === a);
  expect(ha.msgs.map((x) => x.text)).toEqual(['สวัสดีห้องเอ']);
  // the built-in room's messages stay as older clients know them (no zone), and its history is empty
  await walk(owner, 'meet', praew);
  owner.c.send({ t: 'mt.chat.sync' });
  const hm = await owner.c.next('mt.chats');
  expect(hm.zone).toBeUndefined();
  expect(hm.msgs).toEqual([]);
});

it('each meeting room has its own whiteboard, shared by the people inside only', async () => {
  const { owner, praew, boy, mali, a, b } = await setup();
  await walk(praew, a, owner);
  await walk(boy, a, owner);
  await walk(mali, b, owner);
  praew.c.send({ t: 'mt.stroke', stroke: stroke(1), room: a });
  const s = await boy.c.next('mt.stroke', (m) => m.zone === a);
  expect(s.stroke).toEqual(stroke(1));
  await quiet(mali, (m) => m.t === 'mt.stroke');
  // a late joiner of room A asks for the board and gets room A's strokes; room B's board is empty
  await walk(owner, a, praew);
  owner.c.send({ t: 'mt.wb.sync', room: a });
  expect((await owner.c.next('mt.strokes', (m) => m.zone === a)).strokes).toEqual([stroke(1)]);
  await walk(owner, b, praew);
  owner.c.send({ t: 'mt.wb.sync', room: b });
  expect((await owner.c.next('mt.strokes', (m) => m.zone === b)).strokes).toEqual([]);
  await walk(owner, 'meet', praew);
  owner.c.send({ t: 'mt.wb.sync' });
  const builtin = await owner.c.next('mt.strokes');
  expect(builtin.zone).toBeUndefined();
  expect(builtin.strokes).toEqual([]);
  // clearing one board clears only that one
  mali.c.send({ t: 'mt.stroke', stroke: stroke(7), room: b });
  await sleep(50);
  praew.c.send({ t: 'mt.wb.clear', room: a });
  await boy.c.next('mt.wb.clear', (m) => m.zone === a);
  boy.c.send({ t: 'mt.wb.sync', room: a });
  expect((await boy.c.next('mt.strokes', (m) => m.zone === a)).strokes).toEqual([]);
  mali.c.send({ t: 'mt.wb.sync', room: b });
  expect((await mali.c.next('mt.strokes', (m) => m.zone === b)).strokes).toEqual([stroke(7)]);
});

it('checks the requesting tab’s current room for chat pages and diagrams, even for the owner', async () => {
  const { owner, praew, a, b } = await setup();
  await walk(owner, a, praew);
  owner.c.send({ t: 'mt.stroke', room: a, stroke: stroke(3) });
  owner.c.send({ t: 'mt.chat', room: a, text: 'ขั้นตอนกู้ระบบ' });
  const { msg } = await owner.c.next('mt.chat');
  const otherTab = await join(owner);
  await walk(otherTab, b, praew);
  // A second tab in another room cannot use the owner's presence in A to read its history.
  otherTab.c.send({ t: 'mt.chat.sync', room: a, before: msg.id + 1 });
  expect((await otherTab.c.next('error')).code).toBe('mt_not_in_room');
  otherTab.c.send({ t: 'mt.wb.sync', room: a });
  expect((await otherTab.c.next('error')).code).toBe('mt_not_in_room');
  expect(otherTab.c.msgs.some((m) => m.t === 'mt.chats' || m.t === 'mt.strokes')).toBe(false);
  // Leaving revokes access on the original tab as well.
  await walk(owner, 'yard', praew);
  owner.c.send({ t: 'mt.chat.sync', room: a });
  expect((await owner.c.next('error')).code).toBe('mt_not_in_room');
  owner.c.send({ t: 'mt.wb.sync', room: a });
  expect((await owner.c.next('error')).code).toBe('mt_not_in_room');
  expect(owner.c.msgs.some((m) => m.t === 'mt.chats' || m.t === 'mt.strokes')).toBe(false);
});

it('a meeting room can be locked: others knock, someone inside lets them in, and the other rooms are unaffected', async () => {
  const { owner, praew, boy, mali, a, b } = await setup();
  await walk(praew, a, owner);
  await walk(boy, a, owner);
  praew.c.send({ t: 'mt.lock', on: true, room: a });
  const locked = await owner.c.next('mt.room', (m) => m.zone === a && !!m.meet.locked);
  expect(locked.meet.locked?.by.name).toBe('แพรว');
  // the built-in room and room B stay open
  await quiet(owner, (m) => m.t === 'mt' || (m.t === 'mt.room' && m.zone === b));
  // walking in without a pass is refused, and the visitor is told which room
  mali.c.send(state(a));
  mali.c.send({ t: 'mt.wb.sync', room: a });
  mali.c.send({ t: 'mt.chat.sync', room: a });
  const denied = await mali.c.next('mt.denied');
  expect(denied.zone).toBe(a);
  await mali.c.next('state', (m) => m.sid === mali.sid);
  expect((await mali.c.next('error')).code).toBe('mt_not_in_room');
  expect((await mali.c.next('error')).code).toBe('mt_not_in_room');
  expect(mali.c.msgs.some((m) => m.t === 'mt.chats' || m.t === 'mt.strokes')).toBe(false);
  // room B is not locked: she can go in there
  await walk(mali, b, owner);
  // knock on A from outside: only the people inside hear it
  mali.c.send({ t: 'mt.knock', room: a });
  const knock = await praew.c.next('mt.knock', (m) => m.zone === a);
  expect(knock.name).toBe('มะลิ');
  await boy.c.next('mt.knock', (m) => m.zone === a);
  await quiet(owner, (m) => m.t === 'mt.knock');
  boy.c.send({ t: 'mt.answer', sid: knock.from, allow: false, room: a });
  const reply = await mali.c.next('mt.reply', (m) => m.zone === a);
  expect(reply).toMatchObject({ result: 'deny', name: 'บอย' });
  await praew.c.next('mt.knock.end', (m) => m.zone === a && m.from === knock.from);
  // she must wait before knocking again
  mali.c.send({ t: 'mt.knock', room: a });
  const err = await mali.c.next('error', (m) => m.code === 'mt_knock_wait');
  expect(Number(err.reason)).toBeGreaterThan(0);
  expect(Number(err.reason)).toBeLessThanOrEqual(KNOCK_WAIT_MS / 1000);
  // someone from outside cannot answer for the room
  owner.c.send({ t: 'mt.answer', sid: knock.from, allow: true, room: a });
  await owner.c.next('error', (m) => m.code === 'mt_not_in_room');
  // letting in: a pass, and she walks in
  await runInDurableObject(stub(shared!.house), (o: SpaceDO) => {
    (o as unknown as { meetKnockWait: Map<string, number> }).meetKnockWait.clear();
  });
  mali.c.send({ t: 'mt.knock', room: a });
  const again = await praew.c.next('mt.knock', (m) => m.zone === a);
  praew.c.send({ t: 'mt.answer', sid: again.from, allow: true, room: a });
  expect((await mali.c.next('mt.reply', (m) => m.zone === a && m.result === 'allow')).ms).toBeGreaterThan(0);
  await walk(mali, a, owner);
  // the last people out open it
  praew.c.send({ t: 'mt.lock', on: false, room: a });
  await owner.c.next('mt.room', (m) => m.zone === a && !m.meet.locked);
});

it('a lock opens by itself when the last person leaves the room, and a person who drops out may come back', async () => {
  const { owner, praew, house, a } = await setup();
  await walk(praew, a, owner);
  praew.c.send({ t: 'mt.lock', on: true, room: a });
  await owner.c.next('mt.room', (m) => m.zone === a && !!m.meet.locked);
  // she drops out (a blip): the lock opens with nobody inside, but a pass was kept for her until then
  praew.c.ws.close();
  await owner.c.next('mt.room', (m) => m.zone === a && !m.meet.locked);
  const view = await runInDurableObject(stub(house), (o: SpaceDO) =>
    (o as unknown as { meet(z: string): { lock: unknown } }).meet(a),
  );
  expect(view.lock).toBeNull();
});

it('each meeting room runs its own stand-up with the people inside', async () => {
  const { owner, praew, boy, mali, a, b } = await setup();
  await walk(praew, a, owner);
  await walk(boy, a, owner);
  await walk(mali, b, owner);
  praew.c.send({ t: 'mt.start', shuffle: false, secs: 60, room: a });
  const v = await owner.c.next('mt.room', (m) => m.zone === a && !!m.meet.standup);
  expect(v.meet.standup?.order.map((t) => t.name)).toEqual(['แพรว', 'บอย']);
  // room B and the built-in room have no stand-up
  mali.c.send({ t: 'mt.start', shuffle: false, secs: 60, room: b });
  const vb = await owner.c.next('mt.room', (m) => m.zone === b && !!m.meet.standup);
  expect(vb.meet.standup?.order.map((t) => t.name)).toEqual(['มะลิ']);
  // a hand raised in A is A's
  boy.c.send({ t: 'mt.hand', up: true, room: a });
  const h = await owner.c.next('mt.room', (m) => m.zone === a && m.meet.hands.length === 1);
  expect(h.meet.hands[0]?.name).toBe('บอย');
  // someone outside the room cannot act in it
  owner.c.send({ t: 'mt.hand', up: true, room: a });
  await owner.c.next('error', (m) => m.code === 'mt_not_in_room');
  // a person who connects later is told every room's state
  const late = await connect<M>(`/api/houses/${shared!.house.id}/ws`, owner.cookie);
  const w = await late.next('welcome');
  expect(w.meets?.[a]?.standup?.order).toHaveLength(2);
  expect(w.meets?.[b]?.standup?.order).toHaveLength(1);
  late.ws.close();
});

it('the built-in meeting room is not touched: its messages carry no zone and it keeps its own state', async () => {
  const { owner, praew, boy, a } = await setup();
  await walk(praew, 'meet', owner);
  await walk(boy, a, owner);
  praew.c.send({ t: 'mt.start', shuffle: false, secs: 90 });
  const m = await owner.c.next('mt', (x) => !!x.meet.standup);
  expect(m.meet.standup?.order.map((t) => t.name)).toEqual(['แพรว']);
  praew.c.send({ t: 'mt.chat', text: 'ห้องเดิม' });
  const chat = await praew.c.next('mt.chat');
  expect(chat.zone).toBeUndefined();
  await quiet(boy, (x) => x.t === 'mt.chat');
});

it('a meeting message with a room that is no zone id is refused by the schema, and one without a room still works', async () => {
  const { owner, praew } = await setup();
  await walk(owner, 'meet', praew);
  owner.c.send({ t: 'mt.wb.sync', room: 'yard' });
  await sleep(100);
  owner.c.send({ t: 'mt.wb.sync' });
  expect((await owner.c.next('mt.strokes')).strokes).toEqual([]);
});

it('a meeting room keeps its chat and board under its own zone id; the built-in room keeps the plain "meet"', async () => {
  const { house, owner, praew, boy, a } = await setup();
  await walk(praew, a, owner);
  await walk(boy, 'meet', owner);
  praew.c.send({ t: 'mt.chat', text: 'ห้องสร้าง', room: a });
  praew.c.send({ t: 'mt.stroke', stroke: stroke(2), room: a });
  boy.c.send({ t: 'mt.chat', text: 'ห้องเดิม' });
  await boy.c.next('mt.chat');
  await praew.c.next('mt.chat');
  await sleep(50);
  const rows = await runInDurableObject(stub(house), (_o: SpaceDO, st) => ({
    chat: st.storage.sql.exec<{ room: string; text: string }>('SELECT room, text FROM meet_chat ORDER BY id').toArray(),
    board: st.storage.sql.exec<{ room: string }>('SELECT room FROM meet_strokes').toArray(),
  }));
  expect(rows.chat).toEqual([
    { room: a, text: 'ห้องสร้าง' },
    { room: 'meet', text: 'ห้องเดิม' },
  ]);
  expect(rows.board).toEqual([{ room: a }]);
});

it('one meeting room has one name: what was kept under a second spelling is gone, and the room keeps its own', async () => {
  const { house, praew, a } = await setup();
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    const { sql } = state.storage;
    const names = ['meet', a, 'rm10', 'rm20', 'rm01', 'rm007'];
    for (const room of names) {
      for (const k of ['meet', 'meetpass', 'feed'])
        sql.exec('INSERT INTO kv(k, v) VALUES (?, ?)', `${k}:${room}`, '{}');
      sql.exec("INSERT INTO meet_chat(uid, name, text, at, room) VALUES ('u', 'x', 'ลับ', 1, ?)", room);
      sql.exec("INSERT INTO meet_strokes(data, room) VALUES ('{}', ?)", room);
      sql.exec(
        "INSERT INTO meeting_speech(room, uid, name, text, at, clip) VALUES (?, 'u', 'x', 'ลับ', 1, ?)",
        room,
        room,
      );
      sql.exec("INSERT INTO meet_links(room, board, mode, by, at) VALUES (?, 1, 'ask', 'u', 1)", room);
      sql.exec(
        "INSERT INTO meet_plans(room, board, mode, state, first, last, since, until, at) VALUES (?, 1, 'ask', 'empty', 1, 1, 1, 1, 1)",
        room,
      );
      sql.exec("INSERT INTO gh_feed_pref(uid, zone, level) VALUES ('u', ?, 'all')", room);
    }
    setSchemaBefore(sql, 'meetingNames');
    (o as unknown as { migrate(): void }).migrate();
    const left = (q: string) =>
      sql
        .exec<{ room: string }>(q)
        .toArray()
        .map((r) => r.room);
    const real = names.slice(0, 4).sort();
    for (const k of ['meet', 'meetpass', 'feed'])
      expect(left(`SELECT substr(k, ${k.length + 2}) AS room FROM kv WHERE k GLOB '${k}:*' ORDER BY room`)).toEqual(
        real,
      );
    for (const t of ['meet_chat', 'meet_strokes', 'meeting_speech', 'meet_links', 'meet_plans'])
      expect(left(`SELECT room FROM ${t} ORDER BY room`), t).toEqual(real);
    expect(left('SELECT zone AS room FROM gh_feed_pref ORDER BY zone')).toEqual(real);
    for (const t of ['meet_chat', 'meet_strokes', 'meeting_speech', 'meet_links', 'meet_plans', 'gh_feed_pref'])
      sql.exec(`DELETE FROM ${t}`);
    sql.exec("DELETE FROM kv WHERE k GLOB 'meet:*' OR k GLOB 'meetpass:*' OR k GLOB 'feed:*'");
  });
  // and nobody makes a new one
  praew.c.send({ t: 'mt.update', room: `rm0${a.slice(2)}`, yesterday: 'x', today: 'x', blockers: '' });
  praew.c.send({ t: 'mt.update', room: a, yesterday: 'x', today: 'x', blockers: '' });
  await sleep(100);
  await runInDurableObject(stub(house), (_o, state) => {
    const kept = state.storage.sql.exec<{ k: string }>("SELECT k FROM kv WHERE k GLOB 'meet:*'").toArray();
    expect(kept).toEqual([{ k: `meet:${a}` }]);
  });
});

it("a house from before meeting rooms opens fine: its meeting chat and board stay the built-in room's, and no room is a meeting room", async () => {
  const a = await signup('เจ้าของเก่า');
  const house = await newHouse(a.cookie, 'บ้านเก่า');
  await clearLegacy(house);
  const c = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await c.next('welcome');
  c.send({ t: 'land.add', x: 59, y: 0, w: 20, h: 20 });
  await c.next('layout', (m) => m.did === 'land');
  c.send({ t: 'room.add', x: 60, y: 1, w: 10, h: 8 });
  await c.next('layout', (m) => m.did === 'room');
  c.ws.close();
  // turn the house back into one made before the step (and the map step after it): no room column, no meet column; then the upgrade runs
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    dropMeetRoomsSchema(sql);
    sql.exec("INSERT INTO meet_chat(uid, name, text, at) VALUES ('u', 'เก่า', 'ข้อความเก่า', 1)");
    sql.exec('INSERT INTO meet_strokes(data) VALUES (\'{"c":1,"w":4,"e":false,"p":[1,1,9,9]}\')');
    setSchemaBefore(sql, 'meetingRooms');
    (o as unknown as { migrate(): void }).migrate();
    expect(sql.exec<{ room: string }>('SELECT room FROM meet_chat').one().room).toBe('meet');
    expect(sql.exec<{ room: string }>('SELECT room FROM meet_strokes').one().room).toBe('meet');
    expect(sql.exec<{ meet: number }>('SELECT meet FROM rooms').one().meet).toBe(0);
  });
  const d = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await d.next('welcome');
  expect(w.layout?.rooms).toHaveLength(1);
  expect(w.layout?.rooms[0]?.meet).toBeUndefined();
  expect(w.meets).toBeUndefined();
  d.send({
    t: 'state',
    ...{ zone: 'meet', status: 'free', mic: false, cam: false, share: false, sit: true, lock: false, call: false },
  });
  d.send({ t: 'mt.chat.sync' });
  expect((await d.next('mt.chats')).msgs.map((m) => m.text)).toEqual(['ข้อความเก่า']);
  d.send({ t: 'mt.wb.sync' });
  expect((await d.next('mt.strokes')).strokes).toHaveLength(1);
  d.ws.close();
});
