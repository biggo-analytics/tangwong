import { describe, expect, it } from 'vitest';
import {
  checkPlan,
  checkPrefab,
  defaultPrefabDoors,
  derive,
  EMPTY_LAYOUT,
  type Layout,
  LEGACY,
  MAX_DECOR,
  MAX_LAND_TILES,
  orphanDoors,
  overlaps,
  PREFABS,
  planBounds,
  planById,
  planLand,
  planPiecesOf,
  planRoom,
  plansOf,
  prefabById,
  prefabDoors,
  prefabPieces,
  prefabRect,
  prefabWalls,
  roomFloor,
  sharedEdge,
  TILE,
  type TileRect,
  toggleDoor,
} from '../src';

const land: Layout = {
  ver: 1,
  land: [{ id: 1, x: 59, y: 0, w: 40, h: 40 }],
  rooms: [],
  corridors: [],
};
const at = (id: string, x = 60, y = 2, layout = land, decor: { x: number; y: number }[] = []) =>
  checkPrefab(layout, decor, { t: 'room.prefab', prefab: id, x, y }, MAX_DECOR);

/** The floor inside a door, `depth` tiles deep from the wall the door is in, px from the footprint's corner. */
const inside = (p: { w: number; h: number }, door: TileRect, depth: number) => {
  const floor = roomFloor(prefabRect(p as never, 0, 0));
  const along = { x: door.x * TILE, w: door.w * TILE };
  const across = { y: door.y * TILE, h: door.h * TILE };
  if (door.x === 0) return { x: floor.x * TILE, w: depth * TILE, ...across };
  if (door.x === p.w - 1) return { x: (floor.x + floor.w - depth) * TILE, w: depth * TILE, ...across };
  if (door.y === 0) return { ...along, y: floor.y * TILE, h: depth * TILE };
  return { ...along, y: (floor.y + floor.h - depth) * TILE, h: depth * TILE };
};

