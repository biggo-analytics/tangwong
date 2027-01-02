import { describe, expect, it } from 'vitest';
import { parseMessage, SpaceClientSchema } from '../src/index';
import {
  boxOnLand,
  checkCorridor,
  checkLand,
  checkLandDel,
  checkRoom,
  checkRoomEdit,
  checkRoomMove,
  checkWall,
  checkWallDel,
  derive,
  isPrivateZone,
  type Layout,
  LEGACY,
  onPlot,
  planWalls,
  roomFloor,
  roomZone,
  TILE,
  toggleDoor,
  validateOp,
  type WallSeg,
  wallAt,
} from '../src/layout';

const layout = (o: Partial<Layout> = {}): Layout => ({ ver: 1, land: [], rooms: [], corridors: [], ...o });
const plot = (id: number, x: number, y: number, w = 16, h = 16) => ({ id, x, y, w, h });
const room = (id: number, x: number, y: number, w = 8, h = 8) => ({ id, name: '', x, y, w, h, floor: 0, wall: 0 });
const corridor = (id: number, x: number, y: number, w: number, h: number) => ({ id, x, y, w, h, floor: 0 });

/** Which tiles (key "tx,ty") are covered by the solids. */
function solidTiles(d: ReturnType<typeof derive>): Set<string> {
  const out = new Set<string>();
  for (const [x, y, w, h] of d.solids)
    for (let ty = y / TILE; ty < (y + h) / TILE; ty++)
      for (let tx = x / TILE; tx < (x + w) / TILE; tx++) out.add(`${tx},${ty}`);
  return out;
}

describe('land', () => {
  it('counts painted tiles up to the last row and column, excluding the built-in house', () => {
    const l = layout({ land: [plot(1, -3, 1, 3, 2), plot(2, 59, 0, 2, 2)] });
    expect(onPlot(l, -3, 1)).toBe(true);
    expect(onPlot(l, -1, 2)).toBe(true);
    expect(onPlot(l, 0, 2)).toBe(false);
    expect(onPlot(l, -1, 3)).toBe(false);
    expect(onPlot(l, -4, 1)).toBe(false);
    expect(onPlot(l, -3, 0)).toBe(false);
    expect(onPlot(l, 60, 1)).toBe(true);
  });
  it('takes any rectangle (2 × 2 and up) that touches the first house, in every direction (negative too)', () => {
    expect(checkLand(layout(), { x: 59, y: 0, w: 8, h: 8 }).ok).toBe(true);
    expect(checkLand(layout(), { x: -8, y: 4, w: 8, h: 8 }).ok).toBe(true);
    expect(checkLand(layout(), { x: 10, y: -16, w: 16, h: 16 }).ok).toBe(true);
    expect(checkLand(layout(), { x: 10, y: 28, w: 16, h: 8 }).ok).toBe(true);
    expect(checkLand(layout(), { x: 59, y: 0, w: 12, h: 7 }).ok).toBe(true);
    expect(checkLand(layout(), { x: 59, y: 3, w: 2, h: 2 }).ok).toBe(true);
    expect(checkLand(layout(), { x: 59, y: 3, w: 1, h: 5 })).toEqual({ ok: false, reason: 'too_small' });
    expect(checkLand(layout(), { x: 59, y: 0, w: 65, h: 5 })).toEqual({ ok: false, reason: 'too_big' });
    expect(checkLand(layout(), { x: 59, y: 0, w: 2.5, h: 5 })).toEqual({ ok: false, reason: 'bad_size' });
    // one tile of contact is enough (a brush stroke can make a neck one tile wide, ADR 0048), no contact is not
    expect(checkLand(layout(), { x: 59, y: 27, w: 4, h: 4 }).ok).toBe(true);
    expect(checkLand(layout(), { x: 59, y: 28, w: 4, h: 4 })).toEqual({ ok: false, reason: 'not_connected' });
    expect(checkLand(layout(), { x: 60, y: 0, w: 8, h: 8 })).toEqual({ ok: false, reason: 'not_connected' });
    expect(checkLand(layout(), { x: 58, y: 0, w: 8, h: 8 })).toEqual({ ok: false, reason: 'overlap' });
    // a corner touch is not an edge
    expect(checkLand(layout(), { x: 59, y: -8, w: 8, h: 8 })).toEqual({ ok: false, reason: 'not_connected' });
    // a plot that only touches two others at a corner each is still not joined
    const twoPlots = layout({ land: [plot(1, 59, 0, 8, 8), plot(2, 59, 8, 8, 8)] });
    expect(checkLand(twoPlots, { x: 67, y: 16, w: 2, h: 2 })).toEqual({ ok: false, reason: 'not_connected' });
    expect(checkLand(twoPlots, { x: 67, y: 6, w: 2, h: 2 }).ok).toBe(true);
  });
  it('grows from other plots, stays under the area budget and inside the move-frame range', () => {
    const l = layout({ land: [plot(1, -16, 0)] });
    expect(checkLand(l, { x: -32, y: 0, w: 16, h: 16 }).ok).toBe(true);
    expect(checkLand(l, { x: -16, y: 0, w: 8, h: 8 })).toEqual({ ok: false, reason: 'overlap' });
    const far = layout({ land: [plot(1, -56, 0, 8, 8)] });
    expect(checkLand(far, { x: -72, y: 0, w: 16, h: 16 })).toEqual({ ok: false, reason: 'too_far' });
    const full = layout({ land: Array.from({ length: 32 }, (_, i) => plot(i + 1, 200, 0, 16, 16)) });
    expect(checkLand(full, { x: 59, y: 0, w: 8, h: 8 })).toEqual({ ok: false, reason: 'limit' });
  });
});

