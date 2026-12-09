import { env, runInDurableObject } from 'cloudflare:test';
import {
  MAX_DECOR,
  MAX_LAND_TILES,
  PREFABS,
  planById,
  planRoom,
  prefabById,
  prefabDoors,
  type SpaceServerMsg,
  TILE,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { type Client, clearLegacy, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

const plan = planById('office-wing')!;
async function bareHouse() {
  const a = await signup('เจ้าของ');
  const b = await signup('สมาชิก');
  const house = await newHouse(a.cookie, 'บ้านผังออฟฟิศ');
  await clearLegacy(house);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  return { a, b, house, ca, cb };
}

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const resetRate = (house: { id: string }) =>
  runInDurableObject(stub(house), (o: SpaceDO) => {
    (o as unknown as { layoutRate: Map<string, unknown> }).layoutRate.clear();
  });
const counts = (house: { id: string }) =>
  runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    const n = (t: string) => state.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`).one().n;
    return { rooms: n('rooms'), walls: n('walls'), doors: n('doors'), decor: n('decor') };
  });
const everything = (house: { id: string }) =>
  runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    const n = (t: string, where = '') =>
      state.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} ${where}`).one().n;
    return {
      land: n('land'),
      corridors: n('corridors'),
      rooms: n('rooms', 'WHERE deleted_at IS NULL'),
      doors: n('doors', 'WHERE gone_with IS NULL'),
      decor: n('decor', 'WHERE gone_with IS NULL'),
    };
  });
const reason = async (c: Client<M>) => (await c.next('error', (m) => m.code === 'layout_invalid')).reason;

it('reserves the 2 tiles of tall wall face under every room: the plan and a hand-made room are refused with a reason when they are blocked', async () => {
  const { ca, house } = await bareHouse();
  // the whole land first, then a chair on the face under the first lower room (rows 36 and 37)
  for (const r of plan.land) {
    ca.send({ t: 'land.add', ...r });
    await ca.next('layout', (m) => m.did === 'land');
  }
  await resetRate(house);
  ca.send({ t: 'decor.add', item: 'plant-office', x: 112 * TILE, y: 37 * TILE });
  await ca.next('decor');
  ca.send({ t: 'room.plan', plan: plan.id });
  expect(await reason(ca)).toBe('no_face');
  expect(await everything(house)).toMatchObject({ rooms: 0, corridors: 0, doors: 0 });
  // a room whose face would run off the land is refused; with the chair gone the same room (face on land) is placed
  await resetRate(house);
  ca.send({ t: 'room.add', x: 120, y: 30, w: 8, h: 8 });
  expect(await reason(ca)).toBe('no_face');
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => state.storage.sql.exec('DELETE FROM decor'));
  ca.send({ t: 'room.add', x: 112, y: 28, w: 8, h: 8 });
  await ca.next('layout', (m) => m.did === 'room');
});

it('places the plan with a 4-tile main corridor, the lower rooms 2 tiles down and their doors under the upper ones', async () => {
  const { ca, cb } = await bareHouse();
  ca.send({ t: 'room.plan', plan: plan.id });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  const main = lay.layout.corridors.filter((c) => c.y === 22);
  expect(main.every((c) => c.h === 4)).toBe(true);
  const lower = lay.layout.rooms.filter((r) => r.y === 26);
  expect(lower).toHaveLength(4);
  const doors = lay.layout.doors ?? [];
  for (const r of lower) {
    const up = lay.layout.rooms.find((u) => u.x === r.x && u.y === 12)!;
    const dl = doors.find((d) => d.x >= r.x && d.y === r.y && d.h === 2)!;
    const du = doors.find((d) => d.x >= up.x && d.x < up.x + up.w && d.y === up.y + up.h - 1)!;
    expect(dl.x).toBe(du.x);
  }
  await cb.next('decor.batch');
});

