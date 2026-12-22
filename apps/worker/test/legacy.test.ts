import { env, runInDurableObject } from 'cloudflare:test';
import { LEGACY_ALL, LEGACY_BY, MAX_DECOR, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, dropMeetRoomsSchema, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;
const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const rows = (house: { id: string }, where = '') =>
  runInDurableObject(stub(house), (_o: SpaceDO, state) =>
    state.storage.sql
      .exec<{ id: number; item: string; x: number; y: number; turn: number; by: string }>(
        `SELECT id, item, x, y, turn, by FROM decor WHERE gone_with IS NULL ${where.replace(/^WHERE/, 'AND')} ORDER BY id`,
      )
      .toArray(),
  );
const migrateAgain = (house: { id: string }) =>
  runInDurableObject(stub(house), (o: SpaceDO) => (o as unknown as { migrate(): void }).migrate());

async function houseOf2() {
  const a = await signup('เจ้าของ');
  const b = await signup('เพื่อน');
  const house = await newHouse(a.cookie, 'บ้านของเก่า');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  return { a, b, house, ca, cb, wa };
}

it('a new house starts with the house furniture, once: the set of LEGACY_ALL at its old places, by the house', async () => {
  const { house, wa } = await houseOf2();
  const mine = await rows(house, `WHERE by = '${LEGACY_BY}'`);
  expect(mine.map((r) => [r.item, r.x, r.y, r.turn])).toEqual(LEGACY_ALL.map((p) => [p.item, p.x, p.y, p.turn ?? 0]));
  expect(await rows(house)).toHaveLength(LEGACY_ALL.length);
  // everyone gets them in the welcome, marked as the house's own
  expect(wa.decor?.filter((d) => d.by === LEGACY_BY)).toHaveLength(LEGACY_ALL.length);
  // opening the house again (the object waking up, a second migration pass) adds nothing
  await migrateAgain(house);
  await migrateAgain(house);
  expect(await rows(house)).toHaveLength(LEGACY_ALL.length);
});

it('a house made before this existed is given the pieces exactly once, and what people placed stays as it was', async () => {
  const { ca, house } = await houseOf2();
  ca.send({ t: 'decor.add', item: 'lamp-1', x: 300, y: 200 });
  await ca.next('decor');
  // turn the house back into an old one: no house furniture, one step behind in the schema
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    state.storage.sql.exec("DELETE FROM decor WHERE by = 'house'");
    const v = Number(state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").one().v);
    // the steps after it (soft delete columns, table ids, the game spots, push tables) run again too
    for (const col of ['gone_at', 'gone_by', 'gone_batch', 'tbl'])
      state.storage.sql.exec(`ALTER TABLE decor DROP COLUMN ${col}`);
    dropMeetRoomsSchema(state.storage.sql);
    state.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'schema'", String(v - 15));
    (o as unknown as { migrate(): void }).migrate();
  });
  expect(await rows(house, `WHERE by = '${LEGACY_BY}'`)).toHaveLength(LEGACY_ALL.length);
  expect(await rows(house, "WHERE by != 'house'")).toMatchObject([{ item: 'lamp-1', x: 300, y: 200 }]);
  await migrateAgain(house);
  expect(await rows(house)).toHaveLength(LEGACY_ALL.length + 1);
});

