import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg, TableServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, type Client, clearLegacy, connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
// The spy set tests live in their own file: signing people up is rate limited per minute and board-sets.test.ts already uses the whole allowance.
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
describe('the หาสายลับ sofa set (board-set binding)', () => {
  /** Three seats of a spy table taken (the owner and two bots) and the round started. */
  async function playSpy(id: string, cookie: string, table: string) {
    const t = await connect<TableServerMsg<unknown>>(`/api/houses/${id}/tables/${table}/ws`, cookie);
    await t.next('welcome');
    t.send({ t: 'sit', seat: 0 });
    await t.next('state', (m) => (m.view as { seats: ({ id: string } | null)[] }).seats[0] !== null);
    for (const seat of [1, 2]) {
      t.send({ t: 'addBot', seat, style: 'easy' });
      await t.next('state', (m) => (m.view as { seats: ({ id: string } | null)[] }).seats[seat] !== null);
    }
    t.send({ t: 'start' });
    await t.next('state', (m) => (m.view as { phase: string }).phase === 'play');
    return t;
  }

  it('placing it opens a spy table with eight seats; the fifth set finds no table', async () => {
    const { id, o, g } = await setup();
    const first = await place(o, 'spy-set', 200, 200);
    expect(first.table).toBe('spy-1');
    const list = (await g.next('tables', (m) => m.tables.some((t) => t.table === 'spy-1'))).tables;
    expect(list.find((t) => t.table === 'spy-1')).toMatchObject({ game: 'spy', live: false, seats: 8 });
    expect(await sql<{ tbl: string }>(id, 'SELECT tbl FROM decor WHERE id = ?', first.id)).toEqual([{ tbl: 'spy-1' }]);
    for (let i = 2; i <= 4; i++) expect((await place(o, 'spy-set', 200 + i * 120, 200)).table).toBe(`spy-${i}`);
    // a spy game runs up to four tables: the fifth set is turned down with the same Thai-mapped code, no row is added
    o.send({ t: 'decor.add', item: 'spy-set', x: 900, y: 200 });
    expect((await o.next('error')).code).toBe('set_no_table');
    expect(await sql(id, "SELECT id FROM decor WHERE item = 'spy-set'")).toHaveLength(4);
  });

  it('deleting an idle one closes its table and undo opens it again; a running round refuses the delete', async () => {
    const { id, owner, o, g } = await setup();
    const set = await place(o, 'spy-set', 200, 200);
    o.send({ t: 'decor.del', id: set.id });
    await o.next('decor.gone', (m) => m.id === set.id);
    await g.next('tables', (m) => !m.tables.some((t) => t.table === 'spy-1'));
    await expect(connect(`/api/houses/${id}/tables/spy-1/ws`, owner.cookie)).rejects.toThrow('404');
    o.send({ t: 'decor.undo' });
    const back = await o.next('decor.batch', (m) => m.decor.some((d) => d.id === set.id));
    expect(back.decor.find((d) => d.id === set.id)?.table).toBe('spy-1');
    await g.next('tables', (m) => m.tables.some((t) => t.table === 'spy-1'));
    // three seated and a round running: the piece and its table cannot be removed
    const t = await playSpy(id, owner.cookie, 'spy-1');
    o.send({ t: 'decor.del', id: set.id });
    expect((await o.next('error')).code).toBe('set_playing');
    o.send({ t: 'decor.delMany', ids: [set.id] });
    expect((await o.next('decor.result', (m) => m.skipped.length > 0)).skipped).toEqual([set.id]);
    expect(await sql(id, 'SELECT id FROM decor WHERE id = ? AND gone_with IS NULL', set.id)).toHaveLength(1);
    t.ws.close();
  });

  it('deleting the room closes the table of its spy set; undoing the room opens it again', async () => {
    const { o, g } = await setup();
    o.send({ t: 'land.add', x: 59, y: 0, w: 16, h: 16 });
    await o.next('layout', (m) => m.did === 'land');
    o.send({ t: 'room.add', x: 60, y: 1, w: 8, h: 8 });
    const room = (await o.next('layout', (m) => m.did === 'room')).layout.rooms[0]!;
    const set = await place(o, 'spy-set', 62 * 16, 6 * 16);
    await g.next('tables', (m) => m.tables.some((t) => t.table === 'spy-1'));
    o.send({ t: 'room.del', id: room.id });
    await o.next('layout', (m) => m.did === 'room.del');
    await g.next('tables', (m) => !m.tables.some((t) => t.table === 'spy-1'));
    o.send({ t: 'room.undo', id: room.id });
    const back = await o.next('decor.batch', (m) => m.decor.some((d) => d.id === set.id));
    expect(back.decor.find((d) => d.id === set.id)?.table).toBe('spy-1');
    await g.next('tables', (m) => m.tables.some((t) => t.table === 'spy-1'));
  });
});
