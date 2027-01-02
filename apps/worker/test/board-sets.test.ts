import { env, runInDurableObject } from 'cloudflare:test';
import { BOARD_SET_GAMES, MAX_DECOR, type SpaceServerMsg, type TableServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, clearLegacy, connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const sql = <T>(id: string, q: string, ...args: (string | number)[]) =>
  runInDurableObject(
    stub(id),
    (_o: SpaceDO, state) => state.storage.sql.exec<Record<string, never>>(q, ...args).toArray() as T[],
  );

/** An owner and a plain member in a fresh house, both connected to the house. */
async function setup() {
  const owner = await signup('เจ้าของ');
  const guest = await signup('เพื่อน');
  const house = await newHouse(owner.cookie, 'บ้านเกมกระดาน');
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  // the first house's game spots own the lawn's XO table (xo-1): these tests are about the board sets, so start without them
  await clearLegacy(house);
  await api(`/api/houses/${house.id}/tables/xo-1/delete`, { body: {}, cookie: owner.cookie });
  const o = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
  await o.next('welcome');
  const g = await connect<M>(`/api/houses/${house.id}/ws`, guest.cookie);
  await g.next('welcome');
  return { id: house.id, owner, guest, o, g };
}
const place = async (o: Client<M>, item: string, x = 200, y = 200) => {
  o.send({ t: 'decor.add', item, x, y });
  return (await o.next('decor', (m) => m.decor.item === item && m.decor.x === x && m.decor.y === y)).decor;
};
/** Start a bot game at a table: the owner sits at seat 0, a bot at seat 1, and the round begins. */
async function play(id: string, cookie: string, table: string) {
  const t = await connect<TableServerMsg<unknown>>(`/api/houses/${id}/tables/${table}/ws`, cookie);
  await t.next('welcome');
  t.send({ t: 'sit', seat: 0 });
  await t.next('state', (m) => (m.view as { seats: ({ id: string } | null)[] }).seats[0] !== null);
  t.send({ t: 'addBot', seat: 1, style: 'easy' });
  await t.next('state', (m) => (m.view as { seats: ({ id: string } | null)[] }).seats[1] !== null);
  t.send({ t: 'start' });
  await t.next('state', (m) => (m.view as { phase: string }).phase === 'play');
  return t;
}

describe('board-game sets', () => {
  it('the server knows the board sets and their games, and the first house game spots', () => {
    expect(BOARD_SET_GAMES).toEqual({
      'board-xo': 'xo',
      'board-hos': 'hos',
      'board-chess': 'chess',
      'board-makruk': 'makruk',
      'spy-set': 'spy',
      'legacy-xo-set': 'xo',
      'legacy-pok-set': 'pokdeng',
      'legacy-dummy-set': 'dummy',
    });
  });

  it('placing a set opens its own table (the normal table system) and stores the id on the decor row', async () => {
    const { id, owner, o, g } = await setup();
    const set = await place(o, 'board-chess');
    expect(set.table).toBe('chs-1');
    const list = (await g.next('tables', (m) => m.tables.some((t) => t.table === 'chs-1'))).tables;
    expect(list.find((t) => t.table === 'chs-1')).toMatchObject({ game: 'chess', live: false, seats: 2 });
    expect(await sql<{ tbl: string }>(id, 'SELECT tbl FROM decor WHERE id = ?', set.id)).toEqual([{ tbl: 'chs-1' }]);
    // a set of another game gets that game's first table; ordinary furniture carries no table
    expect((await place(o, 'board-xo', 260, 200)).table).toBe('xo-1');
    o.send({ t: 'decor.add', item: 'plant-a', x: 320, y: 200 });
    expect((await o.next('decor', (m) => m.decor.item === 'plant-a')).decor.table).toBeUndefined();
    // the table is real: it can be joined
    const t = await connect<TableServerMsg<unknown>>(`/api/houses/${id}/tables/chs-1/ws`, owner.cookie);
    await t.next('welcome');
    // a newly joined house client sees the set with its table in the welcome
    const late = await connect<M>(`/api/houses/${id}/ws`, owner.cookie);
    const w = await late.next('welcome');
    expect(w.decor?.find((d) => d.item === 'board-chess')?.table).toBe('chs-1');
  });

  it('only people who may decorate place a set, and a refused set opens no table', async () => {
    const { id, o, g } = await setup();
    g.send({ t: 'decor.add', item: 'board-chess', x: 200, y: 200 });
    expect((await g.next('error')).code).toBe('not_allowed');
    expect(await sql(id, 'SELECT id FROM decor WHERE item = ?', 'board-chess')).toHaveLength(0);
    // the owner's own tables are untouched: no chess table exists
    await place(o, 'board-xo');
    const tables = (await o.next('tables', (m) => m.tables.some((t) => t.table === 'xo-1'))).tables;
    expect(tables.some((t) => t.game === 'chess')).toBe(false);
  });

  it('each set counts as one piece against the cap, and a full house opens no table', async () => {
    const { id, o } = await setup();
    await runInDurableObject(stub(id), (_o: SpaceDO, state) => {
      const n = state.storage.sql
        .exec<{ n: number }>('SELECT COUNT(*) AS n FROM decor WHERE gone_with IS NULL')
        .one().n;
      for (let i = 0; i < MAX_DECOR - 2 - n; i++)
        state.storage.sql.exec("INSERT INTO decor(item, x, y, by, at) VALUES ('plant-a', ?, 900, 'x', 0)", i * 3);
    });
    await place(o, 'board-xo', 200, 200);
    await place(o, 'board-hos', 300, 200);
    const count = () => sql<{ n: number }>(id, 'SELECT COUNT(*) AS n FROM decor WHERE gone_with IS NULL');
    expect(await count()).toEqual([{ n: MAX_DECOR }]);
    o.send({ t: 'decor.add', item: 'board-chess', x: 400, y: 200 });
    expect((await o.next('error')).code).toBe('too_many_decor');
    expect(await sql(id, 'SELECT id FROM decor WHERE tbl IS NOT NULL')).toHaveLength(2);
    // no chess table was opened for the refused set
    await expect(connect(`/api/houses/${id}/tables/chs-1/ws`, (await signup('คนอื่น')).cookie)).rejects.toThrow();
  });

  it('a game has room for eight sets: the ninth is turned down with a Thai-mapped code, a freed id is reused', async () => {
    const { o } = await setup();
    const ids: number[] = [];
    for (let i = 1; i <= 8; i++) {
      const d = await place(o, 'board-hos', 100 + i * 40, 200);
      expect(d.table).toBe(`hos-${i}`);
      ids.push(d.id);
    }
    o.send({ t: 'decor.add', item: 'board-hos', x: 600, y: 200 });
    expect((await o.next('error')).code).toBe('set_no_table');
    // another game still has its own places
    expect((await place(o, 'board-xo', 100, 300)).table).toBe('xo-1');
    // deleting one frees its id for the next set
    o.send({ t: 'decor.del', id: ids[2]! });
    await o.next('decor.gone', (m) => m.id === ids[2]);
    expect((await place(o, 'board-hos', 600, 200)).table).toBe('hos-3');
  });

  it('deleting a set never closes its table, even while a game runs; only the tables list closes it', async () => {
    const { id, owner, o } = await setup();
    const set = await place(o, 'board-xo');
    const t = await play(id, owner.cookie, 'xo-1');
    // while the set stands there, the table cannot be removed from the tables list
    const remove = () => api(`/api/houses/${id}/tables/xo-1/delete`, { body: {}, cookie: owner.cookie });
    expect((await remove()).status).toBe(409);
    o.send({ t: 'decor.del', id: set.id });
    await o.next('decor.gone', (m) => m.id === set.id);
    const late = await connect<M>(`/api/houses/${id}/ws`, owner.cookie);
    const w = await late.next('welcome');
    expect(w.tables?.find((x) => x.table === 'xo-1')).toMatchObject({ game: 'xo', live: true });
    // the game goes on
    t.send({ t: 'mark', cell: 4 });
    await t.next('state', (m) => (m.view as { board: number[] }).board[4] === 1);
    // undo: the set takes the same table again
    o.send({ t: 'decor.undo' });
    const back = await o.next('decor.batch', (m) => m.decor.some((d) => d.id === set.id));
    expect(back.decor.find((d) => d.id === set.id)?.table).toBe('xo-1');
    t.ws.close();
  });

  it('a set takes a table that has no set before it opens another', async () => {
    const { id, owner, o } = await setup();
    const add = await api(`/api/houses/${id}/tables`, {
      body: { game: 'hos', name: 'วงหลังเลิกงาน' },
      cookie: owner.cookie,
    });
    expect(add.status).toBe(201);
    expect((await place(o, 'board-hos', 200, 200)).table).toBe('hos-1');
    const second = await place(o, 'board-hos', 300, 200);
    expect(second.table).toBe('hos-2');
    // the table keeps its name, and is still open once its set is gone
    o.send({ t: 'decor.del', id: second.id });
    await o.next('decor.gone', (m) => m.id === second.id);
    const late = await connect<M>(`/api/houses/${id}/ws`, owner.cookie);
    const w = await late.next('welcome');
    expect(w.tables?.filter((t) => t.game === 'hos').map((t) => [t.table, t.name])).toEqual([
      ['hos-1', 'วงหลังเลิกงาน'],
      ['hos-2', expect.any(String)],
    ]);
    expect((await place(o, 'board-hos', 400, 200)).table).toBe('hos-2');
  });

  it('undo gives the set another table when its old id was taken meanwhile', async () => {
    const { o, g } = await setup();
    const a = await place(o, 'board-hos', 200, 200);
    expect(a.table).toBe('hos-1');
    o.send({ t: 'decor.del', id: a.id });
    await o.next('decor.gone');
    expect((await place(o, 'board-hos', 300, 200)).table).toBe('hos-1');
    o.send({ t: 'decor.undo' });
    const back = await o.next('decor.batch', (m) => m.decor.some((d) => d.id === a.id));
    expect(back.decor.find((d) => d.id === a.id)?.table).toBe('hos-2');
    const list = (await g.next('tables', (m) => m.tables.some((t) => t.table === 'hos-2'))).tables;
    expect(list.filter((t) => t.game === 'hos').map((t) => t.table)).toEqual(['hos-1', 'hos-2']);
  });

  /** A room with a set standing in it (tile 62,5 of land at 59,0). */
  async function roomWithSet(o: Client<M>, item = 'board-xo') {
    o.send({ t: 'land.add', x: 59, y: 0, w: 16, h: 16 });
    await o.next('layout', (m) => m.did === 'land');
    o.send({ t: 'room.add', x: 60, y: 1, w: 8, h: 8 });
    const room = (await o.next('layout', (m) => m.did === 'room')).layout.rooms[0]!;
    const set = await place(o, item, 62 * 16, 6 * 16);
    return { room, set };
  }

  it('deleting the room leaves the table open; a new set takes it, and the returning set gets another', async () => {
    const { id, o, g } = await setup();
    const { room, set } = await roomWithSet(o);
    expect(set.table).toBe('xo-1');
    o.send({ t: 'room.del', id: room.id });
    await o.next('layout', (m) => m.did === 'room.del');
    const other = await place(o, 'board-xo', 62 * 16, 14 * 16);
    expect(other.table).toBe('xo-1');
    o.send({ t: 'room.undo', id: room.id });
    const back = await o.next('decor.batch', (m) => m.decor.some((d) => d.id === set.id));
    expect(back.decor.find((d) => d.id === set.id)?.table).toBe('xo-2');
    const list = (await g.next('tables', (m) => m.tables.some((t) => t.table === 'xo-2'))).tables;
    expect(list.filter((t) => t.game === 'xo').map((t) => t.table)).toEqual(['xo-1', 'xo-2']);
    expect(await sql<{ tbl: string }>(id, 'SELECT tbl FROM decor WHERE id = ?', set.id)).toEqual([{ tbl: 'xo-2' }]);
  });

  it('undoing a deleted room gives its set the old table id when it is still free', async () => {
    const { o, g } = await setup();
    const { room, set } = await roomWithSet(o);
    o.send({ t: 'room.del', id: room.id });
    await o.next('layout', (m) => m.did === 'room.del');
    o.send({ t: 'room.undo', id: room.id });
    const back = await o.next('decor.batch', (m) => m.decor.some((d) => d.id === set.id));
    expect(back.decor.find((d) => d.id === set.id)?.table).toBe('xo-1');
    await g.next('tables', (m) => m.tables.some((t) => t.table === 'xo-1'));
  });

  it('a private table stays private when its set or its room is deleted', async () => {
    const { id, owner, guest, o } = await setup();
    const { room, set } = await roomWithSet(o);
    const table = `/api/houses/${id}/tables/${set.table}`;
    const body = { access: { private: true, allow: [owner.uid], deny: [] } };
    expect((await api(table, { body, cookie: owner.cookie })).status).toBe(200);
    o.send({ t: 'decor.del', id: set.id });
    await o.next('decor.gone', (m) => m.id === set.id);
    await expect(connect(`${table}/ws`, guest.cookie)).rejects.toThrow('403');
    o.send({ t: 'decor.undo' });
    await o.next('decor.batch', (m) => m.decor.some((d) => d.id === set.id));
    o.send({ t: 'room.del', id: room.id });
    await o.next('layout', (m) => m.did === 'room.del');
    await expect(connect(`${table}/ws`, guest.cookie)).rejects.toThrow('403');
  });

  it('the table summary carries the position, and changes with each move', async () => {
    const { id, owner, o, g } = await setup();
    await place(o, 'board-xo');
    const idle = (await g.next('tables', (m) => m.tables.some((t) => t.table === 'xo-1'))).tables.find(
      (t) => t.table === 'xo-1',
    )!;
    expect(idle.board).toBe('000000000');
    const t = await play(id, owner.cookie, 'xo-1');
    const live = await g.next('tables', (m) => m.tables.some((x) => x.table === 'xo-1' && x.live));
    expect(live.tables.find((x) => x.table === 'xo-1')?.board).toBe('000000000');
    // seat 0 (X) opens in the middle; the report follows within the throttle
    t.send({ t: 'mark', cell: 4 });
    const moved = await g.next('tables', (m) => m.tables.some((x) => x.table === 'xo-1' && x.board?.[4] === '1'));
    expect(moved.tables.find((x) => x.table === 'xo-1')?.board).toHaveLength(9);
    t.ws.close();
  });

  it('chess and checkers report 64 squares', async () => {
    const { o, g } = await setup();
    await place(o, 'board-chess', 200, 200);
    await place(o, 'board-hos', 300, 200);
    const list = (
      await g.next('tables', (m) => m.tables.some((t) => t.game === 'hos') && m.tables.some((t) => t.game === 'chess'))
    ).tables;
    const chess = list.find((t) => t.game === 'chess')!;
    const hos = list.find((t) => t.game === 'hos')!;
    expect(chess.board).toHaveLength(64);
    expect(hos.board).toHaveLength(64);
  });
});
