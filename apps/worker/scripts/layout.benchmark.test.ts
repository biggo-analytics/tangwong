import * as browser from '@tangwong/protocol';
import {
  type DeskPiece,
  deskTable,
  EMPTY_LAYOUT,
  isOfficeChair,
  type Layout,
  MAX_LAND_PLOTS,
  PLANS,
  planRoom,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import * as worker from '../src/layout-rust';
import { compare, type Probe } from './compare';

it('compares deletion checks on a fully extended chain of plots', () => {
  const layout: Layout = {
    ...EMPTY_LAYOUT,
    land: Array.from({ length: MAX_LAND_PLOTS }, (_, i) => ({ id: i + 1, x: 59 + i * 3, y: 0, w: 3, h: 8 })),
  };
  const probe =
    (del: typeof worker.checkLandDel): Probe =>
    (i) =>
      Number(del(layout, 1 + (i % MAX_LAND_PLOTS), []).ok);
  compare('connected land after deletion (64 plots)', 2000, probe(browser.checkLandDel), probe(worker.checkLandDel));
});

it('compares complete plot subtraction for a compact office over earlier land', () => {
  const plan = PLANS.find((p) => p.id === 'compact-b')!;
  const layout: Layout = {
    ...EMPTY_LAYOUT,
    map: 'v2',
    land: Array.from({ length: 32 }, (_, i) => ({
      id: i + 1,
      x: (i % 8) * 6,
      y: -6 * (1 + Math.floor(i / 8)),
      w: 6,
      h: 6,
    })),
  };
  expect(worker.planLand(layout, plan)).toEqual(browser.planLand(layout, plan));
  const probe =
    (place: typeof worker.planLand): Probe =>
    () =>
      place(layout, plan).reduce((area, p) => area + p.w * p.h, 0);
  compare('reused land in a 48x60 office (32 plots)', 300, probe(browser.planLand), probe(worker.planLand));
});

it('compares interior wall cuts with door support across a large layout', () => {
  const rooms = Array.from({ length: 16 }, (_, id) => ({
    id: id + 1,
    x: 60 + (id % 4) * 24,
    y: Math.floor(id / 4) * 22,
    w: 24,
    h: 20,
    name: '',
    floor: 0,
    wall: 0,
  }));
  const walls = rooms.flatMap((r) =>
    Array.from({ length: 10 }, (_, i) => ({
      id: r.id * 10 + i,
      x: r.x + 1,
      y: r.y + 2 + i,
      w: 22,
      h: 1,
    })),
  );
  const doors = walls.filter((w) => w.id % 2 === 0).map((w) => ({ ...w, x: w.x + 8, w: 2 }));
  const layout: Layout = { ...EMPTY_LAYOUT, rooms, walls, doors };
  const cuts = doors.map((d) => ({ ...d, t: 'wall.del' as const, w: 1 }));
  expect(worker.planWalls(layout, cuts[0]!)).toEqual(browser.planWalls(layout, cuts[0]!));
  const probe =
    (cut: typeof worker.planWalls): Probe =>
    (i) => {
      const result = cut(layout, cuts[i % cuts.length]!);
      return result.insert.length + (result.dropDoors[0] ?? 0);
    };
  compare('cut an interior wall (160 walls, 80 doors)', 300, probe(browser.planWalls), probe(worker.planWalls));
});

it('compares the office furniture scan with the original per-chair lookup', () => {
  const plan = PLANS.find((p) => p.id === 'office-wing' && p.map === 'v2')!;
  const pieces: DeskPiece[] = plan.rooms.flatMap((r) => planRoom(r)!.pieces);
  const count = (): number => pieces.filter((p) => isOfficeChair(p.item) && deskTable(p, pieces)).length;
  expect(count()).toBeGreaterThan(0);
  compare('match desks in the v2 office wing', 500, count, () => worker.deskTables(pieces).size);
});
