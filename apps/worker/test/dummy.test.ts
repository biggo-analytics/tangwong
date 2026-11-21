import { env, runDurableObjectAlarm } from 'cloudflare:test';
import { type DummyState, type DummyView, findKnock, stateFromView } from '@tangwong/games';
import type { SpaceServerMsg, TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { type Client, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<DummyView>;
const lastView = (c: Client<M>): DummyView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: DummyView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  }, 5000);

it('two members and a bot play Dummy over WebSockets; hands stay private; bots and timers move the game', async () => {
  const pa = await signup('แพรว');
  const pb = await signup('บอย');
  const house = await newHouse(pa.cookie);
  await inviteAndJoin(pa.cookie, pb.cookie, house.id);
  const PATH = `/api/houses/${house.id}/tables/dum-1/ws`;
  const stub = () => env.DUMMY.get(env.DUMMY.idFromName(`${house.id}:dum-1`));

  const lobby = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, pa.cookie);
  await lobby.next('welcome');
  const a = await connect<M>(PATH, pa.cookie);
  const b = await connect<M>(PATH, pb.cookie);
  expect((await a.next('welcome')).you).toBe(pa.uid);
  await b.next('welcome');

  a.send({ t: 'sit', seat: 0 });
  b.send({ t: 'sit', seat: 1 });
  a.send({ t: 'addBot', seat: 2, style: 'hard' });
  await viewWhere(a, (v) => v.seats.filter(Boolean).length === 3);
  // the house learns who sits at the Dummy table
  const t = await lobby.next('tables', (m) => m.tables.some((x) => x.game === 'dummy' && x.players.length === 3));
  expect(t.tables.find((x) => x.table === 'dum-1')?.players.map((p) => p.bot)).toEqual([false, false, true]);

  a.send({ t: 'start' });
  const va = await viewWhere(a, (v) => v.phase === 'play');
  const vb = await viewWhere(b, (v) => v.phase === 'play');
  expect(va.myHand).toHaveLength(9);
  expect(vb.myHand).toHaveLength(9);
  expect(va.myHand.some((c) => vb.myHand.includes(c))).toBe(false);
  expect(JSON.stringify(va)).not.toContain('preDeck');
  expect(va.turn).toBe(0);

  // out of turn and invalid moves are refused
  b.send({ t: 'draw' });
  expect((await b.next('error')).code).toBe('not_your_turn');
  a.send({ t: 'discard', card: va.myHand[0]! });
  expect((await a.next('error')).code).toBe('take_first');
  a.send({ t: 'discard', card: 'XX' });
  expect((await a.next('error')).code).toBe('bad_message');

  // A draws and discards; B times out (alarm), then the bot plays its turn on the alarm
  a.send({ t: 'draw' });
  const drawn = await viewWhere(a, (v) => v.step === 'play' && v.myHand.length === 10);
  const plan = findKnock(stateFromView(drawn), 0);
  if (plan) a.send({ t: 'knock', ...plan });
  else a.send({ t: 'discard', card: drawn.myHand[0]! });
  await viewWhere(a, (v) => v.turn === 1 || v.phase !== 'play');
  if (lastView(a)!.phase === 'play') {
    const st = (await stub().debugState()) as DummyState;
    const late: unknown = { ...st, deadline: 1 };
    await stub().debugSet(late);
    await runDurableObjectAlarm(stub());
    await viewWhere(a, (v) => v.turn === 2 || v.phase !== 'play');
    await runDurableObjectAlarm(stub());
    await viewWhere(a, (v) => v.turn !== 2 || v.phase !== 'play');
  }

  // play the rest of the hand by forcing timeouts for humans; it must end within the deck size
  for (let i = 0; i < 200 && lastView(a)!.phase === 'play'; i++) {
    const st = (await stub().debugState()) as DummyState;
    if (st.turn !== null && !st.seats[st.turn]!.bot) await stub().debugSet({ ...st, deadline: 1 });
    await runDurableObjectAlarm(stub());
  }
  const end = await viewWhere(a, (v) => v.phase !== 'play');
  expect(end.result?.rows).toHaveLength(3);
  expect(end.reveal?.preDeck.split(',')).toHaveLength(52);
});

it('rejects unknown tables and non-members', async () => {
  const pa = await signup('แพรว');
  const stranger = await signup('คนนอก');
  const house = await newHouse(pa.cookie);
  await expect(connect<M>(`/api/houses/${house.id}/tables/dum-9/ws`, pa.cookie)).rejects.toThrow('404');
  await expect(connect<M>(`/api/houses/${house.id}/tables/dum-1/ws`, stranger.cookie)).rejects.toThrow('403');
});
