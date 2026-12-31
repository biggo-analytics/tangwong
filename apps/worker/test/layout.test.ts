import { env, runInDurableObject } from 'cloudflare:test';
import { LEGACY_BY, MAX_DECOR, type PeerInfo, type SpaceServerMsg, STYLE_MAX, UNDO_MS } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { canHear, type SpaceDO } from '../src/space-do';
import {
  connect,
  dropMeetRoomsSchema,
  dropThreadsSchema,
  grant,
  inviteAndJoin,
  newHouse,
  setSchemaBefore,
  signup,
} from './helpers';

type M = SpaceServerMsg;

async function twoInHouse() {
  const a = await signup('เจ้าของ');
  const b = await signup('สมาชิก');
  const house = await newHouse(a.cookie, 'บ้านสร้างห้อง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  return { a, b, house, ca, cb, wa };
}

const reason = async (c: Awaited<ReturnType<typeof connect<M>>>) => {
  const e = await c.next('error', (m) => m.code === 'layout_invalid');
  return e.reason;
};

it('builds land, a room and a corridor; members without the flag are refused; welcome carries the layout', async () => {
  const { ca, cb, house, a, b } = await twoInHouse();
  ca.send({ t: 'land.add', x: -8, y: 0, w: 8, h: 10 });
  const l1 = await cb.next('layout');
  expect(l1.did).toBe('land');
  expect(l1.layout.land).toEqual([{ id: 1, x: -8, y: 0, w: 8, h: 10 }]);
  // a plot must touch land that is there
  ca.send({ t: 'land.add', x: -40, y: 0, w: 8, h: 8 });
  expect(await reason(ca)).toBe('not_connected');
  // at least 2 × 2
  ca.send({ t: 'land.add', x: -20, y: 0, w: 1, h: 8 });
  expect(await reason(ca)).toBe('too_small');
  // not over the first house
  ca.send({ t: 'land.add', x: -4, y: 0, w: 8, h: 8 });
  expect(await reason(ca)).toBe('overlap');
  // second plot above the first: any rectangle, here 12 × 8
  ca.send({ t: 'land.add', x: -12, y: -8, w: 12, h: 8 });
  await cb.next('layout', (m) => m.layout.land.length === 2);

  ca.send({ t: 'room.add', x: -8, y: 0, w: 8, h: 8, floor: 2, wall: 1, name: 'ห้องนั่งเล่น' });
  const r1 = await cb.next('layout', (m) => m.did === 'room');
  expect(r1.layout.rooms).toEqual([{ id: 1, name: 'ห้องนั่งเล่น', x: -8, y: 0, w: 8, h: 8, floor: 2, wall: 1 }]);
  ca.send({ t: 'room.add', x: -8, y: 0, w: 8, h: 8 });
  expect(await reason(ca)).toBe('overlap');
  ca.send({ t: 'room.add', x: -8, y: -8, w: 4, h: 4 });
  expect(await reason(ca)).toBe('too_small');
  ca.send({ t: 'room.add', x: -14, y: -8, w: 8, h: 8 });
  expect(await reason(ca)).toBe('no_land');
  // corridor: 2 wide, straight (it may also run into a room, see the door test)
  ca.send({ t: 'corridor.add', x: -8, y: -3, w: 3, h: 3 });
  expect(await reason(ca)).toBe('bad_size');
  ca.send({ t: 'corridor.add', x: -8, y: -12, w: 2, h: 6 });
  expect(await reason(ca)).toBe('no_land');
  ca.send({ t: 'corridor.add', x: -4, y: -6, w: 2, h: 6 });
  const c1 = await cb.next('layout', (m) => m.did === 'corridor');
  expect(c1.layout.corridors).toEqual([{ id: 1, x: -4, y: -6, w: 2, h: 6, floor: 0 }]);

  // a member without the permission cannot build
  cb.send({ t: 'land.add', x: 59, y: 0, w: 8, h: 8 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  // ...until the owner gives them a role that may build
  await grant(a.cookie, house.id, b.uid, ['build']);
  await cb.next('mroles');
  cb.send({ t: 'land.add', x: 59, y: 0, w: 8, h: 8 });
  await ca.next('layout', (m) => m.layout.land.length === 3);

  // late joiners get everything in welcome
  const fresh = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await fresh.next('welcome');
  expect(w.layout?.land).toHaveLength(3);
  expect(w.layout?.rooms).toHaveLength(1);
  expect(w.layout?.corridors).toHaveLength(1);
  expect(w.layout?.ver).toBeGreaterThan(3);
});

it('deletes a room with its furniture, undo brings both back; corridors stay', async () => {
  const { ca, cb, house, a } = await twoInHouse();
  ca.send({ t: 'land.add', x: 59, y: 0, w: 16, h: 16 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 60, y: 1, w: 8, h: 8 });
  const added = await cb.next('layout', (m) => m.did === 'room');
  const room = added.layout.rooms[0]!;
  // furniture in the room (x, y in px: tile 62, 5 → foot at y = 6 * 16)
  ca.send({ t: 'decor.add', item: 'sofa-1', x: 62 * 16, y: 6 * 16 });
  const sofa = (await cb.next('decor')).decor;
  // furniture outside stays
  ca.send({ t: 'decor.add', item: 'lamp-1', x: 70 * 16, y: 12 * 16 });
  await cb.next('decor');
  // cannot build a room over furniture
  ca.send({ t: 'room.add', x: 69, y: 8, w: 6, h: 6 });
  expect(await reason(ca)).toBe('has_decor');
  ca.send({ t: 'corridor.add', x: 68, y: 4, w: 4, h: 2 });
  await cb.next('layout', (m) => m.did === 'corridor');

  ca.send({ t: 'room.del', id: room.id });
  const del = await cb.next('layout', (m) => m.did === 'room.del');
  expect(del.layout.rooms).toEqual([]);
  expect(del.layout.corridors).toHaveLength(1);
  const hide = await cb.next('decor.batch');
  expect(hide.gone).toEqual([sofa.id]);

  // hidden furniture cannot be touched and is not in a new welcome
  ca.send({ t: 'decor.del', id: sofa.id });
  expect((await ca.next('error', (m) => m.code === 'no_decor')).code).toBe('no_decor');
  const fresh = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await fresh.next('welcome');
  expect(w.decor?.filter((d) => d.by !== LEGACY_BY).map((d) => d.item)).toEqual(['lamp-1']);
  expect(w.layout?.rooms).toEqual([]);
  expect(w.layout?.land).toHaveLength(1);

  ca.send({ t: 'room.undo', id: room.id });
  const back = await cb.next('layout', (m) => m.did === 'room.undo');
  expect(back.layout.rooms.map((r) => r.id)).toEqual([room.id]);
  const shown = await cb.next('decor.batch', (m) => m.decor.length > 0);
  expect(shown.decor.map((d) => d.id)).toEqual([sofa.id]);

  // not deleted: nothing to undo
  ca.send({ t: 'room.undo', id: room.id });
  expect(await reason(ca)).toBe('missing');

  // after the window it is gone for good
  ca.send({ t: 'room.del', id: room.id });
  await cb.next('layout', (m) => m.did === 'room.del');
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) => {
    state.storage.sql.exec('UPDATE rooms SET deleted_at = deleted_at - 90000000 WHERE id = ?', room.id);
  });
  ca.send({ t: 'room.undo', id: room.id });
  expect(await reason(ca)).toBe('expired');
});

it('lists the deleted rooms that can still come back, for whoever may build', async () => {
  const { ca, cb, house } = await twoInHouse();
  const sql = <T>(q: string, ...args: number[]) =>
    runInDurableObject(
      env.SPACE.get(env.SPACE.idFromName(house.id)),
      (_o: SpaceDO, state) => state.storage.sql.exec<Record<string, never>>(q, ...args).toArray() as T[],
    );
  const gone = async () => {
    ca.send({ t: 'room.gone' });
    return (await ca.next('rooms.gone')).rooms;
  };
  ca.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 16 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 60, y: 1, w: 8, h: 8, name: 'ห้องทำงาน' });
  await cb.next('layout', (m) => m.did === 'room');
  ca.send({ t: 'room.add', x: 72, y: 1, w: 8, h: 8 });
  const [work, plain] = (await cb.next('layout', (m) => m.did === 'room')).layout.rooms;
  ca.send({ t: 'decor.add', item: 'sofa-1', x: 62 * 16, y: 6 * 16 });
  await cb.next('decor');
  expect(await gone()).toEqual([]);

  for (const r of [work!, plain!]) {
    ca.send({ t: 'room.del', id: r.id });
    await cb.next('layout', (m) => m.did === 'room.del');
  }
  // the last one first, each with the end of its day and the number of pieces that come with it
  const rows = await sql<{ id: number; deleted_at: number }>('SELECT id, deleted_at FROM rooms');
  const until = (id: number) => rows.find((r) => r.id === id)!.deleted_at + UNDO_MS;
  expect(await gone()).toEqual([
    { ...plain, pieces: 0, until: until(plain!.id) },
    { ...work, pieces: 1, until: until(work!.id) },
  ]);
  cb.send({ t: 'room.gone' });
  expect((await cb.next('error')).code).toBe('not_allowed');

  // a minute past its day a room is off the list; a minute before the end it still comes back, furniture and all
  await sql('UPDATE rooms SET deleted_at = deleted_at - ? WHERE id = ?', UNDO_MS + 60_000, plain!.id);
  await sql('UPDATE rooms SET deleted_at = deleted_at - ? WHERE id = ?', UNDO_MS - 60_000, work!.id);
  expect((await gone()).map((r) => r.id)).toEqual([work!.id]);
  ca.send({ t: 'room.undo', id: work!.id });
  expect((await cb.next('layout', (m) => m.did === 'room.undo')).layout.rooms).toEqual([work]);
  expect((await cb.next('decor.batch', (m) => m.decor.length > 0)).decor.map((d) => d.item)).toEqual(['sofa-1']);
  expect(await gone()).toEqual([]);
});

