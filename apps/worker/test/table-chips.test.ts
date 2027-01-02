import { env, evictDurableObject, runInDurableObject } from 'cloudflare:test';
import type { HosView, PokState, PokView } from '@tangwong/games';
import type { SpaceServerMsg, TableServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { BankDO } from '../src/bank-do';
import { api, type Client, connect, grant, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';

type Pok = Client<TableServerMsg<PokView>>;

const viewWhere = <V>(c: Client<TableServerMsg<V>>, pred: (v: V) => boolean) =>
  waitFor(() => {
    const m = c.msgs.filter((x) => x.t === 'state').at(-1);
    return m && pred(m.view) ? m.view : undefined;
  });
const tableOf = (house: string, table: string) => env.TABLE.get(env.TABLE.idFromName(`${house}:${table}`));
const bankOf = (house: string) => env.BANK.get(env.BANK.idFromName(house));

/** A house of `names` (the first one owns it), and a way to sit them down at one of its tables. */
async function crowd(...names: string[]) {
  const people = [];
  for (const name of names) people.push(await signup(name));
  const [owner, ...rest] = people as [(typeof people)[0], ...typeof people];
  const { id } = await newHouse(owner.cookie);
  for (const p of rest) await inviteAndJoin(owner.cookie, p.cookie, id);
  const open = async (who: { cookie: string }, table = 'pok-1') => {
    const c = await connect<TableServerMsg<PokView>>(`/api/houses/${id}/tables/${table}/ws`, who.cookie);
    await c.next('welcome');
    return c;
  };
  const sit = async (c: Pok, seat: number) => {
    c.send({ t: 'sit', seat });
    await viewWhere(c, (v) => v.you === seat);
  };
  const make = (cookie = owner.cookie) => api(`/api/houses/${id}/tables`, { body: { game: 'pokdeng' }, cookie });
  const remove = (table: string, cookie = owner.cookie) =>
    api(`/api/houses/${id}/tables/${table}/delete`, { body: {}, cookie }).then((r) => r.status);
  const wallet = (who: { uid: string }) => bankOf(id).balance(who.uid);
  return { id, people, owner, open, sit, make, remove, wallet };
}

/** A changed client: it says "leave" the moment the table says that it is closing. */
const leaveOnClose = (c: Pok) =>
  c.ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string' && JSON.parse(e.data).t === 'closed') c.send({ t: 'leave' });
  });

/** Put this in front of the bank's pay-outs as the table sees them. */
const payingThrough = (house: string, cashOut: (pay: BankDO['cashOut']) => BankDO['cashOut']) =>
  runInDurableObject(tableOf(house, 'pok-1'), (o) => {
    const stub = bankOf(house);
    const bank = {
      buyIn: (p: Parameters<BankDO['buyIn']>[0]) => stub.buyIn(p),
      recordRound: (p: Parameters<BankDO['recordRound']>[0]) => stub.recordRound(p),
      cashOut: cashOut((p) => stub.cashOut(p) as ReturnType<BankDO['cashOut']>),
    };
    Reflect.set(o, 'env', { ...env, BANK: { idFromName: () => 'bank', get: () => bank } });
  });

