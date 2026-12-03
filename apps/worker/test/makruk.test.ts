import { env, runDurableObjectAlarm } from 'cloudflare:test';
import type { MakrukState, MakrukView } from '@tangwong/games';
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
