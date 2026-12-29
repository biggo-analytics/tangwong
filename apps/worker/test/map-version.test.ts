import { env, runInDurableObject } from 'cloudflare:test';
import {
  checkPlan,
  derive,
  EMPTY_LAYOUT,
  FUSED_RECT,
  type HouseView,
  hasWing,
  LEGACY_ALL,
  LEGACY_BY,
  legacySet,
  MAP_SPAWN,
  MAX_DECOR,
  planById,
  planRoom,
  type SpaceServerMsg,
  STARTERS,
  starterPlan,
  TILE,
  WING_SPAWN,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, dropMeetRoomsSchema, inviteAndJoin, newHouse, setSchemaBefore, signup } from './helpers';

type M = SpaceServerMsg;
const wingPieces = planById('office-wing', 'v2')!.rooms.reduce((n, pr) => n + planRoom(pr)!.pieces.length, 0);
const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const sqlOf = <T>(house: { id: string }, f: (sql: SqlStorage, o: SpaceDO) => T) =>
  runInDurableObject(stub(house), (o: SpaceDO, state) => f(state.storage.sql, o));
const furniture = (house: { id: string }) =>
  sqlOf(house, (sql) =>
    sql
      .exec<{ item: string; x: number; y: number; turn: number; tbl: string | null }>(
        'SELECT item, x, y, turn, tbl FROM decor WHERE by = ? AND gone_with IS NULL ORDER BY id',
        LEGACY_BY,
      )
      .toArray(),
  );
const tablesOf = (house: { id: string }) =>
  sqlOf(house, (sql) => {
    const raw = sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'tables'").toArray()[0]?.v;
    return raw ? (JSON.parse(raw) as { table: string }[]).map((t) => t.table).sort() : null;
  });