describe('rooms and corridors', () => {
  const l = layout({ land: [plot(1, -16, 0)] });
  it('needs size, land, a clear spot and no furniture under it', () => {
    expect(checkRoom(l, { x: -16, y: 0, w: 5, h: 8 }, [])).toEqual({ ok: false, reason: 'too_small' });
    expect(checkRoom(l, { x: -16, y: 0, w: 25, h: 8 }, [])).toEqual({ ok: false, reason: 'too_big' });
    expect(checkRoom(l, { x: -20, y: 0, w: 8, h: 8 }, [])).toEqual({ ok: false, reason: 'no_land' });
    expect(checkRoom(l, { x: -8, y: 12, w: 8, h: 8 }, [])).toEqual({ ok: false, reason: 'no_land' });
    expect(checkRoom(l, { x: -16, y: 0, w: 8, h: 8 }, [{ x: -10 * 16, y: 3 * 16 }])).toEqual({
      ok: false,
      reason: 'has_decor',
    });
    expect(checkRoom(l, { x: -16, y: 0, w: 8, h: 8 }, [{ x: 100, y: 100 }]).ok).toBe(true);
    const withRoom = layout({ ...l, rooms: [room(1, -16, 0)] });
    expect(checkRoom(withRoom, { x: -10, y: 4, w: 6, h: 6 }, [])).toEqual({ ok: false, reason: 'overlap' });
    // touching rooms are fine
    expect(checkRoom(withRoom, { x: -8, y: 0, w: 8, h: 8 }, []).ok).toBe(true);
  });
  it('corridors are straight, 2 wide, and may cross each other and run into a room', () => {
    const w = layout({ ...l, rooms: [room(1, -16, 0)], corridors: [corridor(1, -8, 10, 6, 2)] });
    expect(checkCorridor(w, { x: -8, y: 12, w: 2, h: 4 }, []).ok).toBe(true);
    expect(checkCorridor(w, { x: -8, y: 12, w: 3, h: 3 }, [])).toEqual({ ok: false, reason: 'bad_size' });
    expect(checkCorridor(w, { x: -8, y: 12, w: 1, h: 3 }, [])).toEqual({ ok: false, reason: 'too_small' });
    // into a room: allowed, it joins the floor
    expect(checkCorridor(w, { x: -16, y: 6, w: 2, h: 6 }, []).ok).toBe(true);
    expect(checkCorridor(w, { x: -8, y: 10, w: 2, h: 5 }, []).ok).toBe(true);
    expect(validateOp(w, { t: 'room.del', id: 9 })).toEqual({ ok: false, reason: 'missing' });
    expect(validateOp(w, { t: 'room.del', id: 1 }).ok).toBe(true);
  });
});

