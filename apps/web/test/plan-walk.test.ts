import {
  boxOnLand,
  derive,
  type Layout,
  type PlanRoomPlaced,
  planRoom,
  STARTERS,
  starterPlan,
  TILE,
} from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { DECOR_BY_ID, decorSolids } from '../src/art/decor';
import { DOOR_W, doorSolids, liveDoors, NUDGE, type Rect, widthOf } from '../src/world/auto-door';

// Can a person really walk to every room and corridor of a plan from where they arrive? The same boxes the engine collides with
// (engine.ts hits()): the feet, the land with its 2 px margin, wall and door solids (every door open), and the feet of the
// furniture the plan brings. Walked on a 2 px grid. A route that squeezes between furniture with no room to spare is not a way
// through (a person with a keyboard cannot hold a 10 px box in a 10 px lane): outside a doorway the walker needs COMFY wide
// and tall clear, a doorway itself (a 16 px gap) only the feet and a few px to spare.

const STEP = 2;
const FOOT = { w: 10, h: 4 };
const COMFY = { w: 22, h: 12 };
const DOORWAY = { w: 14, h: 8 };
/** How far from a doorway the narrow rule applies (px). */
const DOOR_REACH = 24;

function layoutOf(id: (typeof STARTERS)[number]) {
  const plan = starterPlan(id);
  const placed: PlanRoomPlaced[] = plan.rooms.map((r) => planRoom(r)!);
  const layout: Layout = {
    ver: 1,
    map: 'v3',
    land: plan.land.map((r, i) => ({ id: i + 1, ...r })),
    corridors: plan.corridors.map((r, i) => ({ id: i + 1, floor: plan.floor ?? 0, ...r })),
    rooms: placed.map((q, i) => ({
      id: i + 1,
      name: q.name,
      floor: q.p.floor,
      wall: q.p.wall,
      ...q.rect,
    })),
    walls: placed.flatMap((q) => q.walls.map((w) => ({ id: 0, ...w }))),
    doors: placed.flatMap((q) => q.doors.map((w) => ({ id: 0, ...w }))),
  };
  return { plan, placed, layout };
}

function walkable(id: (typeof STARTERS)[number]) {
  const { plan, placed, layout } = layoutOf(id);
  const d = derive(layout);
  const solids: Rect[] = [...d.solids] as Rect[];
  const doors = liveDoors(d.autoDoors).map((x) => ({ ...x, f: 7 }));
  for (const door of doors) solids.push(...doorSolids(door));
  for (const q of placed)
    for (const p of q.pieces) {
      const item = DECOR_BY_ID.get(p.item);
      if (!item) continue;
      solids.push(...(decorSolids(item, p.x, p.y, p.turn) as Rect[]));
    }
  const blocked = (x: number, y: number, size: { w: number; h: number }) => {
    const l = x - size.w / 2;
    const t = y - size.h;
    if (!boxOnLand(d, l, t, size.w, size.h)) return true;
    return solids.some((s) => l < s[0] + s[2] && l + size.w > s[0] && t < s[1] + s[3] && t + size.h > s[1]);
  };
  const atDoor = (x: number, y: number) =>
    doors.some((o) => {
      const w = widthOf(o);
      return (
        x >= o.px - DOOR_REACH && x <= o.px + w + DOOR_REACH && y >= o.top - DOOR_REACH && y <= o.top + 32 + DOOR_REACH
      );
    });
  const hit = (x: number, y: number) => blocked(x, y, FOOT) || blocked(x, y, atDoor(x, y) ? DOORWAY : COMFY);
  // flood fill from the arrival
  const seen = new Set<string>();
  const todo: [number, number][] = [[plan.spawn!.x, plan.spawn!.y]];
  while (todo.length) {
    const [x, y] = todo.pop()!;
    const k = `${x},${y}`;
    if (seen.has(k) || hit(x, y)) continue;
    seen.add(k);
    todo.push([x + STEP, y], [x - STEP, y], [x, y + STEP], [x, y - STEP]);
    // the corner correction (auto-door.ts nudgeX): beside an open doorway a walker blocked going up or down slides to its centre line
    for (const door of doors) {
      const cx = door.px + widthOf(door) / 2;
      if (widthOf(door) === DOOR_W && Math.abs(x - cx) <= NUDGE && y >= door.top - 6 && y <= door.top + 32 + 6)
        todo.push([Math.round(cx / STEP) * STEP, y]);
    }
  }
  // the same walk without going through a room: the corridors and land outside, which join the rooms
  const outside = new Set<string>();
  const inRoom = (x: number, y: number) =>
    placed.some(
      (q) =>
        x > q.rect.x * TILE &&
        x < (q.rect.x + q.rect.w) * TILE &&
        y > q.rect.y * TILE &&
        y <= (q.rect.y + q.rect.h) * TILE + 32,
    );
  const todo2: [number, number][] = [[plan.spawn!.x, plan.spawn!.y]];
  while (todo2.length) {
    const [x, y] = todo2.pop()!;
    const k = `${x},${y}`;
    // Every route outside also exists in the first walk. Reuse its collision decisions.
    if (outside.has(k) || !seen.has(k) || inRoom(x, y)) continue;
    outside.add(k);
    todo2.push([x + STEP, y], [x - STEP, y], [x, y + STEP], [x, y - STEP]);
  }
  const reaches = (x0: number, y0: number, x1: number, y1: number, set = seen) => {
    for (let x = Math.ceil(x0 / STEP) * STEP; x < x1; x += STEP)
      for (let y = Math.ceil(y0 / STEP) * STEP; y <= y1; y += STEP) if (set.has(`${x},${y}`)) return true;
    return false;
  };
  return { plan, placed, layout, seen, outside, reaches, hit };
}

describe('every plan can be walked from its entrance', () => {
  for (const id of STARTERS) {
    it(`${id}: the arrival stands free, and every room and corridor can be reached on foot`, () => {
      const { plan, placed, layout, seen, outside, reaches, hit } = walkable(id);
      expect(hit(plan.spawn!.x, plan.spawn!.y), 'the arrival is blocked').toBe(false);
      expect(seen.size).toBeGreaterThan(100);
      const missing: string[] = [];
      for (const q of placed) {
        const f = q.rect;
        // the room's floor: a spot inside its walls
        if (!reaches((f.x + 1) * TILE, (f.y + 1) * TILE, (f.x + f.w - 1) * TILE, (f.y + f.h - 1) * TILE))
          missing.push(`room ${q.name}`);
      }
      layout.corridors.forEach((c, i) => {
        if (!reaches(c.x * TILE, c.y * TILE, (c.x + c.w) * TILE, (c.y + c.h) * TILE)) missing.push(`corridor ${i + 1}`);
        // and without crossing a room (furniture in a room can never be the only way to a corridor)
        else if (!reaches(c.x * TILE, c.y * TILE, (c.x + c.w) * TILE, (c.y + c.h) * TILE, outside))
          missing.push(`corridor ${i + 1} (only through a room)`);
      });
      expect(missing).toEqual([]);
    }, 60_000);
  }
});
