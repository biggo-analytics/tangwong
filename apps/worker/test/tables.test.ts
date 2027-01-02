import { env, runDurableObjectAlarm } from 'cloudflare:test';
import type { DummyView, PokState, PokView } from '@tangwong/games';
import { type SpaceServerMsg, START_CHIPS, type TableServerMsg, type TableSummary } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { api, type Client, clearLegacy, connect, inviteAndJoin, json, newHouse, signup, waitFor } from './helpers';

const lastView = <V>(c: Client<{ t: string; view?: V }>): V | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = <V>(c: Client<{ t: string; view?: V }>, pred: (v: V) => boolean) =>
  waitFor(() => {
    const v = lastView<V>(c);
    return v && pred(v) ? v : undefined;
  });

/**
 * Three people in a fresh house. The house's own furniture is cleared by default, and the XO table that came for the
 * lawn easel is closed: the game spots (LEGACY_V2) own the lawn's tables, and a table that a piece owns cannot be
 * removed on its own, which most of these tests do. What is left is a house with a Pok Deng and a Dummy table.
 */
async function houseOf3(keepLegacy = false) {
  const owner = await signup('เจ้าของ');
  const mod = await signup('ผู้ช่วย');
  const guest = await signup('เพื่อน');
  const house = await newHouse(owner.cookie);
  await inviteAndJoin(owner.cookie, mod.cookie, house.id);
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  await api(`/api/houses/${house.id}/members/${mod.uid}/role`, { body: { role: 'mod' }, cookie: owner.cookie });
  if (!keepLegacy) {
    await clearLegacy(house);
    await api(`/api/houses/${house.id}/tables/xo-1/delete`, { body: {}, cookie: owner.cookie });
  }
  return { owner, mod, guest, id: house.id };
}