it('the house pieces are ordinary: staff move and delete them, a friend sees it, members cannot, and a move or delete stays through a restart', async () => {
  const { ca, cb, house } = await houseOf2();
  const stove = (await rows(house, "WHERE item = 'legacy-stove'"))[0]!;
  const chair = (await rows(house, "WHERE item = 'legacy-zaisu'"))[0]!;
  cb.send({ t: 'decor.move', id: stove.id, x: 10, y: 20 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  ca.send({ t: 'decor.move', id: stove.id, x: stove.x + 40, y: stove.y });
  expect((await cb.next('decor', (m) => m.decor.id === stove.id)).decor).toMatchObject({
    item: 'legacy-stove',
    x: stove.x + 40,
    y: stove.y,
    by: LEGACY_BY,
  });
  ca.send({ t: 'decor.set', id: chair.id, turn: 1 });
  expect((await cb.next('decor', (m) => m.decor.id === chair.id)).decor.turn).toBe(1);
  ca.send({ t: 'decor.del', id: chair.id });
  expect((await cb.next('decor.gone')).id).toBe(chair.id);
  // another migration pass (a restart) does not put the piece back or the stove at its old place
  await migrateAgain(house);
  expect(await rows(house, "WHERE item = 'legacy-zaisu'")).toHaveLength(1);
  expect((await rows(house, `WHERE id = ${stove.id}`))[0]!.x).toBe(stove.x + 40);
});

it('the house pieces count against the furniture limit like any other', async () => {
  const { ca, house } = await houseOf2();
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    for (let i = 0; i < MAX_DECOR - LEGACY_ALL.length; i++)
      state.storage.sql.exec(
        "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('plant-office', 0, 16, 0, 0, 'x', 1)",
      );
  });
  ca.send({ t: 'decor.add', item: 'lamp-1', x: 100, y: 120 });
  expect((await ca.next('error')).code).toBe('too_many_decor');
  expect(await rows(house)).toHaveLength(MAX_DECOR);
});

// ---- the game spots (LEGACY_V2) ------------------------------------------------------------------------------
const tablesOf = (house: { id: string }) =>
  runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    const raw = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'tables'").toArray()[0]?.v;
    return raw ? (JSON.parse(raw) as { table: string; game: string }[]).map((t) => t.table) : null;
  });
const spotRows = (house: { id: string }) =>
  runInDurableObject(stub(house), (_o: SpaceDO, state) =>
    state.storage.sql
      .exec<{ id: number; item: string; tbl: string | null }>(
        "SELECT id, item, tbl FROM decor WHERE gone_with IS NULL AND item LIKE 'legacy-%-set' ORDER BY id",
      )
      .toArray(),
  );