describe('derived geometry', () => {
  const base = { land: [plot(1, -16, -16, 16, 32)] };
  it('a lone room: walls ring the floor, no holes, one zone', () => {
    const l = layout({ ...base, rooms: [room(3, -14, -12)] });
    const d = derive(l);
    expect(d.doors).toEqual([]);
    expect(d.rooms[0]!.inner).toEqual(roomFloor(l.rooms[0]!));
    expect(d.zones).toEqual([{ id: 'rm3', name: 'ห้อง 3', r: [-13 * 16, -10 * 16, 6 * 16, 5 * 16], room: 3 }]);
    const tiles = solidTiles(d);
    // face rows, bottom row, left and right columns are solid; the floor is not
    for (let tx = -14; tx < -6; tx++) {
      expect(tiles.has(`${tx},-12`)).toBe(true);
      expect(tiles.has(`${tx},-11`)).toBe(true);
      expect(tiles.has(`${tx},-5`)).toBe(true);
    }
    for (let ty = -10; ty < -5; ty++) {
      expect(tiles.has(`-14,${ty}`)).toBe(true);
      expect(tiles.has(`-7,${ty}`)).toBe(true);
      for (let tx = -13; tx < -7; tx++) expect(tiles.has(`${tx},${ty}`)).toBe(false);
    }
    expect(tiles.size).toBe(8 * 8 - 6 * 5);
    // 4 or 5 rectangles, not one per tile
    expect(d.solids.length).toBeLessThanOrEqual(5);
  });

  it('a corridor into any of the 4 sides cuts a 2-wide door; one running along a wall cuts none', () => {
    const r = room(1, -12, -8, 8, 8); // x -12..-4, y -8..0
    const cases: [string, ReturnType<typeof corridor>, string][] = [
      ['n', corridor(1, -9, -12, 2, 4), 'n1:-9,-8,2,2'],
      ['s', corridor(1, -9, 0, 2, 4), 's1:-9,-1,2,1'],
      ['w', corridor(1, -16, -4, 4, 2), 'w1:-12,-4,1,2'],
      ['e', corridor(1, -4, -4, 4, 2), 'e1:-5,-4,1,2'],
    ];
    for (const [side, c, door] of cases) {
      const d = derive(layout({ land: [plot(1, -16, -16, 16, 32)], rooms: [r], corridors: [c] }));
      expect(d.doors.map((o) => `${o.side}${o.room}:${o.x},${o.y},${o.w},${o.h}`)).toEqual([door]);
      // the opening is not solid, the wall beside it is
      const tiles = solidTiles(d);
      for (const o of d.doors)
        for (let ty = o.y; ty < o.y + o.h; ty++)
          for (let tx = o.x; tx < o.x + o.w; tx++) {
            expect(tiles.has(`${tx},${ty}`), `${side} hole ${tx},${ty}`).toBe(false);
            expect(d.holes.get(`${tx},${ty}`)).toBe(1);
          }
      const full = derive(layout({ land: [plot(1, -16, -16, 16, 32)], rooms: [r] }));
      expect(tiles.size).toBe(solidTiles(full).size - d.doors[0]!.w * d.doors[0]!.h);
    }
    // along the wall: above the room but horizontal
    const along = derive(
      layout({ land: [plot(1, -16, -16, 16, 32)], rooms: [r], corridors: [corridor(1, -12, -10, 8, 2)] }),
    );
    expect(along.doors).toEqual([]);
    // a corridor that only grazes a corner column makes no door
    const corner = derive(
      layout({ land: [plot(1, -16, -16, 16, 32)], rooms: [r], corridors: [corridor(1, -13, -12, 2, 4)] }),
    );
    expect(corner.doors).toEqual([]);
  });

  it('two rooms that touch get no door between them; end pieces follow the openings', () => {
    const l = layout({
      land: [plot(1, -16, -16, 16, 32)],
      rooms: [room(1, -16, -8, 8, 8), room(2, -8, -8, 8, 8)],
    });
    const d = derive(l);
    expect(d.doors).toEqual([]);
    const withDoor = derive(
      layout({
        land: [plot(1, -16, -16, 16, 32)],
        rooms: [room(1, -12, -8, 8, 8)],
        corridors: [corridor(1, -9, -12, 2, 4)],
      }),
    );
    // the face row of the room: ... R | opening | L ... (both sides of the opening are closed with an outline)
    const row = withDoor.walls.filter((w) => w.part === 'n0').sort((a, b) => a.tx - b.tx);
    expect(row.map((w) => w.end).join('')).toBe('LMRLMR');
    const bySide = withDoor.walls.filter((w) => w.part === 'side' && w.tx === -12);
    expect(bySide.every((w) => w.end !== 'S')).toBe(true);
  });

  it('knows land: the first house, plots, and a 2 px margin like the old map edge', () => {
    const d = derive(layout({ land: [plot(1, 59, 0, 8, 8)] }));
    expect(d.bounds).toEqual({ x0: 0, y0: 0, x1: 67 * 16, y1: 28 * 16 });
    expect(boxOnLand(d, 100, 100, 10, 4)).toBe(true);
    expect(boxOnLand(d, 1, 100, 10, 4)).toBe(false);
    expect(boxOnLand(d, 2, 100, 10, 4)).toBe(true);
    // across the seam between the house and the plot
    expect(boxOnLand(d, 59 * 16 - 5, 40, 10, 4)).toBe(true);
    // the plot ends at y = 8 tiles, then there is no land to the right of the house
    expect(boxOnLand(d, 60 * 16, 9 * 16, 10, 4)).toBe(false);
    const none = derive(layout());
    expect(none.bounds).toEqual({ x0: 0, y0: 0, x1: LEGACY.w * 16, y1: LEGACY.h * 16 });
    expect(boxOnLand(none, LEGACY.w * 16 - 2 - 10, 100, 10, 4)).toBe(true);
    expect(boxOnLand(none, LEGACY.w * 16 - 2 - 9, 100, 10, 4)).toBe(false);
  });
});

describe('private zones', () => {
  it('every built room is private like the whisper and meeting rooms', () => {
    expect(isPrivateZone(roomZone(7))).toBe(true);
    expect(isPrivateZone('whisper')).toBe(true);
    expect(isPrivateZone('meet')).toBe(true);
    for (const z of ['yard', 'under', 'pok', 'tv', 'kitchen', 'rm', 'rmx', 'room1', ''])
      expect(isPrivateZone(z), z).toBe(false);
  });
});

