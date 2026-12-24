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
  const checks = (
    api: Pick<typeof worker, 'checkRoom' | 'checkRoomEdit' | 'checkRoomMove' | 'checkCorridor'>,
  ): Record<string, Probe> => ({
    'room add': () => +api.checkRoom(layout, target, furniture).ok,
    'room move': (i) => +api.checkRoomMove(layout, 1, 24, -48 + (i % 8), furniture).ok,
    'room edit': (i) => +api.checkRoomEdit(layout, 1, { ...room, w: 24 - (i % 8) }, furniture).ok,
    'corridor clearance': () => +api.checkCorridor(layout, corridor, furniture).ok,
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
  const cuts = walls.map((w) => ({ ...w, t: 'wall.del' as const, w: 1, x: w.x + 4 }));
  // The Worker checks for a hit as part of the actual cut. Include the full
  // validated plan on both sides rather than timing two independent scans.
  const del =
    (compiled: boolean): Probe =>
    (i) => {
      const op = cuts[i % cuts.length]!;
      const result = compiled
        ? worker.checkedWalls(plan, op, [])
        : web.checkWallDel(plan, op).ok
          ? ({ ok: true, plan: web.planWalls(plan, op) } as const)
          : ({ ok: false } as const);
      if (!result.ok) throw Error('Expected a wall to remove');
      const p = result.plan;
      return p.remove.length + p.insert.length + (p.dropDoors[0] ?? 0);
    };
  const tap =
    (check: typeof worker.toggleDoor): Probe =>
    (i) =>
      +check(plan, 1 + (i % 22), -46).ok;
  compare('wall addition with decor', 500, wall(web.checkWall), wall(worker.checkWall));
  compare('wall erasure validation + cut + door support', 500, del(false), del(true));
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

it('compares locating a loose item, finding the supporting desk and checking the move', () => {
  const wing = web.planById('office-wing', 'v2')!;
  const rows = wing.rooms.flatMap((q) => web.planRoom(q)!.pieces).map((p, i) => ({ ...p, id: i + 1 }));
  const reference = (piece: (typeof rows)[number]) =>
    rows.find((c) => web.isDeskItem(c.item) && web.onDeskTop(c, rows).includes(piece));
  const pieces = rows.filter((p) => web.deskTopWidth(p.item) !== undefined && reference(p));
  if (!pieces.length) throw Error('Expected furnished desks');
  // The old Worker scanned every desk's loose contents, then found the table
  // again. The new one batches chair matching and reuses the selected table.
  // Both finish with the shared TS overlap rule for at most 40 desk items.
  const move =
    (compiled: boolean): Probe =>
    (i) => {
      const piece = pieces[i % pieces.length]!;
      const chair = compiled ? worker.looseDeskChair(piece, rows) : reference(piece);
      if (!chair) throw Error('No desk for piece');
      const table = web.deskTable(chair, compiled ? rows : rows.filter((r) => r.id !== chair.id));
      if (!table) throw Error('No table for chair');
      const others = web
        .onDeskTop(chair, rows, compiled ? table : undefined)
        .filter((p) => p.id !== piece.id)
        .map((p) => ({ x: p.x, base: p.y, w: web.deskTopWidth(p.item) ?? 0 }));
      const check = web.deskPlace(
        web.deskSurface(table),
        { x: piece.x + (i % 6), base: piece.y, w: web.deskTopWidth(piece.item)! },
        others,
      );
      return chair.id * 3 + (check === 'ok' ? 1 : check === 'off_desk' ? 2 : 0);
    };
  compare('loose office item lookup + placement (batched matching, shared overlap)', 500, move(false), move(true));
});