const kvMap = (house: { id: string }) =>
  sqlOf(house, (sql) => sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'map'").toArray()[0]?.v ?? null);

/** Owner and a friend in one house; the friend connects second and so sees the owner where the house put them. */
async function twoIn(house: { id: string }, a: { cookie: string }, b: { cookie: string }) {
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const wb = await cb.next('welcome');
  return { ca, cb, wa, wb };
}

it('a map v2 house with the office wing: the view, the welcome and the layout say so, and it has the v2 furniture and every game table', async () => {
  const a = await signup('เจ้าของ');
  const b = await signup('เพื่อน');
  const house = await newHouse(a.cookie, 'บ้านใหม่', 'v2');
  expect(house.map).toBe('v2');
  expect(await kvMap(house)).toBe('v2');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const { wa, wb } = await twoIn(house, a, b);
  expect(wa.map).toBe('v2');
  expect(wa.layout?.map).toBe('v2');
  // the furniture is the v2 set, in order, with every game set bound to a table
  const set = legacySet('v2');
  expect((await furniture(house)).map((r) => [r.item, r.x, r.y, r.turn])).toEqual(
    set.all.map((p) => [p.item, p.x, p.y, p.turn ?? 0]),
  );
  expect(await tablesOf(house)).toEqual(['chs-1', 'dum-1', 'hos-1', 'mkr-1', 'pok-1', 'spy-1', 'xo-1']);
  expect(wa.decor?.filter((d) => d.table).map((d) => [d.item, d.table])).toEqual([
    ['board-xo', 'xo-1'],
    ['legacy-pok-set', 'pok-1'],
    ['legacy-dummy-set', 'dum-1'],
    ['spy-set', 'spy-1'],
    ['board-hos', 'hos-1'],
    ['board-makruk', 'mkr-1'],
    ['board-chess', 'chs-1'],
  ]);
  // the house has the office wing already placed (as if its owner had placed the plan), so people arrive at its junction
  expect(wb.peers.find((p) => p.name === 'เจ้าของ')).toMatchObject(WING_SPAWN);
  expect(WING_SPAWN).toEqual({ x: 336, y: -24 });
  expect(hasWing(wa.layout!)).toBe(true);
  const plan = planById('office-wing', 'v2')!;
  expect(wa.layout?.rooms.map((r) => [r.x, r.y, r.w, r.h])).toEqual(
    plan.rooms.map((pr) => {
      const q = planRoom(pr)!.rect;
      return [q.x, q.y, q.w, q.h];
    }),
  );
  expect(wa.layout?.corridors).toHaveLength(plan.corridors.length);
  expect(wa.layout?.rooms.filter((r) => r.meet)).toHaveLength(1);
  expect(wa.layout?.rooms.every((r) => !r.owner)).toBe(true);
  // the map's own spawn stays inside the entrance (a house without the wing)
  expect(MAP_SPAWN.v2.x).toBeGreaterThanOrEqual(336);
  expect(MAP_SPAWN.v2.x).toBeLessThan(384);
});

it('a house made now starts with the compact plan, fused with the under-house, with every piece and game table still in it', async () => {
  const a = await signup('เจ้าของ');
  const b = await signup('เพื่อน');
  // no `starter` asked for (an older client): what a real new house gets
  const res = await api('/api/houses', { body: { name: 'บ้านใหม่' }, cookie: a.cookie });
  expect(res.status).toBe(201);
  const { house } = (await res.json()) as { house: HouseView };
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const { wa: w, wb } = await twoIn(house, a, b);
  const plan = planById('compact-c', 'v2')!;
  expect(w.map).toBe('v2');
  expect(w.layout?.fuse).toBe(true);
  expect(w.layout?.rooms.map((r) => [r.x, r.y, r.w, r.h])).toEqual(
    plan.rooms.map((pr) => {
      const q = planRoom(pr)!.rect;
      return [q.x, q.y, q.w, q.h];
    }),
  );
  expect(w.layout?.corridors).toHaveLength(plan.corridors.length);
  expect(w.layout?.rooms.every((r) => !r.owner)).toBe(true);
  expect(wb.peers.find((p) => p.name === 'เจ้าของ')).toMatchObject(plan.spawn!);
  // nothing of the old yard or lawn is left outside, and nothing was lost moving it in
  const set = legacySet('v2');
  const pieces = plan.rooms.reduce((n, pr) => n + planRoom(pr)!.pieces.length, 0);
  expect(w.decor).toHaveLength(set.all.length + pieces);
  const { x, y, w: wide, h: high } = FUSED_RECT;
  for (const d of await furniture(house)) {
    expect(d.x).toBeGreaterThanOrEqual(x * TILE);
    expect(d.x).toBeLessThan((x + wide) * TILE);
    expect(d.y).toBeGreaterThanOrEqual(y * TILE);
    expect(d.y).toBeLessThan((y + high) * TILE);
  }
  expect(await tablesOf(house)).toEqual(['chs-1', 'dum-1', 'hos-1', 'mkr-1', 'pok-1', 'spy-1', 'xo-1']);
});

for (const id of STARTERS) {
  it(`a house that starts with ${id}: the plan is placed whole, and people arrive on land, in front of its entrance`, async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('เพื่อน');
    const res = await api('/api/houses', { body: { name: 'บ้านใหม่', starter: id }, cookie: a.cookie });
    expect(res.status).toBe(201);
    const { house } = (await res.json()) as { house: HouseView };
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const { wa: w, wb } = await twoIn(house, a, b);
    const plan = starterPlan(id);
    // the plan fits a bare house (the same check as when an owner places it) and the house has all of it
    expect(checkPlan({ ...EMPTY_LAYOUT, map: 'v2' }, [], { t: 'room.plan', plan: id }, MAX_DECOR)).toEqual({
      ok: true,
    });
    expect(w.layout?.rooms.map((r) => [r.x, r.y, r.w, r.h])).toEqual(
      plan.rooms.map((pr) => {
        const q = planRoom(pr)!.rect;
        return [q.x, q.y, q.w, q.h];
      }),
    );
    expect(w.layout?.corridors).toHaveLength(plan.corridors.length);
    expect(!!w.layout?.fuse).toBe(!!plan.fuse);
    const pieces = plan.rooms.reduce((n, pr) => n + planRoom(pr)!.pieces.length, 0);
    expect(w.decor).toHaveLength(legacySet('v2').all.length + pieces);
    // the arrival stands where the plan says, on land and not inside a wall
    const at = wb.peers.find((p) => p.name === 'เจ้าของ')!;
    expect(at).toMatchObject(plan.spawn!);
    const d = derive(w.layout!);
    expect(d.isLand(Math.floor(at.x / TILE), Math.floor(at.y / TILE))).toBe(true);
    expect(d.solids.some(([x, y, sw, sh]) => at.x >= x && at.x < x + sw && at.y >= y && at.y < y + sh)).toBe(false);
  });
}

it('a house cannot ask for a plan that is not offered, and an old client that sends none gets the default', async () => {
  const a = await signup('เจ้าของ');
  for (const starter of ['space', 'compact-z', 3, null, '']) {
    const res = await api('/api/houses', { body: { name: 'บ้านใหม่', starter }, cookie: a.cookie });
    expect(res.status).toBe(400);
  }
  const res = await api('/api/houses', { body: { name: 'บ้านใหม่' }, cookie: a.cookie });
  expect(res.status).toBe(201);
});