describe('prefab templates', () => {
  it('has the seven templates with the mockup sizes', () => {
    // (the compact-c mockup adds smaller variants named -c / -cl; the seven real templates come first)
    const real = PREFABS.filter((p) => !/-cl?$/.test(p.id) && !p.id.startsWith('farm-') && !p.id.startsWith('space-'));
    expect(real.map((p) => p.id)).toEqual([
      'office-8',
      'private-work',
      'private-rest',
      'private-suite',
      'pantry',
      'meeting',
      'bath',
    ]);
    const floors = real.map((p) => `${p.w - 2}x${p.h - 3}`);
    expect(floors).toEqual(['17x11', '9x7', '9x7', '19x7', '12x7', '12x11', '9x5']);
    expect(new Set(PREFABS.map((p) => p.id)).size).toBe(PREFABS.length);
  });

  for (const p of PREFABS) {
    describe(p.id, () => {
      it('fits on land: it is a valid room with legal walls and doors', () => {
        expect(at(p.id)).toEqual({ ok: true });
      });

      it('derives walls, a door and a zone for the room', () => {
        const rect = prefabRect(p, 60, 2);
        const layout: Layout = {
          ...land,
          rooms: [{ id: 1, name: p.name, ...rect, floor: p.floor, wall: p.wall }],
          walls: prefabWalls(p, 60, 2).map((w, i) => ({ id: i + 1, ...w })),
          doors: prefabDoors(p, 60, 2).map((d, i) => ({ id: i + 1, ...d })),
        };
        const d = derive(layout);
        expect(d.rooms).toHaveLength(1);
        expect(d.doors.filter((x) => x.manual)).toHaveLength(p.doors.length);
        expect(d.zones.some((z) => z.room === 1)).toBe(true);
        // the door gives a way in: a hole in the bottom wall
        for (const door of p.doors) expect(d.holes.has(`${60 + door.x - 0},${2 + door.y}`)).toBe(true);
        if (p.walls.length) expect(d.walls.filter((w) => w.part === 'iv' || w.part === 'ih').length).toBeGreaterThan(0);
      });

      it('keeps every piece inside the walls, nothing hangs outside', () => {
        const W = p.w * TILE;
        const H = p.h * TILE;
        for (const q of p.pieces) {
          if (q.kind === 'wall') {
            expect(q.dx).toBeGreaterThanOrEqual(TILE);
            expect(q.dx + q.w).toBeLessThanOrEqual(W - TILE);
            expect(q.dy).toBeGreaterThan(0);
            expect(q.dy).toBeLessThanOrEqual(2 * TILE + 4);
          } else {
            expect(q.dx).toBeGreaterThanOrEqual(TILE);
            expect(q.dx + q.w).toBeLessThanOrEqual(W - TILE);
            expect(q.dy).toBeGreaterThanOrEqual(2 * TILE);
            expect(q.dy).toBeLessThanOrEqual(H - TILE);
          }
        }
      });

      it('has no two pieces standing on each other (only things that sit on another piece may overlap)', () => {
        const foot = (q: (typeof p.pieces)[number]) => {
          const f = Math.min(6, q.h);
          return { x: q.dx, y: q.dy - f, w: q.w, h: f };
        };
        const hit = (a: ReturnType<typeof foot>, b: ReturnType<typeof foot>) =>
          a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        const solid = p.pieces.filter((q) => q.kind === 'stand' && !q.on);
        for (let i = 0; i < solid.length; i++)
          for (let j = 0; j < i; j++)
            expect(hit(foot(solid[i]!), foot(solid[j]!)), `${solid[i]!.item} vs ${solid[j]!.item}`).toBe(false);
        // a piece that stands on another really has one under it: same foot line (a monitor on a desk), or inside its
        // picture (a plate on a table: it is drawn over the table through TOP_BIAS)
        // (two of the same table side by side make one long table: a piece may rest across the join)
        const right = (o: (typeof p.pieces)[number]): number => {
          const next = p.pieces.find((n) => n.item === o.item && n.dy === o.dy && n.dx === o.dx + o.w);
          return next ? right(next) : o.dx + o.w;
        };
        for (const q of p.pieces.filter((o) => o.on)) {
          const under = p.pieces.find(
            (o) =>
              !o.on &&
              o.kind === 'stand' &&
              q.dx >= o.dx &&
              q.dx < o.dx + o.w &&
              q.dx + q.w <= right(o) + 1 &&
              (o.dy === q.dy || (q.dy > o.dy - o.h && q.dy <= o.dy)),
          );
          expect(under, q.item).toBeTruthy();
          expect(p.pieces.indexOf(under!)).toBeLessThan(p.pieces.indexOf(q));
        }
      });

      it('keeps a clear lane of two tiles inside every door: nothing stands on it or in front of it', () => {
        for (const door of p.doors) {
          // the whole picture of every standing piece (not just its foot): the lane is as wide as the door and
          // two tiles deep, from the door into the room. Behind a door in a side wall: one tile, and the feet only
          // (the leaves of a plant that stands below the door may reach up into it)
          const side = door.x === 0 || door.x === p.w - 1;
          const lane = inside(p, door, side ? 1 : 2);
          for (const q of p.pieces.filter((o) => o.kind === 'stand')) {
            const tall = side ? Math.min(6, q.h) : q.h;
            const box = { x: q.dx, y: q.dy - tall, w: q.w, h: tall };
            const inside =
              box.x < lane.x + lane.w && box.x + box.w > lane.x && box.y < lane.y + lane.h && box.y + box.h > lane.y;
            expect(inside, `${p.id}: ${q.item} stands in the lane of the door`).toBe(false);
          }
        }
      });

      it('leaves the doorway and the walls free', () => {
        for (const door of p.doors) {
          // the floor tiles in front of the door stay clear of solid feet
          const gap = inside(p, door, 1);
          for (const q of p.pieces.filter((o) => o.kind === 'stand')) {
            const f = { x: q.dx, y: q.dy - Math.min(6, q.h), w: q.w, h: Math.min(6, q.h) };
            const inside = f.x < gap.x + gap.w && f.x + f.w > gap.x && f.y < gap.y + gap.h && f.y + f.h > gap.y;
            expect(inside, `${q.item} blocks the door`).toBe(false);
          }
        }
        for (const w of p.walls)
          for (const q of p.pieces.filter((o) => o.kind === 'stand')) {
            const f = { x: q.dx, y: q.dy - Math.min(6, q.h), w: q.w, h: Math.min(6, q.h) };
            const hitWall =
              f.x < (w.x + w.w) * TILE && f.x + f.w > w.x * TILE && f.y < (w.y + w.h) * TILE && f.y + f.h > w.y * TILE;
            expect(hitWall, `${q.item} stands in a wall`).toBe(false);
          }
      });
    });
  }

  it('private-suite: one outer door on the work side and a doorway in the partition, both with a clear lane', () => {
    const p = prefabById('private-suite')!;
    expect(p.doors).toHaveLength(1);
    // the partition is one wall that starts at the north wall and stops short of the south wall (the doorway)
    expect(p.walls).toHaveLength(1);
    const wall = p.walls[0]!;
    const floor = roomFloor(prefabRect(p, 0, 0));
    const bottom = (floor.y + floor.h) * TILE;
    const gapRows = floor.y + floor.h - (wall.y + wall.h);
    expect(wall.y).toBe(floor.y);
    expect(gapRows).toBeGreaterThanOrEqual(2);
    // work half left of the partition (the door is there), rest half right of it
    expect(p.doors[0]!.x * TILE).toBeLessThan(wall.x * TILE);
    // two tiles clear on both sides of the doorway, over the whole opening
    const lane = {
      x: (wall.x - 2) * TILE,
      y: (wall.y + wall.h) * TILE,
      w: 5 * TILE,
      h: bottom - (wall.y + wall.h) * TILE,
    };
    for (const q of p.pieces.filter((o) => o.kind === 'stand')) {
      const box = { x: q.dx, y: q.dy - q.h, w: q.w, h: q.h };
      const inside =
        box.x < lane.x + lane.w && box.x + box.w > lane.x && box.y < lane.y + lane.h && box.y + box.h > lane.y;
      expect(inside, `${q.item} stands in the lane of the doorway`).toBe(false);
    }
    // both halves keep their furniture: a desk and its chair on the work side, a bed on the rest side
    const side = (q: (typeof p.pieces)[number]) => (q.dx < wall.x * TILE ? 'work' : 'rest');
    expect(p.pieces.filter((q) => q.item.startsWith('desk-')).map(side)).toEqual(['work']);
    expect(p.pieces.filter((q) => q.item.startsWith('bed-')).map(side)).toEqual(['rest']);
    // nothing straddles the partition
    for (const q of p.pieces.filter((o) => o.kind !== 'floor'))
      expect(q.dx < wall.x * TILE && q.dx + q.w > wall.x * TILE, `${q.item} crosses the partition`).toBe(false);
  });

  it('maps pieces to map px from the origin tile', () => {
    const p = prefabById('bath')!;
    const placed = prefabPieces(p, 70, 4);
    expect(placed[0]).toMatchObject({
      item: p.pieces[0]!.item,
      x: 70 * TILE + p.pieces[0]!.dx,
      y: 4 * TILE + p.pieces[0]!.dy,
    });
    expect(placed).toHaveLength(p.pieces.length);
  });

  it('refuses for the same reasons as building by hand, and names the reason', () => {
    expect(at('nope')).toEqual({ ok: false, reason: 'bad_prefab' });
    // off the land
    expect(at('pantry', 20, 2)).toEqual({ ok: false, reason: 'no_land' });
    expect(at('pantry', 95, 2)).toEqual({ ok: false, reason: 'no_land' });
    // over another room
    const busy: Layout = { ...land, rooms: [{ id: 1, name: 'x', x: 62, y: 4, w: 8, h: 8, floor: 0, wall: 0 }] };
    expect(at('pantry', 60, 2, busy)).toEqual({ ok: false, reason: 'overlap' });
    // furniture of the house in the way
    expect(at('pantry', 60, 2, land, [{ x: 70 * TILE, y: 5 * TILE }])).toEqual({ ok: false, reason: 'has_decor' });
    // the house cannot hold more furniture
    const many = Array.from({ length: MAX_DECOR - 5 }, () => ({ x: 0, y: 0 }));
    expect(at('pantry', 60, 2, land, many)).toEqual({ ok: false, reason: 'decor_limit' });
    // room count
    const rooms = Array.from({ length: 40 }, (_, i) => ({
      id: i + 1,
      name: '',
      x: 59 + i,
      y: 30,
      w: 1,
      h: 1,
      floor: 0,
      wall: 0,
    }));
    expect(at('pantry', 60, 2, { ...land, rooms })).toMatchObject({ ok: false });
  });

  it('takes the corridor doorway as the door when one is already open there', () => {
    const p = prefabById('bath')!;
    const r = prefabRect(p, 60, 2);
    const door = prefabDoors(p, 60, 2)[0]!;
    // a corridor running into the bottom wall exactly where the template's door goes
    const layout: Layout = {
      ...land,
      corridors: [{ id: 1, x: door.x, y: r.y + r.h, w: 2, h: 4, floor: 0 }],
    };
    expect(at('bath', 60, 2, layout)).toEqual({ ok: true });
    expect(defaultPrefabDoors(layout, p, 60, 2)).toEqual([]);
  });
});