it("places the new plan on a house that still has the old plan's land and its 11 left-over doors, with no duplicate doors", async () => {
  const { ca, cb, house } = await bareHouse();
  const oldLand = [
    [59, 8, 21, 16],
    [80, 12, 30, 12],
    [110, 12, 48, 12],
    [110, 24, 45, 10],
  ] as const;
  // the old plan's doors: the upper rooms' south doors, then the lower rooms' north doors at their old rows
  const oldDoors = plan.rooms.flatMap((r) => (r.y === 26 ? [{ x: r.x + 5, y: 24, w: 2, h: 2 }] : planRoom(r)!.doors));
  expect(oldDoors).toHaveLength(11);
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    for (const [x, y, w, h] of oldLand)
      state.storage.sql.exec("INSERT INTO land(x, y, w, h, by, at) VALUES (?, ?, ?, ?, 'x', 1)", x, y, w, h);
    for (const d of oldDoors)
      state.storage.sql.exec("INSERT INTO doors(x, y, w, h, by, at) VALUES (?, ?, ?, ?, 'x', 1)", d.x, d.y, d.w, d.h);
  });
  await resetRate(house);
  ca.send({ t: 'room.plan', plan: plan.id });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  await cb.next('decor.batch');
  expect(lay.layout.rooms).toHaveLength(11);
  // the extra land fills the gaps: every tile of the plan's plots is land, nothing is covered twice
  const tiles = new Map<string, number>();
  for (const p of lay.layout.land)
    for (let y = p.y; y < p.y + p.h; y++)
      for (let x = p.x; x < p.x + p.w; x++) tiles.set(`${x},${y}`, (tiles.get(`${x},${y}`) ?? 0) + 1);
  for (const r of plan.land)
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) expect(tiles.has(`${x},${y}`)).toBe(true);
  expect([...tiles.values()].every((n) => n === 1)).toBe(true);
  // exactly the new plan's 11 doors: the old ones are gone and nothing is there twice
  const want = plan.rooms
    .flatMap((r) => planRoom(r)!.doors)
    .map((d) => `${d.x},${d.y},${d.w},${d.h}`)
    .sort();
  expect((lay.layout.doors ?? []).map((d) => `${d.x},${d.y},${d.w},${d.h}`).sort()).toEqual(want);
  expect((await counts(house)).doors).toBe(11);
  // taking the plan back removes the plots it filled in too
  await resetRate(house);
  ca.send({ t: 'room.unplan', plan: plan.id });
  await cb.next('layout', (m) => m.did === 'room.del');
  expect((await everything(house)).doors).toBe(0);
});

