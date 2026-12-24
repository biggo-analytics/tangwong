import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { PokView, XoState, XoView } from '@tangwong/games';
import { RESET_TTL_MS, type TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { type Client, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

const viewOf = <V>(c: Client<TableServerMsg<V>>): V | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = <V>(c: Client<TableServerMsg<V>>, pred: (v: V) => boolean) =>
  waitFor(() => {
    const v = viewOf(c);
    return v && pred(v) ? v : undefined;
  });

type Req = Extract<TableServerMsg, { t: 'resetreq' }>;
/** The latest "start over" frame this client got that fits (frames are read, not consumed). */
const reqWhere = <V>(c: Client<TableServerMsg<V>>, pred: (m: Req) => boolean) =>
  waitFor(() => [...c.msgs].reverse().find((m): m is Req => m.t === 'resetreq' && pred(m)));

/** Two people seated at an XO table with a mark each on the board. */
async function xoPair(play = true) {
  const a = await signup('ต้น');
  const b = await signup('ฝน');
  const c = await signup('มิว');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/tables/xo-1/ws`;
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:xo-1`));
  const wa = await connect<TableServerMsg<XoView>>(path, a.cookie);
  const wb = await connect<TableServerMsg<XoView>>(path, b.cookie);
  const wc = await connect<TableServerMsg<XoView>>(path, c.cookie);
  for (const w of [wa, wb, wc]) await w.next('welcome');
  wa.send({ t: 'sit', seat: 0 });
  await viewWhere(wa, (v) => v.you === 0);
  wb.send({ t: 'sit', seat: 1 });
  await viewWhere(wb, (v) => v.you === 1);
  if (!play) return { a, b, c, wa, wb, wc, stub, marked: () => false };
  wa.send({ t: 'start' });
  await viewWhere(wa, (v) => v.phase === 'play');
  const s = (await stub().debugState()) as XoState;
  const first = s.turn === 0 ? wa : wb;
  first.send({ t: 'mark', cell: s.board.indexOf(0) });
  await viewWhere(wa, (v) => v.board.some((x) => x !== 0));
  const marked = () => viewOf(wa)!.board.some((x) => x !== 0);
  return { a, b, c, wa, wb, wc, stub, marked };
}

it('every seated person agreeing starts the game over; the others see the request, the count and the result', async () => {
  const { a, wa, wb, wc, marked } = await xoPair();
  wa.send({ t: 'reset', op: 'ask' });
  const asked = await reqWhere(wb, (m) => m.req !== null);
  expect(asked.req?.by).toBe(a.uid);
  expect(asked.req?.voters.map((x) => [x.name, x.yes])).toEqual([
    ['ต้น', true],
    ['ฝน', false],
  ]);
  expect(asked.req!.until).toBeGreaterThan(Date.now());
  expect(marked()).toBe(true);
  // someone only watching has no say, and the request stays
  wc.send({ t: 'reset', op: 'yes' });
  expect((await wc.next('error')).code).toBe('not_seated');
  wc.send({ t: 'reset', op: 'no' });
  expect((await wc.next('error')).code).toBe('not_seated');
  expect(marked()).toBe(true);
  wb.send({ t: 'reset', op: 'yes' });
  expect((await wb.next('restarted')).name).toBe('ต้น');
  await reqWhere(wa, (m) => m.req === null && !m.ended);
  await viewWhere(wa, (v) => v.board.every((x) => x === 0));
});

it('one no, or the asker withdrawing, drops the request and nothing changes', async () => {
  const { wa, wb, marked } = await xoPair();
  wa.send({ t: 'reset', op: 'ask' });
  await reqWhere(wb, (m) => m.req !== null);
  wb.send({ t: 'reset', op: 'no' });
  const no = await reqWhere(wa, (m) => m.ended?.reason === 'no');
  expect(no.req).toBeNull();
  expect(no.ended).toEqual({ reason: 'no', name: 'ฝน' });
  expect(marked()).toBe(true);
  // a second request by the other person: the asker's withdrawal counts, someone else's does not
  wb.send({ t: 'reset', op: 'ask' });
  await reqWhere(wa, (m) => m.req?.voters.some((x) => x.name === 'ฝน' && x.yes) ?? false);
  wa.send({ t: 'reset', op: 'end' });
  await new Promise((r) => setTimeout(r, 100));
  expect(wb.msgs.some((m) => m.t === 'resetreq' && m.ended?.reason === 'cancel')).toBe(false);
  wb.send({ t: 'reset', op: 'end' });
  const end = await reqWhere(wa, (m) => m.ended?.reason === 'cancel');
  expect(end.ended).toEqual({ reason: 'cancel', name: 'ฝน' });
  expect(marked()).toBe(true);
});