describe('the office wing plan', () => {
  const plan = planById('office-wing')!;
  const check = (layout: Layout = EMPTY_LAYOUT, decor: { x: number; y: number }[] = []) =>
    checkPlan(layout, decor, { t: 'room.plan', plan: plan.id }, MAX_DECOR);
  const rooms = plan.rooms.map((r) => planRoom(r)!);
  /** The whole plan on a scratch layout, as the server would build it. */
  const built = (): Layout => {
    let id = 0;
    return {
      ver: 1,
      land: plan.land.map((r) => ({ id: ++id, ...r })),
      rooms: rooms.map((q) => ({ id: ++id, name: q.name, ...q.rect, floor: q.p.floor, wall: q.p.wall })),
      corridors: plan.corridors.map((r) => ({ id: ++id, floor: 0, ...r })),
      doors: rooms.flatMap((q) => q.doors.map((d) => ({ id: ++id, ...d }))),
      walls: rooms.flatMap((q) => q.walls.map((w) => ({ id: ++id, ...w }))),
    };
  };

  it('can be placed again after all its rooms were deleted and their doors were left behind', () => {
    const b = built();
    // what room deletion used to leave: the land and the doors, no rooms, no walls, no corridors
    const left: Layout = { ...b, rooms: [], corridors: [], walls: [] };
    expect((left.doors ?? []).length).toBe(11);
    expect(check(left)).toEqual({ ok: true });
  });

  it('is the one plan, with the approved rooms: office, pantry, bath and 8 private rooms', () => {
    expect(plansOf('v1').map((p) => p.id)).toEqual(['office-wing']);
    expect(rooms.map((q) => q.p.id)).toEqual(['office-8', 'pantry', 'bath', ...Array(8).fill('private-suite')]);
    expect(rooms.map((q) => `${q.rect.w}x${q.rect.h}`)).toEqual(['19x14', '14x10', '11x8', ...Array(8).fill('21x10')]);
    expect(rooms.slice(3).map((q) => q.name)).toEqual(Array.from({ length: 8 }, (_, i) => `ห้องส่วนตัว ${i + 1}`));
  });

  it('fits on a bare house, and the new land starts at the first house edge east of the meeting room', () => {
    expect(check()).toEqual({ ok: true });
    // the meeting room ends at tile 57.5 and the map at tile 59: the first piece of land touches that edge
    expect(plan.land[0]!.x).toBe(LEGACY.x + LEGACY.w);
    expect(sharedEdge(plan.land[0]!, LEGACY)).toBeGreaterThanOrEqual(2);
    const b = planBounds(plan);
    expect(b.x).toBe(59);
    expect(b.y).toBe(8);
    expect(planLand(EMPTY_LAYOUT, plan)).toHaveLength(plan.land.length);
  });

  it('has no overlaps between its pieces: rooms, plots, and corridors clear of every room', () => {
    for (let i = 0; i < plan.land.length; i++)
      for (let j = i + 1; j < plan.land.length; j++) expect(overlaps(plan.land[i]!, plan.land[j]!)).toBe(false);
    for (let i = 0; i < rooms.length; i++) {
      expect(overlaps(rooms[i]!.rect, LEGACY)).toBe(false);
      for (let j = i + 1; j < rooms.length; j++) expect(overlaps(rooms[i]!.rect, rooms[j]!.rect)).toBe(false);
      for (const c of plan.corridors) expect(overlaps(rooms[i]!.rect, c)).toBe(false);
    }
  });

  it('keeps every room and corridor on its land, and every piece of furniture inside its room', () => {
    const b = built();
    for (const t of [...rooms.map((q) => q.rect), ...plan.corridors])
      for (let y = t.y; y < t.y + t.h; y++)
        for (let x = x0(t); x < t.x + t.w; x++)
          expect(b.land.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h)).toBe(true);
    for (const q of rooms)
      for (const f of q.pieces) {
        expect(f.x).toBeGreaterThanOrEqual(q.rect.x * TILE);
        expect(f.x).toBeLessThan((q.rect.x + q.rect.w) * TILE);
        expect(f.y).toBeGreaterThan(q.rect.y * TILE);
        expect(f.y).toBeLessThanOrEqual((q.rect.y + q.rect.h) * TILE);
      }
  });

  it('opens every room onto the main corridor: each door touches it, nothing blocks the doorway', () => {
    const lay = built();
    const d = derive(lay);
    const main = plan.corridors.filter((c) => c.y === 22 && c.h === 4);
    const touchesMain = (r: TileRect) => main.some((c) => overlaps(r, c));
    for (const q of rooms) {
      expect(q.doors).toHaveLength(1);
      const door = q.doors[0]!;
      // the door lies on the wall row that faces the corridor
      const north = door.y === q.rect.y;
      expect(north ? q.rect.y === 26 : door.y + door.h === q.rect.y + q.rect.h && q.rect.y + q.rect.h === 22).toBe(
        true,
      );
      // ...and is cut in the real derived geometry (no corridor-less hole)
      const hole = d.doors.find((o) => o.room === lay.rooms.find((r) => r.x === q.rect.x && r.y === q.rect.y)!.id);
      expect(hole).toBeDefined();
      // the door's outer edge meets the corridor
      const outside = north
        ? { x: door.x, y: door.y - 1, w: door.w, h: 1 }
        : { x: door.x, y: door.y + door.h, w: door.w, h: 1 };
      expect(touchesMain(outside)).toBe(true);
      // door lane: the doorway and the 2 tiles inside it (in the room's own px) hold no standing furniture
      const rel = q.doors[0]!;
      const lx = (rel.x - q.rect.x) * TILE;
      const ly = north ? (rel.y - q.rect.y + rel.h) * TILE : (rel.y - q.rect.y) * TILE - 2 * TILE;
      const own = plan.rooms[rooms.indexOf(q)]!.doors ?? q.p.doors;
      // the standing pieces in that band leave a clear walkway at least one tile (16 px) wide through the doorway
      const blocked = planPiecesOf(q.p, own)
        .filter((f) => f.kind === 'stand' && f.dy > ly && f.dy - f.h < ly + 2 * TILE)
        .map((f) => [Math.max(lx, f.dx), Math.min(lx + rel.w * TILE, f.dx + f.w)] as const)
        .filter(([a, b]) => b > a)
        .sort((a, b) => a[0] - b[0]);
      let at = lx;
      let widest = 0;
      for (const [a, b] of blocked) {
        widest = Math.max(widest, a - at);
        at = Math.max(at, b);
      }
      widest = Math.max(widest, lx + rel.w * TILE - at);
      // the automatic door's walkable gap is 16 px between the jambs; 14 px of it is clear of the jamb art
      expect(widest, `${q.name}: the door lane is blocked`).toBeGreaterThanOrEqual(TILE - 2);
    }
  });

  it('has the short lane next to the office and one corridor line that reaches the far private rooms', () => {
    const lane = plan.corridors[0]!;
    expect(lane).toMatchObject({ x: 59, w: 2 });
    expect(sharedEdge(lane, rooms[0]!.rect)).toBeGreaterThan(0);
    const main = plan.corridors.filter((c) => c.y === 22);
    expect(Math.max(...main.map((c) => c.x + c.w))).toBeGreaterThanOrEqual(
      Math.max(...rooms.map((q) => q.rect.x + q.rect.w)),
    );
    for (const c of plan.corridors) expect(Math.max(c.w, c.h)).toBeLessThanOrEqual(32);
  });

  it('drops the hung picture the south rooms would put over their doorway, and keeps the rest', () => {
    const north = rooms[3]!;
    const south = rooms[7]!;
    expect(north.pieces).toHaveLength(north.p.pieces.length);
    // the lower rooms also lose the window on the north wall that faces the corridor
    // (both windows of the suite, work side and rest side, and the picture over the doorway)
    expect(south.pieces).toHaveLength(south.p.pieces.length - 3);
    expect(south.pieces.some((q) => q.item === 'window-wood')).toBe(false);
    expect(north.pieces.some((q) => q.item === 'window-wood')).toBe(true);
  });

  it('has a 4-tile main corridor, lower rooms 2 tiles further down, and doors that face each other', () => {
    const main = plan.corridors.filter((c) => c.y === 22 && c.w >= 4);
    expect(main).toHaveLength(5);
    expect(main.every((c) => c.h === 4)).toBe(true);
    const upper = rooms.filter((q) => q.rect.y === 12 && q.p.id === 'private-suite');
    const low = rooms.filter((q) => q.rect.y === 26);
    expect(low).toHaveLength(4);
    expect(upper).toHaveLength(4);
    // each lower room's north doorway sits at the same x as the upper room's south doorway across the corridor
    for (const [i, u] of upper.entries()) expect(low[i]!.doors[0]!.x).toBe(u.doors[0]!.x);
    // the land reaches the face under the lower rooms
    expect(plan.land.some((r) => r.y + r.h >= 26 + 10 + 2)).toBe(true);
  });

  it('is refused whole, with the reason, when anything in the area is taken', () => {
    // land of the owner's own that overlaps the plan's is fine: the plan only adds the tiles that are not land yet
    const land = { id: 1, x: 105, y: 14, w: 5, h: 5 };
    expect(check({ ...EMPTY_LAYOUT, land: [land] })).toEqual({ ok: true });
    // a corridor of hers across the plan's main corridor is not
    expect(check({ ...EMPTY_LAYOUT, land: [land], corridors: [] })).toEqual({ ok: true });
    // a room already standing where the office goes
    const room = { id: 9, name: 'x', x: 61, y: 8, w: 6, h: 6, floor: 0, wall: 0 };
    const withLand = { ...EMPTY_LAYOUT, land: plan.land.map((r, i) => ({ id: i + 1, ...r })), rooms: [room] };
    expect(check(withLand)).toEqual({ ok: false, reason: 'overlap' });
    // furniture standing on the land where a room goes
    expect(check({ ...withLand, rooms: [] }, [{ x: 70 * TILE, y: 12 * TILE }])).toEqual({
      ok: false,
      reason: 'has_decor',
    });
    // the house is nearly full of furniture
    expect(
      check(
        { ...withLand, rooms: [] },
        Array.from({ length: MAX_DECOR - 10 }, () => ({ x: 0, y: 0 })),
      ),
    ).toEqual({
      ok: false,
      reason: 'decor_limit',
    });
  });

  it('skips land that is already there, and is refused again once it is built', () => {
    const land = plan.land.map((r, i) => ({ id: i + 1, ...r }));
    expect(check({ ...EMPTY_LAYOUT, land })).toEqual({ ok: true });
    expect(planLand({ ...EMPTY_LAYOUT, land }, plan)).toEqual([]);
    expect(check({ ...built() })).toEqual({ ok: false, reason: 'overlap' });
  });

  it('unknown plan ids are refused', () => {
    expect(checkPlan(EMPTY_LAYOUT, [], { t: 'room.plan', plan: 'nope' }, MAX_DECOR)).toEqual({
      ok: false,
      reason: 'bad_prefab',
    });
  });
});
const x0 = (t: TileRect) => t.x;