describe('a table that closes', () => {
  it('pays every seat once, also one that gets up at that very moment', async () => {
    const { id, people, open, sit, make, remove, wallet } = await crowd('เจ้าบ้าน', 'คนแรก', 'คนที่สอง');
    await make();
    const [first, second] = [await open(people[1]!, 'pok-2'), await open(people[2]!, 'pok-2')];
    await sit(first, 0);
    await sit(second, 1);
    expect(await bankOf(id).balance('escrow:pok-2')).toBe(2000);
    leaveOnClose(first);
    expect(await remove('pok-2')).toBe(200);
    await waitFor(async () => (await bankOf(id).balance('escrow:pok-2')) === 0);
    await sleep(100);
    expect([await wallet(people[1]!), await wallet(people[2]!)]).toEqual([1000, 1000]);
    expect(await bankOf(id).audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  it('makes nobody richer however often it is placed and taken away', async () => {
    const { id, people, open, sit, wallet } = await crowd('เจ้าบ้าน', 'คนแต่งบ้าน');
    const decorator = people[1]!;
    await grant(people[0]!.cookie, id, decorator.uid, ['decor']);
    const house = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, decorator.cookie);
    await house.next('welcome');
    for (let turn = 0; turn < 2; turn++) {
      house.msgs.length = 0;
      house.send({ t: 'decor.add', item: 'legacy-pok-set', x: 700, y: 400 });
      const { decor } = await house.next('decor');
      const c = await open(decorator, (decor as { table?: string }).table);
      await sit(c, 0);
      // the bots' chips are in the same escrow: a second pay-out would come out of them
      for (let seat = 1; seat < 4; seat++) {
        c.send({ t: 'addBot', seat, style: 'easy' });
        await viewWhere(c, (v) => !!v.seats[seat]);
      }
      leaveOnClose(c);
      house.send({ t: 'decor.del', id: decor.id });
      await house.next('decor.gone');
      // the table stays, with the chips on it: getting up is what pays them back
      for (let seat = 1; seat < 4; seat++) c.send({ t: 'kickBot', seat });
      c.send({ t: 'leave' });
      await viewWhere(c, (v) => v.you === null);
      await sleep(80);
      expect(await wallet(decorator)).toBe(1000);
    }
  });

  it('gives a buy-in back that the bank answers too late', async () => {
    const { id, people, open, make, wallet } = await crowd('เจ้าบ้าน', 'เพิ่งมา');
    await make();
    const late = await open(people[1]!, 'pok-2');
    late.send({ t: 'sit', seat: 0 });
    expect(await tableOf(id, 'pok-2').close()).toEqual({ ok: true });
    await waitFor(async () => (await wallet(people[1]!)) === 1000);
    expect(await bankOf(id).balance('escrow:pok-2')).toBe(0);
  });
});

describe('chips on their way back', () => {
  it('arrive although the bank could not be reached when somebody got up, and arrive once', async () => {
    const { id, owner, open, sit, wallet } = await crowd('แพรว');
    const c = await open(owner);
    await sit(c, 0);
    let refused = 0;
    await payingThrough(id, (pay) => async (p) => {
      if (!refused++) throw new Error('Network connection lost.');
      return pay(p);
    });
    c.send({ t: 'leave' });
    await viewWhere(c, (v) => v.you === null);
    await waitFor(() => refused > 0);
    c.ws.close(1000);
    // the table restarts before it could try again, and pays when somebody opens it
    await evictDurableObject(tableOf(id, 'pok-1'));
    await open(owner);
    await waitFor(async () => (await wallet(owner)) === 1000);
    await open(owner);
    expect(await wallet(owner)).toBe(1000);
    expect(await bankOf(id).balance('escrow:pok-1')).toBe(0);
  });

  it('are the ones on the seat when it is given up, not when a slow round of pay-outs began', async () => {
    const { id, people, open, sit, wallet } = await crowd('ดู', 'ช้า', 'รวย', 'จน', 'เริ่ม');
    const [, slow, rich, poor, starter] = people;
    const seats: Pok[] = [];
    for (const [i, p] of [slow!, rich!, poor!, starter!].entries()) {
      const c = await open(p);
      await sit(c, i);
      seats.push(c);
    }
    const table = tableOf(id, 'pok-1');
    const s = (await table.debugState()) as PokState;
    s.seats[1]!.chips = 1900;
    s.seats[2]!.chips = 100;
    await table.debugSet(s);
    await payingThrough(id, (pay) => async (p) => {
      if (p.account === slow!.uid) await sleep(300);
      return pay(p);
    });
    // two of them are gone when the next round starts; one comes back, gets up with 1,900 and sits down again with 1,000
    seats[0]!.ws.close(1000);
    seats[1]!.ws.close(1000);
    await sleep(50);
    seats[3]!.send({ t: 'start' });
    const back = await open(rich!);
    back.send({ t: 'leave' });
    await waitFor(async () => (await wallet(rich!)) === 1900);
    back.send({ t: 'sit', seat: 1 });
    await sleep(500);
    expect(await wallet(rich!)).toBeLessThanOrEqual(1900);
    // what is still in escrow is exactly what is on the seats
    await waitFor(async () => {
      const seated = ((await table.debugState()) as PokState).seats.reduce((n, x) => n + (x?.chips ?? 0), 0);
      return (await bankOf(id).balance('escrow:pok-1')) === seated;
    });
    expect(await bankOf(id).audit()).toMatchObject({ sum: 0, negatives: 0 });
  });
});

describe('sitting down', () => {
  it('asks the bank for nothing when there is no such seat', async () => {
    const { id, owner, open } = await crowd('นั่ง');
    const rows = () =>
      runInDurableObject(
        bankOf(id),
        (_o, state) => state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM txs').one().n,
      );
    const c = await open(owner);
    const before = await rows();
    for (let i = 0; i < 5; i++) c.send({ t: 'sit', seat: 12 });
    await waitFor(() => c.msgs.filter((m) => m.t === 'error').length === 5);
    expect(await rows()).toBe(before);
  });

  it('over and over is slowed down, because the bank keeps every buy-in', async () => {
    const { owner, open, sit } = await crowd('ลุกนั่ง');
    const c = await open(owner);
    await sit(c, 0);
    const tabs = [c];
    while (tabs.length < 6) tabs.push(await open(owner));
    // with their own that makes 40 in a minute
    for (let i = 0; i < 39; i++) {
      const tab = tabs[i % tabs.length]!;
      tab.send({ t: 'addBot', seat: 1, style: 'easy' });
      await viewWhere(c, (v) => !!v.seats[1]);
      tab.send({ t: 'kickBot', seat: 1 });
      await viewWhere(c, (v) => !v.seats[1]);
    }
    c.send({ t: 'addBot', seat: 1, style: 'easy' });
    expect((await c.next('error')).code).toBe('rate_limited');
    await viewWhere(c, (v) => v.you === 0 && !v.seats[1]);
  });

  it('is not undone by somebody who only watches', async () => {
    const { people, open, sit } = await crowd('นั่ง', 'ดูเฉยๆ');
    const player = await open(people[0]!);
    await sit(player, 0);
    const watcher = await open(people[1]!);
    player.ws.close(1000);
    await sleep(50);
    watcher.send({ t: 'start' });
    expect((await watcher.next('error')).code).toBe('not_seated');
    await viewWhere(watcher, (v) => v.seats[0]?.id === people[0]!.uid);
  });
});

const card = (r: number, s: number) => ({ r, s });

it('plays a round of Pok Deng to its end once the cards are out: starting over does not bring the stake back', async () => {
  const { id, owner, open, sit, wallet } = await crowd('แพรว');
  const c = await open(owner);
  await sit(c, 1);
  c.send({ t: 'addBot', seat: 0, style: 'easy' });
  await viewWhere(c, (v) => v.seats[0]?.bot === 'easy');
  // before the deal the game may be started over; it also puts the deal in the hands of the lowest seat, the bot
  c.send({ t: 'reset' });
  await viewWhere(c, (v) => v.dealer === 0);
  c.send({ t: 'bet', amount: 500 });
  await viewWhere(c, (v) => v.seats[1]?.bet === 500);
  c.send({ t: 'start' });
  await viewWhere(c, (v) => v.phase === 'cut');
  c.send({ t: 'cut', at: 9 });
  await viewWhere(c, (v) => v.phase !== 'cut');
  // the cards do not depend on luck: nothing against seven
  const s = (await tableOf(id, 'pok-1').debugState()) as PokState;
  Object.assign(s, { phase: 'deciding', results: [], reveal: null, dealer: 0, order: [1], turn: 1 });
  s.deadline = Date.now() + 12_000;
  // (the bet too: the cards that were really dealt may have cost everything already)
  for (const [seat, hand] of [
    [0, [card(5, 0), card(2, 1)]],
    [1, [card(13, 0), card(12, 1)]],
  ] as const)
    Object.assign(s.seats[seat]!, { chips: 1000, bet: 500, hand, revealed: false, done: false });
  await tableOf(id, 'pok-1').debugSet(s);
  await viewWhere(c, (v) => v.phase === 'deciding' && v.turn === 1);
  c.send({ t: 'reset' });
  expect((await c.next('error')).code).toBe('in_round');
  c.send({ t: 'stand' });
  await viewWhere(c, (v) => v.phase === 'dealer');
  c.msgs.length = 0;
  c.send({ t: 'reset' });
  expect((await c.next('error')).code).toBe('in_round');
  await runInDurableObject(tableOf(id, 'pok-1'), (o) => o.alarm());
  await viewWhere(c, (v) => v.phase === 'settled');
  c.send({ t: 'leave' });
  await waitFor(async () => (await wallet(owner)) > 0);
  expect(await wallet(owner)).toBe(500);
  // one person with bots: the chips are lost, the league does not count the round
  expect(await played(id)).toEqual([]);
});

/** Who the house league has counted rounds for. */
const played = async (house: string) =>
  (await bankOf(house).board('2027-01-01')).filter((r) => r.rounds).map((r) => r.uid);

it('counts a round of two people and a bot in the league', async () => {
  const { id, people, open, sit } = await crowd('แพรว', 'บอย');
  const [a, b] = [await open(people[0]!), await open(people[1]!)];
  await sit(a, 0);
  await sit(b, 1);
  a.send({ t: 'addBot', seat: 2, style: 'easy' });
  await viewWhere(a, (v) => v.seats[2]?.bot === 'easy');
  b.send({ t: 'bet', amount: 50 });
  await viewWhere(b, (v) => v.seats[1]?.bet === 50);
  a.send({ t: 'start' });
  await viewWhere(a, (v) => v.phase === 'cut');
  // straight to the dealer's turn with everyone's cards out, so the round does not depend on the deal
  const st = (await tableOf(id, 'pok-1').debugState()) as PokState;
  Object.assign(st, { phase: 'dealer', results: [], reveal: null, dealer: 0, turn: 0 });
  st.deadline = Date.now() + 12_000;
  for (const seat of [0, 1, 2]) Object.assign(st.seats[seat]!, { inRound: true, hand: [card(5, 0), card(2, 1)] });
  await tableOf(id, 'pok-1').debugSet(st);
  await viewWhere(a, (v) => v.phase === 'dealer');
  a.send({ t: 'stand' });
  await viewWhere(a, (v) => v.phase === 'settled');
  await waitFor(async () => (await played(id)).length === 2);
  expect((await played(id)).sort()).toEqual([people[0]!.uid, people[1]!.uid].sort());
});

it('lets the owner close a table without a time limit once its only person has been gone for a while', async () => {
  const { id, people, owner, remove } = await crowd('เจ้าบ้าน', 'บอย');
  const made = await api(`/api/houses/${id}/tables`, {
    body: { game: 'hos', rules: { turnSeconds: 0 } },
    cookie: owner.cookie,
  });
  const { table } = ((await made.json()) as { table: { table: string } }).table;
  const c = await connect<TableServerMsg<HosView>>(`/api/houses/${id}/tables/${table}/ws`, people[1]!.cookie);
  await c.next('welcome');
  c.send({ t: 'sit', seat: 0 });
  await viewWhere(c, (v) => v.you === 0);
  c.send({ t: 'addBot', seat: 1, style: 'easy' });
  await viewWhere(c, (v) => !!v.seats[1]);
  c.send({ t: 'start' });
  await viewWhere(c, (v) => v.phase === 'play');
  await api(`/api/houses/${id}/members/${people[1]!.uid}/kick`, { body: {}, cookie: owner.cookie });
  // they may still come back
  expect(await remove(table)).toBe(409);
  await runInDurableObject(tableOf(id, table), (_o, state) => {
    const away = JSON.stringify({ [people[1]!.uid]: Date.now() - 6 * 60_000 });
    state.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'away'", away);
  });
  expect(await remove(table)).toBe(200);
});

it('tells the house about its tables a few times a second at most, however fast somebody sits and gets up', async () => {
  const { id, people } = await crowd('ดูอยู่', 'ลุกนั่ง');
  const house = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, people[0]!.cookie);
  await house.next('welcome');
  const c = await connect<TableServerMsg<PokView>>(`/api/houses/${id}/tables/xo-1/ws`, people[1]!.cookie);
  await c.next('welcome');
  await sleep(400);
  house.msgs.length = 0;
  const lists = () => house.msgs.filter((m) => m.t === 'tables');
  for (let i = 0; i < 9; i++) {
    c.send({ t: 'sit', seat: 0 });
    c.send({ t: 'leave' });
  }
  c.send({ t: 'sit', seat: 0 });
  // the last thing that happened still arrives
  await waitFor(() =>
    lists()
      .at(-1)
      ?.tables.find((t) => t.table === 'xo-1')
      ?.players.some((p) => p.uid === people[1]!.uid),
  );
  expect(lists().length).toBeLessThan(8);
});
