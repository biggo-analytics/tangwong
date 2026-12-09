import { env, runInDurableObject } from 'cloudflare:test';
import { derive, type Layout, planById, planRoom, type SpaceServerMsg, TILE } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { type Client, clearLegacy, connect, newHouse, signup } from './helpers';

type M = SpaceServerMsg;
type C = Client<M>;

// Rooms of a map v2 house may share a wall. Deleting or moving one must leave its neighbour's wall whole: the doors in the shared
// wall go with it (and come back with an undo), what stands on the shared wall line stays with the neighbour.

const stub = (house: { id: string }) => env.SPACE.get(env.SPACE.idFromName(house.id));
const resetRate = (house: { id: string }) =>
  runInDurableObject(stub(house), (o: SpaceDO) => {
    (o as unknown as { layoutRate: Map<string, unknown> }).layoutRate.clear();
  });
const reason = async (c: C) => (await c.next('error', (m) => m.code === 'layout_invalid')).reason;
const sql = (house: { id: string }, q: string, ...args: (string | number)[]) =>
  runInDurableObject(stub(house), (_o: SpaceDO, state) =>
    state.storage.sql.exec<Record<string, SqlStorageValue>>(q, ...args).toArray(),
  );

/** A new map v2 house without its wing, with a plot above its top edge and an owner who is connected. */
async function bare() {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านผนังร่วม', 'v2');
  await clearLegacy(house);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  ca.send({ t: 'room.unplan', plan: 'office-wing' });
  await ca.next('layout', (m) => m.did === 'room.del');
  await resetRate(house);
  ca.send({ t: 'land.add', x: 0, y: -30, w: 40, h: 30 });
  const lay = await ca.next('layout', (m) => m.did === 'land');
  expect(lay.layout.map).toBe('v2');
  return { a, house, ca };
}
const add = async (ca: C, x: number, y: number, w = 8, h = 8) => {
  ca.send({ t: 'room.add', x, y, w, h });
  const l = await ca.next('layout', (m) => m.did === 'room' && m.layout.rooms.some((r) => r.x === x && r.y === y));
  return l.layout.rooms.find((r) => r.x === x && r.y === y)!;
};
const door = async (ca: C, x: number, y: number) => {
  ca.send({ t: 'door.toggle', x, y });
  return (await ca.next('layout', (m) => m.did === 'door')).layout;
};
const wallsOf = (l: Layout, roomId: number) =>
  new Set(
    derive(l)
      .walls.filter((w) => w.room === roomId)
      .map((w) => `${w.tx},${w.ty}`),
  );
const decorAt = async (house: { id: string }) =>
  (await sql(house, 'SELECT id, item, x, y, gone_with FROM decor ORDER BY id')) as unknown as {
    id: number;
    item: string;
    x: number;
    y: number;
    gone_with: number | null;
  }[];
const doors = (house: { id: string }) =>
  sql(house, 'SELECT id, x, y, w, h, gone_with FROM doors ORDER BY id') as unknown as Promise<
    { id: number; x: number; y: number; w: number; h: number; gone_with: number | null }[]
  >;

