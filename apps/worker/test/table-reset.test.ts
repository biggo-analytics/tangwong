import { env } from 'cloudflare:test';
import type { PokState, PokView, XoState, XoView } from '@tangwong/games';
import type { TableServerMsg } from '@tangwong/protocol';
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

it('เริ่มใหม่ in the middle of an XO game clears the board, keeps both seats (the bot too) and tells everyone who did it', async () => {
  const a = await signup('ต้น');
  const b = await signup('ฝน');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/tables/xo-1/ws`;
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:xo-1`));
  const wa = await connect<TableServerMsg<XoView>>(path, a.cookie);
  const wb = await connect<TableServerMsg<XoView>>(path, b.cookie);
  await wa.next('welcome');
  await wb.next('welcome');
  wa.send({ t: 'sit', seat: 0 });
  await viewWhere(wa, (v) => v.you === 0);
  wa.send({ t: 'addBot', seat: 1, style: 'easy' });
  await viewWhere(wa, (v) => v.seats[1]?.bot === 'easy');
  wa.send({ t: 'start' });
  await viewWhere(wa, (v) => v.phase === 'play');
  const s0 = (await stub().debugState()) as XoState;
  wa.send({ t: 'mark', cell: s0.board.indexOf(0) });
  await viewWhere(wa, (v) => v.board.some((x) => x !== 0));

  // someone only watching cannot reset
  wb.send({ t: 'reset' });
  expect((await wb.next('error')).code).toBe('not_seated');

  wa.send({ t: 'reset' });
  const note = await wb.next('restarted');
  expect(note.name).toBe('ต้น');
  const v = await viewWhere(wa, (x) => x.phase === 'waiting');
  expect(v.board.every((x) => x === 0)).toBe(true);
  expect(v.round).toBe(0);
  expect(v.seats.map((x) => x?.id)).toEqual([a.uid, 'bot:easy-1']);
  expect(v.seats.map((x) => x?.wins)).toEqual([0, 0]);
  // and a game can be started right away
  wa.send({ t: 'start' });
  await viewWhere(wa, (x) => x.phase === 'play');
});

it('เริ่มใหม่ in Pok Deng keeps every seat and its chips in escrow, records no round and moves no chips', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/tables/pok-1/ws`;
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:pok-1`));
  const bank = () => env.BANK.get(env.BANK.idFromName(house.id));
  const wa = await connect<TableServerMsg<PokView>>(path, a.cookie);
  const wb = await connect<TableServerMsg<PokView>>(path, b.cookie);
  await wa.next('welcome');
  await wb.next('welcome');
  wa.send({ t: 'sit', seat: 0 });
  await viewWhere(wa, (v) => v.seats[0]?.id === a.uid);
  wb.send({ t: 'sit', seat: 1 });
  await viewWhere(wb, (v) => v.seats[1]?.id === b.uid);
  wa.send({ t: 'addBot', seat: 2, style: 'hard' });
  await viewWhere(wa, (v) => v.seats[2]?.bot === 'hard');
  wb.send({ t: 'bet', amount: 100 });
  wb.send({ t: 'start' });
  await viewWhere(wa, (v) => v.round === 1);

  const before = (await stub().debugState()) as PokState;
  const escrow = await bank().balance('escrow:pok-1');
  const mine = await bank().balance(a.uid);
  expect(escrow).toBeGreaterThan(0);

  wa.send({ t: 'reset' });
  expect((await wb.next('restarted')).name).toBe('แพรว');
  const v = await viewWhere(wa, (x) => x.round === 0);
  expect(v.phase).not.toBe('settled');
  const after = (await stub().debugState()) as PokState;
  expect(after.seats.map((x) => [x?.id, x?.chips])).toEqual(before.seats.map((x) => [x?.id, x?.chips]));
  expect(await bank().balance('escrow:pok-1')).toBe(escrow);
  expect(await bank().balance(a.uid)).toBe(mine);
  expect(await bank().audit()).toMatchObject({ sum: 0, negatives: 0 });
});
