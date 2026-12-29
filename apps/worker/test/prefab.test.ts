import { env, runInDurableObject } from 'cloudflare:test';
import {
  MAX_DECOR,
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
import { type Client, clearLegacy, connect, grant, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function houseWithLand() {
  const a = await signup('เจ้าของ');
  const b = await signup('สมาชิก');
  const house = await newHouse(a.cookie, 'บ้านห้องพร้อมใช้');
  await clearLegacy(house);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  ca.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await cb.next('layout', (m) => m.did === 'land');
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

it('places the pantry in one step: the room, its door and every piece of furniture, seen by everyone', async () => {
  const { ca, cb, house } = await houseWithLand();
  const p = prefabById('pantry')!;
  ca.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 2 });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  expect(lay.layout.rooms).toEqual([
    { id: 1, name: p.name, x: 62, y: 2, w: p.w, h: p.h, floor: p.floor, wall: p.wall },
  ]);
  expect(lay.layout.doors).toHaveLength(p.doors.length);
  expect(lay.room).toBe(1);
  const batch = await cb.next('decor.batch');
  expect(batch.gone).toEqual([]);
  expect(batch.decor).toHaveLength(p.pieces.length);
  expect(batch.decor[0]).toMatchObject({
    item: p.pieces[0]!.item,
    x: 62 * TILE + p.pieces[0]!.dx,
    y: 2 * TILE + p.pieces[0]!.dy,
  });
  // the owner sees the same
  await ca.next('decor.batch');
  expect(await counts(house)).toEqual({ rooms: 1, walls: 0, doors: p.doors.length, decor: p.pieces.length });
});

it('the furniture is ordinary: it can be moved and deleted afterwards', async () => {
  const { ca, cb } = await houseWithLand();
  ca.send({ t: 'room.prefab', prefab: 'office-8', x: 62, y: 2 });
  const batch = await cb.next('decor.batch');
  const first = batch.decor[0]!;
  ca.send({ t: 'decor.move', id: first.id, x: first.x + 16, y: first.y });
  const moved = await cb.next('decor', (m) => m.decor.id === first.id);
  expect(moved.decor.x).toBe(first.x + 16);
  ca.send({ t: 'decor.del', id: first.id });
  expect((await cb.next('decor.gone')).id).toBe(first.id);
});

it('places the bathroom with its stall partitions as interior walls', async () => {
  const { ca, cb, house } = await houseWithLand();
  ca.send({ t: 'room.prefab', prefab: 'bath', x: 62, y: 2 });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  const p = prefabById('bath')!;
  expect(lay.layout.walls).toHaveLength(p.walls.length);
  expect(p.walls.length).toBeGreaterThan(0);
  expect(await counts(house)).toMatchObject({ rooms: 1, walls: p.walls.length });
});

it('places the private suite: one room, its partition wall, one door and all its furniture', async () => {
  const { ca, cb, house } = await houseWithLand();
  ca.send({ t: 'room.prefab', prefab: 'private-suite', x: 62, y: 2 });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  const p = prefabById('private-suite')!;
  expect(lay.layout.walls).toHaveLength(p.walls.length);
  expect(lay.layout.doors).toHaveLength(p.doors.length);
  expect(await counts(house)).toMatchObject({
    rooms: 1,
    walls: p.walls.length,
    doors: p.doors.length,
    decor: p.pieces.length,
  });
});

it('refuses the whole thing when it does not fit: nothing is half placed', async () => {
  const { ca, house } = await houseWithLand();
  // off the land
  ca.send({ t: 'room.prefab', prefab: 'pantry', x: 20, y: 2 });
  expect(await reason(ca)).toBe('no_land');
  // partly off the land (the plot ends at x = 91)
  ca.send({ t: 'room.prefab', prefab: 'office-8', x: 80, y: 2 });
  expect(await reason(ca)).toBe('no_land');
  ca.send({ t: 'room.prefab', prefab: 'nope', x: 62, y: 2 });
  expect(await reason(ca)).toBe('bad_prefab');
  expect(await counts(house)).toEqual({ rooms: 0, walls: 0, doors: 0, decor: 0 });
  // a piece of the house's furniture inside the footprint
  ca.send({ t: 'decor.add', item: 'plant-office', x: 70 * TILE, y: 5 * TILE });
  await ca.next('decor');
  ca.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 2 });
  expect(await reason(ca)).toBe('has_decor');
  // over another room
  ca.send({ t: 'room.add', x: 76, y: 20, w: 8, h: 8 });
  await ca.next('layout', (m) => m.did === 'room');
  ca.send({ t: 'room.prefab', prefab: 'pantry', x: 76, y: 18 });
  expect(await reason(ca)).toBe('overlap');
  expect(await counts(house)).toEqual({ rooms: 1, walls: 0, doors: 0, decor: 1 });
});

