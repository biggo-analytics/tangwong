import { env, runDurableObjectAlarm } from 'cloudflare:test';
import type { XoState, XoView } from '@tangwong/games';
import type { SpaceServerMsg, TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, clearLegacy, connect, json, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<XoView>;
const lastView = (c: Client<M>): XoView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: XoView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

it('a game added as a module runs on the shared table host: XO against a bot', async () => {
  const p = await signup('ต้น');
  const house = await newHouse(p.cookie);
  // a house starts with an XO table for the lawn easel; this one closes it, so XO is not run until the owner opens a table
  await clearLegacy(house);
  await api(`/api/houses/${house.id}/tables/xo-1/delete`, { body: {}, cookie: p.cookie });
  await expect(connect(`/api/houses/${house.id}/tables/xo-1/ws`, p.cookie)).rejects.toThrow('404');
  const lobby = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, p.cookie);
  await lobby.next('welcome');
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'xo', name: 'กระดานหน้าบ้าน', rules: { target: 1 } },
    cookie: p.cookie,
  });
  expect(add.status).toBe(201);
  const listed = await lobby.next('tables', (m) => m.tables.some((t) => t.game === 'xo'));
  expect(listed.tables.find((t) => t.game === 'xo')).toMatchObject({
    table: 'xo-1',
    name: 'กระดานหน้าบ้าน',
    seats: 2,
    live: false,
    rules: { target: 1, turnSeconds: 15 },
  });

  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:xo-1`));
  const t = await connect<M>(`/api/houses/${house.id}/tables/xo-1/ws`, p.cookie);
  expect((await t.next('welcome')).you).toBe(p.uid);
  t.send({ t: 'sit', seat: 0 });
  await viewWhere(t, (v) => v.you === 0);
  t.send({ t: 'addBot', seat: 1, style: 'hard' });
  await viewWhere(t, (v) => v.seats[1]?.bot === 'hard');
  // the host validates the game's own messages with the module's schema
  t.send({ t: 'mark', cell: 9 });
  expect((await t.next('error')).code).toBe('bad_message');
  t.send({ t: 'mark', cell: 0 });
  expect((await t.next('error')).code).toBe('not_playing');
  t.send({ t: 'start' });
  await viewWhere(t, (v) => v.phase === 'play');
  // points games never touch chips
  const bank = await json<{ balance: number }>(api(`/api/houses/${house.id}/bank`, { cookie: p.cookie }));
  expect(bank.balance).toBe(1000);

  for (let step = 0; step < 12; step++) {
    const s = (await stub().debugState()) as XoState;
    if (s.phase !== 'play') break;
    if (s.turn === 0) t.send({ t: 'mark', cell: s.board.indexOf(0) });
    else await runDurableObjectAlarm(stub());
    await waitFor(async () => {
      const n = (await stub().debugState()) as XoState;
      return n.phase !== 'play' || n.turn !== s.turn ? true : undefined;
    });
  }
  const end = await viewWhere(t, (v) => v.phase !== 'play');
  // the perfect bot never loses: it won, or it was a draw
  expect(end.winner === 0).toBe(false);
  const report = await lobby.next('tables', (m) => m.tables.some((x) => x.game === 'xo' && x.round === 1 && !x.live));
  expect(report.tables.find((x) => x.game === 'xo')!.players.map((x) => x.bot)).toEqual([false, true]);

  // no replays for a game that keeps no round history
  expect((await api(`/api/houses/${house.id}/tables/xo-1/rounds`, { cookie: p.cookie })).status).toBe(404);
  // rules from another game are refused by this game's schema
  const bad = await api(`/api/houses/${house.id}/tables/xo-1`, { body: { rules: { target: 9 } }, cookie: p.cookie });
  expect(bad.status).toBe(400);
  const unknown = await api(`/api/houses/${house.id}/tables`, { body: { game: 'go' }, cookie: p.cookie });
  expect(unknown.status).toBe(400);
});