it('a deleted room stays out while the house has no room for its furniture', async () => {
  const { ca, cb, house } = await twoInHouse();
  const fill = (upTo: number) =>
    runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) => {
      const live = () =>
        state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM decor WHERE gone_with IS NULL').one().n;
      for (let n = live(); n < upTo; n++)
        state.storage.sql.exec(
          "INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES ('plant-office', 0, 16, 0, 0, 'x', 1)",
        );
      for (let n = live(); n > upTo; n--)
        state.storage.sql.exec("DELETE FROM decor WHERE id = (SELECT MAX(id) FROM decor WHERE by = 'x')");
    });
  ca.send({ t: 'land.add', x: 59, y: 0, w: 16, h: 16 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 60, y: 1, w: 8, h: 8 });
  const room = (await cb.next('layout', (m) => m.did === 'room')).layout.rooms[0]!;
  ca.send({ t: 'decor.add', item: 'sofa-1', x: 62 * 16, y: 6 * 16 });
  await cb.next('decor');
  ca.send({ t: 'room.del', id: room.id });
  await cb.next('layout', (m) => m.did === 'room.del');
  // filled up meanwhile: the sofa would be one piece too many
  await fill(MAX_DECOR);
  ca.send({ t: 'room.undo', id: room.id });
  expect(await reason(ca)).toBe('decor_limit');
  await fill(MAX_DECOR - 1);
  ca.send({ t: 'room.undo', id: room.id });
  expect((await cb.next('layout', (m) => m.did === 'room.undo')).layout.rooms).toEqual([room]);
});

