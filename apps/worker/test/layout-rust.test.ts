import * as browser from '@tangwong/protocol';
import {
  type DeskPiece,
  EMPTY_LAYOUT,
  type Layout,
  MAX_DECOR,
  MAX_LAND_PLOTS,
  PLANS,
  planRoom,
  type TileRect,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import * as worker from '../src/layout-rust';

const rect = (x: number, y: number, w: number, h: number): TileRect => ({ x, y, w, h });
const room = (id: number, x: number, y: number) => ({ id, x, y, w: 24, h: 20, name: '', floor: 0, wall: 0 });
const large = 2 ** 38;

it('keeps the exact same connected IDs, deletion decisions and errors up to the plot limit', () => {
  expect(worker.connectedPlots([])).toEqual(browser.connectedPlots([]));
  const land = Array.from({ length: MAX_LAND_PLOTS }, (_, i) => ({ id: large + i, ...rect(59 + i * 2, 0, 2, 8) }));
  const layout: Layout = { ...EMPTY_LAYOUT, land };
  for (const p of land) {
    expect(worker.checkLandDel(layout, p.id, [])).toEqual(browser.checkLandDel(layout, p.id, []));
  }
  expect(worker.checkLandDel(layout, large - 1, [])).toEqual({ ok: false, reason: 'missing' });
  expect(worker.checkLandDel(layout, large, [{ x: 59 * 16, y: 1 }])).toEqual({ ok: false, reason: 'plot_busy' });
  for (const map of ['v1', 'v2'] as const) {
    for (const fuse of [undefined, true] as const) {
      const root = browser.houseRect({ map, fuse });
      const x = root.x + root.w;
      const y = root.y + root.h;
      for (const touch of [0, 1, 2, 3]) {
        const rows = [root, rect(x + 6, y, 3, 4), rect(x, y - touch, 6, 7), rect(x + 1, y + 7 - touch, 3, 4)];
        expect(worker.connectedPlots(rows)).toEqual(browser.connectedPlots(rows));
      }
    }
  }
});

it('matches the ordered sweep for clipped, overlapping, disjoint and full-width rows, even after scratch reuse', () => {
  const target = rect(-64, -64, 64, 64);
  const covers = [rect(-64, -61, 64, 1), rect(-60, -62, 7, 11), rect(-48, -60, 64, 3), rect(-63, -4, 16, 30)];
  const first = worker.tilesNotCovered(target, covers);
  const stripes = Array.from({ length: 32 }, (_, i) => rect(-64 + i * 2, -64, 1, 64));
  for (const blocked of [[], [target], stripes, [...stripes, ...covers], [rect(-1, -1, 1, 1)], [rect(0, 0, 1, 1)]]) {
    expect(worker.tilesNotCovered(target, blocked)).toEqual(browser.tilesNotCovered(target, blocked));
  }
  expect(first).toEqual(browser.tilesNotCovered(target, covers));
  let seed = 471;
  const next = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % max;
  };
  for (let n = 0; n <= MAX_LAND_PLOTS; n++) {
    const r = rect(next(6) - 3, next(10) - 5, next(64) + 1, next(64) + 1);
    const blocked = Array.from({ length: n }, () => rect(next(80) - 15, next(80) - 15, 1 + next(20), 1 + next(20)));
    expect(worker.tilesNotCovered(r, blocked)).toEqual(browser.tilesNotCovered(r, blocked));
  }
  expect(() => worker.tilesNotCovered(rect(0, 0, 65, 1), [])).toThrow(RangeError);
  expect(() => worker.tilesNotCovered(rect(32768, 0, 1, 1), [])).toThrow(RangeError);
});

