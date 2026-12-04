import { env, runDurableObjectAlarm } from 'cloudflare:test';
import type { PokState, PokView } from '@tangwong/games';
import { verifyDeal } from '@tangwong/games';
import type { LeagueRow, RoundRecord, SpaceServerMsg, TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, inviteAndJoin, json, newHouse, signup, sleep, waitFor } from './helpers';

const lastView = (c: Client<TableServerMsg<PokView>>): PokView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<TableServerMsg<PokView>>, pred: (v: PokView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

it('two members and a bot play a full round over WebSockets without leaking hands', async () => {
  const pa = await signup('แพรว');
  const pb = await signup('บอย');
  const house = await newHouse(pa.cookie);
  await inviteAndJoin(pa.cookie, pb.cookie, house.id);
  const PATH = `/api/houses/${house.id}/tables/pok-1/ws`;
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:pok-1`));
  const bank = () => env.BANK.get(env.BANK.idFromName(house.id));

  const lobby = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, pa.cookie);
  await lobby.next('welcome');
  const a = await connect<TableServerMsg<PokView>>(PATH, pa.cookie);
  const b = await connect<TableServerMsg<PokView>>(PATH, pb.cookie);
  expect((await a.next('welcome')).you).toBe(pa.uid);
  expect((await b.next('welcome')).you).toBe(pb.uid);

  a.send({ t: 'sit', seat: 0 });
  await viewWhere(a, (v) => v.seats[0]?.id === pa.uid);
  b.send({ t: 'sit', seat: 1 });
  await viewWhere(b, (v) => v.seats[1]?.id === pb.uid);
  a.send({ t: 'addBot', seat: 2, style: 'hard' });
  await viewWhere(a, (v) => v.seats[2]?.bot === 'hard');
  // the house hears who sits at the table
  const tables = await lobby.next('tables', (m) => m.tables[0]?.players.length === 3);
  expect(tables.tables[0]).toMatchObject({ table: 'pok-1', phase: 'waiting' });
  // the house tells which person plays (their uid) so the map can tag them; a bot has none. No seat on the map is needed to sit at a table
  const who = tables.tables[0]!.players;
  expect(who.filter((x) => !x.bot).map((x) => x.uid)).toEqual([pa.uid, pb.uid]);
  expect(who.find((x) => x.bot)?.uid).toBeUndefined();
  b.send({ t: 'bet', amount: 100 });
  b.send({ t: 'draw' });
  expect((await b.next('error')).code).toBe('not_your_turn');
  b.send({ t: 'start' });
  await viewWhere(a, (v) => v.round === 1);

  for (let step = 0; step < 40; step++) {
    const s = (await stub().debugState()) as PokState;
    if (s.phase === 'settled') break;
    const va = lastView(a)!;
    const vb = lastView(b)!;
    for (const [view, mine] of [
      [va, 0],
      [vb, 1],
    ] as const) {
      s.seats.forEach((seat, i) => {
        if (!seat || i === mine || seat.revealed) return;
        expect(view.seats[i]!.cards.every((c) => c === null)).toBe(true);
      });
      expect(JSON.stringify(view)).not.toContain(s.salt);
    }
    const actorIndex = s.phase === 'cut' ? s.cutter! : s.turn!;
    const actor = s.seats[actorIndex]!;
    if (actor.bot) await runDurableObjectAlarm(stub());
    else (actor.id === pa.uid ? a : b).send(s.phase === 'cut' ? { t: 'cut', at: 9 } : { t: 'stand' });
    await waitFor(async () => {
      const t = (await stub().debugState()) as PokState;
      return t.phase !== s.phase || t.turn !== s.turn || t.cut !== s.cut ? true : undefined;
    });
  }

  const done = await viewWhere(a, (v) => v.phase === 'settled');
  expect(done.results.reduce((x, r) => x + r.delta, 0)).toBe(0);
  expect(verifyDeal(done.reveal!)).toEqual({ hashOk: true, cutOk: true });
  expect(done.seats.filter(Boolean).every((x) => x!.cards.every((c) => c !== null))).toBe(true);

  const s = (await stub().debugState()) as PokState;
  const seated = s.seats.reduce((x, seat) => x + (seat?.chips ?? 0), 0);
  expect(await bank().balance('escrow:pok-1')).toBe(seated);
  expect(await bank().audit()).toMatchObject({ sum: 0, negatives: 0 });

  // replay API and league statistics
  const { rounds } = await json<{ rounds: RoundRecord[] }>(
    api(`/api/houses/${house.id}/tables/pok-1/rounds`, { cookie: pb.cookie }),
  );
  expect(rounds).toHaveLength(1);
  expect(rounds[0]!.reveal?.commit).toBe(done.reveal!.commit);
  const league = await waitFor(async () => {
    const { league } = await json<{ league: LeagueRow[] }>(
      api(`/api/houses/${house.id}/league`, { cookie: pa.cookie }),
    );
    return league.every((r) => r.rounds === 1) ? league : undefined;
  });
  const netB = done.results.find((r) => r.id === pb.uid)!.delta;
  expect(league.find((r) => r.uid === pb.uid)).toMatchObject({ rounds: 1, net: netB, today: { rounds: 1, net: netB } });

  // leaving returns the seat's chips from escrow to the player's account
  const chipsB = s.seats[1]!.chips;
  b.send({ t: 'leave' });
  await viewWhere(b, (v) => v.seats[1] === null);
  await waitFor(async () => ((await bank().balance(pb.uid)) === chipsB ? true : undefined));

  // a spectator connection keeps the same identity
  const again = await connect<TableServerMsg<PokView>>(PATH, pb.cookie);
  expect((await again.next('welcome')).you).toBe(pb.uid);

  // social messages and validation
  a.send({ t: 'say', text: 'เด้ง!' });
  expect((await again.next('say')).text).toBe('เด้ง!');
  a.send({ t: 'throw', item: 'egg', seat: 2 });
  expect((await again.next('throw')).item).toBe('egg');
  a.ws.send('{"v":1,"t":"cut","at":99}');
  expect((await a.next('error')).code).toBe('bad_message');
  a.send({ t: 'kickBot', seat: 2 });
  await viewWhere(a, (v) => v.seats[2] === null);

  // someone who closes the table gives their seat (and chips) back before the next round
  a.ws.close(1000);
  again.send({ t: 'sit', seat: 3 });
  await viewWhere(again, (v) => v.seats[3]?.id === pb.uid);
  again.send({ t: 'addBot', seat: 4, style: 'easy' });
  await viewWhere(again, (v) => v.seats[4]?.bot === 'easy');
  again.send({ t: 'start' });
  await viewWhere(again, (v) => v.seats[0] === null);
  await sleep(20);
  expect(await bank().audit()).toMatchObject({ sum: 0, negatives: 0 });
});

it('rejects tables outside the allowed set', async () => {
  const p = await signup('x');
  const house = await newHouse(p.cookie);
  await expect(connect(`/api/houses/${house.id}/tables/evil/ws`, p.cookie)).rejects.toThrow('404');
});