it('deleting a room hides the doorway it shares with its neighbour, the neighbour keeps its own doors and the furniture on the shared wall; undo brings it all back', async () => {
  const { house, ca } = await bare();
  const A = await add(ca, 2, -28);
  const B = await add(ca, 9, -28);
  // a doorway in the shared column (x 9), and one in A's own west wall (x 2)
  let lay = await door(ca, 9, -24);
  expect(lay.doors).toHaveLength(1);
  await resetRate(house);
  lay = await door(ca, 2, -24);
  expect(lay.doors).toHaveLength(2);
  // furniture: one on the shared wall line, one on B's floor
  ca.send({ t: 'decor.add', item: 'plant-office', x: 9 * TILE + 4, y: -22 * TILE });
  const onLine = (await ca.next('decor')).decor;
  ca.send({ t: 'decor.add', item: 'plant-office', x: 12 * TILE, y: -22 * TILE });
  const onFloor = (await ca.next('decor')).decor;
  await resetRate(house);

  ca.send({ t: 'room.del', id: B.id });
  const del = (await ca.next('layout', (m) => m.did === 'room.del')).layout;
  // the shared doorway is gone from the layout, A's own doorway stays
  expect(del.doors).toEqual([expect.objectContaining({ x: 2, y: -24 })]);
  expect(derive(del).holes.has('9,-24')).toBe(false);
  // A's wall is whole: every wall tile it has on its own, none missing at the shared column
  const alone = { ...del, doors: [{ id: 99, x: 2, y: -24, w: 1, h: 2 }] };
  expect(wallsOf(del, A.id)).toEqual(wallsOf(alone, A.id));
  for (let ty = -28; ty < -20; ty++) expect(wallsOf(del, A.id).has(`9,${ty}`)).toBe(true);
  // B's floor piece is hidden with it; the piece on the shared line is not
  const hidden = await decorAt(house);
  expect(hidden.find((d) => d.id === onFloor.id)?.gone_with).toBe(B.id);
  expect(hidden.find((d) => d.id === onLine.id)?.gone_with).toBeNull();
  expect((await doors(house)).map((d) => [d.x, d.gone_with])).toEqual([
    [9, B.id],
    [2, null],
  ]);

  await resetRate(house);
  // (a piece left on the shared wall line is in the way of the undo, with the usual reason; once it is gone the room comes back)
  ca.send({ t: 'room.undo', id: B.id });
  expect(await reason(ca)).toBe('has_decor');
  ca.send({ t: 'decor.del', id: onLine.id });
  await ca.next('decor.gone');
  await resetRate(house);
  ca.send({ t: 'room.undo', id: B.id });
  const back = (await ca.next('layout', (m) => m.did === 'room.undo')).layout;
  expect(back.doors).toHaveLength(2);
  expect(derive(back).holes.has('9,-24')).toBe(true);
  expect((await decorAt(house)).find((d) => d.id === onFloor.id)?.gone_with).toBeNull();
});

it('deleting the upper room of a stacked pair closes the doorway in the lower room north wall', async () => {
  const { house, ca } = await bare();
  const up = await add(ca, 2, -28);
  const low = await add(ca, 2, -21);
  // the doorway: 2 wide, in the lower room's north wall (rows -21 and -20), which is the upper room's bottom wall
  const lay = await door(ca, 5, -21);
  expect(lay.doors).toEqual([expect.objectContaining({ x: expect.any(Number), y: -21, w: 2, h: 2 })]);
  await resetRate(house);
  ca.send({ t: 'room.del', id: up.id });
  const del = (await ca.next('layout', (m) => m.did === 'room.del')).layout;
  expect(del.doors).toEqual([]);
  expect(derive(del).holes.size).toBe(0);
  expect(wallsOf(del, low.id).size).toBe(wallsOf({ ...del, rooms: [low], doors: [] }, low.id).size);
  await resetRate(house);
  ca.send({ t: 'room.undo', id: up.id });
  expect((await ca.next('layout', (m) => m.did === 'room.undo')).layout.doors).toHaveLength(1);
});

it('moving a room away takes the doorway it shared along (side by side), and closes it in the neighbour (stacked); the furniture on the shared line stays', async () => {
  const { house, ca } = await bare();
  const A = await add(ca, 2, -28);
  const B = await add(ca, 9, -28);
  await door(ca, 9, -24);
  await resetRate(house);
  ca.send({ t: 'decor.add', item: 'plant-office', x: 9 * TILE + 4, y: -22 * TILE });
  const onLine = (await ca.next('decor')).decor;
  ca.send({ t: 'decor.add', item: 'plant-office', x: 12 * TILE, y: -22 * TILE });
  const onFloor = (await ca.next('decor')).decor;
  ca.send({ t: 'room.move', id: B.id, x: 20, y: -28 });
  const moved = (await ca.next('layout', (m) => m.did === 'room.move')).layout;
  // the doorway moved with B (it is B's wall now), and A's wall is whole
  expect(moved.doors).toEqual([expect.objectContaining({ x: 20, y: -24 })]);
  expect(derive(moved).holes.has('9,-24')).toBe(false);
  expect(wallsOf(moved, A.id)).toEqual(wallsOf({ ...moved, rooms: [A], doors: [] }, A.id));
  const rows = await decorAt(house);
  expect(rows.find((d) => d.id === onFloor.id)?.x).toBe(12 * TILE + 11 * TILE);
  expect(rows.find((d) => d.id === onLine.id)?.x).toBe(9 * TILE + 4);
});