describe('doors open wherever a corridor meets a wall', () => {
  const land = [plot(1, -40, -24, 40, 48)];
  const doorsOf = (l: Layout) =>
    derive(l)
      .doors.map((o) => `${o.side}${o.room}:${o.x},${o.y},${o.w},${o.h}`)
      .sort();
  const solid = (l: Layout) => solidTiles(derive(l));

  it("the owner's case: a horizontal corridor between two rooms' side walls", () => {
    // room 1 at x -30..-22, room 2 at x -14..-6, both y -8..0; the corridor runs between them at any row alignment
    for (const row of [-6, -5, -4, -3, -2]) {
      const l = layout({
        land,
        rooms: [room(1, -30, -8), room(2, -14, -8)],
        corridors: [corridor(1, -22, row, 8, 2)],
      });
      const d = doorsOf(l);
      expect(d.length, `row ${row}`).toBe(2);
      expect(d.some((o) => o.startsWith('e1:'))).toBe(true);
      expect(d.some((o) => o.startsWith('w2:'))).toBe(true);
      // the openings are walkable, the wall is still there above and below
      const t = solid(l);
      for (const o of derive(l).doors)
        for (let ty = o.y; ty < o.y + o.h; ty++) expect(t.has(`${o.x},${ty}`)).toBe(false);
    }
  });

  it('a vertical corridor into a bottom wall opens it at any column alignment', () => {
    for (const cx of [-29, -28, -27, -26, -25, -24]) {
      const l = layout({ land, rooms: [room(1, -30, -8)], corridors: [corridor(1, cx, 0, 2, 6)] });
      const d = doorsOf(l);
      expect(d.length, `col ${cx}`).toBe(1);
      expect(d[0]!.startsWith('s1:')).toBe(true);
      expect(derive(l).doors[0]!.w).toBeGreaterThanOrEqual(2);
    }
  });

  it('a corridor crossing a wall mid-length and a corridor running into the room open doors where they cross', () => {
    const r = room(1, -30, -8);
    // crosses the room from top to bottom: both the face and the bottom wall open, the side walls stay
    const through = layout({ land, rooms: [r], corridors: [corridor(1, -27, -14, 2, 22)] });
    expect(doorsOf(through).map((o) => o[0]!)).toEqual(['n', 's']);
    // runs in from the left through the side wall and stops inside the floor
    const into = layout({ land, rooms: [r], corridors: [corridor(1, -36, -4, 10, 2)] });
    expect(doorsOf(into)).toEqual(['w1:-30,-4,1,2']);
    expect(checkCorridor(into, { x: -36, y: -4, w: 10, h: 2 }, []).ok).toBe(true);
    // a corridor lying inside the wall face along its length cuts nothing
    const along = layout({ land, rooms: [r], corridors: [corridor(1, -30, -8, 8, 2)] });
    expect(doorsOf(along)).toEqual([]);
    expect(solid(along).size).toBe(solid(layout({ land, rooms: [r] })).size);
  });

  it('repeating or shifting a corridor changes nothing: the first one already opened the wall', () => {
    const r = room(1, -30, -8);
    const one = layout({ land, rooms: [r], corridors: [corridor(1, -27, 0, 2, 5)] });
    const twice = layout({ land, rooms: [r], corridors: [corridor(1, -27, 0, 2, 5), corridor(2, -27, 0, 2, 5)] });
    expect(doorsOf(twice)).toEqual(doorsOf(one));
    expect(doorsOf(one)).toHaveLength(1);
  });

  it('hand-made doors: tap a wall for a 2-tile door, tap it again to close it', () => {
    const base = layout({ land, rooms: [room(1, -30, -8)] });
    const t = toggleDoor(base, -26, -8);
    expect(t).toEqual({ ok: true, action: 'add', room: 1, rect: { x: -26, y: -8, w: 2, h: 2 } });
    const withDoor = layout({ ...base, doors: [{ id: 1, x: -26, y: -8, w: 2, h: 2 }] });
    expect(doorsOf(withDoor)).toEqual(['n1:-26,-8,2,2']);
    expect(solid(withDoor).has('-26,-8')).toBe(false);
    expect(solid(withDoor).has('-27,-8')).toBe(true);
    expect(derive(withDoor).holes.get('-26,-8')).toBe(-1);
    // the second tap on either tile of the door closes it
    expect(toggleDoor(withDoor, -25, -7)).toMatchObject({ ok: true, action: 'remove', id: 1 });
    // side and bottom walls, near the end of a wall the door shifts to fit
    expect(toggleDoor(base, -30, -4)).toMatchObject({ ok: true, rect: { x: -30, y: -4, w: 1, h: 2 } });
    expect(toggleDoor(base, -23, -2)).toMatchObject({ ok: true, rect: { x: -23, y: -3, w: 1, h: 2 } });
    expect(toggleDoor(base, -24, -1)).toMatchObject({ ok: true, rect: { x: -25, y: -1, w: 2, h: 1 } });
    // corners, floor and open ground are not walls
    expect(toggleDoor(base, -30, -8)).toEqual({ ok: false, reason: 'not_wall' });
    expect(toggleDoor(base, -26, -4)).toEqual({ ok: false, reason: 'not_wall' });
    expect(toggleDoor(base, 5, 5)).toEqual({ ok: false, reason: 'not_wall' });
    // a doorway a corridor made cannot be closed by hand
    const withCorridor = layout({ ...base, corridors: [corridor(1, -27, 0, 2, 5)] });
    expect(toggleDoor(withCorridor, -27, -1)).toEqual({ ok: false, reason: 'door_exists' });
  });
});

