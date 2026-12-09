import { env, runInDurableObject } from 'cloudflare:test';
import {
  hasWing,
  LEGACY_BY,
  MAP_SPAWN,
  type SpaceServerMsg,
  spawnOf,
  UNDER_NEW,
  underSeedMoves,
  underValid,
  WING_SPAWN,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { connect, newHouse, signup } from './helpers';

type M = SpaceServerMsg;
type Row = {
  id: number;
  item: string;
  x: number;
  y: number;
  by: string;
  desk: number | null;
  gone_with: number | null;
};

// The under-house of a map v2 house shrank. A house made before that holds its furniture for the old floor: one migration moves it.

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const inHouse = <T>(house: { id: string }, f: (sql: SqlStorage, o: SpaceDO) => T) =>
  runInDurableObject(stub(house), (o: SpaceDO, state) => f(state.storage.sql, o));
const rows = (house: { id: string }) =>
  inHouse(house, (sql) =>
    sql
      .exec<Record<string, SqlStorageValue>>('SELECT id, item, x, y, by, desk, gone_with FROM decor ORDER BY id')
      .toArray(),
  ) as Promise<Row[]>;
const rerun = (house: { id: string }) =>
  inHouse(house, (sql, o) => {
    sql.exec("UPDATE kv SET v = CAST(v AS INTEGER) - 1 WHERE k = 'schema'");
    (o as unknown as { migrate(): void }).migrate();
  });
const report = (house: { id: string }) =>
  inHouse(house, (sql) =>
    JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'under_move'").one().v),
  ) as Promise<{
    seeded: number;
    moved: { id: number; item: string; to: number[] }[];
    hidden: unknown[];
    kept: unknown[];
  }>;

/** A house made before the shrink: its house pieces at their old places, as the old migrations seeded them. */
async function oldHouse() {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านที่มีมาก่อน', 'v2');
  const seeds = underSeedMoves();
  await inHouse(house, (sql) => {
    const mine = sql
      .exec<{ id: number; item: string }>("SELECT id, item FROM decor WHERE by = 'house' ORDER BY id")
      .toArray();
    expect(mine).toHaveLength(seeds.length);
    mine.forEach((r, i) => {
      expect(r.item).toBe(seeds[i]!.item);
      sql.exec('UPDATE decor SET x = ?, y = ? WHERE id = ?', seeds[i]!.from.x, seeds[i]!.from.y, r.id);
    });
    // forget that the migration ever ran (a house stored before it was written)
    sql.exec('DELETE FROM kv WHERE k = ?', 'under_move');
  });
  return { a, house, seeds };
}
const put = (house: { id: string }, item: string, x: number, y: number, by = 'someone', extra = '') =>
  inHouse(
    house,
    (sql) =>
      sql
        .exec<{ id: number }>(
          `INSERT INTO decor(item, x, y, by, at${extra ? ', desk' : ''}) VALUES (?, ?, ?, ?, 1${extra ? ', ?' : ''}) RETURNING id`,
          ...([item, x, y, by, ...(extra ? [Number(extra)] : [])] as [string, number, number, string]),
        )
        .one().id,
  );

it('an existing v2 house: the house pieces move to the new places, what people placed or moved that no longer fits goes to the nearest free valid spot, the rest stays', async () => {
  const { a, house, seeds } = await oldHouse();
  const right = await put(house, 'sofa-1', 500, 200);
  const whisper = await put(house, 'plant-office', 420, 120);
  const fine = await put(house, 'plant-office', 150, 200);
  const yard = await put(house, 'plant-office', 560, 380);
  // a house piece that a person had moved (off its old place) onto the part that is grass now
  const [cooler] = (await rows(house)).filter((r) => r.item === 'legacy-cooler');
  await inHouse(house, (sql) => sql.exec('UPDATE decor SET x = 510, y = 120 WHERE id = ?', cooler!.id));
  // a desk: chair, table in front and a small piece on its top, on the old floor's right edge
  const chair = await put(house, 'office-chair', 480, 250, 'ann');
  const table = await put(house, 'desk-plain', 480, 271, 'ann');
  const top = await put(house, 'keyboard', 486, 266, 'ann', String(chair));

  await rerun(house);
  const after = new Map((await rows(house)).map((r) => [r.id, r]));

  // house pieces: exactly the new places (but the cooler, which a person moved: it is judged like a placed piece)
  const mine = (await rows(house)).filter((r) => r.by === LEGACY_BY && r.id !== cooler!.id);
  expect(mine.map((r) => [r.item, r.x, r.y])).toEqual(
    seeds.map((s) => [s.item, s.to.x, s.to.y]).filter((_, i) => seeds[i]!.item !== 'legacy-cooler'),
  );
  const c = after.get(cooler!.id)!;
  expect(underValid(c.x, c.y)).toBe(true);
  // placed pieces
  for (const id of [right, whisper]) {
    const r = after.get(id)!;
    expect(underValid(r.x, r.y), r.item).toBe(true);
  }
  expect(after.get(fine)).toMatchObject({ x: 150, y: 200 });
  expect(after.get(yard)).toMatchObject({ x: 560, y: 380 });
  // the desk moved as one
  const [ch, tb, tp] = [chair, table, top].map((id) => after.get(id)!);
  expect([ch!.x - tb!.x, ch!.y - tb!.y]).toEqual([0, -21]);
  expect([tp!.x - tb!.x, tp!.y - tb!.y]).toEqual([6, -5]);
  expect(underValid(ch!.x, ch!.y) && underValid(tb!.x, tb!.y)).toBe(true);
  expect(tp!.desk).toBe(chair);
  // nothing was lost or hidden, and the report says what happened
  expect((await rows(house)).every((r) => r.gone_with === null)).toBe(true);
  const rep = await report(house);
  // (the cooler is not counted: a person had moved it)
  expect(rep.seeded).toBe(seeds.filter((s) => s.from.x !== s.to.x || s.from.y !== s.to.y).length - 1);
  expect(rep.moved.map((m) => m.id).sort()).toEqual([right, whisper, cooler!.id, chair, table, top].sort());
  expect(rep.hidden).toEqual([]);

  // run again: nothing moves (it is idempotent)
  const before = JSON.stringify(await rows(house));
  await rerun(house);
  expect(JSON.stringify(await rows(house))).toBe(before);

  // the people who arrive after it: the spawn is the map's own (inside the new entrance) and the house has no wing
  const c1 = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await c1.next('welcome');
  // (a house made then has the office wing: its spawn is the wing's junction, found by the plan, not by the under-house)
  expect(hasWing(w.layout!)).toBe(true);
  expect(spawnOf(w.layout!)).toEqual(WING_SPAWN);
  // a v2 house without the wing spawns at the map's own spot, just inside the new entrance
  expect(spawnOf({ map: 'v2', rooms: [] })).toEqual(MAP_SPAWN.v2);
  expect(hasWing({ map: 'v2', rooms: [] })).toBe(false);
  expect(w.decor?.find((d) => d.id === right)).toMatchObject({ x: after.get(right)!.x, y: after.get(right)!.y });
  expect(MAP_SPAWN.v2).toEqual({ x: 360, y: 100 });
  expect(MAP_SPAWN.v2.x).toBeGreaterThanOrEqual(336);
  expect(MAP_SPAWN.v2.x).toBeLessThan(384);
  expect(UNDER_NEW.x1).toBe(464);
});

it('a piece with no free spot is hidden like a deleted one, and a game set bound to a table is left where it is', async () => {
  const { house } = await oldHouse();
  // fill the whole new floor
  await inHouse(house, (sql) => {
    for (let x = 84; x <= 440; x += 16)
      for (let y = 90; y <= 304; y += 12)
        if (underValid(x, y))
          sql.exec("INSERT INTO decor(item, x, y, by, at) VALUES ('plant-office', ?, ?, 'x', 1)", x, y);
    sql.exec("INSERT INTO decor(item, x, y, by, at) VALUES ('plant-office', 500, 200, 'lost', 1)");
    sql.exec("INSERT INTO decor(item, x, y, tbl, by, at) VALUES ('board-xo', 500, 250, 'xo-9', 'ann', 1)");
  });
  await rerun(house);
  const rep = await report(house);
  expect(rep.hidden).toEqual([expect.objectContaining({ item: 'plant-office', at: [500, 200] })]);
  expect(rep.kept).toEqual([expect.objectContaining({ item: 'board-xo', at: [500, 250] })]);
  const all = await rows(house);
  const lost = all.find((r) => r.by === 'lost')!;
  // hidden in the undo bin (gone_with = 0, as a deleted piece), kept in the table
  expect(lost.gone_with).toBe(0);
  expect(all.find((r) => r.by === 'ann')).toMatchObject({ x: 500, y: 250, gone_with: null });
});

it('a map v1 house is left alone, and a house made after the shrink moves nothing', async () => {
  const a = await signup('เจ้าของ');
  const v1 = await newHouse(a.cookie, 'บ้านเก่า', 'v1');
  const before = JSON.stringify(await rows(v1));
  await inHouse(v1, (sql) => sql.exec("INSERT INTO decor(item, x, y, by, at) VALUES ('sofa-1', 500, 200, 'x', 1)"));
  await rerun(v1);
  expect((await rows(v1)).find((r) => r.item === 'sofa-1')).toMatchObject({ x: 500, y: 200 });
  expect(before).not.toBe('');
  const fresh = await newHouse(a.cookie, 'บ้านใหม่', 'v2');
  const was = JSON.stringify(await rows(fresh));
  await rerun(fresh);
  expect(JSON.stringify(await rows(fresh))).toBe(was);
  expect((await report(fresh)).moved).toEqual([]);
});