it('places every whole plan and preserves refusal precedence on reused land and fused maps', () => {
  for (const plan of PLANS) {
    const home: Layout = { ...EMPTY_LAYOUT, map: plan.map };
    const op = { t: 'room.plan' as const, plan: plan.id };
    const land = browser.planLand(home, plan).map((r, id) => ({ ...r, id: id + 1 }));
    const start = planRoom(plan.rooms[0]!)!.rect;
    const blocked = [{ x: start.x * 16, y: start.y * 16 + 1 }];
    for (const layout of [home, { ...home, land }, { ...home, land: land.slice(0, 1) }]) {
      expect(worker.planLand(layout, plan)).toEqual(browser.planLand(layout, plan));
      for (const decor of [[], blocked]) {
        expect(worker.checkPlan(layout, decor, op, MAX_DECOR)).toEqual(browser.checkPlan(layout, decor, op, MAX_DECOR));
      }
    }
    const pieces = plan.rooms.flatMap((r) => planRoom(r)!.pieces);
    const matches = worker.deskTables(pieces);
    for (const p of pieces) expect(matches.get(p)).toBe(browser.deskTable(p, pieces));
  }
  const isolated: Layout = { ...EMPTY_LAYOUT, map: 'v2', land: [{ id: large, x: 37, y: 4, w: 8, h: 10 }] };
  expect(worker.checkPlan(isolated, [], { t: 'room.plan', plan: 'compact-c' }, MAX_DECOR)).toEqual({
    ok: false,
    reason: 'land_cut',
  });
});

it('joins parallel runs, cuts both directions and keeps surviving interior or outside doors in storage order', () => {
  const walls = [rect(-8, 0, 5, 1), rect(-1, 0, 9, 1), rect(0, -5, 1, 10), rect(-7, 1, 14, 1), rect(4, -2, 1, 8)].map(
    (r, i) => ({ ...r, id: large + i }),
  );
  const doors = [
    rect(-8, 0, 2, 1),
    rect(2, 0, 2, 1),
    rect(0, -3, 1, 2),
    rect(4, 2, 1, 2),
    rect(-1, -8, 2, 2),
    rect(0, -6, 2, 2),
    rect(13, -1, 1, 2),
  ].map((r, i) => ({ ...r, id: large + 100 + i }));
  const layout: Layout = { ...EMPTY_LAYOUT, rooms: [room(1, -10, -8)], walls, doors };
  for (const t of ['wall.add', 'wall.del'] as const) {
    for (let i = -9; i <= 10; i++) {
      for (const r of [rect(i, 0, 3, 1), rect(0, i, 1, 3), rect(i, 0, 1, 1), rect(4, i, 1, 1), rect(i, 0, 1, 4)]) {
        if (t === 'wall.add' && r.w === 1 && r.h === 1) continue;
        const op = { t, ...r };
        expect(worker.planWalls(layout, op)).toEqual(browser.planWalls(layout, op));
      }
    }
  }
  const op = { t: 'wall.add' as const, ...rect(-3, 0, 2, 1) };
  expect(worker.planWalls(EMPTY_LAYOUT, op)).toEqual(browser.planWalls(EMPTY_LAYOUT, op));
  // Interior doors need support from both tiles. Exterior doors remain untouched.
  expect(worker.planWalls(layout, { t: 'wall.del', ...rect(0, 0, 1, 1) })).toEqual(
    browser.planWalls(layout, { t: 'wall.del', ...rect(0, 0, 1, 1) }),
  );
});

it('matches the first table by object reference, including flipped chairs, stretched tables and fractional edges', () => {
  expect(worker.deskTables([]).size).toBe(0);
  expect(worker.deskTables([{ item: 'office-chair', x: 0, y: 0 }]).size).toBe(0);
  const items = ['office-chair', 'office-chair-2', 'office-chair-table', 'armchair'];
  for (const item of items)
    for (const turn of [-1, 0, 1, 2, 3, 8])
      for (const flip of [false, true]) {
        const chair = { item, x: -5.5, y: -40, turn, flip };
        const rows: DeskPiece[] = [chair, { item: 'side-table', x: -5, y: -18 }];
        for (const [x, y] of [
          [-5, -77],
          [-5, -12],
          [-43, -40],
          [12.5, -40],
          [3, -23],
          [0, -61],
        ] as const) {
          rows.push({ item: 'table', x, y, w: 96, h: 80 }, { item: 'table', x, y }, { item: 'table-lamp', x, y });
        }
        expect(worker.deskTables(rows).get(chair)).toBe(browser.deskTable(chair, rows));
      }
  const all = Array.from({ length: MAX_DECOR }, (_, i) => ({
    item: ['office-chair', 'desk-plain', 'desk-books', 'desk-wide-white', 'plant'][i % 5]!,
    x: Math.floor(i / 5) * 48,
    y: i % 5 === 0 ? -21 : 0,
  }));
  const matches = worker.deskTables(all);
  expect(matches.size).toBe(Math.floor(MAX_DECOR / 5));
  for (const p of all) expect(matches.get(p)).toBe(browser.deskTable(p, all));
});
