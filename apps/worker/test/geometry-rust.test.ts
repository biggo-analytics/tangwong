import * as web from '@tangwong/protocol';
import { type Anchor, EMPTY_LAYOUT, type Layout, MAX_DECOR, TILE, type TileRect } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import * as worker from '../src/layout-rust';

const r = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const id = 2 ** 40;
const rows = (rs: TileRect[]) => rs.map((q, i) => ({ ...q, id: id + i }));
const room = (i: number, x: number, y: number) => ({ ...r(x, y, 8, 8), id: id + i, name: '', floor: 0, wall: 0 });
const base: Layout = {
  ...EMPTY_LAYOUT,
  land: rows([r(-20, -36, 20, 36), r(0, -36, 20, 36)]),
  rooms: [room(0, -4, -20)],
};
const foot = (x: number, y: number): Anchor => ({ x: x * TILE, y: y * TILE + 1 });

it('preserves corridor limits and split plot coverage', () => {
  const limits: Layout = { ...base, land: rows([r(-64, -64, 64, 64), r(0, -64, 64, 64)]) };
  for (const layout of [base, limits, EMPTY_LAYOUT, { ...EMPTY_LAYOUT, map: 'v2', fuse: true } as Layout]) {
    for (const q of [
      r(59, 27, 4, 4),
      r(59, 26, 4, 4),
      r(30, 2, 4, 4),
      r(0, -8, 8, 8),
      r(-65, 12, 2, 2),
      r(-21, -8, 3, 4),
      r(0, 0, 65, 2),
      r(0, 0, 1, 1),
      r(0.5, 0, 4, 4),
      r(254, 1, 2, 2),
      r(-20, -36, 32, 2),
    ]) {
      for (const wide of [true, false])
        expect(worker.checkCorridor(layout, q, [], wide)).toEqual(web.checkCorridor(layout, q, [], wide));
    }
  }
  const wide = r(-20, -36, 32, 4);
  expect(worker.checkCorridor(base, wide, [], true)).toEqual({ ok: true });
  expect(worker.checkCorridor(base, wide, [foot(11, -33)], true)).toEqual({ ok: false, reason: 'has_decor' });
  expect(worker.checkCorridor({ ...base, land: base.land.slice(1) }, wide, [], true)).toEqual({
    ok: false,
    reason: 'no_land',
  });
});

it('respects v1/v2 shared columns, corners, stacked rooms, face land and furniture', () => {
  for (const map of ['v1', 'v2'] as const) {
    const layout = { ...base, map };
    for (let x = -13; x <= 5; x++)
      for (let y = -30; y <= -10; y++) {
        const q = r(x, y, 8, 8);
        const decor = (x + y) % 5 === 0 ? [foot(x + 3, y + 8)] : [];
        expect(worker.checkRoom(layout, q, decor)).toEqual(web.checkRoom(layout, q, decor));
      }
    for (const q of [
      r(-4, -20, 8, 8),
      r(-20, -36, 24, 20),
      r(0, -9, 9, 9),
      r(0, -9, 9, 10),
      r(1, 1, 6, 5),
      r(-2, -25, 24, 19),
      r(-2, -25, 25, 19),
      r(0.1, 0, 10, 10),
    ]) {
      expect(worker.checkRoom(layout, q, [], id)).toEqual(web.checkRoom(layout, q, [], id));
    }
  }
});

it('distinguishes carried and trapped pieces, old walls and the first refusal during edits', () => {
  const inside = foot(1, -14),
    face = foot(8, -12),
    outside = foot(7, -17);
  const edge = { x: 3 * TILE - 0.1, y: -12 * TILE };
  for (const walls of [undefined, rows([r(-3, -18, 6, 1), r(-4, -19, 4, 1)])]) {
    const layout = { ...base, walls };
    for (const q of [
      r(-4, -20, 7, 8),
      r(4, -20, 8, 8),
      r(-3, -22, 9, 9),
      r(-4, -20, 8, 8),
      r(1, 1, 2, 2),
      r(1.5, 2, 10, 10),
    ]) {
      for (const decor of [
        [],
        [inside],
        [face, outside],
        [outside, face],
        [edge],
        [foot(-3, -20)],
        Array.from({ length: MAX_DECOR }, (_, i) => foot(i % 9, -9)),
      ]) {
        expect(worker.checkRoomEdit(layout, id, q, decor)).toEqual(web.checkRoomEdit(layout, id, q, decor));
        expect(worker.checkRoomMove(layout, id, q.x, q.y, decor)).toEqual(
          web.checkRoomMove(layout, id, q.x, q.y, decor),
        );
      }
    }
  }
  expect(worker.checkRoomEdit(base, 1, r(0, 0, 1, 1), [])).toEqual({ ok: false, reason: 'missing' });
  expect(worker.checkRoomMove(base, 1, 0, 0, [])).toEqual({ ok: false, reason: 'missing' });
});