it('respects the house furniture limit: the template is refused whole when it would go over', async () => {
  const { ca, house } = await houseWithLand();
  const p = prefabById('pantry')!;
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    for (let i = 0; i < MAX_DECOR - p.pieces.length + 1; i++)
      state.storage.sql.exec(
        "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('plant-office', 0, 16, 0, 0, 'x', 1)",
      );
  });
  ca.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 2 });
  expect(await reason(ca)).toBe('decor_limit');
  expect((await counts(house)).rooms).toBe(0);
  // one fewer is fine
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    state.storage.sql.exec('DELETE FROM decor WHERE id = (SELECT MIN(id) FROM decor)');
  });
  ca.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 2 });
  await ca.next('layout', (m) => m.did === 'prefab');
  expect((await counts(house)).decor).toBe(MAX_DECOR);
});

it('is for decorators only, and counts against the layout rate limit', async () => {
  const { a, ca, cb, b, house } = await houseWithLand();
  cb.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 2 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  expect((await counts(house)).rooms).toBe(0);
  // allowed once the owner lets them decorate
  await grant(a.cookie, house.id, b.uid, ['build']);
  await cb.next('mroles');
  cb.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 2 });
  await ca.next('layout', (m) => m.did === 'prefab');
  // the 20 per minute limit is shared with the rest of the builder
  await resetRate(house);
  for (let i = 0; i < 21; i++) {
    ca.send({ t: 'room.prefab', prefab: 'bath', x: 62, y: 2 });
    await sleep(5);
  }
  const err = await ca.next('error', (m) => m.code === 'rate_limited');
  expect(err.code).toBe('rate_limited');
  // all seven templates exist and every one can be placed on its own plot
  // (the compact-c mockup adds six smaller variants, named -c / -cl)
  expect(PREFABS.filter((p) => !/-cl?$/.test(p.id))).toHaveLength(19);
});

// ---- the whole office wing (PLANS) ----

const plan = planById('office-wing')!;
const planRooms = plan.rooms.map((r) => planRoom(r)!);
const planPieces = planRooms.reduce((n, q) => n + q.pieces.length, 0);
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

it('places the whole office wing in one step: land, corridors, 11 rooms, their doors and every piece of furniture', async () => {
  const { ca, cb, house } = await bareHouse();
  ca.send({ t: 'room.plan', plan: plan.id });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  expect(lay.layout.land.map(({ id: _id, ...r }) => r)).toEqual(plan.land);
  expect(lay.layout.corridors.map(({ id: _id, floor: _f, ...r }) => r)).toEqual(plan.corridors);
  expect(lay.layout.rooms.map((r) => `${r.name}@${r.x},${r.y}`)).toEqual(
    planRooms.map((q) => `${q.name}@${q.rect.x},${q.rect.y}`),
  );
  // 8 private rooms can have an owner; the office, pantry and bath cannot
  expect(lay.layout.rooms.filter((r) => r.priv)).toHaveLength(8);
  expect(lay.layout.doors).toHaveLength(11);
  const batch = await cb.next('decor.batch');
  expect(batch.decor).toHaveLength(planPieces);
  expect(await everything(house)).toEqual({
    land: plan.land.length,
    corridors: plan.corridors.length,
    rooms: 11,
    doors: 11,
    decor: planPieces,
  });
  // the owner sees the same
  await ca.next('decor.batch');
  // a second try is refused (everything is taken now) and changes nothing
  ca.send({ t: 'room.plan', plan: plan.id });
  expect(await reason(ca)).toBe('overlap');
  expect((await everything(house)).rooms).toBe(11);
});