it("takes the new suite plan on the owner's real house: delete the 11 old rooms one by one, then place it", async () => {
  const { ca, cb, house } = await bareHouse();
  const land = [
    [-8, 0, 8, 8],
    [-8, 8, 8, 8],
    [-8, 16, 8, 8],
    [-16, 0, 8, 8],
    [-16, 8, 8, 8],
    [-16, 16, 8, 8],
    [-16, 24, 8, 8],
    [-8, 24, 8, 8],
    [0, 28, 48, 4],
    [59, 8, 21, 16],
    [80, 12, 30, 12],
    [110, 12, 48, 12],
    [110, 24, 45, 10],
    [59, 24, 51, 10],
    [80, 8, 64, 4],
    [144, 8, 13, 4],
    [155, 24, 3, 10],
    [110, 34, 45, 4],
  ];
  const corridors = [
    [59, 8, 2, 14],
    [59, 22, 32, 4],
    [91, 22, 32, 4],
    [123, 22, 32, 4],
    [154, 22, 4, 4],
  ];
  // the 11 live rooms of the earlier plan, and the doors they left (the house already holds ~3450 tiles of land)
  const rooms: [string, number, number, number, number, number, number][] = [
    ['ออฟฟิศ 8 ที่นั่ง', 61, 8, 19, 14, 5, 1],
    ['แพนทรี', 82, 12, 14, 10, 1, 8],
    ['ห้องน้ำ', 97, 14, 11, 8, 3, 4],
    ...[110, 121, 132, 143].map((x, i): [string, number, number, number, number, number, number] => [
      `ห้องส่วนตัว ${i + 1}`,
      x,
      12,
      11,
      10,
      0,
      0,
    ]),
    ...[110, 121, 132, 143].map((x, i): [string, number, number, number, number, number, number] => [
      `ห้องส่วนตัว ${i + 5}`,
      x,
      26,
      11,
      10,
      0,
      0,
    ]),
  ];
  const doors = [
    [68, 21, 2, 1],
    [88, 21, 2, 1],
    [101, 21, 2, 1],
    [114, 21, 2, 1],
    [125, 21, 2, 1],
    [136, 21, 2, 1],
    [147, 21, 2, 1],
    [114, 26, 2, 2],
    [125, 26, 2, 2],
    [136, 26, 2, 2],
    [147, 26, 2, 2],
  ];
  const ids = await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    const sql = state.storage.sql;
    for (const [x, y, w, h] of land)
      sql.exec("INSERT INTO land(x, y, w, h, by, at) VALUES (?, ?, ?, ?, 'x', 1)", x, y, w, h);
    for (const [x, y, w, h] of corridors)
      sql.exec("INSERT INTO corridors(x, y, w, h, floor, by, at) VALUES (?, ?, ?, ?, 0, 'x', 1)", x, y, w, h);
    const out: number[] = [];
    for (const [name, x, y, w, h, floor, wall] of rooms)
      out.push(
        sql
          .exec<{ id: number }>(
            "INSERT INTO rooms(name, x, y, w, h, floor, wall, by, at, priv) VALUES (?, ?, ?, ?, ?, ?, ?, 'x', 1, ?) RETURNING id",
            name,
            x,
            y,
            w,
            h,
            floor,
            wall,
            name.startsWith('ห้องส่วนตัว') ? 1 : 0,
          )
          .one().id,
      );
    for (const [x, y, w, h] of doors)
      sql.exec("INSERT INTO doors(x, y, w, h, by, at) VALUES (?, ?, ?, ?, 'x', 1)", x, y, w, h);
    // furniture: 14 pieces in each old room, and 3 of her own in the first house
    for (const [i, [, x, y]] of rooms.entries())
      for (let k = 0; k < 14; k++)
        sql.exec(
          "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('plant-office', ?, ?, 0, 0, 'x', 1)",
          (x + 2) * 16 + k,
          (y + 5) * 16 + i,
        );
    for (const [x, y] of [
      [464, 188],
      [344, 268],
      [344, 256],
    ])
      sql.exec("INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('rug-red', ?, ?, 0, 0, 'x', 1)", x, y);
    return out;
  });
  const area = (l: { w: number; h: number }[]) => l.reduce((n, p) => n + p.w * p.h, 0);
  expect(area(land.map(([, , w, h]) => ({ w: w!, h: h! })))).toBe(3454);

  // steps 1: delete the 11 rooms one by one (the room list or the delete tool); the old plan's "เลิกวาง" does not match
  // the 11-wide rooms, so deleting them is the way
  for (const id of ids) {
    await resetRate(house);
    ca.send({ t: 'room.del', id });
    await cb.next('layout', (m) => m.did === 'room.del');
  }
  expect((await everything(house)).rooms).toBe(0);
  // step 2: place the suite plan
  await resetRate(house);
  ca.send({ t: 'room.plan', plan: plan.id });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  await cb.next('decor.batch');
  expect(lay.layout.rooms).toHaveLength(11);
  expect(lay.layout.rooms.filter((r) => r.w === 21)).toHaveLength(8);
  // the land is under 8192 tiles, covers the whole plan, and no tile is land twice
  const tiles = new Map<string, number>();
  for (const p of lay.layout.land)
    for (let y = p.y; y < p.y + p.h; y++)
      for (let x = p.x; x < p.x + p.w; x++) tiles.set(`${x},${y}`, (tiles.get(`${x},${y}`) ?? 0) + 1);
  expect([...tiles.values()].every((n) => n === 1)).toBe(true);
  expect(tiles.size).toBeLessThanOrEqual(MAX_LAND_TILES);
  for (const r of plan.land)
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) expect(tiles.has(`${x},${y}`)).toBe(true);
  // exactly the new plan's 11 doors (the 11 orphans are gone, nothing twice), no corridor twice
  const want = plan.rooms
    .flatMap((r) => planRoom(r)!.doors)
    .map((d) => `${d.x},${d.y},${d.w},${d.h}`)
    .sort();
  expect((lay.layout.doors ?? []).map((d) => `${d.x},${d.y},${d.w},${d.h}`).sort()).toEqual(want);
  const cs = lay.layout.corridors.map((c) => `${c.x},${c.y},${c.w},${c.h}`);
  expect(new Set(cs).size).toBe(cs.length);
  // her 3 own pieces stay, the old rooms' furniture is gone, the plan's 240 are there
  expect((await everything(house)).decor).toBe(3 + 240);
});
