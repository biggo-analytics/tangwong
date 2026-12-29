import { env, runInDurableObject } from 'cloudflare:test';
import {
  checkPlan,
  derive,
  EMPTY_LAYOUT,
  HOUSE_RECT,
  type HouseView,
  hasWing,
  LEGACY_ALL,
  LEGACY_BY,
  legacySet,
  MAP_SPAWN,
  MAX_DECOR,
  planById,
  planOffset,
  planRoom,
  plotsJoined,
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

/** The three things that stood in a house before its owner chose anything: pieces, game tables, and the under-house's own land. */
const baseOf = async (
  house: { id: string },
  w: { layout?: { land: { x: number; y: number; w: number; h: number }[] } },
) => ({
  pieces: (await furniture(house)).length,
  tables: await tablesOf(house),
  landInBase: (w.layout?.land ?? []).some(
    (p) => p.x < HOUSE_RECT.v2.w && p.x + p.w > 0 && p.y < HOUSE_RECT.v2.h && p.y + p.h > 0,
  ),
});

it('a house made now has no first house: map v3, only the compact plan, none of the under-house furniture or game tables', async () => {
  const a = await signup('เจ้าของ');
  const b = await signup('เพื่อน');
  // no `starter` asked for (an older client): what a real new house gets
  const res = await api('/api/houses', { body: { name: 'บ้านใหม่' }, cookie: a.cookie });
  expect(res.status).toBe(201);
  const { house } = (await res.json()) as { house: HouseView };
  expect(house.map).toBe('v3');
  expect(await kvMap(house)).toBe('v3');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const { wa: w, wb } = await twoIn(house, a, b);
  const plan = planById('compact-c', 'v3')!;
  expect(w.map).toBe('v3');
  expect(w.layout?.map).toBe('v3');
  expect(w.layout?.fuse).toBeUndefined();
  expect(w.layout?.rooms.map((r) => [r.x, r.y, r.w, r.h])).toEqual(
    plan.rooms.map((pr) => {
      const q = planRoom(pr)!.rect;
      return [q.x, q.y, q.w, q.h];
    }),
  );
  expect(w.layout?.corridors).toHaveLength(plan.corridors.length);
  expect(w.layout?.rooms.every((r) => !r.owner)).toBe(true);
  expect(wb.peers.find((p) => p.name === 'เจ้าของ')).toMatchObject(plan.spawn!);
  // nothing of the base: no piece of the 26 the under-house had, no game table, and the plan's land is the whole map
  const pieces = plan.rooms.reduce((n, pr) => n + planRoom(pr)!.pieces.length, 0);
  expect(w.decor).toHaveLength(pieces);
  expect(w.decor?.some((d) => d.by === LEGACY_BY)).toBe(false);
  expect(await furniture(house)).toEqual([]);
  // (the plan's own rooms may hold a game set; the under-house's seven tables are not there)
  expect((await tablesOf(house)) ?? []).toEqual([]);
  expect(derive(w.layout!).bounds).toEqual({
    x0: Math.min(...plan.land.map((r) => r.x)) * TILE,
    y0: Math.min(...plan.land.map((r) => r.y)) * TILE,
    x1: Math.max(...plan.land.map((r) => r.x + r.w)) * TILE,
    y1: Math.max(...plan.land.map((r) => r.y + r.h)) * TILE,
  });
});

it('a new house keeps its map v3 and gets none of the base back when the migrations run again', async () => {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านใหม่', 'v3');
  expect(await kvMap(house)).toBe('v3');
  await sqlOf(house, (sql, o) => {
    setSchemaBefore(sql, 'mapVersion');
    (o as unknown as { migrate(): void }).migrate();
  });
  expect(await kvMap(house)).toBe('v3');
  expect(await furniture(house)).toEqual([]);
  expect(await tablesOf(house)).toBeNull();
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
    expect(plan.map).toBe('v3');
    expect(house.map).toBe('v3');
    // the plan fits a bare house (the same check as when an owner places it) and the house has all of it
    expect(checkPlan({ ...EMPTY_LAYOUT, map: 'v3' }, [], { t: 'room.plan', plan: id }, MAX_DECOR)).toEqual({
      ok: true,
    });
    expect(w.layout?.rooms.map((r) => [r.x, r.y, r.w, r.h])).toEqual(
      plan.rooms.map((pr) => {
        const q = planRoom(pr)!.rect;
        return [q.x, q.y, q.w, q.h];
      }),
    );
    expect(w.layout?.corridors).toHaveLength(plan.corridors.length);
    expect(w.layout?.fuse).toBeUndefined();
    const pieces = plan.rooms.reduce((n, pr) => n + planRoom(pr)!.pieces.length, 0);
    // only what the plan brought: none of the under-house's pieces, and no land of the under-house's own unless the plan has it
    expect(w.decor).toHaveLength(pieces);
    expect(w.decor?.some((d) => d.by === LEGACY_BY)).toBe(false);
    const base = await baseOf(house, w);
    expect(base.pieces).toBe(0);
    expect(base.landInBase).toBe(plan.land.some((r) => r.x < 37 && r.x + r.w > 0 && r.y < 28 && r.y + r.h > 0));
    // every room can be walked to from the entrance (the plan's land and doors only)
    const reach = new Set<string>();
    const todo = [[Math.floor(plan.spawn!.x / TILE), Math.floor(plan.spawn!.y / TILE)]] as [number, number][];
    const dd = derive(w.layout!);
    const solid = (tx: number, ty: number) =>
      dd.solids.some(
        ([x, y, sw, sh]) => tx * TILE < x + sw && (tx + 1) * TILE > x && ty * TILE < y + sh && (ty + 1) * TILE > y,
      );
    while (todo.length) {
      const [tx, ty] = todo.pop()!;
      const k = `${tx},${ty}`;
      if (reach.has(k) || !dd.isLand(tx, ty) || solid(tx, ty)) continue;
      reach.add(k);
      todo.push([tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]);
    }
    for (const r of w.layout!.rooms)
      expect(
        [...reach].some((k) => {
          const [tx, ty] = k.split(',').map(Number) as [number, number];
          return tx > r.x && tx < r.x + r.w - 1 && ty > r.y && ty < r.y + r.h - 1;
        }),
        `${id}: ${r.name}`,
      ).toBe(true);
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

it('a second whole plan joins a house with no first house, beside the first and clear of it, and can be taken back', async () => {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านใหม่', 'v3');
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await ca.next('welcome');
  const first = w.layout!;
  expect(first.map).toBe('v3');
  const reset = () =>
    sqlOf(house, (_sql, o) => {
      (o as unknown as { layoutRate: Map<string, unknown> }).layoutRate.clear();
    });
  const plan = planById('farmhouse', 'v3')!;
  // where it was drawn it would stand on the first plan: refused
  await reset();
  ca.send({ t: 'room.plan', plan: 'farmhouse' });
  expect((await ca.next('error', (m) => m.code === 'layout_invalid')).reason).toBeDefined();
  // the client finds a place for it; the server checks the same rule
  const at = planOffset(first, [], plan, MAX_DECOR)!;
  expect(at).toBeDefined();
  await reset();
  ca.send({ t: 'room.plan', plan: 'farmhouse', dx: at.dx, dy: at.dy });
  const placed = await ca.next('layout', (m) => m.did === 'prefab');
  const own = planById('compact-c', 'v3')!;
  expect(placed.layout.rooms).toHaveLength(own.rooms.length + plan.rooms.length);
  expect(placed.layout.rooms.some((r) => r.x === planRoom(plan.rooms[0]!)!.rect.x + at.dx)).toBe(true);
  // one house still: every plot touches the others
  expect(plotsJoined(placed.layout).size).toBe(placed.layout.land.length);
  // the move is not something a client can use to put a plan on a map v2 house's fixed place
  await reset();
  ca.send({ t: 'room.unplan', plan: 'farmhouse', dx: at.dx, dy: at.dy });
  const gone = await ca.next('layout', (m) => m.did === 'room.del');
  expect(gone.layout.rooms).toHaveLength(own.rooms.length);
  expect(gone.layout.land).toEqual(first.land);
});
