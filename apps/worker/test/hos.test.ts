import { env, runDurableObjectAlarm } from 'cloudflare:test';
import type { HosState, HosView } from '@tangwong/games';
import type { TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, newHouse, signup, waitFor } from './helpers';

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