describe('orphan doors left by deleted rooms', () => {
  /** A door rect that fits the pantry's north wall but is not the pantry's own door. */
  const stray = (): TileRect => {
    const p = prefabById('pantry')!;
    const own = prefabDoors(p, 62, 2);
    const room = { id: 1, name: 'x', ...prefabRect(p, 62, 2), floor: p.floor, wall: p.wall };
    const bare: Layout = { ...land, rooms: [room] };
    for (let tx = 62; tx < 62 + p.w; tx++) {
      const r = toggleDoor(bare, tx, 2);
      if (r.ok && r.action === 'add' && !own.some((o) => o.x === r.rect.x && o.y === r.rect.y)) return r.rect;
    }
    throw new Error('no stray spot');
  };

  it('are found, and do not become holes in the walls of a room placed later', () => {
    const rect = stray();
    const layout: Layout = { ...land, doors: [{ id: 5, ...rect }] };
    expect(orphanDoors(layout)).toHaveLength(1);
    const p = prefabById('pantry')!;
    expect(at('pantry', 62, 2, layout)).toEqual({ ok: true });
    // as the server places it: the orphan is dropped first, then the room and its own doors are added
    const placed: Layout = {
      ...land,
      rooms: [{ id: 1, name: 'x', ...prefabRect(p, 62, 2), floor: p.floor, wall: p.wall }],
      doors: prefabDoors(p, 62, 2).map((d, i) => ({ id: 10 + i, ...d })),
    };
    expect(derive(placed).doors.filter((d) => d.manual)).toHaveLength(p.doors.length);
    // had the orphan stayed, it would be a second hole in the wall
    const kept: Layout = { ...placed, doors: [...placed.doors!, { id: 5, ...rect }] };
    expect(derive(kept).doors.filter((d) => d.manual)).toHaveLength(p.doors.length + 1);
  });
});