it('a request nobody answers runs out after its 30 seconds', async () => {
  const { wa, wb, stub, marked } = await xoPair();
  wa.send({ t: 'reset', op: 'ask' });
  await reqWhere(wb, (m) => m.req !== null);
  // before the time the alarm leaves the request alone
  await runDurableObjectAlarm(stub());
  expect(wb.msgs.some((m) => m.t === 'resetreq' && m.ended)).toBe(false);
  await runInDurableObject(stub(), (_i, state) => {
    const row = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'reset-req'").one();
    const req = JSON.parse(row.v) as { until: number };
    req.until = Date.now() - 1;
    state.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'reset-req'", JSON.stringify(req));
  });
  expect(RESET_TTL_MS).toBe(30_000);
  await runDurableObjectAlarm(stub());
  const end = await reqWhere(wb, (m) => m.ended?.reason === 'timeout');
  expect(end.req).toBeNull();
  expect(end.ended).toEqual({ reason: 'timeout', name: 'ต้น' });
  expect(marked()).toBe(true);
});

it('someone leaving while the request is open drops it', async () => {
  const { wa, wb } = await xoPair(false);
  // a second person to ask, so the request is a vote
  wa.send({ t: 'reset', op: 'ask' });
  await reqWhere(wb, (m) => m.req !== null);
  wb.send({ t: 'leave' });
  const end = await reqWhere(wa, (m) => m.ended?.reason === 'left');
  expect(end.req).toBeNull();
  expect(end.ended).toEqual({ reason: 'left', name: 'ต้น' });
});

it('a person who sits down after a request was dropped is asked in the next one', async () => {
  const { wa, wb, wc } = await xoPair(false);
  wb.send({ t: 'leave' });
  await viewWhere(wa, (v) => v.seats[1] === null);
  // alone at the table: the request goes through at once, no vote needed
  wa.send({ t: 'reset', op: 'ask' });
  await wa.next('restarted');
  wc.send({ t: 'sit', seat: 1 });
  await viewWhere(wc, (v) => v.you === 1);
  wa.send({ t: 'reset', op: 'ask' });
  const again = await reqWhere(wc, (m) => m.req !== null);
  expect(again.req?.voters.map((x) => x.name)).toEqual(['ต้น', 'มิว']);
});

it('a bot never votes: with another person the request waits only for that person', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/tables/pok-1/ws`;
  const wa = await connect<TableServerMsg<PokView>>(path, a.cookie);
  const wb = await connect<TableServerMsg<PokView>>(path, b.cookie);
  await wa.next('welcome');
  await wb.next('welcome');
  wa.send({ t: 'sit', seat: 0 });
  await viewWhere(wa, (v) => v.seats[0]?.id === a.uid);
  wa.send({ t: 'addBot', seat: 1, style: 'easy' });
  await viewWhere(wa, (v) => v.seats[1]?.bot === 'easy');
  wa.send({ t: 'reset', op: 'ask' });
  expect((await wa.next('restarted')).name).toBe('แพรว');
  wb.send({ t: 'sit', seat: 2 });
  await viewWhere(wb, (v) => v.seats[2]?.id === b.uid);
  wa.send({ t: 'reset', op: 'ask' });
  const req = await reqWhere(wb, (m) => m.req !== null);
  expect(req.req?.voters.map((x) => x.name)).toEqual(['แพรว', 'บอย']);
  wb.send({ t: 'reset', op: 'yes' });
  expect((await wb.next('restarted')).name).toBe('แพรว');
});

it('asking while a request is open counts as a yes', async () => {
  const { wa, wb } = await xoPair();
  wa.send({ t: 'reset', op: 'ask' });
  await reqWhere(wb, (m) => m.req !== null);
  wb.send({ t: 'reset' });
  expect((await wb.next('restarted')).name).toBe('ต้น');
});
