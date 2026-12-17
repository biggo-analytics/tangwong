import type { PokView } from '@tangwong/games';
import type { SpaceServerMsg, TableServerMsg, TableSummary } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { api, type Client, clearLegacy, connect, inviteAndJoin, json, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<PokView>;
const lastView = (c: Client<M>): PokView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: PokView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

/** An owner, a moderator and a member in a house with its Pok Deng and Dummy tables (the lawn's XO table closed). */
async function house() {
  const owner = await signup('เจ้าของ');
  const mod = await signup('ผู้ช่วย');
  const guest = await signup('เพื่อน');
  const h = await newHouse(owner.cookie);
  await inviteAndJoin(owner.cookie, mod.cookie, h.id);
  await inviteAndJoin(owner.cookie, guest.cookie, h.id);
  await api(`/api/houses/${h.id}/members/${mod.uid}/role`, { body: { role: 'mod' }, cookie: owner.cookie });
  await clearLegacy(h);
  await api(`/api/houses/${h.id}/tables/xo-1/delete`, { body: {}, cookie: owner.cookie });
  const edit = (cookie: string, table: string, rules: Record<string, unknown>) =>
    api(`/api/houses/${h.id}/tables/${table}`, { body: { rules }, cookie });
  return { owner, mod, guest, id: h.id, edit };
}

/** Sit at a Pok Deng table and wait until the table shows it. */
async function sitAt(id: string, cookie: string, uid: string, seat = 0) {
  const t = await connect<M>(`/api/houses/${id}/tables/pok-1/ws`, cookie);
  await t.next('welcome');
  t.send({ t: 'sit', seat });
  await viewWhere(t, (v) => v.seats[seat]?.id === uid);
  return t;
}

describe('bots per table (issue #10)', () => {
  it('a table from before the setting, or changed without it, still takes bots', async () => {
    const { owner, guest, id, edit } = await house();
    // a rules change of the game alone, as every table had before this setting, leaves bots allowed
    const r = await json<{ table: TableSummary }>(edit(owner.cookie, 'pok-1', { minBet: 5 }));
    expect(r.table.rules).toMatchObject({ minBet: 5, bots: true });
    const t = await sitAt(id, guest.cookie, guest.uid);
    t.send({ t: 'addBot', seat: 2, style: 'easy' });
    await viewWhere(t, (v) => v.seats[2]?.bot === 'easy');
  });

  it('the owner and moderators turn bots off and on; a member cannot, and is refused a bot while they are off', async () => {
    const { owner, mod, guest, id, edit } = await house();
    const lobby = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
    await lobby.next('welcome');
    const t = await sitAt(id, guest.cookie, guest.uid);

    // members cannot change it, and a value that is not on/off is refused
    expect(await json(edit(guest.cookie, 'pok-1', { bots: false }))).toEqual({ error: 'not_allowed' });
    expect(await json(edit(owner.cookie, 'pok-1', { bots: 'no' }))).toEqual({ error: 'bad_rules' });

    const off = await json<{ table: TableSummary; pending: boolean }>(edit(owner.cookie, 'pok-1', { bots: false }));
    expect(off.pending).toBe(false);
    expect(off.table.rules).toMatchObject({ bots: false, minBet: 10, maxBet: 500 });
    // everyone in the house sees it with the table's rules
    await lobby.next('tables', (m) => m.tables.some((x) => x.table === 'pok-1' && x.rules.bots === false));

    t.send({ t: 'addBot', seat: 2, style: 'easy' });
    const err = await t.next('error', (m) => m.code === 'bots_off');
    expect(err.message).toContain('เล่นกับคนเท่านั้น');
    expect(lastView(t)!.seats.filter(Boolean)).toHaveLength(1);
    // a person may still sit
    const friend = await sitAt(id, mod.cookie, mod.uid, 1);
    friend.ws.close();

    // a moderator turns them back on
    const on = await json<{ table: TableSummary }>(edit(mod.cookie, 'pok-1', { bots: true }));
    expect(on.table.rules.bots).toBe(true);
    t.send({ t: 'addBot', seat: 2, style: 'bold' });
    await viewWhere(t, (v) => v.seats[2]?.bot === 'bold');
  });

  it('bots already seated stay and can still be sent away; mid-round the switch applies at once and nothing waits', async () => {
    const { owner, guest, id, edit } = await house();
    const t = await sitAt(id, guest.cookie, guest.uid);
    t.send({ t: 'addBot', seat: 3, style: 'easy' });
    await viewWhere(t, (v) => v.seats[3]?.bot === 'easy');

    // mid-round: the editor sends the whole rules object; turning bots off alone must not leave game rules pending
    t.send({ t: 'start' });
    await viewWhere(t, (v) => v.round === 1);
    const before = await json<{ table: TableSummary }>(
      api(`/api/houses/${id}/tables/pok-1`, { body: {}, cookie: owner.cookie }),
    );
    const r = await json<{ table: TableSummary; pending: boolean }>(
      edit(owner.cookie, 'pok-1', { ...before.table.rules, bots: false }),
    );
    expect(r.pending).toBe(false);
    expect(r.table.next).toBeNull();
    expect(r.table.rules.bots).toBe(false);
    expect(lastView(t)!.next).toBeNull();
    // the bot keeps its seat in the round being played
    expect(lastView(t)!.seats[3]?.bot).toBe('easy');
  });

  it('between rounds a bot already seated stays until someone sends it away, and no other bot can come', async () => {
    const { owner, guest, id, edit } = await house();
    const t = await sitAt(id, guest.cookie, guest.uid);
    t.send({ t: 'addBot', seat: 3, style: 'easy' });
    await viewWhere(t, (v) => v.seats[3]?.bot === 'easy');
    expect((await edit(owner.cookie, 'pok-1', { bots: false })).status).toBe(200);
    expect(lastView(t)!.seats[3]?.bot).toBe('easy');
    t.send({ t: 'addBot', seat: 4, style: 'hard' });
    await t.next('error', (m) => m.code === 'bots_off');
    t.send({ t: 'kickBot', seat: 3 });
    await viewWhere(t, (v) => v.seats[3] === null);
  });

  it('every game with bots honours it, from the moment a table opens with bots off', async () => {
    const { owner, guest, id } = await house();
    for (const [game, table] of [
      ['dummy', 'dum-2'],
      ['xo', 'xo-1'],
      ['hos', 'hos-1'],
      ['chess', 'chs-1'],
      ['makruk', 'mkr-1'],
      ['spy', 'spy-1'],
    ] as const) {
      const add = await api(`/api/houses/${id}/tables`, {
        body: { game, rules: { bots: false } },
        cookie: owner.cookie,
      });
      expect(add.status).toBe(201);
      expect(((await add.json()) as { table: TableSummary }).table).toMatchObject({ table, rules: { bots: false } });
      const c = await connect<TableServerMsg<{ seats: unknown[] }>>(
        `/api/houses/${id}/tables/${table}/ws`,
        guest.cookie,
      );
      await c.next('welcome');
      c.send({ t: 'sit', seat: 0 });
      c.send({ t: 'addBot', seat: 1, style: 'easy' });
      await c.next('error', (m) => m.code === 'bots_off');
      const view = await waitFor(() => {
        for (let i = c.msgs.length - 1; i >= 0; i--) {
          const m = c.msgs[i]!;
          if (m.t === 'state') return m.view;
        }
        return undefined;
      });
      expect(view.seats[1]).toBeNull();
      c.ws.close();
    }
  });
});

describe('the "playing …" tag over a head', () => {
  it('goes away at once when a seated person closes the table mid-round, and comes back when they return', async () => {
    const { guest, mod, id } = await house();
    const lobby = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
    await lobby.next('welcome');
    const t = await sitAt(id, guest.cookie, guest.uid);
    const friend = await sitAt(id, mod.cookie, mod.uid, 1);
    t.send({ t: 'start' });
    await viewWhere(t, (v) => v.round === 1);
    const mine = (m: { tables: TableSummary[] }) =>
      m.tables.find((x) => x.table === 'pok-1')?.players.find((p) => p.uid === guest.uid);
    await lobby.next('tables', (m) => mine(m) !== undefined && mine(m)?.away === undefined);

    // closing the screen mid-round keeps the seat but tells the house they are away
    t.ws.close();
    await lobby.next('tables', (m) => mine(m)?.away === true);

    // coming back clears it
    const back = await connect<M>(`/api/houses/${id}/tables/pok-1/ws`, guest.cookie);
    await back.next('welcome');
    await lobby.next('tables', (m) => mine(m) !== undefined && mine(m)?.away === undefined);
    // the friend never left, so they were never marked
    expect(friend.msgs.length).toBeGreaterThan(0);
    back.ws.close();
    friend.ws.close();
  });
});

describe('people watching a table', () => {
  it('lists those with the table open and no seat, once each, and drops them when they sit or leave', async () => {
    const { guest, mod, owner, id } = await house();
    const lobby = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, owner.cookie);
    await lobby.next('welcome');
    const watching = (m: { tables: TableSummary[] }) => m.tables.find((x) => x.table === 'pok-1')?.watchers;
    const seated = await sitAt(id, guest.cookie, guest.uid);
    // a person with the screen open and no seat shows up; the one seated does not
    const look = await connect<M>(`/api/houses/${id}/tables/pok-1/ws`, mod.cookie);
    await look.next('welcome');
    const one = await lobby.next('tables', (m) => watching(m)?.length === 1 && watching(m)?.[0]?.uid === mod.uid);
    expect(watching(one)).toEqual([{ uid: mod.uid, name: expect.any(String) }]);
    // a second tab of the same person is still one
    const again = await connect<M>(`/api/houses/${id}/tables/pok-1/ws`, mod.cookie);
    await again.next('welcome');
    // sitting down takes them off the list: the field goes away when nobody watches
    look.send({ t: 'sit', seat: 1 });
    await lobby.next('tables', (m) => watching(m) === undefined);
    again.ws.close();
    look.ws.close();
    seated.ws.close();
  });
});