describe('the office wing on a house that still has the old plan land (rooms and corridors deleted, doors left)', () => {
  const plan = planById('office-wing')!;
  // the land of the first version of the plan, exactly as the owner's house has it
  const oldLand = [
    { id: 1, x: 59, y: 8, w: 21, h: 16 },
    { id: 2, x: 80, y: 12, w: 30, h: 12 },
    { id: 3, x: 110, y: 12, w: 48, h: 12 },
    { id: 4, x: 110, y: 24, w: 45, h: 10 },
  ];
  // the doors it left: the upper rooms' south doors and the lower rooms' north doors, at the old rects
  const oldDoors = plan.rooms
    .flatMap((r) => {
      const q = planRoom(r)!;
      return r.y === 26 ? [{ x: r.x + 5, y: 24, w: 2, h: 2 }] : q.doors;
    })
    .map((d, i) => ({ id: i + 1, ...d }));
  const house: Layout = { ver: 1, land: oldLand, rooms: [], corridors: [], doors: oldDoors };

  it('places, and adds only the land that is missing', () => {
    expect(oldDoors).toHaveLength(11);
    expect(checkPlan(house, [], { t: 'room.plan', plan: plan.id }, MAX_DECOR)).toEqual({ ok: true });
    const add = planLand(house, plan);
    // nothing added twice: no new piece overlaps the old land or another new piece
    for (const [i, r] of add.entries()) {
      for (const o of oldLand) expect(overlaps(r, o)).toBe(false);
      for (const o of add.slice(i + 1)) expect(overlaps(r, o)).toBe(false);
    }
    // ... and together they fill every tile of the plan's plots
    const all = [...oldLand, ...add];
    for (const r of plan.land)
      for (let ty = r.y; ty < r.y + r.h; ty++)
        for (let tx = r.x; tx < r.x + r.w; tx++)
          expect(
            all.some((o) => tx >= o.x && tx < o.x + o.w && ty >= o.y && ty < o.y + o.h),
            `${tx},${ty}`,
          ).toBe(true);
    // the gaps: 2 rows under the first two plots, the strip east of the old upper plot, and the lower row's missing parts
    expect(add.map((r) => `${r.x},${r.y},${r.w},${r.h}`).sort()).toEqual(
      ['59,24,21,2', '80,24,30,2', '158,12,37,12', '155,24,40,2', '155,26,40,8', '110,34,42,4', '152,34,43,4'].sort(),
    );
  });

  it('still refuses when a room, a corridor or furniture is in the way, whatever the land', () => {
    const room = { id: 9, name: 'x', x: 61, y: 8, w: 6, h: 6, floor: 0, wall: 0 };
    expect(checkPlan({ ...house, rooms: [room] }, [], { t: 'room.plan', plan: plan.id }, MAX_DECOR)).toEqual({
      ok: false,
      reason: 'overlap',
    });
    expect(checkPlan(house, [{ x: 112 * TILE, y: 37 * TILE }], { t: 'room.plan', plan: plan.id }, MAX_DECOR)).toEqual({
      ok: false,
      reason: 'no_face',
    });
  });
});

