import { env, runInDurableObject } from 'cloudflare:test';
import type { LvDetail, LvNotice, LvNoticeKind, LvNoticeMore, LvState, SpaceServerMsg } from '@tangwong/protocol';
import type { SpaceDO } from '../src/space-do';
import { type Client, connect, grant, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';

/* A house with a leave form, for the leave tests: an owner, a team head, somebody in the team and somebody in none. */

export type Peer = Client<SpaceServerMsg>;

const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
export const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
export const inside = <T>(id: string, fn: (sql: SqlStorage, o: SpaceDO) => T | Promise<T>): Promise<T> =>
  runInDurableObject(stub(id), (o: SpaceDO, st) => fn(st.storage.sql, o));
export const lv = (c: Peer, action: Record<string, unknown>) => c.send({ t: 'lv', action } as never);

/** Take the states that have arrived out of the messages, and give the newest. */
const states = (c: Peer): LvState | undefined => {
  const all = c.msgs.filter((m): m is Extract<SpaceServerMsg, { t: 'lv.state' }> => m.t === 'lv.state');
  c.msgs.splice(0, c.msgs.length, ...c.msgs.filter((m) => m.t !== 'lv.state'));
  return all.at(-1)?.state;
};
/**
 * My state now. Changes also push the state to a socket that asked for it, so the newest one is the answer. On a busy
 * machine the first can take longer than any fixed wait; those that follow it come at once.
 */
export const state = async (c: Peer): Promise<LvState> => {
  states(c);
  lv(c, { op: 'state' });
  const first = await waitFor(() => states(c));
  await sleep(60);
  return states(c) ?? first;
};
export const err = async (c: Peer) => (await c.next('error')).code;
export const detail = async (c: Peer, id: number): Promise<LvDetail> => {
  lv(c, { op: 'open', id });
  return c.next('lv.req', (m) => m.req.id === id);
};

const heard = new WeakMap<Peer, number>();
/** The first notice of this kind that this person has not been asked about here before. */
export async function told(c: Peer, kind: LvNoticeKind, more?: LvNoticeMore): Promise<LvNotice> {
  const last = heard.get(c) ?? 0;
  const news = await waitFor(() =>
    c.msgs
      .flatMap((m) => (m.t === 'lv.notices' ? m.items : []))
      .filter((n) => n.id > last && n.kind === kind && n.more === more)
      .sort((a, b) => a.id - b.id)
      .at(0),
  );
  heard.set(c, news.id);
  return news;
}

/** `n` days after a date, as `YYYY-MM-DD`. */
export const later = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Today in Bangkok. */
export const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
/** A Monday two weeks or more ahead (Bangkok), as `YYYY-MM-DD`, plus `n` days. */
export function monday(n = 0): string {
  let day = later(today(), 15);
  while (new Date(`${day}T00:00:00Z`).getUTCDay() !== 1) day = later(day, 1);
  return later(day, n);
}

/** Ask for leave, and give the number of the request. */
export async function ask(c: Peer, type: number, from: string, to = from, more: Record<string, unknown> = {}) {
  lv(c, { op: 'new', type, from, to, part: 'full', reason: 'ธุระส่วนตัว', ...more });
  return (await state(c)).mine[0]!.id;
}

export async function setup() {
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
  // the house has filled in the public holidays by now. These tests count days, so they set their own
  await inside(id, (sql) => {
    sql.exec('DELETE FROM lv_holidays');
  });
  lv(co, { op: 'cfg', on: true, types: first.cfg.types, steps: [{ kind: 'lead' }], room });
  const st = await state(co);
  return { owner, boss, mod, peer, id, co, cb, cm, cp, room, bossRole, types: st.cfg.types };
}
export type LeaveHouse = Awaited<ReturnType<typeof setup>>;

/** Change some rules of the house and leave the others as they are. */
export async function rules(s: LeaveHouse, change: Record<string, unknown>): Promise<LvState> {
  const { cfg } = await state(s.co);
  lv(s.co, { op: 'cfg', on: true, types: cfg.types, steps: cfg.steps, room: cfg.room, ...change });
  return state(s.co);
}