it('an old house (map v1) still has the old furniture, tables and spawn, and its layout and welcome carry no new field the old client does not know', async () => {
  const a = await signup('เจ้าของ');
  const b = await signup('เพื่อน');
  const house = await newHouse(a.cookie, 'บ้านเก่า', 'v1');
  expect(house.map).toBe('v1');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const { wa, wb } = await twoIn(house, a, b);
  expect(wa.map).toBe('v1');
  // the layout of a v1 house is exactly what it was: no `map` key at all
  expect('map' in (wa.layout ?? {})).toBe(false);
  expect((await furniture(house)).map((r) => [r.item, r.x, r.y, r.turn])).toEqual(
    LEGACY_ALL.map((p) => [p.item, p.x, p.y, p.turn ?? 0]),
  );
  expect(await tablesOf(house)).toEqual(['dum-1', 'pok-1', 'xo-1']);
  expect(wb.peers.find((p) => p.name === 'เจ้าของ')).toMatchObject(MAP_SPAWN.v1);
});

it('a house stored before map versions has no map value: it stays v1 through the migration, with its furniture untouched', async () => {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านที่มีมาก่อน', 'v2');
  // make it what an old house is: the schema one step behind (the map step), no map value, and the v1 furniture it had
  await sqlOf(house, (sql, o) => {
    sql.exec("DELETE FROM kv WHERE k = 'map'");
    setSchemaBefore(sql, 'mapVersion');
    sql.exec("INSERT INTO decor(item, x, y, by, at) VALUES ('lamp-1', 300, 200, 'someone', 1)");
    (o as unknown as { migrate(): void }).migrate();
  });
  expect(await kvMap(house)).toBe('v1');
  const view = await api(`/api/houses/${house.id}`, { cookie: a.cookie });
  expect(((await view.json()) as { house: { map: string } }).house.map).toBe('v1');
  const c = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await c.next('welcome');
  expect(w.map).toBe('v1');
  expect('map' in (w.layout ?? {})).toBe(false);
  // nothing was added or moved (the lamp is somebody's, the rest is what the house had)
  expect(w.decor?.some((d) => d.item === 'lamp-1' && d.x === 300)).toBe(true);
  // (the wing's furniture is the owner's, from the house's creation)
  expect(w.decor).toHaveLength(legacySet('v2').all.length + 1 + wingPieces);
});

it('the map step leaves a v2 house alone when it runs again, and the migrations run for an old house pick the old furniture', async () => {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านใหม่อีกหลัง', 'v2');
  await sqlOf(house, (_sql, o) => {
    (o as unknown as { migrate(): void }).migrate();
  });
  expect(await kvMap(house)).toBe('v2');
  // an old house that is migrated from the legacy steps on (no map value): the v1 set, the same as before map versions
  const old = await newHouse(a.cookie, 'บ้านเก่ามาก', 'v2');
  await sqlOf(old, (sql, o) => {
    sql.exec("DELETE FROM decor WHERE by = 'house'");
    sql.exec("DELETE FROM kv WHERE k IN ('map', 'tables')");
    for (const col of ['gone_at', 'gone_by', 'gone_batch', 'tbl']) sql.exec(`ALTER TABLE decor DROP COLUMN ${col}`);
    dropMeetRoomsSchema(sql);
    // back to the step before the house's own furniture (the steps after it run again, push tables and all)
    setSchemaBefore(sql, 'houseFurniture');
    (o as unknown as { migrate(): void }).migrate();
  });
  expect((await furniture(old)).map((r) => [r.item, r.x, r.y, r.turn])).toEqual(
    LEGACY_ALL.map((p) => [p.item, p.x, p.y, p.turn ?? 0]),
  );
  expect(await kvMap(old)).toBe('v1');
});

it('a v2 house builds land on the 37 x 28 tiles of its smaller house: a plot may start at tile 37', async () => {
  const a = await signup('เจ้าของ');
  const v2 = await newHouse(a.cookie, 'บ้านใหม่', 'v2');
  const v1 = await newHouse(a.cookie, 'บ้านเก่า', 'v1');
  const plot = { t: 'land.add', x: 37, y: 4, w: 6, h: 6 } as const;
  const c2 = await connect<M>(`/api/houses/${v2.id}/ws`, a.cookie);
  const w2 = await c2.next('welcome');
  // (the new house already has the wing's land round it: a plot goes beside that, just east of it)
  const before = w2.layout?.land.length ?? 0;
  c2.send({ ...plot, x: 52 });
  const ok = await c2.next('layout');
  expect(ok.layout.land).toHaveLength(before + 1);
  expect(ok.layout.map).toBe('v2');
  const c1 = await connect<M>(`/api/houses/${v1.id}/ws`, a.cookie);
  await c1.next('welcome');
  c1.send(plot);
  expect(await c1.next('error', (m) => m.code === 'layout_invalid')).toMatchObject({ reason: 'overlap' });
});