it('refuses the whole plan when anything in the area is taken: nothing is half placed', async () => {
  const { ca, house } = await bareHouse();
  // land of the owner's own that cuts across the plan's first piece is fine (the plan adds the rest) ...
  ca.send({ t: 'land.add', x: 59, y: 14, w: 12, h: 14 });
  await ca.next('layout', (m) => m.did === 'land');
  // ... but a room of hers where the office goes is not
  await resetRate(house);
  ca.send({ t: 'room.add', x: 61, y: 14, w: 8, h: 8 });
  await ca.next('layout', (m) => m.did === 'room');
  const before = await everything(house);
  ca.send({ t: 'room.plan', plan: plan.id });
  expect(await reason(ca)).toBe('overlap');
  expect(await everything(house)).toEqual(before);
  ca.send({ t: 'room.plan', plan: 'nope' });
  expect(await reason(ca)).toBe('bad_prefab');
  expect(await everything(house)).toEqual(before);
});

it('refuses the plan whole when furniture stands on its land, and when the house is nearly out of furniture room', async () => {
  const { ca, house } = await bareHouse();
  // the whole land first (a user could have drawn the same plots), then a chair where the pantry goes
  for (const r of plan.land) {
    ca.send({ t: 'land.add', ...r });
    await ca.next('layout', (m) => m.did === 'land');
  }
  await resetRate(house);
  ca.send({ t: 'decor.add', item: 'plant-office', x: 86 * TILE, y: 16 * TILE });
  await ca.next('decor');
  ca.send({ t: 'room.plan', plan: plan.id });
  expect(await reason(ca)).toBe('has_decor');
  expect(await everything(house)).toMatchObject({ rooms: 0, corridors: 0, doors: 0, decor: 1 });
  // without that chair but with the furniture nearly full
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    state.storage.sql.exec('DELETE FROM decor');
    for (let i = 0; i < MAX_DECOR - planPieces + 1; i++)
      state.storage.sql.exec(
        "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('plant-office', 0, 16, 0, 0, 'x', 1)",
      );
  });
  ca.send({ t: 'room.plan', plan: plan.id });
  expect(await reason(ca)).toBe('decor_limit');
  expect(await everything(house)).toMatchObject({ rooms: 0, corridors: 0, doors: 0 });
  // land that is already there is used, not added twice
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    state.storage.sql.exec('DELETE FROM decor WHERE id = (SELECT MIN(id) FROM decor)');
  });
  ca.send({ t: 'room.plan', plan: plan.id });
  await ca.next('layout', (m) => m.did === 'prefab');
  expect(await everything(house)).toMatchObject({ land: plan.land.length, rooms: 11, decor: MAX_DECOR });
});

it('is for decorators only', async () => {
  const { cb, house } = await bareHouse();
  cb.send({ t: 'room.plan', plan: plan.id });
  expect((await cb.next('error')).code).toBe('not_allowed');
  expect(await everything(house)).toMatchObject({ land: 0, rooms: 0 });
});

it('takes the whole plan back in one step: rooms, furniture, doors, corridors and the land it added', async () => {
  const { ca, cb, house } = await bareHouse();
  ca.send({ t: 'room.plan', plan: plan.id });
  await cb.next('layout', (m) => m.did === 'prefab');
  await cb.next('decor.batch');
  ca.send({ t: 'room.unplan', plan: plan.id });
  const back = await cb.next('layout', (m) => m.did === 'room.del');
  expect(back.layout.rooms).toEqual([]);
  expect(back.layout.corridors).toEqual([]);
  expect(back.layout.land).toEqual([]);
  const gone = await cb.next('decor.batch', (m) => m.gone.length > 0);
  expect(gone.gone).toHaveLength(planPieces);
  expect(await everything(house)).toEqual({ land: 0, corridors: 0, rooms: 0, doors: 0, decor: 0 });
  // and it can be placed again
  await resetRate(house);
  ca.send({ t: 'room.plan', plan: plan.id });
  await cb.next('layout', (m) => m.did === 'prefab');
  expect((await everything(house)).rooms).toBe(11);
});

