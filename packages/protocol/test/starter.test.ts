import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  checkPlan,
  DEFAULT_STARTER,
  derive,
  EMPTY_LAYOUT,
  type Layout,
  MAX_DECOR,
  planById,
  planOffset,
  planRoom,
  planSeats,
  planSize,
  plansOf,
  STARTERS,
  StarterSchema,
  shiftPlan,
  spawnOf,
  starterPlan,
  TILE,
} from '../src';

const MAPS = ['v2', 'v3'] as const;
/** The house once the plan is placed on a bare map (the plan's own land, corridors, rooms with their doors). */
const placed = (id: (typeof STARTERS)[number], map: (typeof MAPS)[number]): Layout => {
  const bare: Layout = { ...EMPTY_LAYOUT, map };
  const plan = starterPlan(id, map);
  const rooms = plan.rooms.map((r) => planRoom(r)!);
  let n = 0;
  return {
    ...bare,
    ...(plan.fuse ? { fuse: true } : {}),
    land: plan.land.map((r) => ({ id: ++n, ...r })),
    corridors: plan.corridors.map((r) => ({ id: ++n, floor: plan.floor ?? 0, ...r })),
    rooms: rooms.map((q) => ({ id: ++n, name: q.name, ...q.rect, floor: q.p.floor, wall: q.p.wall })),
    doors: rooms.flatMap((q) => q.doors.map((d) => ({ id: ++n, ...d }))),
  };
};

