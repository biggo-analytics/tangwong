import { env, runInDurableObject } from 'cloudflare:test';
import type { LvState, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, type Client, connect, grant, inviteAndJoin, newHouse, signup, sleep } from './helpers';

const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const lv = (c: Client<SpaceServerMsg>, action: Record<string, unknown>) => c.send({ t: 'lv', action } as never);
/** My state now. Changes also push the state to a socket that asked for it, so the newest one is the answer. */
const state = async (c: Client<SpaceServerMsg>): Promise<LvState> => {
  lv(c, { op: 'state' });
  await sleep(60);
  const all = c.msgs.filter((m): m is Extract<SpaceServerMsg, { t: 'lv.state' }> => m.t === 'lv.state');
  c.msgs.splice(0, c.msgs.length, ...c.msgs.filter((m) => m.t !== 'lv.state'));
  return all.at(-1)!.state;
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
  await grant(owner.cookie, id, boss.uid, ['leave.approve']);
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
  lv(co, { op: 'lead', uid: mod.uid, lead: boss.uid });
  const first = await state(co);
  lv(co, { op: 'cfg', on: true, types: first.cfg.types, steps: [{ kind: 'lead' }], room });
  const st = await state(co);
  return { owner, boss, mod, peer, id, co, cb, cm, cp, room, types: st.cfg.types };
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
});

it('lets only "จัดการฟอร์ม" change the settings, and names only people who may approve', async () => {
  const s = await setup();
  const base = (await state(s.co)).cfg;
  lv(s.cm, { op: 'cfg', on: true, types: base.types, steps: [], room: null });
  expect(await err(s.cm)).toBe('lv_forbidden');
  lv(s.cm, { op: 'lead', uid: s.cm.ws ? s.peer.uid : '', lead: s.boss.uid });
  expect(await err(s.cm)).toBe('lv_forbidden');
  // a person who may not approve cannot be a step; one who may, can
  lv(s.co, { op: 'cfg', on: true, types: base.types, steps: [{ kind: 'member', ref: s.peer.uid }], room: null });
  expect(await err(s.co)).toBe('lv_step');
  lv(s.co, { op: 'cfg', on: true, types: base.types, steps: [{ kind: 'member', ref: s.boss.uid }], room: null });
  expect((await state(s.co)).cfg.steps).toEqual([{ kind: 'member', ref: s.boss.uid }]);
  // two names for one type, and a leader loop, are refused
  const dup = [base.types[0]!, { ...base.types[1]!, name: base.types[0]!.name }];
  lv(s.co, { op: 'cfg', on: true, types: dup, steps: [], room: null });
  expect(await err(s.co)).toBe('lv_type');
  lv(s.co, { op: 'lead', uid: s.boss.uid, lead: s.mod.uid });
  expect(await err(s.co)).toBe('lv_loop');
});

it('deletes what a person filed when they ask to be forgotten, with the card', async () => {
  const s = await setup();
  const vac = s.types.find((t) => t.name === 'ลาพักร้อน')!;
  lv(s.cm, { op: 'new', type: vac.id, from: monday(), to: monday(), part: 'full', reason: 'พักผ่อน' });
  await s.cb.next('lv.notices');
  const res = await api(`/api/houses/${s.id}/forget-me`, { body: {}, cookie: s.mod.cookie });
  expect(res.status).toBe(200);
  expect((await state(s.cb)).inbox).toHaveLength(0);
  const left = await runInDurableObject(stub(s.id), (_i, st) => ({
    reqs: st.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_reqs').one().n,
    leads: st.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_leads').one().n,
    cards: st.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM chat WHERE uid = 'sys:leave'").one().n,
  }));
  expect(left).toEqual({ reqs: 0, leads: 0, cards: 0 });
});

it('gives an older house the leave tables when its object wakes', async () => {
  const a = await signup('เจ้าของ');
  const { id } = await newHouse(a.cookie);
  const names = await runInDurableObject(stub(id), (_i, s) => {
    for (const t of ['lv_types', 'lv_steps', 'lv_leads', 'lv_reqs', 'lv_notice']) s.storage.sql.exec(`DROP TABLE ${t}`);
    migrateHouse(s.storage);
    return s.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'lv\\_%' ESCAPE '\\' ORDER BY name",
      )
      .toArray()
      .map((r) => r.name);
  });
  expect(names).toEqual(['lv_leads', 'lv_notice', 'lv_reqs', 'lv_steps', 'lv_types']);
});