it('keeps the land that something else stands on, and refuses to take back a plan that is not there', async () => {
  const { ca, house } = await bareHouse();
  ca.send({ t: 'room.unplan', plan: plan.id });
  expect(await reason(ca)).toBe('missing');
  ca.send({ t: 'room.plan', plan: plan.id });
  await ca.next('layout', (m) => m.did === 'prefab');
  // a chair of the owner's own on the corridor: its plot must stay, the rest goes
  ca.send({ t: 'decor.add', item: 'plant-office', x: 70 * TILE, y: 23 * TILE });
  await ca.next('decor');
  await resetRate(house);
  ca.send({ t: 'room.unplan', plan: plan.id });
  await ca.next('layout', (m) => m.did === 'room.del');
  const left = await everything(house);
  expect(left).toMatchObject({ rooms: 0, corridors: 0, doors: 0, decor: 1, land: 1 });
});

it('places the plan again after all its rooms were deleted, without duplicate doors; undo brings a room and its doors back', async () => {
  const { ca, cb, house } = await bareHouse();
  ca.send({ t: 'room.plan', plan: plan.id });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  await cb.next('decor.batch');
  const rooms = lay.layout.rooms;
  expect(rooms).toHaveLength(11);
  const live = () =>
    runInDurableObject(stub(house), (_o: SpaceDO, state) => ({
      all: state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM doors').one().n,
      live: state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM doors WHERE gone_with IS NULL').one().n,
    }));
  // delete one room: its door is hidden with it, and undo brings the door back
  const first = rooms[0]!;
  await resetRate(house);
  ca.send({ t: 'room.del', id: first.id });
  const del = await cb.next('layout', (m) => m.did === 'room.del');
  expect(del.layout.doors!.length).toBeLessThan(11);
  expect((await live()).live).toBe(del.layout.doors!.length);
  await resetRate(house);
  ca.send({ t: 'room.undo', id: first.id });
  const back = await cb.next('layout', (m) => m.did === 'room.undo');
  expect(back.layout.doors).toHaveLength(11);
  // delete every room, then leave the doors behind as old houses have them
  for (const r of rooms) {
    await resetRate(house);
    ca.send({ t: 'room.del', id: r.id });
    await cb.next('layout', (m) => m.did === 'room.del');
  }
  expect((await live()).live).toBe(0);
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    state.storage.sql.exec('UPDATE doors SET gone_with = NULL');
  });
  expect((await live()).live).toBe(11);
  // placing the plan again works, and reuses the doors left behind
  await resetRate(house);
  ca.send({ t: 'room.plan', plan: plan.id });
  const again = await cb.next('layout', (m) => m.did === 'prefab');
  expect(again.layout.doors).toHaveLength(11);
  expect(again.layout.rooms).toHaveLength(11);
  expect((await live()).all).toBe(11);
});

it('drops orphan doors that fit no live wall when a room is placed: they never become holes in its walls', async () => {
  const { ca, cb, house } = await bareHouse();
  const p = prefabById('pantry')!;
  const own = prefabDoors(p, 62, 2);
  // old orphan doors: a spot on the pantry's north wall that is not its own door, and one far away
  const stray = { x: own[0]!.x === 62 ? 66 : 62, y: 2, w: 2, h: 1 };
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    for (const d of [stray, { x: 100, y: 100, w: 2, h: 1 }])
      state.storage.sql.exec("INSERT INTO doors(x, y, w, h, by, at) VALUES (?, ?, ?, ?, 'x', 1)", d.x, d.y, d.w, d.h);
  });
  ca.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await cb.next('layout', (m) => m.did === 'land');
  await resetRate(house);
  ca.send({ t: 'room.prefab', prefab: 'pantry', x: 62, y: 2 });
  const lay = await cb.next('layout', (m) => m.did === 'prefab');
  expect(lay.layout.doors!.map(({ id: _id, ...r }) => r)).toEqual(own);
  expect((await counts(house)).doors).toBe(own.length);
});
