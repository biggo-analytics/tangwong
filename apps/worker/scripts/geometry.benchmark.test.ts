import * as web from '@tangwong/protocol';
import { EMPTY_LAYOUT, type Layout, MAX_DECOR, TILE } from '@tangwong/protocol';
import { it } from 'vitest';
import * as worker from '../src/layout-rust';
import { compare, type Probe } from './compare';

const plots = Array.from({ length: 48 }, (_, i) => ({
  id: i + 1,
  x: (i % 8) * 6,
  y: -8 * (1 + Math.floor(i / 8)),
  w: 6,
  h: 8,
}));
const room = { id: 1, x: 0, y: -48, w: 24, h: 20, name: '', floor: 0, wall: 0 };
const layout: Layout = { ...EMPTY_LAYOUT, map: 'v2', land: plots, rooms: [room] };
const furniture = Array.from({ length: MAX_DECOR }, (_, i) => ({
  x: (i % 32) * TILE,
  y: -(1 + Math.floor(i / 32)) * TILE,
}));

it('measures placement and occupied-room changes on land split into 48 plots', () => {
  const target = { ...room, x: 24 };
  const corridor = { x: 4, y: -46, w: 32, h: 2 };
  const plot = { x: 48, y: -8, w: 8, h: 8 };
  const checks = (
    api: Pick<typeof worker, 'checkRoom' | 'checkRoomEdit' | 'checkRoomMove' | 'checkLand' | 'checkCorridor'>,
  ): Record<string, Probe> => ({
    'room add': () => +api.checkRoom(layout, target, furniture).ok,
    'room move': (i) => +api.checkRoomMove(layout, 1, 24, -48 + (i % 8), furniture).ok,
    'room edit': (i) => +api.checkRoomEdit(layout, 1, { ...room, w: 24 - (i % 8) }, furniture).ok,
    'corridor clearance': () => +api.checkCorridor(layout, corridor, furniture).ok,
    'land join': () => +api.checkLand(layout, plot).ok,
  });
  const a = checks(web),
    b = checks(worker);
  for (const name of Object.keys(a)) compare(name, 1000, a[name]!, b[name]!);
});

it('includes the full door, orphan and wall adapters on a divided floor', () => {
  const rooms = Array.from({ length: 4 }, (_, i) => ({
    ...room,
    id: i + 1,
    x: (i % 2) * 24,
    y: -48 + Math.floor(i / 2) * 24,
  }));
  const walls = rooms.flatMap((q) =>
    Array.from({ length: 10 }, (_, i) => ({ id: 10 * q.id + i, x: q.x + 1, y: q.y + i + 2, w: 22, h: 1 })),
  );
  const doors = walls.filter((w) => w.id % 2 === 0).map((w) => ({ ...w, x: w.x + 4, w: 2 }));
  const plan = {
    ...layout,
    rooms,
    walls,
    doors,
    corridors: rooms.map((q) => ({ id: q.id, x: q.x + 2, y: q.y + 19, w: 2, h: 4, floor: 0 })),
  };
  const candidate = { x: 1, y: -33, w: 20, h: 1 };
  const wall =
    (check: typeof worker.checkWall): Probe =>
    () =>
      +check(plan, candidate, furniture).ok;
  const del =
    (check: typeof worker.checkWallDel): Probe =>
    (i) =>
      +check(plan, walls[i % walls.length]!).ok;
  const tap =
    (check: typeof worker.toggleDoor): Probe =>
    (i) =>
      +check(plan, 1 + (i % 22), -46).ok;
  compare('wall addition with decor', 500, wall(web.checkWall), wall(worker.checkWall));
  compare('wall erasure hit', 2000, del(web.checkWallDel), del(worker.checkWallDel));
  compare('door toggle', 60, tap(web.toggleDoor), tap(worker.toggleDoor));
  compare(
    'orphan sweep',
    60,
    () => web.orphanDoors(plan).length,
    () => worker.orphanDoors(plan).length,
  );
});

it('includes the complete client and server prefab and plan checks', () => {
  const home: Layout = { ...EMPTY_LAYOUT, map: 'v2' };
  const plan = { t: 'room.plan' as const, plan: 'office-wing' };
  const single = { t: 'room.prefab' as const, prefab: 'office-8', x: 24, y: -48 };
  const whole =
    (check: typeof worker.checkPlan): Probe =>
    () =>
      +check(home, [], plan, MAX_DECOR).ok;
  const one =
    (check: typeof worker.checkPrefab): Probe =>
    () =>
      +check(layout, [], single, MAX_DECOR).ok;
  compare('office template', 50, one(web.checkPrefab), one(worker.checkPrefab));
  compare('complete v2 office plan', 12, whole(web.checkPlan), whole(worker.checkPlan));
});

it('includes packing and scanning a full stretched desk top', () => {
  const surface = web.deskSurface({ item: 'desk-plain', x: 0, y: 160, w: 240, h: 160 });
  const others = Array.from({ length: web.DESK_MAX_ITEMS }, (_, i) => ({
    x: 2 + 10 * (i % 20),
    base: 120 + Math.floor(i / 20) * 7,
    w: 9,
  }));
  const place =
    (check: typeof worker.deskPlace): Probe =>
    (i) =>
      +(check(surface, { x: 3 + (i % 220), base: 120 + (i % 10), w: 12 }, others) === 'ok');
  compare('desk item placement', 5000, place(web.deskPlace), place(worker.deskPlace));
});