describe('table settings', () => {
  it('every house starts with one Pok Deng, one Dummy and one XO table (the last for the lawn easel), each with its rules', async () => {
    const { owner, id } = await houseOf3(true);
    const lobby = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, owner.cookie);
    const w = await lobby.next('welcome');
    expect(w.tables.map((t) => [t.table, t.game, t.name])).toEqual([
      ['pok-1', 'pokdeng', 'วงป๊อกเด้ง'],
      ['dum-1', 'dummy', 'วงดัมมี่'],
      ['xo-1', 'xo', 'วงโอเอ็กซ์'],
    ]);
    expect(w.tables[0]).toMatchObject({ rules: { minBet: 10, maxBet: 500, buyIn: 1000 }, next: null, seats: 10 });
    expect(w.tables[1]).toMatchObject({ rules: { target: 500 }, seats: 4 });
    // tables the house does not run cannot be joined
    await expect(connect(`/api/houses/${id}/tables/pok-2/ws`, owner.cookie)).rejects.toThrow('404');
  });

  it('only the owner and moderators can add, change or remove tables', async () => {
    const { owner, mod, guest, id } = await houseOf3();
    const add = (cookie: string, body: unknown) => api(`/api/houses/${id}/tables`, { body, cookie });
    expect((await add(guest.cookie, { game: 'pokdeng' })).status).toBe(403);
    expect((await api(`/api/houses/${id}/tables/pok-1`, { body: { name: 'x' }, cookie: guest.cookie })).status).toBe(
      403,
    );
    expect((await api(`/api/houses/${id}/tables/pok-1/delete`, { body: {}, cookie: guest.cookie })).status).toBe(403);

    const lobby = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
    await lobby.next('welcome');
    const res = await add(mod.cookie, {
      game: 'pokdeng',
      name: 'วงเซียน',
      rules: { minBet: 50, maxBet: 2000, buyIn: 5000 },
    });
    expect(res.status).toBe(201);
    const { table } = (await res.json()) as { table: TableSummary };
    expect(table).toMatchObject({ table: 'pok-2', name: 'วงเซียน', rules: { minBet: 50, maxBet: 2000, buyIn: 5000 } });
    // everyone in the house sees the new table at once, Pok Deng tables first
    const list = await lobby.next('tables', (m) => m.tables.length === 3);
    expect(list.tables.map((t) => t.table)).toEqual(['pok-1', 'pok-2', 'dum-1']);
    // and can sit there with the table's buy-in
    const t = await connect<TableServerMsg<PokView>>(`/api/houses/${id}/tables/pok-2/ws`, guest.cookie);
    const v = await viewWhere<PokView>(t, () => true);
    expect(v.rules.buyIn).toBe(5000);

    // a full house of tables
    expect((await add(owner.cookie, { game: 'pokdeng' })).status).toBe(201);
    expect((await add(owner.cookie, { game: 'pokdeng' })).status).toBe(201);
    const full = await add(owner.cookie, { game: 'pokdeng' });
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ error: 'too_many_tables' });
    const names = (await lobby.next('tables', (m) => m.tables.length === 5)).tables.map((x) => x.name);
    expect(names).toEqual(['วงป๊อกเด้ง', 'วงเซียน', 'วงป๊อกเด้ง 3', 'วงป๊อกเด้ง 4', 'วงดัมมี่']);
  });

  it('rejects rules that cannot work', async () => {
    const { owner, id } = await houseOf3();
    const edit = (rules: unknown) => api(`/api/houses/${id}/tables/pok-1`, { body: { rules }, cookie: owner.cookie });
    expect(await json(edit({ maxBet: 5000 }))).toEqual({ error: 'bet_over_buyin' });
    expect(await json(edit({ minBet: 600 }))).toEqual({ error: 'bet_order' });
    expect((await edit({ maxSeats: 30 })).status).toBe(400);
    expect((await edit({ minBet: 'lots' })).status).toBe(400);
    expect((await api(`/api/houses/${id}/tables/pok-9`, { body: { name: 'x' }, cookie: owner.cookie })).status).toBe(
      404,
    );
    expect((await api(`/api/houses/${id}/tables/pok-3`, { body: { name: 'x' }, cookie: owner.cookie })).status).toBe(
      404,
    );
    const add = await api(`/api/houses/${id}/tables`, { body: { game: 'dummy', name: '' }, cookie: owner.cookie });
    expect(add.status).toBe(400);
  });

  it('changes between rounds apply at once; mid-round they wait for the round to settle', async () => {
    const { owner, guest, id } = await houseOf3();
    const PATH = `/api/houses/${id}/tables/pok-1/ws`;
    const stub = () => env.TABLE.get(env.TABLE.idFromName(`${id}:pok-1`));
    const edit = (body: unknown) => api(`/api/houses/${id}/tables/pok-1`, { body, cookie: owner.cookie });
    const g = await connect<TableServerMsg<PokView>>(PATH, guest.cookie);
    await g.next('welcome');
    g.send({ t: 'sit', seat: 0 });
    await viewWhere<PokView>(g, (v) => v.seats[0]?.id === guest.uid);
    g.send({ t: 'addBot', seat: 3, style: 'easy' });
    await viewWhere<PokView>(g, (v) => v.seats[3]?.bot === 'easy');

    // between rounds: the seated player sees the new limits right away, and the table packs into 2 seats
    const r1 = await json<{ pending: boolean; table: TableSummary }>(
      edit({ name: 'วงหน้าพัดลม', rules: { minBet: 5, maxBet: 100, buyIn: 500, maxSeats: 2 } }),
    );
    expect(r1.pending).toBe(false);
    expect(r1.table).toMatchObject({ name: 'วงหน้าพัดลม', seats: 2, rules: { minBet: 5, maxBet: 100 } });
    const v1 = await viewWhere<PokView>(g, (v) => v.rules.maxBet === 100);
    expect(v1.seats.map((x) => x?.id ?? null)).toEqual([guest.uid, 'bot:easy-3']);

    // mid-round: the change waits, and everyone can see that it does (the guest deals, the bot bets on its own)
    expect(v1.dealer).toBe(0);
    g.send({ t: 'start' });
    await viewWhere<PokView>(g, (v) => v.round === 1);
    const r2 = await json<{ pending: boolean; table: TableSummary }>(edit({ rules: { turnSeconds: 30 } }));
    expect(r2.pending).toBe(true);
    expect(r2.table).toMatchObject({ rules: { turnSeconds: 12 }, next: { turnSeconds: 30, maxBet: 100 } });
    expect((await viewWhere<PokView>(g, (v) => v.next !== null)).next?.turnSeconds).toBe(30);
    // the table cannot be removed until the round ends
    expect(await json(api(`/api/houses/${id}/tables/pok-1/delete`, { body: {}, cookie: owner.cookie }))).toEqual({
      error: 'in_round',
    });

    for (let step = 0; step < 30; step++) {
      const s = (await stub().debugState()) as PokState;
      if (s.phase === 'settled') break;
      const actor = s.seats[s.phase === 'cut' ? s.cutter! : s.turn!]!;
      if (actor.bot) await runDurableObjectAlarm(stub());
      else g.send(s.phase === 'cut' ? { t: 'cut', at: 5 } : { t: 'stand' });
      await waitFor(async () => {
        const t = (await stub().debugState()) as PokState;
        return t.phase !== s.phase || t.turn !== s.turn || t.cut !== s.cut ? true : undefined;
      });
    }
    const after = await viewWhere<PokView>(g, (v) => v.phase === 'settled');
    expect(after.rules.turnSeconds).toBe(30);
    expect(after.next).toBeNull();
  });

  it('removing a table pays everyone back, tells the people watching, and keeps at least one table', async () => {
    const { owner, guest, id } = await houseOf3();
    const bank = () => env.BANK.get(env.BANK.idFromName(id));
    const del = (table: string) => api(`/api/houses/${id}/tables/${table}/delete`, { body: {}, cookie: owner.cookie });
    await api(`/api/houses/${id}/tables`, { body: { game: 'pokdeng', name: 'วงสอง' }, cookie: owner.cookie });
    const t = await connect<TableServerMsg<PokView>>(`/api/houses/${id}/tables/pok-2/ws`, guest.cookie);
    await t.next('welcome');
    t.send({ t: 'sit', seat: 1 });
    await viewWhere<PokView>(t, (v) => v.seats[1]?.id === guest.uid);
    t.send({ t: 'addBot', seat: 2, style: 'bold' });
    await viewWhere<PokView>(t, (v) => v.seats[2]?.bot === 'bold');
    expect(await bank().balance(guest.uid)).toBe(0);

    expect((await del('pok-2')).status).toBe(200);
    await t.next('closed');
    expect(await bank().balance(guest.uid)).toBe(START_CHIPS);
    expect(await bank().audit()).toMatchObject({ sum: 0, negatives: 0 });
    await expect(connect(`/api/houses/${id}/tables/pok-2/ws`, guest.cookie)).rejects.toThrow('404');

    // added again later, the table starts empty
    await api(`/api/houses/${id}/tables`, { body: { game: 'pokdeng' }, cookie: owner.cookie });
    const again = await connect<TableServerMsg<PokView>>(`/api/houses/${id}/tables/pok-2/ws`, guest.cookie);
    expect((await viewWhere<PokView>(again, () => true)).seats.every((x) => x === null)).toBe(true);

    expect((await del('pok-1')).status).toBe(200);
    expect((await del('pok-2')).status).toBe(200);
    expect(await json(del('dum-1'))).toEqual({ error: 'last_table' });
    const view = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
    expect((await view.next('welcome')).tables.map((x) => x.table)).toEqual(['dum-1']);
  });

  it('when the last person gets up, the bots leave too and their chips go back', async () => {
    const { guest, id } = await houseOf3();
    const bank = () => env.BANK.get(env.BANK.idFromName(id));
    const t = await connect<TableServerMsg<PokView>>(`/api/houses/${id}/tables/pok-1/ws`, guest.cookie);
    await t.next('welcome');
    t.send({ t: 'sit', seat: 1 });
    await viewWhere<PokView>(t, (v) => v.seats[1]?.id === guest.uid);
    t.send({ t: 'addBot', seat: 2, style: 'bold' });
    t.send({ t: 'addBot', seat: 3, style: 'easy' });
    await viewWhere<PokView>(t, (v) => v.seats.filter(Boolean).length === 3);
    t.send({ t: 'leave' });
    expect((await viewWhere<PokView>(t, (v) => v.seats.every((x) => x === null))).seats.every((x) => x === null)).toBe(
      true,
    );
    expect(await bank().balance(guest.uid)).toBe(START_CHIPS);
    expect(await bank().audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  it('Dummy tables take their own rules', async () => {
    const { owner, guest, id } = await houseOf3();
    const d = await connect<TableServerMsg<DummyView>>(`/api/houses/${id}/tables/dum-1/ws`, guest.cookie);
    await d.next('welcome');
    d.send({ t: 'sit', seat: 0 });
    d.send({ t: 'addBot', seat: 1, style: 'easy' });
    d.send({ t: 'addBot', seat: 2, style: 'hard' });
    await viewWhere<DummyView>(d, (v) => v.seats.filter(Boolean).length === 3);
    const edit = (rules: unknown) => api(`/api/houses/${id}/tables/dum-1`, { body: { rules }, cookie: owner.cookie });
    expect(await json(edit({ maxSeats: 2 }))).toEqual({ error: 'too_many_seated' });
    expect((await edit({ target: 300, meldBeforeBorn: true })).status).toBe(200);
    expect((await viewWhere<DummyView>(d, (v) => v.rules.target === 300)).rules.meldBeforeBorn).toBe(true);
  });
});
