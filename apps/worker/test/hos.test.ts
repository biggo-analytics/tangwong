import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { HosState, HosView } from '@tangwong/games';
import type { TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<HosView>;
const lastView = (c: Client<M>): HosView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: HosView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

it('หมากฮอส runs on the shared table host: a move over WebSocket, the bot answers', async () => {
  const p = await signup('ต้น');
  const house = await newHouse(p.cookie);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'hos', name: 'ฮอสหน้าบ้าน', rules: { target: 1 } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:hos-1`));
  const t = await connect<M>(`/api/houses/${house.id}/tables/hos-1/ws`, p.cookie);
  expect((await t.next('welcome')).you).toBe(p.uid);
  t.send({ t: 'sit', seat: 0 });
  await viewWhere(t, (v) => v.you === 0);
  t.send({ t: 'addBot', seat: 1, style: 'easy' });
  await viewWhere(t, (v) => v.seats[1]?.bot === 'easy');
  // the host validates the game's own message with the module's schema
  t.send({ t: 'move', path: [1] });
  expect((await t.next('error')).code).toBe('bad_message');
  t.send({ t: 'move', path: [49, 42] });
  expect((await t.next('error')).code).toBe('not_playing');
  t.send({ t: 'start' });
  const v = await viewWhere(t, (x) => x.phase === 'play');
  expect(v.legal.length).toBe(7);
  // a move that is not legal is refused with the module's code
  t.send({ t: 'move', path: [49, 28] });
  expect((await t.next('error')).code).toBe('bad_move');
  t.send({ t: 'move', path: [49, 42] });
  await viewWhere(t, (x) => x.board[42] === 1 && x.turn === 1);
  await runDurableObjectAlarm(stub());
  await waitFor(async () => (((await stub().debugState()) as HosState).turn === 0 ? true : undefined));
  const s = (await stub().debugState()) as HosState;
  expect(s.board.filter((x) => x === 2)).toHaveLength(8);
  expect(s.last).not.toBeNull();
});

it('hos: a table with no time limit sets no timer, and the limit can be changed by the owner within 10 to 600 seconds', async () => {
  const p = await signup('ต้น');
  const friend = await signup('แพรว');
  const house = await newHouse(p.cookie);
  await inviteAndJoin(p.cookie, friend.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'hos', name: 'ไม่จับเวลา', rules: { target: 1, turnSeconds: 0 } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:hos-1`));
  const a = await connect<M>(`/api/houses/${house.id}/tables/hos-1/ws`, p.cookie);
  const b = await connect<M>(`/api/houses/${house.id}/tables/hos-1/ws`, friend.cookie);
  await a.next('welcome');
  await b.next('welcome');
  a.send({ t: 'sit', seat: 0 });
  await viewWhere(a, (v) => v.you === 0);
  b.send({ t: 'sit', seat: 1 });
  await viewWhere(b, (v) => v.you === 1);
  a.send({ t: 'start' });
  const v = await viewWhere(a, (x) => x.phase === 'play');
  expect(v.rules.turnSeconds).toBe(0);
  expect(v.deadline).toBeNull();
  // two people and no deadline: the table keeps no alarm, so it never moves for anyone
  expect(await runInDurableObject(stub(), (_o, state) => state.storage.getAlarm())).toBeNull();
  expect({ ...((await stub().debugState()) as HosState) }.deadline).toBeNull();
  // the owner's rule changes: 601 is refused, a new time waits for the end of the board
  const edit = (turnSeconds: number) =>
    api(`/api/houses/${house.id}/tables/hos-1`, { body: { rules: { turnSeconds } }, cookie: p.cookie });
  expect((await edit(601)).status).toBe(400);
  expect((await edit(300)).status).toBe(200);
  const waiting = await viewWhere(a, (x) => x.next?.turnSeconds === 300);
  expect(waiting.rules.turnSeconds).toBe(0);
  a.ws.close();
  b.ws.close();
});