describe('phase 2: resize, move, delete land', () => {
  const land = [plot(1, -40, -24, 40, 48)];
  const base = layout({ land, rooms: [room(1, -30, -8, 10, 8)] });
  // a sofa standing on the floor, near the bottom right: foot at tile (-23, -2)
  const sofa = { x: -23 * 16, y: -1 * 16 };

  it('room.edit grows and shrinks in every direction, and keeps its own footprint out of the overlap check', () => {
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 10, h: 8 }, []).ok).toBe(true); // unchanged (style only)
    expect(checkRoomEdit(base, 1, { x: -32, y: -10, w: 14, h: 12 }, []).ok).toBe(true); // all four sides out
    expect(checkRoomEdit(base, 1, { x: -28, y: -6, w: 7, h: 6 }, []).ok).toBe(true); // shrink
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 5, h: 8 }, [])).toEqual({ ok: false, reason: 'too_small' });
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 25, h: 8 }, [])).toEqual({ ok: false, reason: 'too_big' });
    expect(checkRoomEdit(base, 1, { x: -45, y: -8, w: 20, h: 8 }, [])).toEqual({ ok: false, reason: 'no_land' });
    expect(checkRoomEdit(base, 9, { x: -30, y: -8, w: 10, h: 8 }, [])).toEqual({ ok: false, reason: 'missing' });
    const two = layout({ land, rooms: [room(1, -30, -8, 10, 8), room(2, -18, -8, 8, 8)] });
    expect(checkRoomEdit(two, 1, { x: -30, y: -8, w: 13, h: 8 }, [])).toEqual({ ok: false, reason: 'overlap' });
    expect(checkRoomEdit(two, 1, { x: -30, y: -8, w: 11, h: 8 }, []).ok).toBe(true); // touching is fine
  });

  it('room.edit never cuts furniture: has_decor when a piece would fall outside the new floor, or under the new walls', () => {
    // shrinking from the right over the sofa
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 6, h: 8 }, [sofa])).toEqual({ ok: false, reason: 'has_decor' });
    // shrinking from the bottom
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 10, h: 6 }, [sofa])).toEqual({ ok: false, reason: 'has_decor' });
    // shrinking elsewhere keeps it
    // cutting the top-left corner leaves it standing on the new floor
    expect(checkRoomEdit(base, 1, { x: -28, y: -6, w: 8, h: 6 }, [sofa]).ok).toBe(true);
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 10, h: 8 }, [sofa]).ok).toBe(true);
    expect(checkRoomEdit(base, 1, { x: -32, y: -8, w: 12, h: 8 }, [sofa]).ok).toBe(true);
    // growing over a tree that stands outside
    const tree = { x: -17 * 16, y: -3 * 16 };
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 14, h: 8 }, [tree])).toEqual({ ok: false, reason: 'has_decor' });
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 11, h: 8 }, [tree]).ok).toBe(true);
    // growing down so that a lamp outside ends up on the tall south face (room.add refuses that spot too)
    const lamp = { x: -25 * 16, y: 4 * 16 }; // foot at tile (-25, 3)
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 10, h: 10 }, [lamp])).toEqual({ ok: false, reason: 'no_face' });
    expect(checkRoomEdit(base, 1, { x: -30, y: -8, w: 10, h: 8 }, [lamp]).ok).toBe(true);
  });

  it('room.move: land and overlap are checked at the new place; furniture outside may not be under the new room', () => {
    expect(checkRoomMove(base, 1, -20, -4, []).ok).toBe(true);
    expect(checkRoomMove(base, 1, -38, -8, []).ok).toBe(true);
    expect(checkRoomMove(base, 1, -45, -8, [])).toEqual({ ok: false, reason: 'no_land' });
    expect(checkRoomMove(base, 7, 0, 0, [])).toEqual({ ok: false, reason: 'missing' });
    const two = layout({ land, rooms: [room(1, -30, -8, 10, 8), room(2, -18, -8, 8, 8)] });
    expect(checkRoomMove(two, 1, -24, -8, [])).toEqual({ ok: false, reason: 'overlap' });
    // the sofa belongs to the room and goes with it; a tree outside the room blocks the destination
    expect(checkRoomMove(base, 1, -20, -4, [sofa]).ok).toBe(true);
    const tree = { x: -15 * 16, y: -2 * 16 };
    expect(checkRoomMove(base, 1, -20, -4, [sofa, tree])).toEqual({ ok: false, reason: 'has_decor' });
    // a lamp outside where the moved room's south face would stand (tile (-15, 5))
    const lamp = { x: -15 * 16, y: 6 * 16 };
    expect(checkRoomMove(base, 1, -20, -4, [sofa, lamp])).toEqual({ ok: false, reason: 'no_face' });
    expect(checkRoom(base, { x: -20, y: -4, w: 10, h: 8 }, [lamp], 1)).toEqual({ ok: false, reason: 'no_face' });
  });

  it('land.del: only an empty plot, and only when the rest of the land stays in one piece', () => {
    const chain = layout({ land: [plot(1, 59, 0, 8, 8), plot(2, 67, 0, 8, 8), plot(3, 75, 0, 8, 8)] });
    expect(checkLandDel(chain, 3, []).ok).toBe(true); // the end of the chain
    expect(checkLandDel(chain, 2, [])).toEqual({ ok: false, reason: 'would_split' });
    expect(checkLandDel(chain, 1, [])).toEqual({ ok: false, reason: 'would_split' });
    expect(checkLandDel(chain, 9, [])).toEqual({ ok: false, reason: 'missing' });
    // a ring of plots around: removing one leaves the others connected through the first house
    const two = layout({ land: [plot(1, 59, 0, 8, 8), plot(2, -8, 0, 8, 8)] });
    expect(checkLandDel(two, 1, []).ok).toBe(true);
    // busy plots
    const withRoom = layout({ land: [plot(1, 59, 0, 8, 8)], rooms: [room(1, 60, 1, 6, 6)] });
    expect(checkLandDel(withRoom, 1, [])).toEqual({ ok: false, reason: 'plot_busy' });
    // a plot that only carries a room's south face is busy too: the face must stand on land
    const underFace = layout({
      land: [plot(1, 59, 0, 30, 10), plot(2, 59, 10, 30, 4)],
      rooms: [room(1, 61, 2, 8, 8)],
    });
    expect(checkLandDel(underFace, 2, [])).toEqual({ ok: false, reason: 'plot_busy' });
    const withCorridor = layout({ land: [plot(1, 59, 0, 8, 8)], corridors: [corridor(1, 60, 2, 2, 4)] });
    expect(checkLandDel(withCorridor, 1, [])).toEqual({ ok: false, reason: 'plot_busy' });
    expect(checkLandDel(layout({ land: [plot(1, 59, 0, 8, 8)] }), 1, [{ x: 62 * 16, y: 3 * 16 }])).toEqual({
      ok: false,
      reason: 'plot_busy',
    });
    expect(checkLandDel(layout({ land: [plot(1, 59, 0, 8, 8)] }), 1, [{ x: 20, y: 20 }]).ok).toBe(true);
    // validateOp routes them
    expect(validateOp(chain, { t: 'land.del', id: 3 }).ok).toBe(true);
    expect(validateOp(base, { t: 'room.move', id: 1, x: -20, y: -4 }, [sofa]).ok).toBe(true);
  });
});

