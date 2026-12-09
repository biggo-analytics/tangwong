import { env, runInDurableObject } from 'cloudflare:test';
import {
  derive,
  FUSED_RECT,
  fuseFits,
  HOUSE_RECT,
  hasWing,
  type Layout,
  type SpaceServerMsg,
  spawnOf,
  TILE,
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

// The compact-c plan fuses the under-house with the room block (the layout gets `fuse`): the old map's yard, stairs and lawn are gone, so
// placing the plan moves what stood there onto the floor, the same way the under-house migration did. A house that already has the flag runs
// the same move as a migration.

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const inHouse = <T>(house: { id: string }, f: (sql: SqlStorage, o: SpaceDO) => T) =>
  runInDurableObject(stub(house), (o: SpaceDO, state) => f(state.storage.sql, o));
const resetRate = (house: { id: string }) =>
  runInDurableObject(stub(house), (o: SpaceDO) => {
    (o as unknown as { layoutRate: Map<string, unknown> }).layoutRate.clear();
  });
const rows = (house: { id: string }) =>
  inHouse(house, (sql) =>
    sql
      .exec<Record<string, SqlStorageValue>>('SELECT id, item, x, y, by, desk, gone_with FROM decor ORDER BY id')
      .toArray(),
  ) as Promise<Row[]>;
/** A row as the protocol's footprint rules read it (a missing desk is absent, not null). */
const piece = (r: Row) => ({ item: r.item, x: r.x, y: r.y, ...(r.desk != null ? { desk: r.desk } : {}) });
const kv = (house: { id: string }, k: string) =>
  inHouse(house, (sql) => sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v ?? null);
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

/** A new v2 house, owner connected, wing taken back (the plan is placed on a house that is not fused yet). */
async function bare() {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านผังเดียว', 'v2');
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await ca.next('welcome');
  // the new house starts with the wing, which is not fused: its layout has no flag and keeps the whole map
  expect(w.layout!.fuse).toBeUndefined();
  expect(hasWing(w.layout!)).toBe(true);
  ca.send({ t: 'room.unplan', plan: 'office-wing' });
  await ca.next('layout', (m) => m.did === 'room.del');
  await resetRate(house);
  return { a, house, ca };
}

it('placing compact-c fuses the house: the layout carries the flag, what stood on the yard, the stairs and the lawn moves onto the floor, the rest stays', async () => {
  const { a, house, ca } = await bare();
  const yard = await put(house, 'plant-office', 300, 380);
  const stairs = await put(house, 'plant-office', 500, 200);
  const lawn = await put(house, 'plant-office', 40, 150);
  const strip = await put(house, 'certificate-2', 200, 40);
  const right = await put(house, 'sofa-grey', 470, 250);
  const fine = await put(house, 'plant-office', 150, 200);
  const chair = await put(house, 'office-chair', 520, 250, 'ann');
  const table = await put(house, 'desk-plain', 520, 271, 'ann');
  const top = await put(house, 'keyboard', 526, 266, 'ann', String(chair));
  const before = new Map((await rows(house)).map((r) => [r.id, r]));

  ca.send({ t: 'room.plan', plan: 'compact-c' });
  const lay = await ca.next('layout', (m) => m.did === 'prefab');
  expect(lay.layout.fuse).toBe(true);
  expect(lay.layout.rooms).toHaveLength(12);
  const moved = await ca.next('decor.batch', (m) => m.decor.some((d) => d.id === yard));
  const after = new Map((await rows(house)).map((r) => [r.id, r]));

  for (const id of [yard, stairs, lawn, strip, right, chair, table, top]) {
    const r = after.get(id)!;
    expect(r.gone_with, `${r.item} not hidden`).toBeNull();
    expect(fuseFits(piece(r)), `${r.item} at ${r.x},${r.y}`).toBe(true);
    expect(moved.decor.some((d) => d.id === id)).toBe(true);
  }
  // the desk moved as one
  expect([after.get(chair)!.x - after.get(table)!.x, after.get(chair)!.y - after.get(table)!.y]).toEqual([0, -21]);
  expect(after.get(top)!.desk).toBe(chair);
  // what stood inside the building did not move, nor did the house's own pieces
  expect(after.get(fine)).toMatchObject({ x: 150, y: 200 });
  for (const r of before.values()) if (r.by === 'house') expect(after.get(r.id)).toMatchObject({ x: r.x, y: r.y });
  // the report says what happened, and the flag is in the house
  const rep = JSON.parse((await kv(house, 'fuse_move'))!) as { moved: { id: number }[]; hidden: unknown[] };
  expect(rep.moved.map((m) => m.id).sort()).toEqual([yard, stairs, lawn, strip, right, chair, table, top].sort());
  expect(rep.hidden).toEqual([]);
  expect(await kv(house, 'fuse')).toBe('1');
  // a person who comes in later: the flag is in the welcome's layout, and the spawn is inside the building (on its floor)
  const c = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await c.next('welcome');
  expect(w.layout!.fuse).toBe(true);
  const sp = spawnOf(w.layout!);
  expect(derive(w.layout!).isLand(Math.floor(sp.x / TILE), Math.floor(sp.y / TILE))).toBe(true);
  expect(sp.y).toBeGreaterThanOrEqual(FUSED_RECT.y * TILE);
  expect(sp.y).toBeLessThan((FUSED_RECT.y + FUSED_RECT.h) * TILE);
});

it('a piece with no free spot is hidden in the undo bin and said so in the report; nothing is deleted', async () => {
  const { house, ca } = await bare();
  const yard = await put(house, 'plant-office', 300, 380);
  await inHouse(house, (sql) => {
    // a room someone owns takes no one else's furniture; own every spot of the floor by one room that covers it (the rule is the placing rule)
    sql.exec(
      "INSERT INTO rooms(name, x, y, w, h, floor, wall, by, at, owner, priv) VALUES ('ห้อง', 5, 4, 24, 15, 0, 0, 'x', 1, 'someone-else', 1)",
    );
  });
  ca.send({ t: 'room.plan', plan: 'compact-c' });
  await ca.next('layout', (m) => m.did === 'prefab');
  const rep = JSON.parse((await kv(house, 'fuse_move'))!) as { hidden: { id: number }[]; moved: unknown[] };
  expect(rep.hidden.map((h) => h.id)).toEqual([yard]);
  const r = (await rows(house)).find((q) => q.id === yard)!;
  expect(r.gone_with).toBe(0);
  expect(r).toMatchObject({ x: 300, y: 380 });
});

it('taking compact-c back lifts the flag again (the map is the whole v2 map), and the land someone bought on the old map keeps it', async () => {
  const { house, ca } = await bare();
  ca.send({ t: 'room.plan', plan: 'compact-c' });
  await ca.next('layout', (m) => m.did === 'prefab');
  expect(await kv(house, 'fuse')).toBe('1');
  await resetRate(house);
  ca.send({ t: 'room.unplan', plan: 'compact-c' });
  const gone = await ca.next('layout', (m) => m.did === 'room.del');
  expect(gone.layout.rooms).toHaveLength(0);
  expect(gone.layout.land).toHaveLength(0);
  expect(gone.layout.fuse).toBeUndefined();
  expect(await kv(house, 'fuse')).toBeNull();
});

it("the flag stays while a plot someone bought lies on the old map's rows (the land is never given back to the lawn under it)", async () => {
  const { house, ca } = await bare();
  ca.send({ t: 'room.plan', plan: 'compact-c' });
  await ca.next('layout', (m) => m.did === 'prefab');
  await resetRate(house);
  // the lawn left of the building is purchasable land now
  ca.send({ t: 'land.add', x: 0, y: 4, w: 4, h: 10 });
  const l = await ca.next('layout', (m) => m.did === 'land');
  expect(l.layout.land.some((p) => p.x === 0 && p.y === 4)).toBe(true);
  expect(l.layout.land.some((p) => p.x === 0 && p.y === 4 && p.x + p.w <= HOUSE_RECT.v2.w)).toBe(true);
  await resetRate(house);
  ca.send({ t: 'room.unplan', plan: 'compact-c' });
  const gone = await ca.next('layout', (m) => m.did === 'room.del');
  // the plot is still there and the flag too: the building's rect still holds the layout together
  expect(gone.layout.land.some((p) => p.x === 0 && p.y === 4)).toBe(true);
  expect(gone.layout.fuse).toBe(true);
  expect(await kv(house, 'fuse')).toBe('1');
});

it("a plot bought on the old map's east edge would hang in the air: the plan is refused (land_cut) and nothing changes", async () => {
  const { house, ca } = await bare();
  const yard = await put(house, 'plant-office', 300, 380);
  ca.send({ t: 'land.add', x: 37, y: 4, w: 8, h: 10 });
  await ca.next('layout', (m) => m.did === 'land');
  await resetRate(house);
  ca.send({ t: 'room.plan', plan: 'compact-c' });
  const err = await ca.next('error', (m) => m.code === 'layout_invalid');
  expect(err.reason).toBe('land_cut');
  expect(await kv(house, 'fuse')).toBeNull();
  expect((await rows(house)).find((r) => r.id === yard)).toMatchObject({ x: 300, y: 380, gone_with: null });
});

it("the migration moves a fused house's stray pieces; a house without the flag is left alone; running it again moves nothing", async () => {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านที่มีผังอยู่แล้ว', 'v2');
  const yard = await put(house, 'plant-office', 300, 380);
  const rerun = () =>
    inHouse(house, (sql, o) => {
      sql.exec("UPDATE kv SET v = CAST(v AS INTEGER) - 1 WHERE k = 'schema'");
      (o as unknown as { migrate(): void }).migrate();
    });
  // not fused: nothing moves
  await rerun();
  expect((await rows(house)).find((r) => r.id === yard)).toMatchObject({ x: 300, y: 380 });
  expect(await kv(house, 'fuse_move')).toBeNull();
  // fused: the step moves it
  await inHouse(house, (sql) => sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('fuse', '1')"));
  await rerun();
  const r = (await rows(house)).find((q) => q.id === yard)!;
  expect(fuseFits(piece(r))).toBe(true);
  const once = JSON.stringify(await rows(house));
  await rerun();
  expect(JSON.stringify(await rows(house))).toBe(once);
  // a v1 house with the flag (it cannot be set by the server) is left alone too
  const v1 = await newHouse(a.cookie, 'บ้านเก่า', 'v1');
  const old = await put(v1, 'plant-office', 300, 380);
  await inHouse(v1, (sql) => sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('fuse', '1')"));
  await inHouse(v1, (sql, o) => {
    sql.exec("UPDATE kv SET v = CAST(v AS INTEGER) - 1 WHERE k = 'schema'");
    (o as unknown as { migrate(): void }).migrate();
  });
  expect((await rows(v1)).find((q) => q.id === old)).toMatchObject({ x: 300, y: 380 });
  const lay = await connect<M>(`/api/houses/${v1.id}/ws`, a.cookie);
  const w = await lay.next('welcome');
  expect((w.layout as Layout).fuse).toBeUndefined();
});
