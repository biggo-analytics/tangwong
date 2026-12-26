import { env, runInDurableObject } from 'cloudflare:test';
import { dayKey } from '@tangwong/meeting';
import { roomZone, type SpaceServerMsg, UNDO_MS, type WorkAction } from '@tangwong/protocol';
import { afterEach, expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { dailyItems, expireWork, runWork, WORK_RETENTION_MS, workDeadline } from '../src/work-store';
import { api, type Client, connect, inviteAndJoin, newHouse, signup } from './helpers';

type Person = Client<SpaceServerMsg>;
const open: Person[] = [];
afterEach(() => {
  for (const person of open.splice(0)) person.ws.close();
});

async function setup(map: 'v1' | 'v2' = 'v1') {
  const owner = await signup('ต้น');
  const helper = await signup('เมย์');
  const { id } = await newHouse(owner.cookie, 'บ้านทดสอบงาน', map);
  await inviteAndJoin(owner.cookie, helper.cookie, id);
  async function join(cookie: string) {
    const socket = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
    open.push(socket);
    const welcome = await socket.next('welcome');
    return { socket, welcome };
  }
  const { socket: a, welcome } = await join(owner.cookie);
  const { socket: b } = await join(helper.cookie);
  const stub = env.SPACE.get(env.SPACE.idFromName(id));
  return { id, a, b, owner, helper, stub, join, welcome };
}

function walk(person: Person, zone: string) {
  person.send({
    t: 'state',
    zone,
    status: 'free',
    mic: false,
    cam: false,
    share: false,
    sit: true,
    lock: false,
    call: false,
  });
}
let seq = 0;
function ask(person: Person, action: WorkAction) {
  const req = ++seq;
  person.send({ t: 'work', req, action });
  return person.next('work', (m) => m.req === req);
}
async function save(person: Person, action: WorkAction) {
  const result = await ask(person, action);
  expect(result).toEqual({ v: 1, t: 'work', req: result.req });
}
const plan = (zone = 'meet') =>
  ({
    kind: 'create',
    id: crypto.randomUUID(),
    zone,
    title: 'ทดสอบ iOS',
    due: '2027-01-31',
    blocker: '',
  }) as const;
const done = (id: string, revision: number) =>
  ({
    kind: 'report',
    id,
    revision,
    status: 'done',
    result: 'ทดสอบผ่าน',
    remaining: '',
    blocker: '',
    due: '2027-02-02',
  }) as const;

it('keeps the original plan, accepts one racing helper, and serves the confirmed timeline after reconnect', async () => {
  const { a, b, id: house, owner, join } = await setup();
  const third = await signup('นัท');
  await inviteAndJoin(owner.cookie, third.cookie, house);
  const { socket: c } = await join(third.cookie);
  const create = plan();
  const { id } = create;
  expect((await ask(a, create)).error).toContain('เข้าห้อง');
  walk(a, 'meet');
  await save(a, create);
  expect(await b.next('work.changed')).toEqual({ v: 1, t: 'work.changed', id });
  expect(b.msgs.filter((m) => m.t === 'work')).toEqual([]);
  expect((await ask(a, create)).error).toBeTruthy();
  const first = (await ask(b, { kind: 'list' })).items![0]!;
  expect(first).toMatchObject({ id, owner: { uid: owner.uid, name: 'ต้น' }, revision: 1, reportDay: '' });
  expect(Object.keys(first.owner).sort()).toEqual(['name', 'uid']);
  expect((await ask(b, done(id, 1))).error).toBeTruthy();
  expect((await ask(b, { kind: 'remove', id, revision: 1 })).error).toBeTruthy();
  walk(a, 'yard');
  await save(a, {
    ...done(id, 1),
    status: 'blocked',
    result: 'Android ผ่าน',
    remaining: 'ตรวจบนมือถือ',
    blocker: 'ขาดสิทธิ์',
  });
  expect((await ask(a, { kind: 'ask', id, revision: 2, target: 'absent', help: 'ช่วยตรวจ' })).error).toBeTruthy();
  await save(a, { kind: 'ask', id, revision: 2, help: 'ขอสิทธิ์' });
  const accept = { kind: 'accept', id, revision: 3 } as const;
  const answers = await Promise.all([ask(b, accept), ask(c, accept)]);
  expect(answers.filter((r) => r.error)).toHaveLength(1);
  expect((await ask(a, done(id, 3))).error).toContain('งานนี้มีอัปเดตใหม่');
  await save(a, { kind: 'carry', id, revision: 4 });
  const { socket: next, welcome } = await join(owner.cookie);
  expect(JSON.stringify(welcome)).not.toContain(create.title);
  const current = (await ask(next, { kind: 'get', id })).items![0]!;
  expect(current).toMatchObject({
    revision: 5,
    id,
    due: '2027-02-02',
    planDay: dayKey(current.updatedAt + 86400000),
    remaining: 'ตรวจบนมือถือ',
    helper: { name: answers[0]!.error ? 'นัท' : 'เมย์' },
  });
  const history = (await ask(next, { kind: 'history', id })).events!;
  expect(history.map((e) => e.kind)).toEqual(['create', 'report', 'ask', 'accept', 'carry']);
  expect(history[0]!.item).toEqual(first);
  expect(history[1]!.item.result).toBe('Android ผ่าน');
  expect(history[3]!.by).toEqual(current.helper);
  await save(next, done(id, 5));
  expect((await ask(c, { kind: 'get', id })).items).toMatchObject([
    { status: 'done', help: '', remaining: '', blocker: '' },
  ]);
  await save(next, { kind: 'reopen', id, revision: 6 });
  await save(next, { kind: 'remove', id, revision: 7 });
  expect((await ask(c, { kind: 'get', id })).items).toEqual([]);
  expect((await ask(c, { kind: 'history', id })).error).toBeTruthy();
});

it('requires a valid recipient and explicit handover, and finds prior incident details without matching metadata', async () => {
  const { a, b, helper, owner } = await setup();
  const create = { ...plan(), incident: true, blocker: 'เซิร์ฟเวอร์ Offline' };
  const { id } = create;
  walk(a, 'meet');
  await save(a, create);
  const handoff = { kind: 'handoff', id, revision: 1, target: helper.uid, note: 'เช็ก DNS ที่สาขา' } as const;
  expect((await ask(a, { ...handoff, target: 'missing' })).error).toBeTruthy();
  await save(a, handoff);
  expect((await ask(b, done(id, 2))).error).toBeTruthy();
  await save(b, { kind: 'takeover', id, revision: 2 });
  expect((await ask(a, done(id, 3))).error).toBeTruthy();
  await save(b, done(id, 3));
  const find = async (q: string) => (await ask(b, { kind: 'find', q })).items;
  expect(await find('Dns ต้น OFFLINE ผ่าน')).toMatchObject([{ id, incident: true, owner: { uid: helper.uid } }]);
  for (const q of [id, owner.uid, 'incident', 'Offline ไม่มีคำนี้', '%', '_']) expect(await find(q)).toEqual([]);
  expect((await ask(a, { kind: 'find', q: '1 2 3 4 5 6 7 8 9' })).error).toBeTruthy();
  await save(a, { kind: 'remove', id, revision: 4 }); // board permission
  expect(await find('DNS')).toEqual([]);
});

it('limits each search term to the Bangkok month of its event across the new year', async () => {
  const { b, owner, stub } = await setup();
  const create = { ...plan(), blocker: 'หยุดเชื่อมต่อ' };
  await runInDurableObject(stub, (_o: SpaceDO, state) => {
    const now = Date.parse('2026-12-31T17:00:00.000Z');
    const ctx = { now, by: { uid: owner.uid, name: 'ต้น' }, zone: 'meet', builtIn: true, board: false };
    expect(runWork(state.storage.sql, create, { ...ctx, now: now - 1 })).toEqual({});
    const progress = { ...done(create.id, 1), status: 'working', result: 'ปรับค่าระบบ', remaining: 'รอผล' } as const;
    expect(runWork(state.storage.sql, progress, ctx)).toEqual({});
  });
  const find = async (q: string, month?: string) => (await ask(b, { kind: 'find', q, month })).items;
  expect(await find('หยุดเชื่อมต่อ', '2026-12')).toHaveLength(1);
  expect(await find('หยุดเชื่อมต่อ', '2027-01')).toHaveLength(0);
  expect(await find('ปรับค่าระบบ', '2027-01')).toHaveLength(1);
  expect(await find('ปรับค่าระบบ', '2026-12')).toHaveLength(0);
  expect(await find('หยุดเชื่อมต่อ ปรับค่า', '2026-12')).toHaveLength(0);
  expect(await find('หยุดเชื่อมต่อ ปรับค่า')).toHaveLength(1);
});

it('summarizes one room’s open work and closures between Bangkok midnights, grouped by owner', async () => {
  const { a, stub, owner, helper } = await setup();
  a.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await a.next('layout', (m) => m.did === 'land');
  a.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
  const zone = roomZone((await a.next('layout', (m) => m.did === 'prefab')).room!);
  await runInDurableObject(stub, (_o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const start = Date.parse('2027-01-31T17:00:00Z');
    const end = Date.parse('2027-02-01T17:00:00Z');
    const ctx = { now: start - 2, by: { uid: owner.uid, name: 'ต้น' }, zone, builtIn: true, board: false };
    const old = plan(zone);
    const other = plan();
    expect(runWork(sql, old, ctx)).toEqual({});
    expect(runWork(sql, other, { ...ctx, zone: 'meet' })).toEqual({});
    const close = (now: number) => {
      const next = plan(zone);
      expect(runWork(sql, next, ctx)).toEqual({});
      expect(runWork(sql, done(next.id, 1), { ...ctx, now })).toEqual({});
      return next.id;
    };
    close(start - 1);
    const first = close(start);
    const last = close(end - 1);
    close(end);
    const secondOwner = plan(zone);
    expect(runWork(sql, secondOwner, { ...ctx, now: start, by: { uid: helper.uid, name: 'เมย์' } })).toEqual({});
    const ids = (room: string) => dailyItems(sql, room, '2027-02-01').map((item) => item.id);
    expect(ids(zone)).toEqual([last, first, old.id, secondOwner.id]);
    expect(ids('meet')).toEqual([other.id]);
    expect(ids('yard')).toEqual([]);
  });
});

it('checks the built-in room against the house map and keeps built rooms independent', async () => {
  const { a, b, welcome } = await setup('v2');
  const zone = roomZone(welcome.layout!.rooms.find((r) => r.meet)!.id);
  walk(a, 'meet');
  expect((await ask(a, plan())).error).toBeTruthy();
  expect((await ask(a, plan(zone))).error).toBeTruthy();
  walk(a, zone);
  await save(a, plan(zone));
  expect((await ask(b, { kind: 'list' })).items).toMatchObject([{ zone }]);
  a.send({ t: 'work', req: 99, action: { ...plan(zone), owner: { uid: 'other', name: 'ปลอม' } } });
  expect((await a.next('error')).code).toBe('bad_message');
});

it('hides deleted rooms, erases historical people and search terms even before undo, then expires the room', async () => {
  const { a, b, helper, id: house, stub } = await setup();
  a.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await a.next('layout', (m) => m.did === 'land');
  a.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
  const room = (await a.next('layout', (m) => m.did === 'prefab')).room!;
  const zone = roomZone(room);
  const create = plan(zone);
  const { id } = create;
  walk(a, zone);
  await save(a, create);
  await save(a, { kind: 'ask', id, revision: 1, target: helper.uid, help: 'ตรวจเครือข่าย' });
  await save(b, { kind: 'accept', id, revision: 2 });
  await save(a, { kind: 'handoff', id, revision: 3, target: helper.uid, note: 'เอกสารสำรอง' });
  walk(a, 'yard');
  a.send({ t: 'room.del', id: room });
  await a.next('layout', (m) => m.did === 'room.del');
  await b.next('work.changed', (m) => !m.id);
  expect((await ask(b, { kind: 'list' })).items).toEqual([]);
  expect((await ask(b, { kind: 'get', id })).items).toEqual([]);
  expect((await ask(b, { kind: 'history', id })).error).toBeTruthy();
  expect((await ask(b, { kind: 'find', q: 'iOS' })).items).toEqual([]);
  expect((await ask(a, done(id, 4))).error).toBeTruthy();
  expect((await api(`/api/houses/${house}/forget-me`, { cookie: helper.cookie, body: {} })).ok).toBe(true);
  a.send({ t: 'room.undo', id: room });
  await a.next('layout', (m) => m.did === 'room.undo');
  const item = (await ask(a, { kind: 'get', id })).items![0]!;
  expect(item.revision).toBe(5);
  expect(item.help).toEqual('');
  const events = (await ask(a, { kind: 'history', id })).events!;
  expect(events.map((e) => e.item.revision)).toEqual([1, 2, 4]);
  expect(JSON.stringify([item, events])).not.toContain(helper.uid);
  for (const q of ['เมย์', 'เอกสารสำรอง', 'ตรวจเครือข่าย']) expect((await ask(a, { kind: 'find', q })).items).toEqual([]);
  a.send({ t: 'room.del', id: room });
  await a.next('layout', (m) => m.did === 'room.del');
  await runInDurableObject(stub, (_o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const removed = sql.exec<{ deleted_at: number }>('SELECT deleted_at FROM rooms WHERE id=?', room).one().deleted_at;
    expect(workDeadline(sql)).toBe(removed + UNDO_MS + 1);
    expect(expireWork(sql, removed + UNDO_MS)).toBe(false);
    expect(expireWork(sql, removed + UNDO_MS + 1)).toBe(true);
    for (const table of ['work_items', 'work_owners', 'work_events'])
      expect(sql.exec(`SELECT * FROM ${table}`).toArray()).toEqual([]);
  });
});

it('retains the original and 30 latest snapshots and erases transferred work even after intermediate ownership rolls off', async () => {
  const { a, b, owner, helper, stub } = await setup();
  const create = plan();
  const { id } = create;
  walk(a, 'meet');
  await save(a, create);
  await save(a, { kind: 'handoff', id, revision: 1, target: helper.uid, note: 'ดูเครื่องสำรอง' });
  await save(b, { kind: 'takeover', id, revision: 2 });
  await save(b, { kind: 'handoff', id, revision: 3, target: owner.uid, note: 'ส่งคืน' });
  await save(a, { kind: 'takeover', id, revision: 4 });
  await runInDurableObject(stub, (_o: SpaceDO, state) => {
    const sql = state.storage.sql;
    for (let revision = 5; revision < 39; revision++) {
      const change = { ...done(id, revision), status: 'working', remaining: 'รอผล' } as const;
      const result = runWork(sql, change, {
        now: Date.now(),
        by: { uid: owner.uid, name: 'ต้น' },
        zone: 'yard',
        builtIn: true,
        board: false,
      });
      expect(result.error).toBeUndefined();
    }
  });
  const history = (await ask(a, { kind: 'history', id })).events!;
  expect(history).toHaveLength(31);
  expect(history.slice(0, 2).map((e) => e.item.revision)).toEqual([1, 10]);
  expect(history.at(-1)?.item.revision).toBe(39);
  expect((await ask(a, { kind: 'find', q: 'ส่งคืน' })).items).toEqual([]);
  expect(await stub.forget(helper.uid)).toEqual({ ok: true });
  await a.next('work.changed', (m) => !m.id);
  expect((await ask(a, { kind: 'list' })).items).toEqual([]);
});

it('releases live requests on kick, refuses banned members, and scrubs prior requests on erasure', async () => {
  const { a, b, owner, helper, stub } = await setup();
  const create = plan();
  const { id } = create;
  walk(a, 'meet');
  await save(a, create);
  await save(a, { kind: 'ask', id, revision: 1, help: 'ทดสอบ' });
  await save(b, { kind: 'accept', id, revision: 2 });
  expect(await stub.remove(owner.uid, helper.uid, true)).toEqual({ ok: true });
  await a.next('work.changed', (m) => !m.id);
  const current = (await ask(a, { kind: 'get', id })).items![0]!;
  expect(current).toMatchObject({ help: 'ทดสอบ', revision: 4 });
  expect(current.helper).toBeUndefined();
  expect((await ask(a, { kind: 'handoff', target: helper.uid, id, revision: 4, note: 'ส่งต่อ' })).error).toBeTruthy();
  expect((await ask(a, { kind: 'find', q: 'เมย์' })).items).toHaveLength(1);
  expect(await stub.adminForget(helper.uid)).toEqual({ ok: true });
  expect((await ask(a, { kind: 'find', q: 'เมย์' })).items).toEqual([]);
});

it('enforces active capacity, bounds lists and searches, and expires only closed work on the shared alarm', async () => {
  const { a, owner, stub } = await setup();
  const create = plan();
  const { id } = create;
  walk(a, 'meet');
  await save(a, create);
  await save(a, done(id, 1));
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const at = sql.exec<{ closed: number }>('SELECT closed_at AS closed FROM work_items').one().closed;
    expect(await state.storage.getAlarm()).toBe(at + WORK_RETENTION_MS);
    expect(expireWork(sql, at + WORK_RETENTION_MS - 1)).toBe(false);
    sql.exec('UPDATE work_items SET closed_at=?', Date.now() - WORK_RETENTION_MS);
    // A cold wake reconstructs both the task state and the scheduled expiry solely from SQLite.
    (o as unknown as { migrate: () => void }).migrate();
    await o.alarm();
    expect(sql.exec('SELECT * FROM work_events').toArray()).toEqual([]);
    expect(workDeadline(sql)).toBeNull();
    const ctx = {
      now: Date.parse('2027-02-01T00:00:00Z'),
      by: { uid: owner.uid, name: 'ต้น' },
      zone: 'meet',
      builtIn: true,
      board: false,
    };
    const plans = Array.from({ length: 202 }, () => plan());
    state.storage.transactionSync(() => {
      for (let n = 0; n < 201; n++) {
        const next = plans[n]!;
        ctx.now++;
        expect(runWork(sql, next, ctx).error).toBeUndefined();
        if (n <= 100) expect(runWork(sql, done(next.id, 1), ctx).error).toBeUndefined();
      }
    });
    expect(runWork(sql, plans[201]!, ctx).error).toContain('100');
    expect(runWork(sql, { kind: 'reopen', id: plans[0]!.id, revision: 2 }, ctx).error).toContain('100');
    const listed = runWork(sql, { kind: 'list' }, ctx).items!;
    expect(listed).toHaveLength(200);
    expect(listed.at(-1)?.id).toBe(plans[1]!.id);
    expect(dailyItems(sql, 'meet', dayKey(ctx.now))).toHaveLength(201);
    const matches = runWork(sql, { kind: 'find', q: 'iOS' }, ctx).items!;
    expect(matches).toHaveLength(40);
    expect(matches[0]?.id).toBe(plans[200]!.id);
    expect(expireWork(sql, ctx.now + WORK_RETENTION_MS)).toBe(true);
    expect(runWork(sql, { kind: 'list' }, ctx).items).toHaveLength(100);
  });
  await a.next('work.changed', (m) => !m.id);
});