it('moving the upper room of a stacked pair away closes the doorway in the lower room north wall (it cannot follow)', async () => {
  const { house, ca } = await bare();
  const up = await add(ca, 2, -28);
  const low = await add(ca, 2, -21);
  expect((await door(ca, 5, -21)).doors).toHaveLength(1);
  await resetRate(house);
  ca.send({ t: 'room.move', id: up.id, x: 20, y: -28 });
  const moved = (await ca.next('layout', (m) => m.did === 'room.move')).layout;
  expect(moved.doors).toEqual([]);
  expect(derive(moved).holes.size).toBe(0);
  expect(wallsOf(moved, low.id)).toEqual(wallsOf({ ...moved, rooms: [low] }, low.id));
});

it('taking back a plan keeps a room someone built against it whole: the shared doorway goes, the furniture on the shared wall stays', async () => {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านแผนผัง', 'v2');
  await clearLegacy(house);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  ca.send({ t: 'room.unplan', plan: 'office-wing' });
  await ca.next('layout', (m) => m.did === 'room.del');
  await resetRate(house);
  const plan = planById('compact-c', 'v2')!;
  ca.send({ t: 'room.plan', plan: plan.id });
  await ca.next('layout', (m) => m.did === 'prefab');
  await ca.next('decor.batch');
  // a private room of the plan, in the east column; a room of the owner's own against its east wall, on new land
  const east = planRoom(plan.rooms.find((r) => r.x === 29 && r.prefab === 'private-c')!)!.rect;
  await resetRate(house);
  ca.send({ t: 'land.add', x: 37, y: east.y - 2, w: 12, h: east.h + 6 });
  await ca.next('layout', (m) => m.did === 'land' && m.layout.land.length > 1);
  const D = await add(ca, east.x + east.w - 1, east.y, 8, east.h);
  const midY = east.y + 4;
  const lay = await door(ca, D.x, midY);
  const shared = lay.doors?.find((q) => q.x === D.x && q.y <= midY && midY < q.y + q.h);
  expect(shared).toBeTruthy();
  ca.send({ t: 'decor.add', item: 'plant-office', x: D.x * TILE + 4, y: (east.y + 3) * TILE });
  const onLine = (await ca.next('decor')).decor;
  await resetRate(house);
  ca.send({ t: 'room.unplan', plan: plan.id });
  const gone = (await ca.next('layout', (m) => m.did === 'room.del')).layout;
  expect(gone.rooms.map((r) => r.id)).toEqual([D.id]);
  expect(gone.doors?.some((q) => q.x === D.x && q.y === shared!.y)).toBeFalsy();
  expect(derive(gone).holes.has(`${D.x},${midY}`)).toBe(false);
  // the room stays whole: all its wall tiles, and the piece on its wall line is still there
  expect(wallsOf(gone, D.id)).toEqual(wallsOf({ ...gone, doors: [] }, D.id));
  expect((await decorAt(house)).find((d) => d.id === onLine.id)?.gone_with).toBeNull();
  // the land it stands on cannot be taken away
  const plots = gone.land.filter((p) => p.x >= 37);
  expect(plots.length).toBeGreaterThan(0);
  ca.send({ t: 'land.del', id: plots[0]!.id });
  expect(await reason(ca)).toBe('plot_busy');
});

it('the hand door tool on a wall two rooms share refuses a doorway that would cut the neighbour corner, and takes the shared one away from either side', async () => {
  const { house, ca } = await bare();
  await add(ca, 2, -28);
  // the neighbour starts 2 rows lower: rows -26 and -25 of the shared column are its north wall
  await add(ca, 9, -26);
  ca.send({ t: 'door.toggle', x: 9, y: -25 });
  expect(await reason(ca)).toBe('not_wall');
  await resetRate(house);
  const lay = await door(ca, 9, -24);
  expect(lay.doors).toEqual([expect.objectContaining({ x: 9, y: -24, w: 1, h: 2 })]);
  // both rooms see the doorway as theirs; tapping it again removes it
  const again = await door(ca, 9, -23);
  expect(again.doors).toHaveLength(0);
});