/** Make the house an older one: the V2 rows go, and the schema is behind that step (it runs again, then the push tables). */
const rewindV2 = (house: { id: string }, before?: (sql: SqlStorage) => void) =>
  runInDurableObject(stub(house), (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    sql.exec("DELETE FROM decor WHERE item LIKE 'legacy-%-set' OR item = 'legacy-fan'");
    before?.(sql);
    dropMeetRoomsSchema(sql);
    const v = Number(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").one().v);
    sql.exec("UPDATE kv SET v = ? WHERE k = 'schema'", String(v - 12));
    (o as unknown as { migrate(): void }).migrate();
  });

it('a new house gets the three game spots bound to its tables (xo-1 opened for the easel) and no fan, in the welcome', async () => {
  const { house, wa } = await houseOf2();
  expect((await spotRows(house)).map((r) => [r.item, r.tbl])).toEqual([
    ['legacy-xo-set', 'xo-1'],
    ['legacy-pok-set', 'pok-1'],
    ['legacy-dummy-set', 'dum-1'],
  ]);
  // XO was never a starter game: the house now runs xo-1 beside pok-1 and dum-1
  expect(await tablesOf(house)).toEqual(['pok-1', 'dum-1', 'xo-1']);
  expect(wa.tables.map((t) => t.table)).toEqual(['pok-1', 'dum-1', 'xo-1']);
  // everyone sees which table each spot plays
  expect(wa.decor?.filter((d) => d.table).map((d) => [d.item, d.table])).toEqual([
    ['legacy-xo-set', 'xo-1'],
    ['legacy-pok-set', 'pok-1'],
    ['legacy-dummy-set', 'dum-1'],
  ]);
  expect(wa.decor?.some((d) => d.item === 'legacy-fan')).toBe(false);
  // the migration does not run twice
  await migrateAgain(house);
  expect((await rows(house, "WHERE item LIKE 'legacy-%-set'")).length).toBe(3);
});

it('an older house keeps its own tables: the spots take the first one of each game that no piece has, and a closed game gets none', async () => {
  const { house } = await houseOf2();
  // this house runs two pok deng tables (pok-1 closed, pok-2 open), one XO table the lawn used (xo-2), and no dummy table
  await rewindV2(house, (sql) => {
    sql.exec(
      "INSERT OR REPLACE INTO kv(k, v) VALUES ('tables', ?)",
      JSON.stringify([
        { table: 'pok-2', game: 'pokdeng', name: 'วงสอง' },
        { table: 'xo-2', game: 'xo', name: 'กระดานหน้าบ้าน' },
      ]),
    );
  });
  expect((await spotRows(house)).map((r) => [r.item, r.tbl])).toEqual([
    ['legacy-xo-set', 'xo-2'],
    ['legacy-pok-set', 'pok-2'],
    ['legacy-dummy-set', null],
  ]);
  // the XO table already existed: none was added, and the house's list is as it was
  expect(await tablesOf(house)).toEqual(['pok-2', 'xo-2']);
});

it('a table that a piece already owns is not given to a second one', async () => {
  const { house } = await houseOf2();
  await rewindV2(house, (sql) => {
    // a board set the owner placed owns xo-1, the house's only XO table
    sql.exec("INSERT INTO decor(item, x, y, tbl, by, at) VALUES ('board-xo', 10, 200, 'xo-1', 'someone', 1)");
  });
  const rowsNow = await spotRows(house);
  // xo-1 is owned by a board set (and still open, so none is added): the easel stays without a table
  expect(rowsNow.find((r) => r.item === 'legacy-xo-set')?.tbl).toBeNull();
  expect(rowsNow.find((r) => r.item === 'legacy-pok-set')?.tbl).toBe('pok-1');
});

it('a game spot behaves like a board set: its table closes with it, and undo opens it again; placed afresh it opens the next one', async () => {
  const { a, ca, house } = await houseOf2();
  const pok = (await spotRows(house)).find((r) => r.item === 'legacy-pok-set')!;
  ca.send({ t: 'decor.del', id: pok.id });
  await ca.next('decor.gone');
  const left = (await ca.next('tables', (m) => !m.tables.some((t) => t.table === 'pok-1'))).tables;
  expect(left.map((t) => t.table)).toEqual(['dum-1', 'xo-1']);
  ca.send({ t: 'decor.undo' });
  const back = (await ca.next('tables', (m) => m.tables.some((t) => t.table === 'pok-1'))).tables;
  expect(back.map((t) => t.table)).toEqual(['pok-1', 'dum-1', 'xo-1']);
  expect((await spotRows(house)).find((r) => r.item === 'legacy-pok-set')?.tbl).toBe('pok-1');
  // the lawn's table cannot be taken away on its own while its piece stands
  const del = await api(`/api/houses/${house.id}/tables/dum-1/delete`, { body: {}, cookie: a.cookie });
  expect(del.status).toBe(409);
  // placing another pok deng mat opens pok-2 for it
  ca.send({ t: 'decor.add', item: 'legacy-pok-set', x: 200, y: 330 });
  const added = await ca.next('decor', (m) => m.decor.item === 'legacy-pok-set' && m.decor.x === 200);
  expect(added.decor.table).toBe('pok-2');
});

it('the standing fans of the house are taken away once; a fan a person placed stays, and running it again is safe', async () => {
  const { ca, house } = await houseOf2();
  ca.send({ t: 'decor.add', item: 'legacy-fan', x: 300, y: 200 });
  await ca.next('decor');
  // an old house still has its two fans (by the house) and the migration has not run: one step behind
  await runInDurableObject(stub(house), (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    for (const [x, y] of [
      [237, 133],
      [565, 105],
    ])
      sql.exec(
        "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('legacy-fan', ?, ?, 0, 0, ?, 1)",
        x,
        y,
        LEGACY_BY,
      );
    const v = Number(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").one().v);
    // back to before the fan step (the two after it, the under-house moves, run again and are idempotent)
    sql.exec("UPDATE kv SET v = ? WHERE k = 'schema'", String(v - 6));
    (o as unknown as { migrate(): void }).migrate();
  });
  const fans = await rows(house, "WHERE item = 'legacy-fan'");
  expect(fans.map((r) => [r.x, r.y, r.by !== LEGACY_BY])).toEqual([[300, 200, true]]);
  await migrateAgain(house);
  expect(await rows(house, "WHERE item = 'legacy-fan'")).toHaveLength(1);
});