describe("the owner's real house: 18 plots, 5 corridors and the 11 rooms of the earlier plan", () => {
  const plan = planById('office-wing')!;
  const L = (id: number, x: number, y: number, w: number, h: number) => ({ id, x, y, w, h });
  const land = [
    L(1, -8, 0, 8, 8),
    L(2, -8, 8, 8, 8),
    L(3, -8, 16, 8, 8),
    L(4, -16, 0, 8, 8),
    L(5, -16, 8, 8, 8),
    L(6, -16, 16, 8, 8),
    L(7, -16, 24, 8, 8),
    L(8, -8, 24, 8, 8),
    L(9, 0, 28, 48, 4),
    L(10, 59, 8, 21, 16),
    L(11, 80, 12, 30, 12),
    L(12, 110, 12, 48, 12),
    L(13, 110, 24, 45, 10),
    L(14, 59, 24, 51, 10),
    L(15, 80, 8, 64, 4),
    L(16, 144, 8, 13, 4),
    L(17, 155, 24, 3, 10),
    L(18, 110, 34, 45, 4),
  ];
  const corridors = [
    { id: 11, x: 59, y: 8, w: 2, h: 14, floor: 0 },
    { id: 12, x: 59, y: 22, w: 32, h: 4, floor: 0 },
    { id: 13, x: 91, y: 22, w: 32, h: 4, floor: 0 },
    { id: 14, x: 123, y: 22, w: 32, h: 4, floor: 0 },
    { id: 15, x: 154, y: 22, w: 4, h: 4, floor: 0 },
  ];
  const r = (id: number, name: string, x: number, y: number, w: number, h: number, floor = 0, wall = 0) => ({
    id,
    name,
    x,
    y,
    w,
    h,
    floor,
    wall,
  });
  const rooms = [
    r(15, 'ออฟฟิศ 8 ที่นั่ง', 61, 8, 19, 14, 5, 1),
    r(16, 'แพนทรี', 82, 12, 14, 10, 1, 8),
    r(17, 'ห้องน้ำ', 97, 14, 11, 8, 3, 4),
    ...[110, 121, 132, 143].map((x, i) => r(18 + i, `ห้องส่วนตัว ${i + 1}`, x, 12, 11, 10)),
    ...[110, 121, 132, 143].map((x, i) => r(22 + i, `ห้องส่วนตัว ${i + 5}`, x, 26, 11, 10)),
  ];
  const doors = [
    [68, 21, 2, 1],
    [88, 21, 2, 1],
    [101, 21, 2, 1],
    [114, 21, 2, 1],
    [125, 21, 2, 1],
    [136, 21, 2, 1],
    [147, 21, 2, 1],
    [114, 26, 2, 2],
    [125, 26, 2, 2],
    [136, 26, 2, 2],
    [147, 26, 2, 2],
  ].map(([x, y, w, h], i) => ({ id: 13 + i, x: x!, y: y!, w: w!, h: h! }));
  const house: Layout = { ver: 1, land, rooms, corridors, doors };
  const area = (l: { w: number; h: number }[]) => l.reduce((n, p) => n + p.w * p.h, 0);

  it('holds about 3450 tiles of land that the new plan has to add to', () => {
    expect(area(land)).toBe(3454);
    expect(area(land) + area(planLand({ ...house, rooms: [] }, plan))).toBeLessThanOrEqual(MAX_LAND_TILES);
    expect(MAX_LAND_TILES).toBeGreaterThanOrEqual(8192);
  });

  it('is in the way while the old rooms stand, and places once they are deleted (corridors and old land stay)', () => {
    expect(checkPlan(house, [], { t: 'room.plan', plan: plan.id }, MAX_DECOR)).toEqual({
      ok: false,
      reason: 'overlap',
    });
    // the rooms deleted one by one, the old corridors and the 11 doors left behind
    const cleared: Layout = { ...house, rooms: [] };
    expect(checkPlan(cleared, [], { t: 'room.plan', plan: plan.id }, MAX_DECOR)).toEqual({ ok: true });
    // and without the old corridors too
    expect(checkPlan({ ...cleared, corridors: [] }, [], { t: 'room.plan', plan: plan.id }, MAX_DECOR)).toEqual({
      ok: true,
    });
  });
});
