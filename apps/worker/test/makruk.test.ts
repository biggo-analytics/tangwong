import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { makrukFromFen, makrukKey, type MakrukState, type MakrukView } from '@tangwong/games';
import type { TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<MakrukView>;
const lastView = (c: Client<M>): MakrukView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: MakrukView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

// squares are 0–63 from a8: e3 = 44, e4 = 36, e5 = 28 (เบี้ย start on the third row)
it('หมากรุกไทย runs on the shared table host: a move over WebSocket, the bot answers, a friend watches, resign ends the board', async () => {
  const p = await signup('ต้น');
  const friend = await signup('แพรว');
  const house = await newHouse(p.cookie);
  await inviteAndJoin(p.cookie, friend.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'makruk', name: 'หมากรุกใต้ถุน', rules: { target: 1, turnSeconds: 90 } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:mkr-1`));
  const t = await connect<M>(`/api/houses/${house.id}/tables/mkr-1/ws`, p.cookie);
  expect((await t.next('welcome')).you).toBe(p.uid);
  t.send({ t: 'sit', seat: 0 });
  await viewWhere(t, (v) => v.you === 0);
  t.send({ t: 'addBot', seat: 1, style: 'easy' });
  await viewWhere(t, (v) => v.seats[1]?.bot === 'easy');
  // the host validates the game's own messages with the module's schema: no promotion piece to choose in หมากรุกไทย
  t.send({ t: 'move', from: 99, to: 1 });
  expect((await t.next('error')).code).toBe('bad_message');
  t.send({ t: 'move', from: 44, to: 36 });
  expect((await t.next('error')).code).toBe('not_playing');
  t.send({ t: 'start' });
  const v = await viewWhere(t, (x) => x.phase === 'play');
  expect(v.legal).toHaveLength(23);
  expect(v.rules.turnSeconds).toBe(90);
  // the start position: ขุน d1 (59) and เม็ด e1 (60) for white, เม็ด d8 (3) and ขุน e8 (4) for black
  expect([v.board[59], v.board[60], v.board[3], v.board[4]]).toEqual(['K', 'M', 'm', 'k']);
  // a pawn never steps two squares: refused with the module's code
  t.send({ t: 'move', from: 44, to: 28 });
  expect((await t.next('error')).code).toBe('bad_move');
  // counting is refused while เบี้ย are still face down
  t.send({ t: 'count' });
  expect((await t.next('error')).code).toBe('cannot_count');
  // a friend walks up and watches: the same board, no moves of their own
  const w = await connect<M>(`/api/houses/${house.id}/tables/mkr-1/ws`, friend.cookie);
  await w.next('welcome');
  const seen = await viewWhere(w, (x) => x.phase === 'play');
  expect(seen.you).toBeNull();
  expect(seen.legal).toEqual([]);
  t.send({ t: 'move', from: 44, to: 36 });
  await viewWhere(t, (x) => x.board[36] === 'P' && x.turn === 1);
  await viewWhere(w, (x) => x.board[36] === 'P');
  await runDurableObjectAlarm(stub());
  await waitFor(async () => (((await stub().debugState()) as MakrukState).turn === 0 ? true : undefined));
  const s = (await stub().debugState()) as MakrukState;
  expect(s.moves).toHaveLength(2);
  expect(s.moves[0]).toBe('e4');
  await viewWhere(w, (x) => x.moves.length === 2);
  // the bot answers a draw offer (an even position: it says no) and resigning ends the board
  t.send({ t: 'offerDraw' });
  await viewWhere(t, (x) => x.offer === 0 && !x.canOffer);
  await runDurableObjectAlarm(stub());
  await viewWhere(t, (x) => x.offer === null && x.phase === 'play');
  // one offer per move: asking again before anyone moves is refused
  t.send({ t: 'offerDraw' });
  expect((await t.next('error')).code).toBe('offer_wait');
  t.send({ t: 'resign' });
  const done = await viewWhere(t, (x) => x.phase === 'matchover');
  expect(done.winner).toBe(1);
  expect(done.reason).toBe('resign');
  await viewWhere(w, (x) => x.phase === 'matchover');
});

it('makruk: a table with no time limit sets no timer, and the limit can be changed by the owner within 10 to 600 seconds', async () => {
  const p = await signup('ต้น');
  const friend = await signup('แพรว');
  const house = await newHouse(p.cookie);
  await inviteAndJoin(p.cookie, friend.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'makruk', name: 'ไม่จับเวลา', rules: { target: 1, turnSeconds: 0 } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:mkr-1`));
  const a = await connect<M>(`/api/houses/${house.id}/tables/mkr-1/ws`, p.cookie);
  const b = await connect<M>(`/api/houses/${house.id}/tables/mkr-1/ws`, friend.cookie);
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
  expect({ ...((await stub().debugState()) as MakrukState) }.deadline).toBeNull();
  // the owner's rule changes: 601 is refused, a new time waits for the end of the board
  const edit = (turnSeconds: number) =>
    api(`/api/houses/${house.id}/tables/mkr-1`, { body: { rules: { turnSeconds } }, cookie: p.cookie });
  expect((await edit(601)).status).toBe(400);
  expect((await edit(300)).status).toBe(200);
  const waiting = await viewWhere(a, (x) => x.next?.turnSeconds === 300);
  expect(waiting.rules.turnSeconds).toBe(0);
  a.ws.close();
  b.ws.close();
});

it('does not poll a restored bot position with no legal move and still honors a future deadline', async () => {
  for (const turnSeconds of [0, 60]) {
    const stub = env.TABLE.get(env.TABLE.newUniqueId());
    await stub.configure('default', 'mkr-1', { turnSeconds });
    const s = (await stub.debugState()) as MakrukState;
    s.phase = 'play';
    s.turn = 1;
    s.seats = [
      { id: 'p0', name: 'White', bot: null, wins: 0 },
      { id: 'p1', name: 'Black', bot: 'easy', wins: 0 },
    ];
    // An old snapshot still says play even though black is already mated.
    s.pos = makrukFromFen('k7/2K5/8/8/8/8/8/R7 b');
    s.keys = [makrukKey(s.pos)];
    s.deadline = turnSeconds ? Date.now() + turnSeconds * 1000 : null;
    const alarm = () => runInDurableObject(stub, (_o, state) => state.storage.getAlarm());
    await stub.debugSet(s);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await alarm()).toBe(s.deadline);
    if (s.deadline !== null) {
      await stub.debugSet({ ...s, deadline: Date.now() - 1 });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(await alarm()).toBeNull();
    }
  }
});
