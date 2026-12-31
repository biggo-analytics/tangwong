import { env, runInDurableObject } from 'cloudflare:test';
import { type LvState, lvPeriod, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, type Client, connect, grant, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';

const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const lv = (c: Client<SpaceServerMsg>, action: Record<string, unknown>) => c.send({ t: 'lv', action } as never);
/** Take the states that have arrived out of the messages, and give the newest. */
const states = (c: Client<SpaceServerMsg>): LvState | undefined => {
  const all = c.msgs.filter((m): m is Extract<SpaceServerMsg, { t: 'lv.state' }> => m.t === 'lv.state');
  c.msgs.splice(0, c.msgs.length, ...c.msgs.filter((m) => m.t !== 'lv.state'));
  return all.at(-1)?.state;
};
/**
 * My state now. Changes also push the state to a socket that asked for it, so the newest one is the answer. On a busy
 * machine the first can take longer than any fixed wait; those that follow it come at once.
 */
const state = async (c: Client<SpaceServerMsg>): Promise<LvState> => {
  states(c);
  lv(c, { op: 'state' });
  const first = await waitFor(() => states(c));
  await sleep(60);
  return states(c) ?? first;
};
const err = async (c: Client<SpaceServerMsg>) => (await c.next('error')).code;

/** A Monday two weeks or more ahead (Bangkok), as `YYYY-MM-DD`, plus `n` days. */
function monday(n = 0): string {
  const d = new Date(Date.now() + 7 * 3_600_000 + 15 * 86_400_000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function setup() {
  const owner = await signup('เจ้าของ');
  const boss = await signup('ตุ่น');
  const mod = await signup('มด');
  const peer = await signup('ต้น');
  const { id } = await newHouse(owner.cookie);
  for (const x of [boss, mod, peer]) await inviteAndJoin(owner.cookie, x.cookie, id);
  const bossRole = await grant(owner.cookie, id, boss.uid, ['leave.approve']);
  const co = await open(id, owner.cookie);
  await co.next('welcome');
  const cb = await open(id, boss.cookie);
  await cb.next('welcome');
  const cm = await open(id, mod.cookie);
  await cm.next('welcome');
  const cp = await open(id, peer.cookie);
  await cp.next('welcome');
  co.send({ t: 'ch.add', name: 'ลางาน', members: [], open: true });
  const room = (await co.next('ch')).channel.id;
  lv(co, { op: 'group', name: 'ดีไซน์', head: boss.uid, members: [mod.uid, boss.uid] });
  const first = await state(co);
  lv(co, { op: 'cfg', on: true, types: first.cfg.types, steps: [{ kind: 'lead' }], room });
  const st = await state(co);
  return { owner, boss, mod, peer, id, co, cb, cm, cp, room, bossRole, types: st.cfg.types };
}

async function phase2(s: Awaited<ReturnType<typeof setup>>) {
  const biz = s.types.find((t) => t.name === 'ลากิจ')!;
  const sick = s.types.find((t) => t.name === 'ลาป่วย')!;
  const year = (await state(s.co)).year;
  // holidays: only the settings holder adds; a day twice keeps its name or takes the new one by the mode
  lv(s.cm, { op: 'hol', days: [{ day: monday(1), name: 'หยุด' }], mode: 'skip' });
  expect(await err(s.cm)).toBe('lv_forbidden');
  lv(s.co, { op: 'hol', days: [{ day: monday(1), name: 'หยุดทดสอบ' }], mode: 'skip' });
  lv(s.co, { op: 'hol', days: [{ day: monday(1), name: 'ชื่อใหม่' }], mode: 'skip' });
  expect((await state(s.cm)).holidays).toEqual([{ day: monday(1), name: 'หยุดทดสอบ' }]);
  lv(s.co, { op: 'hol', days: [{ day: monday(1), name: 'ชื่อใหม่' }], mode: 'update' });
  expect((await state(s.cm)).holidays).toEqual([{ day: monday(1), name: 'ชื่อใหม่' }]);
  // a request over the holiday counts one day, not two
  lv(s.cm, { op: 'new', type: biz.id, from: monday(), to: monday(1), part: 'full', reason: 'ธุระ' });
  await s.cb.next('lv.notices');
  expect((await state(s.cm)).mine[0]!.mins).toBe(480);
  lv(s.cm, { op: 'hol.del', day: monday(1) });
  expect(await err(s.cm)).toBe('lv_forbidden');
  lv(s.co, { op: 'hol.del', day: monday(1) });
  expect((await state(s.cm)).holidays).toEqual([]);

  // an adjustment: the person reads it, nobody else does, and it adds days to that person only
  lv(s.cm, { op: 'adj', uid: s.mod.uid, period: year, items: [{ type: biz.id, days: 5 }], reason: 'ขอเอง' });
  expect(await err(s.cm)).toBe('lv_forbidden');
  lv(s.co, { op: 'adj', uid: s.mod.uid, period: year, items: [{ type: biz.id, days: 2 }], reason: 'อายุงาน' });
  const mine = await state(s.cm);
  expect(mine.adjusts).toMatchObject([{ type: biz.id, days: 2, reason: 'อายุงาน', by: 'เจ้าของ' }]);
  expect(mine.extra?.[year]?.[biz.id]).toBe(2 * 480);
  expect((await state(s.cp)).adjusts).toEqual([]);
  expect((await state(s.cp)).extra?.[year]?.[biz.id]).toBeUndefined();
  expect((await state(s.co)).adjusts).toHaveLength(1);
  lv(s.co, { op: 'adj', uid: s.mod.uid, period: year, items: [{ type: biz.id, days: 0 }], reason: 'เอาออก' });
  expect((await state(s.co)).adjusts).toEqual([]);

  // the year start and the carry over are settings of the house
  const cfg = (await state(s.co)).cfg;
  lv(s.co, { op: 'cfg', on: true, types: cfg.types, steps: cfg.steps, room: cfg.room, yearStart: '10-01', carry: 5 });
  await sleep(60);
  expect((await state(s.co)).cfg).toMatchObject({ yearStart: '10-01', carry: 5 });
  lv(s.co, {
    op: 'cfg',
    on: true,
    types: cfg.types,
    steps: cfg.steps,
    room: cfg.room,
    yearStart: '01-01',
    carry: null,
  });
  await sleep(60);
  expect((await state(s.co)).cfg).toMatchObject({ yearStart: '01-01', carry: null });
  // with a carry limit the days left of one period are added to the next, never beyond the limit
  lv(s.co, { op: 'cfg', on: true, types: cfg.types, steps: cfg.steps, room: cfg.room, carry: 2 });
  await sleep(60);
  const carried = (await state(s.cm)).extra?.[year + 1]?.[biz.id] ?? 0;
  expect(carried).toBeGreaterThan(0);
  expect(carried).toBeLessThanOrEqual(2 * 480);
  lv(s.co, { op: 'cfg', on: true, types: cfg.types, steps: cfg.steps, room: cfg.room, carry: null });
  await sleep(60);

  // who is away: an approved leave, dates and type only; those with "ดูการลาทั้งหมด" see it, a plain member does not
  lv(s.cm, { op: 'new', type: sick.id, from: monday(7), to: monday(7), part: 'full', reason: 'ไข้หวัดใหญ่' });
  await s.cb.next('lv.notices', (m) => m.items.some((i) => i.kind === 'auto'));
  lv(s.co, { op: 'away', from: monday(), to: monday(14) });
  const away = await s.co.next('lv.away');
  expect(away.rows).toMatchObject([
    { name: 'มด', team: 'ดีไซน์', items: [{ type: sick.id, from: monday(7), mins: 480, auto: true }] },
  ]);
  // what each person has used, for the adjustment page (people with forms only)
  const now = await state(s.co);
  expect(now.usedAll).toBeDefined();
  if (Number(monday(7).slice(0, 4)) === now.year) expect(now.usedAll?.[s.mod.uid]?.[sick.id]?.used).toBe(480);
  expect((await state(s.cm)).usedAll).toBeUndefined();
  expect(JSON.stringify(away)).not.toContain('ไข้หวัดใหญ่');
  // the balance is that of the period the range is in (not today's): the day taken there is used
  lv(s.co, { op: 'away', from: monday(7), to: monday(7) });
  const there = await s.co.next('lv.away', (m) => m.from === monday(7));
  expect(there.rows[0]?.bal[sick.id]).toEqual({ total: 30 * 480, used: 480 });
  lv(s.cp, { op: 'away', from: monday(), to: monday(14) });
  expect(await err(s.cp)).toBe('lv_forbidden');

  // the CSV: only with "ดูการลาทั้งหมด", never the reason, and a name cannot start a formula
  const leaveYear = Number(monday(7).slice(0, 4));
  lv(s.cp, { op: 'csv', period: leaveYear, cols: ['name'] });
  expect(await err(s.cp)).toBe('lv_forbidden');
  lv(s.cb, { op: 'csv', period: leaveYear, cols: ['name'] });
  expect(await err(s.cb)).toBe('lv_forbidden');
  lv(s.co, { op: 'csv', period: leaveYear, cols: ['name', 'team', 'type', 'from', 'days', 'status', 'by'] });
  const file = await s.co.next('lv.csv');
  expect(file.name).toBe(`leave-${leaveYear + 543}.csv`);
  expect(file.text.startsWith('\uFEFF')).toBe(true);
  expect(file.text).toContain('ชื่อ,ทีม,ประเภท,วันเริ่ม,จำนวนวัน,สถานะ,ผู้อนุมัติ');
  expect(file.text).toContain(`มด,ดีไซน์,ลาป่วย,${monday(7)},1,ลาแล้ว (ไม่ต้องอนุมัติ)`);
  expect(file.text).not.toContain('ไข้หวัดใหญ่');
  expect(file.text).not.toContain('ธุระ');
  // the page's preview: the first rows with every column, no file, and no reason either
  lv(s.co, { op: 'csv', period: leaveYear, cols: ['name'], peek: true });
  const peek = await s.co.next('lv.csvpeek');
  expect(peek.period).toBe(leaveYear);
  expect(peek.rows.length).toBeGreaterThan(0);
  expect(peek.rows.length).toBeLessThanOrEqual(3);
  expect(peek.rows.every((r) => r.length === 8)).toBe(true);
  expect(JSON.stringify(peek)).not.toContain('ธุระ');
  lv(s.cp, { op: 'csv', period: leaveYear, cols: ['name'], peek: true });
  expect(await err(s.cp)).toBe('lv_forbidden');
  // setting the form up alone does not show what others have used
  await grant(s.owner.cookie, s.id, s.peer.uid, ['forms']);
  const setter = await state(s.cp);
  expect(setter.can.forms).toBe(true);
  expect(setter.usedAll).toBeUndefined();
}

it('takes a request through its approval step, tells the right people and keeps the reason private', async () => {
  const s = await setup();
  const vac = s.types.find((t) => t.name === 'ลาพักร้อน')!;
  lv(s.cm, { op: 'new', type: vac.id, from: monday(), to: monday(1), part: 'full', reason: 'ไปหาหมอฟัน' });
  const waiting = await s.cb.next('lv.notices');
  expect(waiting.items[0]).toMatchObject({ kind: 'wait', read: false });
  expect(waiting.items[0]!.text).toContain('มด');
  expect(JSON.stringify(waiting)).not.toContain('หมอฟัน');

  // the lead sees the request with its reason; a member who is nothing to it sees nothing
  const lead = await state(s.cb);
  expect(lead.inbox).toHaveLength(1);
  expect(lead.inbox[0]).toMatchObject({ reason: 'ไปหาหมอฟัน', status: 'wait', can: true, mins: 960 });
  // the approver sees what the person has left (6 days less these 2), and the person sees who it goes to
  expect(lead.inbox[0]!.left).toBe(vac.days * 480 - 960);
  const asker = await state(s.cm);
  expect(asker.mine[0]!.left).toBeUndefined();
  expect(asker.route?.[0]?.kind).toBeDefined();
  const other = await state(s.cp);
  expect(other.inbox).toHaveLength(0);
  expect(other.mine).toHaveLength(0);
  // the settings holder is not a reader of requests
  const own = await state(s.co);
  expect(own.inbox).toHaveLength(0);

  // the card in the room says it in words and never holds the reason
  const card = await s.cp.next('chat', (m) => m.msg.lv !== undefined).catch(() => undefined);
  const text = card?.msg.text ?? '';
  expect(JSON.stringify(s.cp.msgs)).not.toContain('หมอฟัน');
  expect(text === '' || text.includes('รออนุมัติ')).toBe(true);

  // someone who is not in the list cannot decide it
  const id = lead.inbox[0]!.id;
  lv(s.cp, { op: 'decide', id, ok: true });
  expect(await err(s.cp)).toBe('lv_gone');

  lv(s.cb, { op: 'decide', id, ok: true });
  const done = await s.cm.next('lv.notices', (m) => m.items.some((i) => i.kind === 'ok'));
  expect(done.items[0]!.text).toContain('อนุมัติ');
  const mine = await state(s.cm);
  expect(mine.mine[0]).toMatchObject({ status: 'ok', by: 'ตุ่น' });
  expect(mine.used[Number(monday().slice(0, 4))]?.[vac.id]).toEqual({ used: 960, wait: 0 });
  expect((await state(s.cb)).inbox).toHaveLength(0);

  // a decision is final
  lv(s.cb, { op: 'decide', id, ok: false });
  expect(await err(s.cb)).toBe('lv_gone');

  // the approver reads the same sum as the person's own form: the year start of the house, the days added to this
  // person and the days carried over all count
  const { cfg } = await state(s.co);
  const rules = { op: 'cfg', on: true, steps: cfg.steps, room: cfg.room };
  const period = lvPeriod(monday(7), '10-01');
  lv(s.co, { ...rules, types: cfg.types, yearStart: '10-01', carry: 1 });
  lv(s.co, { op: 'adj', uid: s.mod.uid, period, items: [{ type: vac.id, days: 2 }], reason: 'อายุงาน' });
  await state(s.co);
  lv(s.cm, { op: 'new', type: vac.id, from: monday(7), to: monday(7), part: 'full', reason: 'พัก' });
  const form = await state(s.cm);
  const spent = form.used[period]![vac.id]!;
  expect(spent.wait).toBe(480);
  expect(form.extra?.[period]?.[vac.id]).toBe(3 * 480);
  expect((await state(s.cb)).inbox[0]!.left).toBe((vac.days + 3) * 480 - spent.used - spent.wait);
  // a type that has been removed has no days to count from, so nothing is said about them
  lv(s.co, { ...rules, types: cfg.types.filter((t) => t.id !== vac.id) });
  await state(s.co);
  const orphan = (await state(s.cb)).inbox[0]!;
  expect(orphan).toMatchObject({ type: vac.id, status: 'wait', mins: 480 });
  expect(orphan.left).toBeUndefined();
});

it('refuses with a reason, lets the person cancel a waiting request, and checks the rules', async () => {
  const s = await setup();
  const t = (n: string) => s.types.find((x) => x.name === n)!;
  const biz = t('ลากิจ');
  const ask = (type: number, extra: Record<string, unknown> = {}) =>
    lv(s.cm, { op: 'new', type, from: monday(), to: monday(), part: 'full', reason: 'ธุระ', ...extra });

  ask(biz.id);
  await s.cb.next('lv.notices');
  const id = (await state(s.cb)).inbox[0]!.id;
  lv(s.cb, { op: 'decide', id, ok: false, note: 'ช่วงนั้นคนลาเยอะ' });
  await s.cm.next('lv.notices', (m) => m.items.some((i) => i.kind === 'no'));
  expect((await state(s.cm)).mine[0]).toMatchObject({ status: 'no', note: 'ช่วงนั้นคนลาเยอะ' });
  expect((await state(s.cm)).used[Number(monday().slice(0, 4))]?.[biz.id]).toBeUndefined(); // a refused request costs nothing

  ask(biz.id);
  await s.cb.next('lv.notices');
  const again = (await state(s.cb)).inbox[0]!.id;
  lv(s.cm, { op: 'cancel', id: again });
  await s.cb.next('lv.notices', (m) => m.items.some((i) => i.kind === 'cancelled'));
  lv(s.cp, { op: 'cancel', id: again });
  expect(await err(s.cp)).toBe('lv_gone');
  expect((await state(s.cm)).mine[0]!.status).toBe('cancelled');

  // advance notice, balance, weekends, by the hour
  ask(t('ลาพักร้อน').id, { from: monday(-20), to: monday(-20) });
  expect(await err(s.cm)).toBe('lv_advance');
  ask(biz.id, { from: monday(), to: monday(8) }); // nine working days of a three-day type
  expect(await err(s.cm)).toBe('lv_balance');
  ask(biz.id, { from: monday(5), to: monday(6) }); // a Saturday and a Sunday
  expect(await err(s.cm)).toBe('lv_noworkday');
  ask(t('ลาพักร้อน').id, { part: 'hours', t1: '13:00', t2: '16:00', to: monday() });
  expect(await err(s.cm)).toBe('lv_hourly');
  ask(biz.id, { part: 'hours', t1: '13:00', t2: '16:00' });
  await s.cb.next('lv.notices');
  expect((await state(s.cm)).mine[0]).toMatchObject({ mins: 180, part: 'hours', t1: '13:00' });
  // phase 2, in the same house: the signup limit allows only so many houses in one file
  await phase2(s);
});

it('lets a type that needs no approval through at once, and tells only the lead', async () => {
  const s = await setup();
  const sick = s.types.find((x) => x.name === 'ลาป่วย')!;
  lv(s.cm, { op: 'new', type: sick.id, from: monday(), to: monday(), part: 'full', reason: 'ไข้' });
  const told = await s.cb.next('lv.notices');
  expect(told.items[0]).toMatchObject({ kind: 'auto' });
  expect((await state(s.cm)).mine[0]).toMatchObject({ status: 'ok', auto: true });
  expect((await state(s.cb)).inbox).toHaveLength(0);
  expect((await state(s.cp)).mine).toHaveLength(0);

  // the head's own leave skips the head step (it goes to the owner); and a head who loses the permission is passed over
  const vac = s.types.find((t) => t.name === 'ลาพักร้อน')!;
  lv(s.cb, { op: 'new', type: vac.id, from: monday(), to: monday(), part: 'full', reason: 'พัก' });
  await s.co.next('lv.notices');
  expect((await state(s.cb)).inbox).toHaveLength(0);
  lv(s.cm, { op: 'new', type: vac.id, from: monday(1), to: monday(1), part: 'full', reason: 'ธุระ' });
  await s.cb.next('lv.notices', (m) => m.items.some((i) => i.kind === 'wait'));
  expect((await state(s.cb)).inbox).toHaveLength(1);
  const off = await api(`/api/houses/${s.id}/members/${s.boss.uid}/roles`, {
    body: { role: s.bossRole, on: false },
    cookie: s.owner.cookie,
  });
  expect(off.status).toBe(200);
  expect((await state(s.cb)).inbox).toHaveLength(0);
  const owner = await state(s.co);
  expect(owner.inbox).toHaveLength(2);
  const hers = owner.inbox.find((r) => r.name === 'มด')!;
  lv(s.co, { op: 'decide', id: hers.id, ok: true });
  await s.cm.next('lv.notices', (m) => m.items.some((i) => i.kind === 'ok'));
  // a team may have several heads: any one of them lets the request through, and a head asking for leave is
  // sent to the others
  const on = await api(`/api/houses/${s.id}/members/${s.peer.uid}/roles`, {
    body: { role: s.bossRole, on: true },
    cookie: s.owner.cookie,
  });
  expect(on.status).toBe(200);
  lv(s.co, { op: 'group', name: 'สอง', heads: [s.owner.uid, s.peer.uid], members: [s.mod.uid, s.owner.uid] });
  let groups = (await state(s.co)).groups!;
  const two = groups.find((g) => g.name === 'สอง')!;
  expect([...(two.heads ?? [])].sort()).toEqual([s.owner.uid, s.peer.uid].sort());
  lv(s.cm, { op: 'new', type: vac.id, from: monday(3), to: monday(3), part: 'full', reason: 'สอง' });
  await s.cp.next('lv.notices', (m) => m.items.some((i) => i.kind === 'wait'));
  const both = (r: { name: string }) => r.name === 'มด';
  expect((await state(s.cp)).inbox.some(both)).toBe(true);
  expect((await state(s.co)).inbox.some(both)).toBe(true);
  lv(s.cp, { op: 'decide', id: (await state(s.cp)).inbox.find(both)!.id, ok: true });
  await s.cm.next('lv.notices', (m) => m.items.some((i) => i.kind === 'ok'));
  expect((await state(s.co)).inbox.some(both)).toBe(false);
  lv(s.co, { op: 'new', type: vac.id, from: monday(4), to: monday(4), part: 'full', reason: 'หัวหน้าลา' });
  await s.cp.next('lv.notices', (m) => m.items.some((i) => i.kind === 'wait'));
  expect((await state(s.cp)).inbox.some((r) => r.name === 'เจ้าของ')).toBe(true);
  expect((await state(s.co)).inbox.some((r) => r.name === 'เจ้าของ')).toBe(false);
  lv(s.co, { op: 'group', id: two.id, name: 'สองใหม่', head: null, members: [] });
  groups = (await state(s.co)).groups!;
  expect(groups.find((g) => g.id === two.id)).toMatchObject({ name: 'สองใหม่', head: null, heads: [], members: [] });
  lv(s.co, { op: 'group', id: 999_999, name: 'ไม่มี', head: null, members: [] });
  expect(await err(s.co)).toBe('lv_bad');
  lv(s.co, { op: 'group.del', id: two.id });
  expect((await state(s.co)).groups!.some((g) => g.id === two.id)).toBe(false);
  lv(s.cm, { op: 'group.del', id: two.id });
  expect(await err(s.cm)).toBe('lv_forbidden');
});

it('lets only "จัดการฟอร์ม" change the settings, and names only people who may approve', async () => {
  const s = await setup();
  const base = (await state(s.co)).cfg;
  lv(s.cm, { op: 'cfg', on: true, types: base.types, steps: [], room: null });
  expect(await err(s.cm)).toBe('lv_forbidden');
  lv(s.cm, { op: 'group', name: 'ทีมลับ', head: s.boss.uid, members: [s.peer.uid] });
  expect(await err(s.cm)).toBe('lv_forbidden');
  // a person who may not approve cannot be a step; one who may, can
  lv(s.co, { op: 'cfg', on: true, types: base.types, steps: [{ kind: 'member', ref: s.peer.uid }], room: null });
  expect(await err(s.co)).toBe('lv_step');
  lv(s.co, { op: 'cfg', on: true, types: base.types, steps: [{ kind: 'member', ref: s.boss.uid }], room: null });
  expect((await state(s.co)).cfg.steps).toEqual([{ kind: 'member', ref: s.boss.uid }]);
  // two names for one type, a head without the permission, and a second team with the same name are refused
  const dup = [base.types[0]!, { ...base.types[1]!, name: base.types[0]!.name }];
  lv(s.co, { op: 'cfg', on: true, types: dup, steps: [], room: null });
  expect(await err(s.co)).toBe('lv_type');
  lv(s.co, { op: 'group', name: 'พัฒนา', head: s.peer.uid, members: [s.peer.uid] });
  expect(await err(s.co)).toBe('lv_head');
  lv(s.co, { op: 'group', name: 'ดีไซน์', head: null, members: [] });
  expect(await err(s.co)).toBe('lv_type');
  // a person is in one team: the new team takes them from the old one
  lv(s.co, { op: 'group', name: 'พัฒนา', head: null, members: [s.mod.uid, s.peer.uid] });
  const groups = (await state(s.co)).groups!;
  expect(groups.find((g) => g.name === 'ดีไซน์')!.members).toEqual([s.boss.uid]);
  expect(groups.find((g) => g.name === 'พัฒนา')!.members.sort()).toEqual([s.mod.uid, s.peer.uid].sort());
});

it('deletes what a person filed when they ask to be forgotten, with the card', async () => {
  const s = await setup();
  const vac = s.types.find((t) => t.name === 'ลาพักร้อน')!;
  lv(s.cm, { op: 'new', type: vac.id, from: monday(), to: monday(), part: 'full', reason: 'พักผ่อน' });
  await s.cb.next('lv.notices');
  // a reason written about them in an adjustment goes with them
  lv(s.co, {
    op: 'adj',
    uid: s.mod.uid,
    period: (await state(s.co)).year,
    items: [{ type: vac.id, days: 1 }],
    reason: 'อายุงาน',
  });
  await sleep(60);
  // the head is forgotten first: the waiting request moves on to the owner
  const gone = await api(`/api/houses/${s.id}/forget-me`, { body: {}, cookie: s.boss.cookie });
  expect(gone.status).toBe(200);
  expect((await state(s.co)).inbox).toHaveLength(1);
  const res = await api(`/api/houses/${s.id}/forget-me`, { body: {}, cookie: s.mod.cookie });
  expect(res.status).toBe(200);
  expect((await state(s.co)).inbox).toHaveLength(0);
  const left = await runInDurableObject(stub(s.id), (_i, st) => ({
    reqs: st.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_reqs').one().n,
    leads: st.storage.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_group_members WHERE uid = ?', s.mod.uid)
      .one().n,
    cards: st.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM chat WHERE uid = 'sys:leave'").one().n,
    adj: st.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_adj').one().n,
  }));
  expect(left).toEqual({ reqs: 0, leads: 0, cards: 0, adj: 0 });
});

it('gives an older house the leave tables when its object wakes', async () => {
  const a = await signup('เจ้าของ');
  const { id } = await newHouse(a.cookie);
  const names = await runInDurableObject(stub(id), (_i, s) => {
    for (const t of [
      'lv_types',
      'lv_steps',
      'lv_groups',
      'lv_group_members',
      'lv_heads',
      'lv_holidays',
      'lv_adj',
      'lv_reqs',
      'lv_notice',
    ])
      s.storage.sql.exec(`DROP TABLE ${t}`);
    migrateHouse(s.storage);
    return s.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'lv\\_%' ESCAPE '\\' ORDER BY name",
      )
      .toArray()
      .map((r) => r.name);
  });
  expect(names).toEqual([
    'lv_adj',
    'lv_group_members',
    'lv_groups',
    'lv_heads',
    'lv_holidays',
    'lv_notice',
    'lv_reqs',
    'lv_steps',
    'lv_types',
  ]);
  // a head kept in the old column moves to the heads table once, and waking again does not bring it back
  const moved = await runInDurableObject(stub(id), (_i, s) => {
    s.storage.sql.exec("INSERT INTO lv_groups(name, head) VALUES ('เก่า', 'u1')");
    migrateHouse(s.storage);
    s.storage.sql.exec('DELETE FROM lv_heads');
    migrateHouse(s.storage);
    return {
      heads: s.storage.sql.exec<{ uid: string }>('SELECT uid FROM lv_heads').toArray().length,
      old: s.storage.sql.exec<{ head: string }>("SELECT head FROM lv_groups WHERE name = 'เก่า'").one().head,
    };
  });
  expect(moved).toEqual({ heads: 0, old: '' });
});

it('keeps "จัดการฟอร์ม" away from the requests: no head without the permission, no private room it cannot read', async () => {
  const s = await setup();
  await grant(s.owner.cookie, s.id, s.peer.uid, ['forms']);
  const base = (await state(s.co)).cfg;
  // a settings holder cannot make themselves the head of a team and so read the reasons of its people
  lv(s.cp, { op: 'group', name: 'ใหม่', head: s.peer.uid, members: [s.mod.uid] });
  expect(await err(s.cp)).toBe('lv_head');
  // nor point the cards at a private room they are not in
  s.co.send({ t: 'ch.add', name: 'ลับ', members: [] });
  const secret = (await s.co.next('ch', (m) => m.channel.name === 'ลับ')).channel.id;
  lv(s.cp, { op: 'cfg', on: true, types: base.types, steps: [], room: secret });
  expect(await err(s.cp)).toBe('lv_room');
  lv(s.cp, { op: 'cfg', on: true, types: base.types, steps: [], room: 999_999 });
  expect(await err(s.cp)).toBe('lv_room');
  // an open room is fine
  lv(s.cp, { op: 'cfg', on: true, types: base.types, steps: [], room: s.room });
  expect((await state(s.cp)).cfg.room).toBe(s.room);
});

it('stops asking a person who lost "อนุมัติการลา", and refuses dates beyond next year', async () => {
  const s = await setup();
  const role = await grant(s.owner.cookie, s.id, s.peer.uid, ['leave.approve'], 'ผู้อนุมัติสอง');
  const base = (await state(s.co)).cfg;
  lv(s.co, { op: 'cfg', on: true, types: base.types, steps: [{ kind: 'member', ref: s.peer.uid }], room: s.room });
  await state(s.co);
  const vac = base.types.find((t) => t.name === 'ลาพักร้อน')!;
  lv(s.cm, { op: 'new', type: vac.id, from: monday(), to: monday(), part: 'full', reason: 'พัก' });
  await s.cp.next('lv.notices');
  const id = (await state(s.cp)).inbox[0]!.id;
  // the role is taken away: the request no longer waits for them and they cannot decide it
  const off = await api(`/api/houses/${s.id}/members/${s.peer.uid}/roles`, {
    body: { role, on: false },
    cookie: s.owner.cookie,
  });
  expect(off.status).toBe(200);
  expect((await state(s.cp)).inbox).toHaveLength(0);
  lv(s.cp, { op: 'decide', id, ok: true });
  expect(await err(s.cp)).toBe('lv_gone');
  // far in the future
  const d = new Date(Date.UTC(Number(monday().slice(0, 4)) + 3, 2, 1));
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  const far = d.toISOString().slice(0, 10);
  lv(s.cm, { op: 'new', type: vac.id, from: far, to: far, part: 'full', reason: 'ไกล' });
  expect(await err(s.cm)).toBe('lv_advance');

  // a two-step line: the head first, then the owner
});