describe('the plans a new house can start with', () => {
  it('are plans of map v2 and of map v3 (a new house), each with its own entrance, and the default is the first', () => {
    expect(STARTERS[0]).toBe(DEFAULT_STARTER);
    expect(new Set(STARTERS).size).toBe(STARTERS.length);
    for (const map of MAPS)
      for (const id of STARTERS) {
        const plan = planById(id, map);
        expect(plan, id).toBeDefined();
        expect(starterPlan(id, map)).toBe(plan);
        expect(plan!.spawn, id).toBeDefined();
      }
    // a new house is map v3
    expect(starterPlan('farmhouse')).toBe(planById('farmhouse', 'v3'));
    for (const map of MAPS) expect(plansOf(map).every((p) => !!p.spawn)).toBe(true);
    expect(plansOf('v3').map((p) => p.id)).toEqual(plansOf('v2').map((p) => p.id));
    expect(plansOf('v3').some((p) => p.fuse)).toBe(false);
  });

  it('are accepted by the request schema, and nothing else is', () => {
    expect([...STARTERS].sort()).toEqual(
      plansOf('v3')
        .map((p) => p.id)
        .sort(),
    );
    for (const id of STARTERS) expect(v.is(StarterSchema, id)).toBe(true);
    for (const bad of ['space-office', 'compact-z', '', null, 7]) expect(v.is(StarterSchema, bad)).toBe(false);
  });

  for (const map of MAPS)
    for (const id of STARTERS) {
      describe(`${id} on map ${map}`, () => {
        const plan = starterPlan(id, map);
        const house = placed(id, map);
        it('fits on a bare map, without any plan placed before it', () => {
          expect(checkPlan({ ...EMPTY_LAYOUT, map }, [], { t: 'room.plan', plan: id }, MAX_DECOR)).toEqual({
            ok: true,
          });
        });
        it('brings new arrivals to its own entrance, whichever plan shares its office', () => {
          expect(spawnOf(house)).toEqual(plan.spawn);
        });
        it('has an entrance on land and outside every wall, from which every room can be reached on foot', () => {
          const d = derive(house);
          const { x, y } = plan.spawn!;
          expect(d.isLand(Math.floor(x / TILE), Math.floor(y / TILE))).toBe(true);
          const solid = (tx: number, ty: number) =>
            d.solids.some(
              ([sx, sy, sw, sh]) =>
                tx * TILE < sx + sw && (tx + 1) * TILE > sx && ty * TILE < sy + sh && (ty + 1) * TILE > sy,
            );
          expect(solid(Math.floor(x / TILE), Math.floor(y / TILE))).toBe(false);
          // walk from the entrance over the open tiles of the land (4 directions)
          const seen = new Set<string>();
          const todo = [[Math.floor(x / TILE), Math.floor(y / TILE)] as const];
          while (todo.length) {
            const [tx, ty] = todo.pop()!;
            const k = `${tx},${ty}`;
            if (seen.has(k) || !d.isLand(tx, ty) || solid(tx, ty)) continue;
            seen.add(k);
            todo.push([tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]);
          }
          for (const r of house.rooms) {
            const open = [...seen].some((k) => {
              const [tx, ty] = k.split(',').map(Number) as [number, number];
              return tx > r.x && tx < r.x + r.w - 1 && ty > r.y && ty < r.y + r.h - 1;
            });
            expect(open, `${id}: ${r.name}`).toBe(true);
          }
        });
        it('has places to sit and a size the picker can tell', () => {
          expect(planSeats(plan)).toBeGreaterThan(10);
          const { w, h } = planSize(plan);
          expect(w).toBeGreaterThan(20);
          expect(h).toBeGreaterThan(20);
        });
      });
    }

  it('tells the plans that share an office apart by the rooms that stand, and an old house with the wing keeps its entrance', () => {
    const wing = placed('office-wing', 'v2');
    expect(spawnOf(wing)).toEqual(starterPlan('office-wing', 'v2').spawn);
    // the wing with most of its rooms gone still has the wing's entrance (the plan that came first with that office)
    expect(spawnOf({ ...wing, rooms: wing.rooms.slice(0, 3) })).toEqual({ x: 336, y: -24 });
    // a house with only the office and nothing else: the first plan that has it
    expect(spawnOf({ ...wing, rooms: wing.rooms.slice(0, 1) })).toEqual({ x: 336, y: -24 });
  });

  describe('a second plan joins a house with no first house (map v3)', () => {
    it('moves a plan by whole tiles, with its entrance and doors', () => {
      const p = starterPlan('compact-c');
      expect(shiftPlan(p, 0, 0)).toBe(p);
      const q = shiftPlan(p, 5, -3);
      expect(q.land[0]).toEqual({ ...p.land[0]!, x: p.land[0]!.x + 5, y: p.land[0]!.y - 3 });
      expect(q.spawn).toEqual({ x: p.spawn!.x + 5 * TILE, y: p.spawn!.y - 3 * TILE });
      expect(q.rooms[0]).toMatchObject({ prefab: p.rooms[0]!.prefab, x: p.rooms[0]!.x + 5, y: p.rooms[0]!.y - 3 });
      expect(q.rooms[0]!.doors).toEqual(p.rooms[0]!.doors);
    });

    for (const first of STARTERS)
      for (const second of STARTERS) {
        it(`${second} goes beside ${first}, edge to edge and clear of it`, () => {
          const house = placed(first, 'v3');
          const plan = starterPlan(second);
          const at = planOffset(house, [], plan, MAX_DECOR);
          expect(at, `${second} beside ${first}`).toBeDefined();
          const op = { t: 'room.plan' as const, plan: second, dx: at!.dx, dy: at!.dy };
          expect(checkPlan(house, [], op, MAX_DECOR)).toEqual({ ok: true });
          // the same place without the move would be on top of the first plan, which the check refuses
          expect(checkPlan(house, [], { t: 'room.plan', plan: second }, MAX_DECOR).ok).toBe(false);
        });
      }

    it('is not offered to the other maps: a v2 house has one place for a plan', () => {
      const v2 = { ...EMPTY_LAYOUT, map: 'v2' as const };
      const a = checkPlan(v2, [], { t: 'room.plan', plan: 'compact-a' }, MAX_DECOR);
      const b = checkPlan(v2, [], { t: 'room.plan', plan: 'compact-a', dx: 40, dy: 40 }, MAX_DECOR);
      expect(b).toEqual(a);
    });

    it('stays where it is drawn when the house has no land yet', () => {
      expect(planOffset({ ...EMPTY_LAYOUT, map: 'v3' }, [], starterPlan('farmhouse'), MAX_DECOR)).toEqual({
        dx: 0,
        dy: 0,
      });
    });
  });
});