it('every built room is a private voice zone', () => {
  const p = (zone: string, x: number): PeerInfo => ({ zone, x, y: 0 }) as PeerInfo;
  expect(canHear(p('rm3', 0), p('rm3', 500))).toBe(true);
  expect(canHear(p('rm3', 0), p('yard', 10))).toBe(false);
  expect(canHear(p('yard', 0), p('rm3', 10))).toBe(false);
  expect(canHear(p('rm3', 0), p('rm4', 10))).toBe(false);
  expect(canHear(p('yard', 0), p('yard', 100))).toBe(true);
  expect(canHear(p('yard', 0), p('under', 300))).toBe(false);
});

it('doors: a corridor into a room opens the wall by itself; the ประตู tool opens and closes one by hand', async () => {
  const { ca, cb, house, a } = await twoInHouse();
  ca.send({ t: 'land.add', x: 59, y: 0, w: 16, h: 16 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 62, y: 2, w: 8, h: 8 });
  await cb.next('layout', (m) => m.did === 'room');
  // a corridor that runs into the room: allowed
  ca.send({ t: 'corridor.add', x: 59, y: 6, w: 8, h: 2 });
  const c = await cb.next('layout', (m) => m.did === 'corridor');
  expect(c.layout.corridors).toHaveLength(1);
  // the wall it crosses is already open, a hand door there is refused
  ca.send({ t: 'door.toggle', x: 62, y: 6 });
  expect(await reason(ca)).toBe('door_exists');
  // corners and ground are not walls
  ca.send({ t: 'door.toggle', x: 62, y: 2 });
  expect(await reason(ca)).toBe('not_wall');
  ca.send({ t: 'door.toggle', x: 70, y: 14 });
  expect(await reason(ca)).toBe('not_wall');
  // open one by hand in the face, close it again
  ca.send({ t: 'door.toggle', x: 65, y: 2 });
  const open = await cb.next('layout', (m) => m.did === 'door');
  expect(open.layout.doors).toEqual([{ id: 1, x: 65, y: 2, w: 2, h: 2 }]);
  const fresh = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  expect((await fresh.next('welcome')).layout?.doors).toHaveLength(1);
  ca.send({ t: 'door.toggle', x: 66, y: 3 });
  const closed = await cb.next('layout', (m) => m.did === 'door' && m.layout.doors?.length === 0);
  expect(closed.layout.doors).toEqual([]);
  // a member without the flag cannot
  cb.send({ t: 'door.toggle', x: 65, y: 2 });
  expect((await cb.next('error')).code).toBe('not_allowed');
});