describe('interior walls', () => {
  // a 16 × 12 room at (0, 0) on land: its floor is x 1..14, y 2..10
  const base = (walls: WallSeg[] = [], doors: Layout['doors'] = []) =>
    layout({ land: [plot(1, -2, -2, 24, 20)], rooms: [room(1, 0, 0, 16, 12)], walls, doors });
  const seg = (id: number, x: number, y: number, w: number, h: number): WallSeg => ({ id, x, y, w, h });

  it('takes straight runs of 2 to 24 tiles on one room floor, clear of furniture', () => {
    const l = base();
    expect(checkWall(l, { x: 3, y: 6, w: 5, h: 1 }, []).ok).toBe(true);
    expect(checkWall(l, { x: 6, y: 3, w: 1, h: 7 }, []).ok).toBe(true);
    // touching the room's own walls is fine (the floor edge is x 1 and 14, y 2 and 10)
    expect(checkWall(l, { x: 1, y: 6, w: 14, h: 1 }, []).ok).toBe(true);
    expect(checkWall(l, { x: 3, y: 6, w: 1, h: 1 }, [])).toEqual({ ok: false, reason: 'too_small' });
    expect(checkWall(l, { x: 3, y: 6, w: 3, h: 2 }, [])).toEqual({ ok: false, reason: 'bad_size' });
    expect(checkWall(l, { x: 3, y: 6, w: 1.5, h: 1 }, [])).toEqual({ ok: false, reason: 'bad_size' });
    // on the room's wall, outside it, or poking out
    expect(checkWall(l, { x: 0, y: 6, w: 4, h: 1 }, [])).toEqual({ ok: false, reason: 'not_inside' });
    expect(checkWall(l, { x: 3, y: 1, w: 4, h: 1 }, [])).toEqual({ ok: false, reason: 'not_inside' });
    expect(checkWall(l, { x: 12, y: 6, w: 4, h: 1 }, [])).toEqual({ ok: false, reason: 'not_inside' });
    expect(checkWall(l, { x: 18, y: 6, w: 3, h: 1 }, [])).toEqual({ ok: false, reason: 'not_inside' });
    // furniture stands there
    expect(checkWall(l, { x: 3, y: 6, w: 5, h: 1 }, [{ x: 5 * TILE, y: 7 * TILE }])).toEqual({
      ok: false,
      reason: 'has_decor',
    });
    expect(checkWall(l, { x: 3, y: 6, w: 5, h: 1 }, [{ x: 5 * TILE, y: 8 * TILE }]).ok).toBe(true);
    // the same wall twice adds nothing; a crossing wall is fine
    const w = base([seg(1, 3, 6, 5, 1)]);
    expect(checkWall(w, { x: 4, y: 6, w: 3, h: 1 }, [])).toEqual({ ok: false, reason: 'overlap' });
    expect(checkWall(w, { x: 5, y: 3, w: 1, h: 6 }, []).ok).toBe(true);
    expect(validateOp(l, { t: 'wall.add', x: 3, y: 6, w: 5, h: 1 }).ok).toBe(true);
    expect(validateOp(l, { t: 'wall.del', x: 3, y: 6, w: 5, h: 1 })).toEqual({ ok: false, reason: 'missing' });
  });

  it('limits the number of walls', () => {
    const many = Array.from({ length: 200 }, (_, i) => seg(i + 1, 3, 3 + (i % 5) * 2, 2, 1));
    expect(checkWall(base(many), { x: 8, y: 4, w: 3, h: 1 }, [])).toEqual({ ok: false, reason: 'limit' });
  });

  it('joins a line drawn in line with an old one, and cuts a piece out when erasing', () => {
    const w = base([seg(1, 3, 6, 4, 1), seg(2, 6, 3, 1, 5)]);
    // touching end to end: one wall
    expect(planWalls(w, { t: 'wall.add', x: 7, y: 6, w: 3, h: 1 })).toEqual({
      remove: [1],
      insert: [{ x: 3, y: 6, w: 7, h: 1 }],
      dropDoors: [],
    });
    // another direction or another line stays apart
    expect(planWalls(w, { t: 'wall.add', x: 9, y: 7, w: 3, h: 1 }).remove).toEqual([]);
    // erasing the middle tile of the horizontal wall leaves 1 + 2: only the 2 stays
    const cut = planWalls(w, { t: 'wall.del', x: 5, y: 6, w: 1, h: 1 });
    expect(cut.remove).toEqual([1]);
    expect(cut.insert).toEqual([{ x: 3, y: 6, w: 2, h: 1 }]);
    // a stroke along one wall of the L erases only walls that run the same way, even over the crossing tile
    const along = planWalls(w, { t: 'wall.del', x: 3, y: 6, w: 4, h: 1 });
    expect(along.remove).toEqual([1]);
    expect(along.insert).toEqual([]);
    const across = planWalls(w, { t: 'wall.del', x: 6, y: 5, w: 1, h: 2 });
    expect(across.remove).toEqual([2]);
    expect(across.insert).toEqual(
      [{ x: 6, y: 7, w: 1, h: 1 }].filter((t) => Math.max(t.w, t.h) >= 2).concat([{ x: 6, y: 3, w: 1, h: 2 }]),
    );
    // a single tile cuts every wall through it
    expect(planWalls(w, { t: 'wall.del', x: 6, y: 6, w: 1, h: 1 }).remove.sort()).toEqual([1, 2]);
    expect(checkWallDel(w, { x: 5, y: 6, w: 1, h: 3 })).toEqual({ ok: false, reason: 'missing' });
    expect(checkWallDel(w, { x: 5, y: 5, w: 4, h: 1 })).toEqual({ ok: false, reason: 'missing' });
    expect(checkWallDel(w, { x: 5, y: 6, w: 1, h: 1 }).ok).toBe(true);
    expect(checkWallDel(w, { x: 6, y: 5, w: 1, h: 3 }).ok).toBe(true);
    expect(checkWallDel(w, { x: 5, y: 8, w: 1, h: 2 })).toEqual({ ok: false, reason: 'missing' });
    expect(checkWallDel(w, { x: 5, y: 6, w: 2, h: 2 })).toEqual({ ok: false, reason: 'bad_size' });
    expect(wallAt(w, 6, 6)?.id).toBe(1);
    expect(wallAt(w, 6, 4)?.id).toBe(2);
    expect(wallAt(w, 0, 0)).toBeUndefined();
  });

  it('derive: solid 1-tile walls with pieces that end like the room walls, and the room stays one zone', () => {
    const d = derive(base([seg(1, 5, 6, 6, 1), seg(2, 8, 3, 1, 3)]));
    const hs = d.walls.filter((t) => t.part === 'ih');
    expect(hs.map((t) => t.tx)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(hs.map((t) => t.end)).toEqual(['L', 'M', 'M', 'M', 'M', 'R']);
    // the vertical wall ends on the horizontal one: it carries on into it, and its top end is closed
    const vs = d.walls.filter((t) => t.part === 'iv');
    expect(vs.map((t) => [t.ty, t.end])).toEqual([
      [3, 'T'],
      [4, 'M'],
      [5, 'M'],
    ]);
    const st = solidTiles(d);
    for (let tx = 5; tx <= 10; tx++) expect(st.has(`${tx},6`)).toBe(true);
    for (let ty = 3; ty <= 5; ty++) expect(st.has(`8,${ty}`)).toBe(true);
    expect(st.has('7,5')).toBe(false);
    expect(d.zones).toHaveLength(1);
    // a wall that crosses draws the horizontal piece once, and both are solid
    const x = derive(base([seg(1, 3, 6, 5, 1), seg(2, 5, 3, 1, 6)]));
    expect(x.walls.filter((t) => t.tx === 5 && t.ty === 6)).toHaveLength(1);
    expect(solidTiles(x).has('5,6')).toBe(true);
    // a wall that is not on any room floor is ignored
    expect(derive(base([seg(1, 30, 6, 3, 1)])).walls.filter((t) => t.part === 'ih')).toHaveLength(0);
  });

  it('doors: a 2-tile gap in an interior wall, closed again by tapping it', () => {
    const l = base([seg(1, 3, 6, 8, 1), seg(2, 8, 2, 1, 4)]);
    const t = toggleDoor(l, 5, 6);
    expect(t).toEqual({ ok: true, action: 'add', room: 1, rect: { x: 5, y: 6, w: 2, h: 1 } });
    // the last tile of a wall opens the pair before it
    expect(toggleDoor(l, 10, 6)).toEqual({ ok: true, action: 'add', room: 1, rect: { x: 9, y: 6, w: 2, h: 1 } });
    expect(toggleDoor(l, 8, 5)).toEqual({ ok: true, action: 'add', room: 1, rect: { x: 8, y: 4, w: 1, h: 2 } });
    expect(toggleDoor(l, 4, 8)).toEqual({ ok: false, reason: 'not_wall' });
    const withDoor = base([seg(1, 3, 6, 8, 1)], [{ id: 1, x: 5, y: 6, w: 2, h: 1 }]);
    const d = derive(withDoor);
    expect(d.doors).toHaveLength(1);
    expect(d.doors[0]).toMatchObject({ inner: true, manual: true, room: 1, w: 2, h: 1 });
    expect(d.holes.get('5,6')).toBe(-1);
    const st = solidTiles(d);
    expect(st.has('5,6')).toBe(false);
    expect(st.has('6,6')).toBe(false);
    expect(st.has('4,6')).toBe(true);
    expect(st.has('7,6')).toBe(true);
    // the pieces next to the gap end with a cap
    const ends = d.walls.filter((w) => w.part === 'ih').map((w) => [w.tx, w.end]);
    expect(ends).toContainEqual([4, 'R']);
    expect(ends).toContainEqual([7, 'L']);
    expect(toggleDoor(withDoor, 6, 6)).toMatchObject({ ok: true, action: 'remove', id: 1 });
    expect(toggleDoor(withDoor, 4, 6)).toEqual({ ok: true, action: 'add', room: 1, rect: { x: 3, y: 6, w: 2, h: 1 } });
    // a door whose wall is erased is dropped by the plan, and ignored by derive until a wall is there again
    expect(planWalls(withDoor, { t: 'wall.del', x: 6, y: 6, w: 1, h: 1 }).dropDoors).toEqual([1]);
    expect(planWalls(withDoor, { t: 'wall.del', x: 9, y: 6, w: 1, h: 1 }).dropDoors).toEqual([]);
    expect(derive(base([], [{ id: 1, x: 5, y: 6, w: 2, h: 1 }])).doors).toHaveLength(0);
  });

  it('room.edit may not leave a wall outside the floor; room.move and room.del are not blocked by walls', () => {
    const l = base([seg(1, 3, 6, 6, 1)]);
    // floor x 1..14 → shrink the room from the right to 10 wide: floor x 1..8, wall ends at x 8: fits
    expect(checkRoomEdit(l, 1, { x: 0, y: 0, w: 10, h: 12 }, []).ok).toBe(true);
    expect(checkRoomEdit(l, 1, { x: 0, y: 0, w: 9, h: 12 }, [])).toEqual({ ok: false, reason: 'has_wall' });
    expect(checkRoomEdit(l, 1, { x: 0, y: 5, w: 16, h: 7 }, [])).toEqual({ ok: false, reason: 'has_wall' });
    expect(checkRoomEdit(l, 1, { x: 0, y: 0, w: 20, h: 14 }, []).ok).toBe(true);
    expect(checkRoomMove(l, 1, 2, 2, []).ok).toBe(true);
    expect(validateOp(l, { t: 'room.del', id: 1 }).ok).toBe(true);
    // a wall of a deleted room is not in the layout the server sends: nothing is drawn for it
    expect(derive({ ...l, rooms: [] }).walls).toHaveLength(0);
  });
});

describe('the tall south face and the automatic doors', () => {
  const land = (h = 30) => layout({ land: [plot(1, 59, 0, 30, h)] });

  it('reserves the 2 tiles under a room: land, no other room, no furniture', () => {
    // a 10 x 8 room at y 2 ends at row 10: its face is rows 10 and 11
    const l = land(12);
    expect(checkRoom(l, { x: 60, y: 2, w: 10, h: 8 }, []).ok).toBe(true);
    // the land stops one row short of the face
    expect(checkRoom(land(11), { x: 60, y: 2, w: 10, h: 8 }, [])).toEqual({ ok: false, reason: 'no_face' });
    // another room right under it takes the face
    expect(checkRoom(layout({ ...l, rooms: [room(1, 60, 10, 8, 8)] }), { x: 60, y: 2, w: 10, h: 8 }, [])).toEqual({
      ok: false,
      reason: 'no_face',
    });
    // ... and the room under another room cannot stand in that room's face either
    expect(checkRoom(layout({ ...land(), rooms: [room(1, 60, 2, 10, 8)] }), { x: 60, y: 11, w: 8, h: 8 }, [])).toEqual({
      ok: false,
      reason: 'no_face',
    });
    expect(checkRoom(layout({ ...land(), rooms: [room(1, 60, 2, 10, 8)] }), { x: 60, y: 12, w: 8, h: 8 }, []).ok).toBe(
      true,
    );
    // a piece of furniture standing on the face
    expect(checkRoom(l, { x: 60, y: 2, w: 10, h: 8 }, [{ x: 64 * TILE, y: 11 * TILE }])).toEqual({
      ok: false,
      reason: 'no_face',
    });
  });

  it('is solid under every room, except across a doorway and where a narrow corridor runs through', () => {
    const base = layout({ ...land(), rooms: [room(1, 60, 2, 10, 8)] });
    const d = derive(base);
    expect(d.faces).toEqual([{ room: 1, rect: { x: 60, y: 10, w: 10, h: 2 } }]);
    const t = solidTiles(d);
    for (let tx = 60; tx < 70; tx++) for (const ty of [10, 11]) expect(t.has(`${tx},${ty}`), `${tx},${ty}`).toBe(true);
    // a 2-wide corridor going down through the face stays walkable
    const lane = derive(layout({ ...base, corridors: [corridor(1, 63, 10, 2, 6)] }));
    expect(solidTiles(lane).has('63,10')).toBe(false);
    expect(solidTiles(lane).has('62,10')).toBe(true);
    // a 4-deep corridor along the face does not open it
    const wide = derive(layout({ ...base, corridors: [corridor(1, 60, 10, 10, 4)] }));
    expect(solidTiles(wide).has('63,10')).toBe(true);
  });

  it('cuts every north and south doorway into 2-tile automatic doors, the top of a south door on the face cap line', () => {
    const rooms = [room(1, 60, 2, 10, 8), room(2, 60, 14, 10, 8)];
    const doors = [
      { id: 1, x: 64, y: 9, w: 2, h: 1 },
      { id: 2, x: 64, y: 14, w: 2, h: 2 },
    ];
    const d = derive(layout({ ...land(), rooms, doors }));
    expect(d.autoDoors).toEqual([
      { room: 1, side: 's', x: 64, y: 9, w: 2, h: 1, px: 64 * TILE, top: 10 * TILE },
      { room: 2, side: 'n', x: 64, y: 14, w: 2, h: 2, px: 64 * TILE, top: 14 * TILE },
    ]);
    // the face has no solid tile across the south doorway (the door itself is solid while shut: engine side)
    const t = solidTiles(d);
    expect(t.has('64,10')).toBe(false);
    expect(t.has('65,11')).toBe(false);
    expect(t.has('63,10')).toBe(true);
    // the closed picture keeps the walls whole; the open one has the doorway
    const closed = derive(layout({ ...land(), rooms, doors }), { closed: true });
    expect(closed.holes.size).toBe(0);
    expect(closed.autoDoors).toEqual(d.autoDoors);
    expect(d.holes.size).toBe(6);
  });
});

describe('deleted rooms', () => {
  const parse = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o }), 4000);

  it('asks which ones can still come back, and brings one back by its id', () => {
    expect(parse({ t: 'room.gone' })).toMatchObject({ ok: true, msg: { t: 'room.gone' } });
    expect(parse({ t: 'room.undo', id: 3 }).ok).toBe(true);
    for (const id of [undefined, 0, 1.5, '3']) expect(parse({ t: 'room.undo', id }).ok).toBe(false);
  });
});
