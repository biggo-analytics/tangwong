import { env, runDurableObjectAlarm } from 'cloudflare:test';
import type { ChessState, ChessView } from '@tangwong/games';
import type { TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<ChessView>;
const lastView = (c: Client<M>): ChessView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: ChessView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

// squares are 0–63 from a8: e2 = 52, e4 = 36, e5 = 28
it('หมากรุกสากล runs on the shared table host: a move over WebSocket, the bot answers, resign ends the board', async () => {
  const p = await signup('ต้น');
  const house = await newHouse(p.cookie);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'chess', name: 'หมากรุกหน้าบ้าน', rules: { target: 1, pieces: 'gk' } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:chs-1`));
  const t = await connect<M>(`/api/houses/${house.id}/tables/chs-1/ws`, p.cookie);
  expect((await t.next('welcome')).you).toBe(p.uid);
  t.send({ t: 'sit', seat: 0 });
  await viewWhere(t, (v) => v.you === 0);
  t.send({ t: 'addBot', seat: 1, style: 'easy' });
  await viewWhere(t, (v) => v.seats[1]?.bot === 'easy');
  // the host validates the game's own messages with the module's schema
  t.send({ t: 'move', from: 99, to: 1 });
  expect((await t.next('error')).code).toBe('bad_message');
  t.send({ t: 'move', from: 52, to: 36, promo: 'K' });
  expect((await t.next('error')).code).toBe('bad_message');
  t.send({ t: 'move', from: 52, to: 36 });
  expect((await t.next('error')).code).toBe('not_playing');
  t.send({ t: 'start' });
  const v = await viewWhere(t, (x) => x.phase === 'play');
  expect(v.legal).toHaveLength(20);
  expect(v.rules.pieces).toBe('gk');
  // a move that is not legal is refused with the module's code
  t.send({ t: 'move', from: 52, to: 28 });
  expect((await t.next('error')).code).toBe('bad_move');
  t.send({ t: 'move', from: 52, to: 36 });
  await viewWhere(t, (x) => x.board[36] === 'P' && x.turn === 1);
  await runDurableObjectAlarm(stub());
  await waitFor(async () => (((await stub().debugState()) as ChessState).turn === 0 ? true : undefined));
  const s = (await stub().debugState()) as ChessState;
  expect(s.moves).toHaveLength(2);
  expect(s.moves[0]).toBe('e4');
  expect(s.pos.board.filter((x) => x === 'p').length).toBeGreaterThanOrEqual(7);
  // the bot answers a draw offer (an even position: it says no) and resigning ends the board
  t.send({ t: 'offerDraw' });
  await viewWhere(t, (x) => x.offer === 0);
  await runDurableObjectAlarm(stub());
  await viewWhere(t, (x) => x.offer === null && x.phase === 'play');
  t.send({ t: 'resign' });
  const done = await viewWhere(t, (x) => x.phase === 'matchover');
  expect(done.winner).toBe(1);
  expect(done.reason).toBe('resign');
});