it('phase 2: resize a room, move it with its furniture in one step, delete empty land', async () => {
  const { ca, cb, house, a } = await twoInHouse();
  ca.send({ t: 'land.add', x: 59, y: 0, w: 20, h: 20 });
  await cb.next('layout', (m) => m.did === 'land');
  ca.send({ t: 'land.add', x: 79, y: 0, w: 8, h: 8 });
  await cb.next('layout', (m) => m.layout.land.length === 2);
  ca.send({ t: 'room.add', x: 60, y: 2, w: 10, h: 8, name: 'เดิม' });
  const room = (await cb.next('layout', (m) => m.did === 'room')).layout.rooms[0]!;
  // a sofa, a stretched table and a tree stand in the room; one more tree stands outside
  ca.send({ t: 'decor.add', item: 'sofa-1', x: 63 * 16, y: 6 * 16 });
  const sofa = (await cb.next('decor')).decor;
  ca.send({ t: 'decor.add', item: 'table-1', x: 65 * 16, y: 8 * 16, w: 60, h: 40 });
  const table = (await cb.next('decor')).decor;
  ca.send({ t: 'decor.add', item: 'palm', x: 70 * 16 + 4, y: 14 * 16 });
  await cb.next('decor');

  // rename and restyle without moving a wall
  ca.send({ t: 'room.edit', id: room.id, x: 60, y: 2, w: 10, h: 8, name: 'ใหม่', floor: 3, wall: 2 });
  expect((await cb.next('layout', (m) => m.did === 'room.edit')).layout.rooms[0]).toMatchObject({
    name: 'ใหม่',
    floor: 3,
    wall: 2,
  });
  // grow to the right and down: fine; growing over the tree outside is not; shrinking over the sofa is not
  ca.send({ t: 'room.edit', id: room.id, x: 60, y: 2, w: 12, h: 9 });
  expect((await cb.next('layout', (m) => m.did === 'room.edit')).layout.rooms[0]).toMatchObject({
    w: 12,
    h: 9,
    name: 'ใหม่',
  });
  ca.send({ t: 'room.edit', id: room.id, x: 60, y: 2, w: 12, h: 13 });
  expect(await reason(ca)).toBe('has_decor');
  ca.send({ t: 'room.edit', id: room.id, x: 60, y: 2, w: 6, h: 9 });
  expect(await reason(ca)).toBe('has_decor');
  ca.send({ t: 'room.edit', id: room.id, x: 60, y: 2, w: 12, h: 5 });
  expect(await reason(ca)).toBe('too_small');
  ca.send({ t: 'room.edit', id: room.id, x: 60, y: 2, w: 12, h: 9 });
  await cb.next('layout', (m) => m.did === 'room.edit');

  // 3 right and 2 down would stand the tree outside on the room's tall south face: refused, as room.add refuses it
  ca.send({ t: 'room.move', id: room.id, x: 63, y: 4 });
  expect(await reason(ca)).toBe('no_face');
  // move it 3 tiles right and 1 up: the sofa and the table go along, size and time kept; the tree outside stays
  ca.send({ t: 'room.move', id: room.id, x: 63, y: 1 });
  const moved = await cb.next('layout', (m) => m.did === 'room.move');
  expect(moved.layout.rooms[0]).toMatchObject({ x: 63, y: 1 });
  const batch = await cb.next('decor.batch');
  expect(batch.decor.map((d) => d.id).sort()).toEqual([sofa.id, table.id].sort());
  const t2 = batch.decor.find((d) => d.id === table.id)!;
  expect(t2).toMatchObject({ x: table.x + 48, y: table.y - 16, w: 60, h: 40, at: table.at });
  expect(batch.decor.find((d) => d.id === sofa.id)).toMatchObject({ x: sofa.x + 48, y: sofa.y - 16, at: sofa.at });
  // a late joiner sees the moved layout and furniture
  const fresh = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const w = await fresh.next('welcome');
  expect(w.layout?.rooms[0]).toMatchObject({ x: 63, y: 1 });
  expect(w.decor?.find((d) => d.id === sofa.id)).toMatchObject({ x: sofa.x + 48, y: sofa.y - 16 });
  // moving onto the tree is refused, and so is leaving the land
  ca.send({ t: 'room.move', id: room.id, x: 63, y: 7 });
  expect(await reason(ca)).toBe('has_decor');
  ca.send({ t: 'room.move', id: room.id, x: 80, y: 4 });
  expect(await reason(ca)).toBe('no_land');

  // land: the plot with the room cannot go; the empty end plot can
  ca.send({ t: 'land.del', id: 1 });
  expect(await reason(ca)).toBe('plot_busy');
  ca.send({ t: 'land.del', id: 2 });
  expect((await cb.next('layout', (m) => m.did === 'land.del')).layout.land).toHaveLength(1);
  ca.send({ t: 'land.del', id: 2 });
  expect(await reason(ca)).toBe('missing');

  // members without the flag cannot do any of it
  cb.send({ t: 'room.move', id: room.id, x: 62, y: 4 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  cb.send({ t: 'room.edit', id: room.id, x: 63, y: 4, w: 12, h: 9 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  cb.send({ t: 'land.del', id: 1 });
  expect((await cb.next('error')).code).toBe('not_allowed');
});

it('interior walls: draw, merge, erase, doors, permission, move, delete and undo with the room', async () => {
  const { ca, cb, house, a } = await twoInHouse();
  ca.send({ t: 'land.add', x: 59, y: 0, w: 24, h: 16 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 60, y: 1, w: 14, h: 12 });
  const room = (await cb.next('layout', (m) => m.did === 'room')).layout.rooms[0]!;
  // floor is x 61..72, y 3..10
  const wallsOf = (m: Extract<M, { t: 'layout' }>) =>
    m.layout.walls?.map(({ x, y, w, h }) => [x, y, w, h]).sort((p, q) => p[0]! - q[0]! || p[1]! - q[1]!);

  // (one person may change the layout 20 times a minute: start the count again)
  const reset = () =>
    runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (o: SpaceDO) => {
      (o as unknown as { layoutRate: Map<string, unknown> }).layoutRate.clear();
    });
  ca.send({ t: 'wall.add', x: 63, y: 6, w: 4, h: 1 });
  const w1 = await cb.next('layout', (m) => m.did === 'wall');
  expect(w1.layout.walls).toEqual([{ id: 1, x: 63, y: 6, w: 4, h: 1 }]);
  // a line that continues it is merged into one wall
  ca.send({ t: 'wall.add', x: 67, y: 6, w: 3, h: 1 });
  expect(wallsOf(await cb.next('layout', (m) => m.did === 'wall' && m.layout.ver > w1.layout.ver))).toEqual([
    [63, 6, 7, 1],
  ]);
  // an L: a vertical wall that meets it
  ca.send({ t: 'wall.add', x: 66, y: 3, w: 1, h: 6 });
  const l3 = await cb.next('layout', (m) => m.layout.walls?.length === 2);
  expect(wallsOf(l3)).toEqual([
    [63, 6, 7, 1],
    [66, 3, 1, 6],
  ]);

  await reset();
  await new Promise((ok) => setTimeout(ok, 1100)); // and the per-second message limit
  // refused: on the room wall, outside the room, too short, crooked, too long, nothing new
  ca.send({ t: 'wall.add', x: 60, y: 6, w: 4, h: 1 });
  expect(await reason(ca)).toBe('not_inside');
  ca.send({ t: 'wall.add', x: 75, y: 6, w: 4, h: 1 });
  expect(await reason(ca)).toBe('not_inside');
  ca.send({ t: 'wall.add', x: 63, y: 8, w: 1, h: 1 });
  expect(await reason(ca)).toBe('too_small');
  ca.send({ t: 'wall.add', x: 63, y: 8, w: 3, h: 2 });
  expect(await reason(ca)).toBe('bad_size');
  ca.send({ t: 'wall.add', x: 64, y: 6, w: 3, h: 1 });
  expect(await reason(ca)).toBe('overlap');
  // furniture in the way
  ca.send({ t: 'decor.add', item: 'sofa-1', x: 70 * 16, y: 9 * 16 });
  await cb.next('decor');
  ca.send({ t: 'wall.add', x: 70, y: 7, w: 1, h: 3 });
  expect(await reason(ca)).toBe('has_decor');

  // a member without the flag cannot draw or erase
  cb.send({ t: 'wall.add', x: 63, y: 9, w: 3, h: 1 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  cb.send({ t: 'wall.del', x: 63, y: 6, w: 1, h: 1 });
  expect((await cb.next('error')).code).toBe('not_allowed');

  // a door in the horizontal wall, and a wall that is not there
  ca.send({ t: 'door.toggle', x: 64, y: 6 });
  expect((await cb.next('layout', (m) => m.did === 'door')).layout.doors).toEqual([{ id: 1, x: 64, y: 6, w: 2, h: 1 }]);
  ca.send({ t: 'door.toggle', x: 64, y: 8 });
  expect(await reason(ca)).toBe('not_wall');
  // erasing a tile under the door removes the door with the wall around it; here erase far from it: door stays
  ca.send({ t: 'wall.del', x: 69, y: 6, w: 1, h: 1 });
  const e1 = await cb.next('layout', (m) => m.did === 'wall.del');
  expect(wallsOf(e1)).toEqual([
    [63, 6, 6, 1],
    [66, 3, 1, 6],
  ]);
  expect(e1.layout.doors).toHaveLength(1);
  ca.send({ t: 'wall.del', x: 5, y: 5, w: 1, h: 1 });
  expect(await reason(ca)).toBe('missing');
  ca.send({ t: 'wall.del', x: 64, y: 6, w: 1, h: 1 });
  const e2 = await cb.next('layout', (m) => m.did === 'wall.del');
  expect(e2.layout.doors).toEqual([]);

  await reset();
  await new Promise((ok) => setTimeout(ok, 1100)); // and the per-second message limit
  // moving the room takes its walls along (and the door stays on its wall)
  ca.send({ t: 'door.toggle', x: 67, y: 6 });
  await cb.next('layout', (m) => m.did === 'door');
  ca.send({ t: 'room.move', id: room.id, x: 62, y: 2 });
  await cb.next('layout', (m) => m.did === 'room.move');
  const moved = await cb.next('decor.batch');
  expect(moved.decor).toHaveLength(1);
  const fresh = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wl = (await fresh.next('welcome')).layout!;
  expect(wl.walls?.map(({ x, y, w, h }) => [x, y, w, h]).sort((p, q) => p[0]! - q[0]!)).toEqual([
    [67, 7, 4, 1],
    [68, 4, 1, 6],
  ]);
  expect(wl.doors).toEqual([{ id: 2, x: 69, y: 7, w: 2, h: 1 }]);

  // shrinking the room over a wall is refused
  ca.send({ t: 'room.edit', id: room.id, x: 62, y: 2, w: 8, h: 12 });
  expect(await reason(ca)).toBe('has_wall');

  // delete the room: its walls are hidden, undo brings them back
  ca.send({ t: 'room.del', id: room.id });
  const del = await cb.next('layout', (m) => m.did === 'room.del');
  expect(del.layout.walls).toEqual([]);
  ca.send({ t: 'room.undo', id: room.id });
  const back = await cb.next('layout', (m) => m.did === 'room.undo');
  expect(back.layout.walls).toHaveLength(2);
});

it('layout changes are rate limited per person', async () => {
  const { ca, cb } = await twoInHouse();
  ca.send({ t: 'land.add', x: 59, y: 0, w: 16, h: 16 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 60, y: 1, w: 10, h: 8 });
  await cb.next('layout', (m) => m.did === 'room');
  for (let i = 0; i < 25; i++) ca.send({ t: 'wall.add', x: 62, y: 4 + (i % 2), w: 3, h: 1 });
  await ca.next('error', (m) => m.code === 'rate_limited');
});

it('a house from before interior walls gets the table by migration and keeps what it had', async () => {
  const { ca, cb, house } = await twoInHouse();
  ca.send({ t: 'land.add', x: 59, y: 0, w: 16, h: 16 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 60, y: 1, w: 10, h: 8 });
  await cb.next('layout', (m) => m.did === 'room');
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (o: SpaceDO, state) => {
    state.storage.sql.exec('DROP TABLE walls');
    // the room ownership and desk migrations came after the walls one: take them back too, so all of them run again
    state.storage.sql.exec('DROP TABLE desks');
    state.storage.sql.exec('DROP TABLE desk_sit');
    state.storage.sql.exec('DROP TABLE room_pass');
    for (const t of ['reactions', 'pins', 'saved', 'marks']) state.storage.sql.exec(`DROP TABLE ${t}`);
    dropThreadsSchema(state.storage.sql);
    // (the meeting rooms step, the newest, goes first: it adds a column to rooms too)
    dropMeetRoomsSchema(state.storage.sql);
    for (const col of ['priv', 'owner', 'locked', 'plate'])
      state.storage.sql.exec(`ALTER TABLE rooms DROP COLUMN ${col}`);
    // ... and the desk top column, the newest step
    state.storage.sql.exec('ALTER TABLE decor DROP COLUMN desk');
    // ... and the door gone_with column
    state.storage.sql.exec('ALTER TABLE doors DROP COLUMN gone_with');
    // ... and the soft delete columns of decor
    for (const col of ['gone_at', 'gone_by', 'gone_batch', 'tbl'])
      state.storage.sql.exec(`ALTER TABLE decor DROP COLUMN ${col}`);
    const before = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").one().v;
    setSchemaBefore(state.storage.sql, 'interiorWalls');
    (o as unknown as { migrate(): void }).migrate();
    expect(state.storage.sql.exec("SELECT v FROM kv WHERE k = 'schema'").one().v).toBe(before);
    expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM walls').one().n).toBe(0);
  });
  ca.send({ t: 'wall.add', x: 62, y: 5, w: 5, h: 1 });
  const w = await cb.next('layout', (m) => m.did === 'wall');
  expect(w.layout.rooms).toHaveLength(1);
  expect(w.layout.walls).toHaveLength(1);
});

it('keeps a floor or wall style past the old limit of 31, and refuses one past the limit', async () => {
  const { ca, cb } = await twoInHouse();
  ca.send({ t: 'land.add', x: 59, y: 0, w: 30, h: 20 });
  await cb.next('layout');
  ca.send({ t: 'room.add', x: 60, y: 1, w: 8, h: 8, floor: 40, wall: 33 });
  const made = await cb.next('layout', (m) => m.did === 'room');
  expect(made.layout.rooms[0]).toMatchObject({ floor: 40, wall: 33 });
  ca.send({ t: 'room.edit', id: 1, x: 60, y: 1, w: 8, h: 8, floor: STYLE_MAX, wall: STYLE_MAX });
  const edited = await cb.next('layout', (m) => m.layout.rooms[0]?.floor === STYLE_MAX);
  expect(edited.layout.rooms[0]?.wall).toBe(STYLE_MAX);
  ca.send({ t: 'room.add', x: 70, y: 1, w: 8, h: 8, floor: STYLE_MAX + 1 });
  expect((await ca.next('error')).code).toBe('bad_message');
});

it('paints and erases land with the brush: stored as rectangles, checked tile by tile, one change for everyone', async () => {
  const { ca, cb } = await twoInHouse();
  ca.send({ t: 'land.add', x: -8, y: 0, w: 8, h: 8 });
  await cb.next('layout', (m) => m.layout.land.length === 1);
  // paint a one-tile strip and a block that continue the first plot: they join it where they line up
  ca.send({
    t: 'land.paint',
    add: [
      [-9, 0],
      [-9, 1],
      [-9, 2],
      [-10, 0],
      [-10, 1],
      [-10, 2],
    ],
  });
  const painted = await cb.next('layout', (m) => m.did === 'land' && m.layout.land.length > 1);
  const tiles = painted.layout.land.reduce((n, p) => n + p.w * p.h, 0);
  expect(tiles).toBe(64 + 6);
  // tiles that touch nothing are refused whole, and nothing was stored
  ca.send({ t: 'land.paint', add: [[-30, 0]] });
  expect(await reason(ca)).toBe('not_connected');
  // erasing a tile that cuts the land in two is refused
  ca.send({
    t: 'land.paint',
    del: [
      [-4, 0],
      [-4, 1],
      [-4, 2],
      [-4, 3],
      [-4, 4],
      [-4, 5],
      [-4, 6],
      [-4, 7],
    ],
  });
  expect(await reason(ca)).toBe('would_split');
  // a room on the land keeps its tiles
  ca.send({ t: 'room.add', x: -8, y: 0, w: 8, h: 6 });
  await cb.next('layout', (m) => m.did === 'room');
  ca.send({ t: 'land.paint', del: [[-5, 3]] });
  expect(await reason(ca)).toBe('plot_busy');
  // erasing the painted tiles gives the 64 back
  ca.send({
    t: 'land.paint',
    del: [
      [-9, 0],
      [-9, 1],
      [-9, 2],
      [-10, 0],
      [-10, 1],
      [-10, 2],
    ],
  });
  const erased = await cb.next(
    'layout',
    (m) => m.did === 'land' && m.layout.land.reduce((n, p) => n + p.w * p.h, 0) === 64,
  );
  expect(erased.layout.land.length).toBe(1);
});