it('checks wall direction, partial coverage, single-tile erasure and limits in order', () => {
  const walls = rows([r(-3, -18, 2, 1), r(-1, -18, 4, 1), r(-1, -18, 1, 4)]);
  for (const layout of [
    base,
    { ...base, walls },
    { ...base, walls: Array.from({ length: web.MAX_WALLS }, (_, i) => ({ ...walls[i % 3]!, id: i + 1 })) },
  ]) {
    for (const q of [
      r(-3, -18, 6, 1),
      r(-1, -18, 1, 5),
      r(-1, -18, 1, 4),
      r(0, -17, 2, 1),
      r(-1, -18, 1, 1),
      r(0, 0, 2, 2),
      r(1, 1, 25, 1),
      r(0, 0, 2, 1),
    ]) {
      for (const decor of [[], [foot(-1, -18)]])
        expect(worker.checkWall(layout, q, decor)).toEqual(web.checkWall(layout, q, decor));
      for (const t of ['wall.add', 'wall.del'] as const) {
        const op = { t, ...q };
        const validation = t === 'wall.add' ? web.checkWall(layout, q, []) : web.checkWallDel(layout, q);
        const expected = validation.ok ? { ok: true, plan: web.planWalls(layout, op) } : validation;
        expect(worker.checkedWalls(layout, op, [])).toEqual(expected);
      }
    }
  }
});

it('matches every doorway tap including widened openings, shared walls, former rooms and crossings', () => {
  const rooms = [room(0, -4, -20), room(1, 3, -19), room(2, -4, -13)];
  const walls = rows([r(-3, -18, 3, 1), r(0, -18, 3, 1), r(1, -18, 1, 5)]);
  const doors = rows([
    r(-3, -20, 2, 2),
    r(-1, -18, 2, 1),
    r(1, -16, 1, 2),
    r(3, -16, 1, 2),
    r(-3, -13, 2, 2),
    r(-4, -14, 1, 2),
    r(1, -19, 2, 2),
    r(20, 20, 2, 1),
    r(0, -18, 1, 2),
  ]);
  const corridors = rows([
    r(-4, -24, 2, 4),
    r(2, -24, 2, 4),
    r(-8, -18, 4, 2),
    r(-1, -16, 4, 4),
    r(-3, -20, 6, 2),
    r(9, -15, 6, 2),
  ]).map((c) => ({ ...c, floor: 0 }));
  for (const layout of [
    { ...EMPTY_LAYOUT, rooms, walls, doors, map: 'v2' as const, corridors },
    { ...EMPTY_LAYOUT, rooms, walls, doors },
    { ...EMPTY_LAYOUT, rooms, doors, map: 'v2' as const, corridors },
  ]) {
    expect(worker.orphanDoors(layout)).toEqual(web.orphanDoors(layout));
    for (const q of rooms) {
      for (const also of [[], [id + 1]])
        expect(worker.doorsGoingWith(layout, q, also)).toEqual(web.doorsGoingWith(layout, q, also));
    }
    for (let y = -21; y <= -6; y++)
      for (let x = -5; x <= 11; x++) {
        expect(worker.toggleDoor(layout, x, y)).toEqual(web.toggleDoor(layout, x, y));
      }
  }
}, 20000);

it('checks every single template and a reused plan with old corridors and orphan doors', () => {
  const layout = { ...base, rooms: [], doors: rows([r(-12, -24, 2, 2)]) };
  for (const p of web.PREFABS) {
    const op = { t: 'room.prefab' as const, prefab: p.id, x: -12, y: -24 };
    for (const max of [0, MAX_DECOR])
      expect(worker.checkPrefab(layout, [], op, max)).toEqual(web.checkPrefab(layout, [], op, max));
  }
  for (const plan of web.PLANS) {
    const op = { t: 'room.plan' as const, plan: plan.id };
    const prior = {
      ...EMPTY_LAYOUT,
      map: plan.map,
      land: rows(plan.land),
      corridors: rows(plan.corridors).map((c) => ({ ...c, floor: 0 })),
      doors: layout.doors,
    };
    expect(worker.checkPlan(prior, [], op, MAX_DECOR)).toEqual(web.checkPlan(prior, [], op, MAX_DECOR));
  }
}, 20000);

it('resolves loose pieces to the first matching desk, even on overlapping or stretched tables', () => {
  const first = { id, item: 'office-chair', x: 0, y: -21 };
  const second = { ...first, id: id + 1, x: 50 };
  const left = { id: id + 2, item: 'desk-plain', x: -1.25, y: 0, w: 120, h: 120 };
  const right = { ...left, id: id + 3, x: 50 };
  const surface = web.deskSurface(left);
  for (const x of [surface.x0 - 3.01, surface.x0 - 3, 0, 10, 50, 66, 110, 160, 300]) {
    for (const y of [
      surface.baseMin - 2.01,
      surface.baseMin - 2,
      -50,
      -20,
      surface.baseMax,
      surface.baseMax + 2,
      surface.baseMax + 2.01,
    ]) {
      const piece = { id: id + 4, item: 'monitor-white', x, y };
      const items = [first, second, left, right, piece];
      const ref = items.find((c) => web.isDeskItem(c.item) && web.onDeskTop(c, items).includes(piece));
      expect(worker.looseDeskChair(piece, items)).toBe(ref);
      if (ref) {
        const table = web.deskTable(ref, items);
        expect(web.onDeskTop(ref, items, table)).toEqual(web.onDeskTop(ref, items));
      }
    }
  }
  const assigned = { id: id + 5, item: 'monitor-white', x: 20, y: -16, desk: id + 1 };
  expect(worker.looseDeskChair<web.DeskPiece>(assigned, [first, second, left, right, assigned])).toBeUndefined();
  const wing = web.planById('office-wing', 'v2')!;
  const items = wing.rooms.flatMap((q) => web.planRoom(q)!.pieces).map((p, i) => ({ ...p, id: id + i }));
  for (const piece of items) {
    const ref = items.find((c) => web.isDeskItem(c.item) && web.onDeskTop(c, items).includes(piece));
    expect(worker.looseDeskChair(piece, items)).toBe(ref);
  }
});
