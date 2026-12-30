// The building of the 3D office: the same rooms, walls and doors the movement engine uses, as a model you can look into.
// x/y and sizes are map pixels (16 to a tile, about a metre), z is the height above the floor. Everything is made in code.
//
// Walls are as thin as walls are. The ones between the camera and their room sink into the floor (wallSinks), so a room
// always shows its far walls at full height and never hides behind its near ones.
import {
  AREA_FLOOR_STYLES,
  AREA_PATCHES,
  type Derived,
  derive,
  houseRect,
  type Layout,
  TILE,
  type TileRect,
} from '@tangwong/protocol';
import * as A from '../art/art.js';
import { DECOR_BY_ID, decorAs, decorSize } from '../art/decor';
import type { Door } from './area-door';
import type { DoorState } from './auto-door';
import { OPEN_LAST } from './auto-door';
import type { PlacedDecor } from './engine';
import { patchTiles } from './layout';
import { artwork, bed, furnish, planter, tree } from './office-furniture';
import type { Bounds, Pool } from './office-gl';
import { type Geometry, HUNG, M, type Paint, paint, SINK, type Side, shade } from './office-mesh';
import type { Pictures } from './office-picture';

/** How high walls stand, how much of a near one stays, how thick they are and how high a door is. */
export const WALL = 38;
const STUB = 8;
const THICK = 5;
const DOOR = 33;

const white = paint('#f3f0e8');
const steel = paint('#3b4148', M.metal);
const timber = paint('#8a5a3c', M.wood);
const oak = paint('#c98f5c', M.wood);
const kerb = paint('#cfcac0', M.stone);
const paving = paint('#cbc5b9', M.slab);
const facing = paint('#e6e0d3', M.matte);

/** A floor of the room builder as a material: what it is made of, its colour and the colour of its joints or second tile. */
const FLOORS: readonly [Paint, Paint?][] = [
  [paint('#bd9450', M.plank)],
  [paint('#97806a', M.plank)],
  [paint('#e9e1d5', M.tile), paint('#cfc3b2')],
  [paint('#e6e5ea', M.tile), paint('#a6a6b2')],
  [paint('#b2664a', M.herring)],
  [paint('#94938c', M.stone)],
  [paint('#ccb99f', M.tile), paint('#b09b81')],
  [paint('#ab6240', M.plank), paint('#4d3024')],
  [paint('#ad5f59', M.brick), paint('#6b4043')],
  [paint('#e8e2a6', M.tile), paint('#f4f0d2')],
  [paint('#ac7272', M.check), paint('#c4aa92')],
  [paint('#d2d2de', M.tile), paint('#8f8fa8')],
  [paint('#549a55', M.grass)],
  [paint('#a48a57', M.loose)],
  [paint('#c38351', M.loose)],
  [paint('#9c8c73', M.loose)],
  [paint('#e0b05e', M.loose)],
  [paint('#1f5a80', M.water)],
  [paint('#38a0b4', M.water)],
  [paint('#d37a54', M.tile), paint('#a8583a')],
  [paint('#d5cfc7', M.slab), paint('#a39c92')],
  [paint('#b0b0b0', M.slab), paint('#858585')],
  [paint('#d6c9b7', M.slab), paint('#a4967f')],
  [paint('#8f99a8', M.slab), paint('#697282')],
  [paint('#55525a', M.loose)],
  [paint('#62676e', M.plate), paint('#9b9ea4')],
  [paint('#7293b8', M.plate), paint('#5c7aa0')],
  [paint('#d2d4d9', M.plate), paint('#8f949c')],
  [paint('#a9b0b9', M.plate), paint('#7d858f')],
  [paint('#8686b0', M.check), paint('#6f6f9e')],
  [paint('#bbbbc3', M.plate), paint('#8b8b96')],
];
/** A wall style: its surface, a second colour where the pattern has one, and the strip along the floor. */
const WALLS: readonly { face: Paint; other?: Paint; foot: Paint }[] = [
  { face: paint('#f0ebdf'), foot: paint('#b9b2a2') },
  { face: paint('#cbcbcc'), foot: paint('#8e8f93') },
  { face: paint('#b98549', M.board), foot: paint('#6f4a2c', M.wood) },
  { face: paint('#dd7472'), foot: paint('#d9933f') },
  { face: paint('#8abbe0'), foot: paint('#c98a4c') },
  { face: paint('#b35c58'), foot: paint('#dca552') },
  { face: paint('#8488c4'), foot: paint('#5f5a9e') },
  { face: paint('#a9acbd', M.rib), foot: paint('#7f8398') },
  { face: paint('#d3c19f'), foot: paint('#c47f45') },
  { face: paint('#c6cad8', M.plate), other: paint('#8d92a6'), foot: paint('#7d8197') },
  { face: paint('#bcd5e4', M.check), other: paint('#e4f1f4'), foot: paint('#8aa3b8') },
];
export const floorLook = (i: number) => FLOORS[i] ?? FLOORS[0]!;
const wallLook = (i: number) => WALLS[i] ?? WALLS[0]!;

/**
 * How far each wall sinks for a camera turned this way: 13 numbers, for every side and for what hangs on it. A wall is up
 * while the camera looks at its room side and down once the camera stands behind it.
 */
export function wallSinks(yaw: number, out: Float32Array = new Float32Array(13)): Float32Array {
  const step = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  const down = {
    none: 0,
    n: step(0.12, 0.42, -c),
    s: step(0.12, 0.42, c),
    w: step(0.36, 0.62, -s),
    e: step(0.36, 0.62, s),
    // a wall with a room on both sides is in the way from either
    h: step(0.12, 0.42, Math.abs(c)),
    v: step(0.36, 0.62, Math.abs(s)),
  };
  for (const [side, t] of Object.entries(down) as [Side, number][]) {
    out[SINK[side]] = t * (WALL - STUB);
    if (side !== 'none') out[SINK[side] + HUNG] = t * (WALL + 10);
  }
  return out;
}

/** What is left of a stretch after the parts someone took: free pieces of at least `least`, in order. */
export function freeRuns(from: number, to: number, taken: readonly [number, number][], least: number) {
  const out: [number, number][] = [];
  let at = from;
  for (const [a, b] of [...taken, [to, to] as const].sort((p, q) => p[0] - q[0])) {
    const end = Math.min(a, to);
    if (end - at >= least) out.push([at, end]);
    at = Math.max(at, b);
  }
  return out;
}

/** Tiles in a row become runs [first, last]. */
export function runsOf(tiles: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const t of [...new Set(tiles)].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[1] === t - 1) last[1] = t;
    else out.push([t, t]);
  }
  return out;
}

const tileKey = (tx: number, ty: number) => `${tx},${ty}`;
const FACE = { n: 0, s: 0, h: 0, w: -Math.PI / 2, e: -Math.PI / 2, v: -Math.PI / 2, none: 0 } as const;

export function buildOffice(
  m: Geometry,
  layout: Layout,
  decor: readonly PlacedDecor[],
  night: boolean,
  pictures: Pictures | null = null,
  gates: readonly Door[] = [],
): { pools: Pool[]; bounds: Bounds } {
  const geo = derive(layout);
  const pools: Pool[] = [];
  const v3 = layout.map === 'v3';
  const random = A.mulberry32(layout.rooms.length * 31 + layout.land.length * 7 + 5);

  function floor(x: number, y: number, w: number, d: number, style: number, z = 0) {
    const [p, joint] = floorLook(style);
    m.second(joint).flat(x + w / 2, y + d / 2, z, w, d, p);
    m.second();
  }
  const tiles = (r: TileRect, style: number, z: number) =>
    floor(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE, style, z);

  /** The lights of a room at night: a soft base from wall to wall, and lamps in the ceiling that leave the corners darker. */
  function ceiling(r: Bounds, k: number) {
    const w = r.x1 - r.x0,
      d = r.y1 - r.y0;
    const mid = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
    pools.push({ ...mid, rx: w / 2, ry: d / 2, color: 0xffe0b4, power: 0.06 * k, even: true, dusk: true });
    const nx = Math.max(1, Math.round(w / 96)),
      ny = Math.max(1, Math.round(d / 88));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++)
        pools.push({
          x: r.x0 + ((i + 0.5) * w) / nx,
          y: r.y0 + ((j + 0.5) * d) / ny,
          rx: Math.min(120, Math.max(60, (w / nx) * 0.95)),
          ry: Math.min(110, Math.max(56, (d / ny) * 0.95)),
          color: 0xffd6a0,
          power: 0.36 * k,
          room: r,
          dusk: true,
        });
  }

  /**
   * A thin wall from (x0, y0) to (x1, y1) along one axis. `front` is the look of the side toward +y (or +x), `back` of the
   * other; `near` and `far` say whether a strip runs along the floor there.
   */
  function wall(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    side: Side,
    front: number | null,
    back: number | null,
    height = WALL,
  ) {
    const along = FACE[side] !== 0;
    const long = along ? y1 - y0 : x1 - x0,
      thick = along ? x1 - x0 : y1 - y0;
    if (long <= 0.5) return;
    m.at((x0 + x1) / 2, (y0 + y1) / 2, 0, FACE[side]).on(side);
    for (const [style, k] of [
      [front, 1],
      [back, -1],
    ] as const) {
      const look = style === null ? { face: facing, foot: kerb } : wallLook(style);
      m.second('other' in look ? look.other : undefined);
      m.front(0, (thick / 2) * k, 0, long, height, look.face, undefined, k < 0);
      m.second();
      if (m.detail) m.box(0, (thick / 2 + 0.3) * k, 0, long, 0.7, 2.6, look.foot);
    }
    // the ends show where a doorway cuts the wall and where a near wall is down
    for (const k of [-1, 1]) m.box((long / 2 - 0.05) * k, 0, 0, 0.1, thick, height, facing);
    m.box(0, 0, height, long + 0.8, thick + 1.2, 1.1, white, 0, 0.4);
    m.at().on();
  }

  /** A window that shows the day outside; at night it is dark from inside and glows from outside. */
  function pane(x: number, y: number, side: Side, w: number, h: number, z = 12, out = 1) {
    m.at(x, y, 0, FACE[side]).on(side, true);
    const frame = white;
    for (const k of [1, -1]) {
      const at = (THICK / 2 + 0.12) * k;
      const glass =
        k === out ? paint('#a9cfe6', M.view) : paint(night ? '#ffce7a' : '#9fb9c4', night ? M.glow : M.glass);
      m.front(0, at, z, w, h, glass, undefined, k < 0);
      for (const e of [-1, 1]) m.box((w / 2) * e, at, z, 1.5, 1.4, h, frame);
      m.box(0, at, z + h - 0.4, w + 2.4, 1.6, 1.5, frame);
      if (w > 20)
        for (let i = 1; i < Math.round(w / 13); i++)
          m.box(-w / 2 + (w * i) / Math.round(w / 13), at, z, 0.8, 1, h, frame);
      m.box(0, at + 0.9 * k, z - 1.3, w + 3.4, 3.2, 1.3, frame, 0, 0.3);
    }
    m.at().on();
  }

  /** The frame around a doorway, with a small light: green when it opens for everyone, red when it is locked. */
  function doorway(x: number, y: number, side: Side, wide: number, locked: boolean) {
    m.at(x, y, 0, FACE[side]);
    for (const k of [-1, 1]) m.box(k * (wide / 2 - 0.7), 0, 0, 1.5, THICK + 1.6, DOOR, steel);
    m.box(0, 0, DOOR, wide + 0.4, THICK + 1.6, 1.6, steel, 0, 0.3);
    m.box(0, THICK / 2 + 0.9, DOOR + 0.35, 3.4, 0.4, 0.8, paint(locked ? '#ff5a4c' : '#58e39b', M.glow));
    m.box(0, 0, 0.1, wide, THICK + 1, 0.22, paint('#7d8086', M.metal));
    m.at();
  }

  /** The wall above a doorway: it leaves with the wall. */
  function header(x: number, y: number, side: Side, wide: number, front: number | null, back: number | null) {
    m.at(x, y, 0, FACE[side]).on(side, true);
    const z = DOOR + 1.6,
      h = WALL - z;
    m.front(0, THICK / 2, z, wide, h, front === null ? facing : wallLook(front).face);
    m.front(0, -THICK / 2, z, wide, h, back === null ? facing : wallLook(back).face, undefined, true);
    m.box(0, 0, WALL, wide + 0.8, THICK + 1.2, 1.1, white, 0, 0.4);
    m.at().on();
  }

  // ---- the furniture first: what hides most is drawn first, so the floors under it cost nothing -----------------
  // things that hang on a wall or stand against it keep windows away
  const hung: { x0: number; x1: number; y: number; h: number }[] = [];
  const tops = decor.flatMap((p) => {
    const d = DECOR_BY_ID.get(p.item);
    if (!d) return [];
    const { w, h } = decorSize(decorAs(d, p.at), p.turn, p.w, p.h);
    if (d.kind === 'wall' || (d.kind === 'stand' && h > 30)) hung.push({ x0: p.x - 2, x1: p.x + w + 2, y: p.y, h });
    return [{ p, d, w, h }];
  });
  furnish(m, tops, geo, pools, night, pictures);

  // ---- the rooms ------------------------------------------------------------------------------------------------
  const shared = new Set<string>();
  for (const r of geo.sharedCols) for (let ty = r.y; ty < r.y + r.h; ty++) shared.add(tileKey(r.x, ty));
  const roomAt = (tx: number, ty: number) =>
    geo.rooms.find(({ inner: r }) => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h);
  /** Where the middle of a side wall's thin wall stands within its tile. */
  const sideX = (tx: number, ty: number, side: 'w' | 'e') =>
    shared.has(tileKey(tx, ty))
      ? tx * TILE + TILE / 2
      : side === 'w'
        ? (tx + 1) * TILE - THICK / 2
        : tx * TILE + THICK / 2;

  const done = new Set<string>();
  for (const room of geo.rooms) {
    m.mark();
    const f = room.footprint;
    const mine = geo.walls.filter((t) => t.room === room.id);
    const y0 = f.y * TILE,
      y1 = (f.y + f.h) * TILE;
    const left = sideX(f.x, f.y + 3, 'w') - THICK / 2,
      right = sideX(f.x + f.w - 1, f.y + 3, 'e') + THICK / 2;
    // the floor reaches the middle of a wall that two rooms share
    floor(left + 1, y0 + 2 * TILE - THICK + 1, right - left - 2, y1 - y0 - 3 * TILE + 2 * THICK - 2, room.floor, 0.12);
    ceiling({ x0: left, y0: y0 + 2 * TILE - THICK, x1: right, y1: y1 - TILE + THICK }, 1);

    const ends = (a: number, b: number): [number, number] => [
      a === f.x ? left : a * TILE,
      b === f.x + f.w - 1 ? right : (b + 1) * TILE,
    ];
    // north: two tiles deep on the map, a thin wall on the room's side of them here
    const back = y0 + 2 * TILE - THICK;
    for (const [a, b] of runsOf(mine.filter((t) => t.part === 'n1').map((t) => t.tx))) {
      const [p, q] = ends(a, b);
      wall(p, back, q, back + THICK, 'n', room.wall, null);
      // whatever stands or hangs along this wall, then a window in each wide gap that is left
      const taken = hung
        .filter((o) => o.y >= y0 && o.y <= y0 + 3 * TILE + 6)
        .map((o): [number, number] => [o.x0, o.x1]);
      for (const [u, v] of freeRuns(p + 7, q - 7, taken, 34)) {
        const n = Math.max(1, Math.floor((v - u) / 74));
        for (let i = 0; i < n; i++) {
          const w = Math.min(38, (v - u) / n - 14);
          pane(u + ((i + 0.5) * (v - u)) / n, back + THICK / 2, 'n', w, 16);
        }
      }
      // the strip behind it: a low ledge inside a house, a bed of plants outside
      const above = roomAt(a, f.y - 1) ?? roomAt(b, f.y - 1);
      if (above) {
        m.box((p + q) / 2, y0 + 13, 0, q - p, 27, 9, wallLook(above.wall).face);
        m.box((p + q) / 2, y0 + 13, 9, q - p + 0.4, 28, 1, oak, 0, 0.4);
      } else bed(m, p, y0 + 2, q - p, 2 * TILE - THICK - 2, room.id + 3, 0.55);
    }
    // south
    const front = y1 - TILE;
    for (const [a, b] of runsOf(mine.filter((t) => t.part === 'bot').map((t) => t.tx))) {
      const [p, q] = ends(a, b);
      wall(p, front, q, front + THICK, 's', null, room.wall);
      // (its foot outside; the bed of plants in front of it follows below)
      m.flat((p + q) / 2, front + 10.5, 0.1, q - p, 11, paving);
    }
    // west and east
    for (const side of ['w', 'e'] as const) {
      const tx = side === 'w' ? f.x : f.x + f.w - 1;
      for (const [a, b] of runsOf(mine.filter((t) => t.part === 'side' && t.tx === tx).map((t) => t.ty))) {
        const both = shared.has(tileKey(tx, a));
        const key = `${tx},${a},${b}`;
        if (both && done.has(key)) continue;
        done.add(key);
        const x = sideX(tx, a, side);
        const other = both
          ? geo.rooms.find(
              (r) =>
                r !== room &&
                (r.footprint.x === tx || r.footprint.x + r.footprint.w - 1 === tx) &&
                a >= r.footprint.y &&
                a < r.footprint.y + r.footprint.h,
            )
          : undefined;
        const from = a === f.y + 2 ? back : a * TILE,
          to = b === f.y + f.h - 2 ? front + THICK : (b + 1) * TILE;
        // `front` is the side toward +x: this room for its west wall, the neighbour for its east wall
        const [plus, minus] = side === 'w' ? [room.wall, other?.wall ?? null] : [other?.wall ?? null, room.wall];
        wall(x - THICK / 2, from, x + THICK / 2, to, both ? 'v' : side, plus, minus);
        if (!both) {
          const strip = side === 'w' ? x - 8 : x + 8;
          m.flat(strip, (from + to) / 2, 0.1, 11, to - from, paving);
        }
      }
    }
    // walls inside the room
    for (const [part, side] of [
      ['ih', 'h'],
      ['iv', 'v'],
    ] as const) {
      const lines = new Map<number, number[]>();
      for (const t of mine)
        if (t.part === part) {
          const [line, at] = part === 'ih' ? [t.ty, t.tx] : [t.tx, t.ty];
          (lines.get(line) ?? lines.set(line, []).get(line)!).push(at);
        }
      for (const [line, ats] of lines)
        for (const [a, b] of runsOf(ats)) {
          const mid = line * TILE + TILE / 2;
          const [p, q] = [a * TILE - 5, (b + 1) * TILE + 5];
          if (part === 'ih') wall(Math.max(p, left), mid - 2, Math.min(q, right), mid + 2, side, room.wall, room.wall);
          else wall(mid - 2, Math.max(p, back), mid + 2, Math.min(q, front + THICK), side, room.wall, room.wall);
        }
    }
  }

  // the land right outside each south wall cannot be walked on: a bed of plants in front of the house
  for (const { room, rect, tiles: shown } of geo.faces) {
    const cells = new Set<number>();
    for (const [x, y, w, d] of geo.solids)
      if (y === rect.y * TILE && d === rect.h * TILE && x >= rect.x * TILE && x < (rect.x + rect.w) * TILE)
        for (let t = x / TILE; t < (x + w) / TILE; t++) if (!shown || shown.some((q) => q.tx === t)) cells.add(t);
    for (const [a, b] of runsOf([...cells]))
      bed(m, a * TILE + 1, rect.y * TILE + 1, (b - a + 1) * TILE - 2, rect.h * TILE - 3, room);
  }

  for (const d of geo.doors) {
    const side = d.side === 'w' || d.side === 'e';
    const room = layout.rooms.find((r) => r.id === d.room);
    const style = room?.wall ?? 0;
    const floorOf = d.corridor ? layout.corridors.find((c) => c.id === d.corridor)?.floor : room?.floor;
    tiles(d, floorOf ?? 0, 0.16);
    const wide = (side ? d.h : d.w) * TILE;
    let x = (d.x + d.w / 2) * TILE,
      y = (d.y + d.h / 2) * TILE;
    if (d.inner) {
      m.at(x, y, 0, side ? -Math.PI / 2 : 0);
      for (const k of [-1, 1]) m.box(k * (wide / 2 - 0.7), 0, 0, 1.5, 6, DOOR, timber);
      m.at();
      continue;
    }
    const both = side && shared.has(tileKey(d.x, d.y));
    if (side) x = sideX(d.x, d.y, d.side as 'w' | 'e');
    else y = d.side === 'n' ? (d.y + 2) * TILE - THICK / 2 : d.y * TILE + THICK / 2;
    const key = `d${d.x},${d.y}`;
    if (done.has(key)) continue;
    done.add(key);
    doorway(x, y, d.side, wide, !!room?.locked);
    // at night light falls out of the door
    const [ox, oy] = { n: [0, -13], s: [0, 13], w: [-13, 0], e: [13, 0] }[d.side];
    pools.push({
      x: x + ox!,
      y: y + oy!,
      rx: side ? 40 : 30,
      ry: side ? 30 : 36,
      color: 0xffcf94,
      power: 0.34,
      dusk: true,
    });
    const inFront = d.side === 'n' || d.side === 'w';
    header(x, y, both ? 'v' : d.side, wide, inFront ? style : null, inFront ? null : style);
    // the way through the bed in front of a south door
    if (d.side === 's') tiles({ x: d.x, y: d.y + 1, w: d.w, h: 2 }, floorOf ?? 0, 0.08);
  }

  if (A.SOLIDS.length) classic();

  // the ways to the other areas of the house (ADR 0053), each with a lamp at night
  for (const g of gates) {
    gate(m, g);
    pools.push({ x: g.x, y: g.y, rx: 44, ry: 40, color: 0xffcf94, power: 0.4, dusk: true });
  }

  // ---- the ground, last: nearly all of it is hidden ---------------------------------------------------------------
  const ground = layout.corridors[0]?.floor ?? 0;
  layout.corridors.forEach((c, i) => {
    tiles(c, c.floor, 0.02 + 0.01 * (i % 5));
    ceiling({ x0: c.x * TILE, y0: c.y * TILE, x1: (c.x + c.w) * TILE, y1: (c.y + c.h) * TILE }, 0.55);
  });
  const plots = v3 ? [...layout.land] : [houseRect(layout), ...layout.land];
  // an area has ground of its own, with paths or a pond on it
  const own = layout.ground;
  for (const plot of plots) {
    if (own ? own.floor === 'grass' : !v3)
      m.flat((plot.x + plot.w / 2) * TILE, (plot.y + plot.h / 2) * TILE, 0, plot.w * TILE, plot.h * TILE, lawn);
    else tiles(plot, own && own.floor !== 'grass' ? AREA_FLOOR_STYLES[own.floor] : ground, 0);
    for (const p of (own && AREA_PATCHES[own.kind]) ?? []) {
      const r = patchTiles(p, plot);
      tiles(r, p.style, 0.06);
      if (!p.solid) continue;
      // the stones around a pond
      const [x, y, w, d] = [r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE];
      for (const k of [0, 1]) {
        m.box(x + w / 2, y + d * k, 0, w + 4, 4, 1.8, kerb, 0, 0.5);
        m.box(x + w * k, y + d / 2, 0, 4, d + 4, 1.8, kerb, 0, 0.5);
      }
    }
  }
  edge(m, geo, plots);
  const bounds = { ...geo.bounds };
  outside(m, geo, bounds, random);
  return { pools, bounds };

  /** The first house: its own things have no list, so they are told apart by the ground they block. */
  function classic() {
    if (A.FX1 > A.FX0) {
      floor(A.FX0, A.FY0, A.FX1 - A.FX0, A.FY1 - A.FY0, 0, 0.1);
      ceiling({ x0: A.FX0, y0: A.FY0, x1: A.FX1, y1: A.FY1 }, 0.9);
    }
    if (A.MAP.gap) {
      const [l, r] = A.MAP.gap;
      floor(l, 0, r - l, A.FY0, 20, 0.11);
    }
    const meeting = A.ZONES.find((z) => z.id === 'meet');
    if (meeting) {
      floor(...meeting.r, 5, 0.12);
      const [x, y, w, d] = meeting.r;
      ceiling({ x0: x, y0: y, x1: x + w, y1: y + d }, 1);
    }
    for (const [x, y, w, d] of A.SOLIDS) {
      const cx = x + w / 2,
        cy = y + d / 2;
      if (w === 12 && d === 4) tree(m, cx, cy, 36 + ((x * 7) % 13), x + y);
      else if (w === 14 && d === 6) {
        // a post of the house on its stone foot, cut off where the floor above would begin
        m.box(cx, cy, 0, 13, 10, 2.6, paint('#a8a297', M.stone), 0, 0.8);
        m.box(cx, cy, 2.6, 7, 6.4, WALL - 1, timber, 0, 0.8);
        m.box(cx, cy, WALL - 1.4, 8.4, 7.8, 2.4, shade(timber, 0.82), 0, 0.5);
      } else if ((y === 0 && d >= 64) || (A.MAP.fused && y === 32)) {
        const front = y + d;
        wall(x, front - THICK, x + w, front, 'n', 2, null);
        const taken = hung
          .filter((o) => o.y >= front - 40 && o.y <= front + 16)
          .map((o): [number, number] => [o.x0, o.x1]);
        const board = A.ZONES.find((z) => z.id === 'board');
        if (board) taken.push([board.r[0] + 8, board.r[0] + board.r[2] - 8]);
        const tv = A.ZONES.find((z) => z.id === 'tv');
        if (tv) taken.push([tv.r[0] + 12, tv.r[0] + 100]);
        for (const [u, v] of freeRuns(x + 8, x + w - 8, taken, 34)) {
          const n = Math.max(1, Math.floor((v - u) / 74));
          for (let i = 0; i < n; i++)
            pane(u + ((i + 0.5) * (v - u)) / n, front - THICK / 2, 'n', Math.min(38, (v - u) / n - 14), 16);
        }
        bed(m, x + 2, y + 2, w - 4, d - THICK - 4, x + 1, d > 40 ? 0.7 : 0.5);
      } else if (w === 64 && d === 20) television(cx, cy, w);
      else if (w === 36 && d === 128) {
        // the open stairs up to the house
        for (let i = 0; i < 12; i++) {
          m.box(cx, y + ((i + 0.5) * d) / 12, 2.6 * (12 - i) - 2, w - 4, d / 12 + 1, 1.5, oak, 0, 0.3);
        }
        for (const k of [-1, 1])
          m.limb(cx + k * (w / 2 - 2), y + d - 3, 1, cx + k * (w / 2 - 2), y + 3, 30, 1.4, 1.4, timber, 6);
      } else if (w === 56 && d === 14) hammock(cx, cy, w);
      else if ((w === 27 && d === 23) || (w === 92 && d === 26)) {
        m.box(cx, cy, 11.4, w, d, 1.5, oak, 0, 0.6);
        for (const i of [-1, 1])
          for (const j of [-1, 1]) m.box(cx + i * (w / 2 - 2.6), cy + j * (d / 2 - 2.6), 0, 1.8, 1.8, 11.4, timber);
      } else if (meeting && x >= meeting.r[0] && w > 6 && d > 4 && d <= 22) {
        if (w < 20) planter(m, cx, cy, 5, 0, x);
        else {
          m.box(cx, cy, 0, w, d, 14, oak, 0, 0.6);
          m.box(cx, cy + d / 2, 2, w - 3, 0.6, 10.5, shade(oak, 1.12));
          m.box(cx, cy + d / 2 + 0.5, 11, w * 0.3, 0.6, 0.8, steel);
        }
      } else {
        const lying = w >= d;
        const room =
          meeting && x >= meeting.r[0] - 8 && y >= meeting.r[1] - 150 && y <= meeting.r[1] + meeting.r[3] + 8;
        const whisper = w === 68 || w === 6;
        if (y > A.FY1 && lying) {
          // the wall around the yard
          m.box(cx, cy, 0, w, 7, 11, paint('#d9cdb8', M.stone));
          m.box(cx, cy, 11, w + 1, 9.4, 1.8, paint('#b98a63', M.brick), 0, 0.5);
          continue;
        }
        const style = whisper ? 8 : room ? 1 : 0;
        const side: Side = lying
          ? (whisper && y < A.MAP.whisperDoor[1]) || (room && d > 20)
            ? 'n'
            : 's'
          : whisper
            ? cx < A.MAP.whisperDoor[0] + 20
              ? 'w'
              : 'e'
            : meeting && x > meeting.r[0] + 40
              ? 'e'
              : 'w';
        const at = side === 'n' ? y + d - THICK / 2 : cy;
        const inner = side === 'n' || side === 'w';
        if (lying) wall(x, at - THICK / 2, x + w, at + THICK / 2, side, inner ? style : null, inner ? null : style);
        else wall(cx - THICK / 2, y - 1, cx + THICK / 2, y + d + 1, side, inner ? style : null, inner ? null : style);
        if (side === 'n' && d > 40) bed(m, x + 2, y + 2, w - 4, d - THICK - 6, x + 3, 0.5);
      }
    }
    const board = A.ZONES.find((z) => z.id === 'board');
    if (board) artwork(m, board.r[0] + board.r[2] / 2, A.FY0, 46, 21, null, 'n');
  }

  function television(x: number, y: number, w: number) {
    m.box(x, y, 0, w, 14, 9, timber, 0, 0.6);
    m.box(x, y + 7, 1.5, w - 4, 0.5, 6.4, shade(oak, 1.05));
    m.box(x, y, 9.4, 14, 5, 0.8, steel);
    m.box(x, y, 11, 48, 2, 25, paint('#16181d', M.gloss), 0, 0.5);
    m.front(x, y + 1.1, 12, 46, 23, paint('#3d7ea6', pictures ? M.screen : M.glow), pictures?.screen(1));
    pools.push({ x, y: y + 26, rx: 60, ry: 44, color: 0x9ad8ff, power: 0.35 });
  }

  function hammock(x: number, y: number, w: number) {
    const cloth = paint('#2f8f92', M.cloth);
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      const at = (k: number) => {
        const t = k / steps - 0.5;
        return [x + t * (w - 6), 6 + 26 * t * t * 1.6] as const;
      };
      const [xa, za] = at(i),
        [xb, zb] = at(i + 1);
      m.limb(xa, y, za, xb, y, zb, 1, 1, i % 3 === 1 ? paint('#e9dcc0', M.cloth) : cloth, 6, false);
      m.box(
        (xa + xb) / 2,
        y,
        (za + zb) / 2,
        xb - xa + 0.4,
        11 - Math.abs(i - 4) * 0.9,
        1,
        i % 3 === 1 ? paint('#e9dcc0', M.cloth) : cloth,
        0,
        0.4,
      );
    }
  }
}

/** A way to another area: two posts and a beam over a stone step, with a short run of fence on either side. */
function gate(m: Geometry, g: Door) {
  m.at(g.x, g.y, 0, g.side === 'n' || g.side === 's' ? 0 : -Math.PI / 2);
  m.box(0, 0, 0, 33, 14, 0.5, paving, 0, 0.3);
  for (const k of [-1, 1]) {
    m.box(k * 18, 0, 0, 3.6, 3.6, DOOR, timber, 0, 0.5);
    m.box(k * 18, 0, DOOR, 4.8, 4.8, 1.4, white, 0, 0.5);
    for (const post of [30, 42]) m.box(k * post, 0, 0, 2.6, 2.6, 13, timber, 0, 0.5);
    for (const z of [4, 9]) m.box(k * 31, 0, z, 24, 1.2, 2, oak);
  }
  m.box(0, 0, DOOR - 5, 34, 2, 3, timber, 0, 0.4);
  m.box(0, 0, DOOR - 1, 34, 2.6, 2.4, timber, 0, 0.5);
  m.at();
}

const lawn = paint('#5f8c4a', M.grass);
const meadow = paint('#6f9455', M.grass);

/** A low stone line where the land ends: people cannot walk past it. */
function edge(m: Geometry, geo: Derived, plots: readonly TileRect[]) {
  const rows = new Map<string, number[]>();
  const add = (key: string, at: number) => (rows.get(key) ?? rows.set(key, []).get(key)!).push(at);
  for (const p of plots)
    for (let ty = p.y; ty < p.y + p.h; ty++)
      for (let tx = p.x; tx < p.x + p.w; tx++) {
        const rim = ty === p.y || ty === p.y + p.h - 1 || tx === p.x || tx === p.x + p.w - 1;
        if (!rim) continue;
        if (!geo.isLand(tx, ty - 1)) add(`h${ty}`, tx);
        if (!geo.isLand(tx, ty + 1)) add(`h${ty + 1}`, tx);
        if (!geo.isLand(tx - 1, ty)) add(`v${tx}`, ty);
        if (!geo.isLand(tx + 1, ty)) add(`v${tx + 1}`, ty);
      }
  for (const [key, ats] of rows) {
    const line = Number(key.slice(1)) * TILE;
    for (const [a, b] of runsOf(ats)) {
      const mid = ((a + b + 1) / 2) * TILE,
        long = (b - a + 1) * TILE + 3;
      if (key[0] === 'h') m.box(mid, line, -0.5, long, 3, 2.1, kerb, 0, 0.4);
      else m.box(line, mid, -0.5, 3, long, 2.1, kerb, 0, 0.4);
    }
  }
}

/** The country around the house: a meadow that fades into haze, with a few trees and bushes that keep clear of the house. */
function outside(m: Geometry, geo: Derived, b: Bounds, random: () => number) {
  const w = b.x1 - b.x0,
    d = b.y1 - b.y0;
  const cx = (b.x0 + b.x1) / 2,
    cy = (b.y0 + b.y1) / 2;
  const count = [10, 22, 34][m.detail]!;
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    const far = 60 + random() * random() * 330;
    // a point on the rim of the house, pushed outward
    const k = 1 / Math.max(Math.abs(Math.cos(a)) / (w / 2), Math.abs(Math.sin(a)) / (d / 2));
    const x = cx + Math.cos(a) * (k + far),
      y = cy + Math.sin(a) * (k + far);
    const tx = Math.floor(x / TILE),
      ty = Math.floor(y / TILE);
    let clear = true;
    for (let j = -3; j <= 3 && clear; j++) for (let l = -3; l <= 3; l++) if (geo.isLand(tx + j, ty + l)) clear = false;
    if (!clear) continue;
    const size = 36 + random() * 28;
    m.mark();
    // the light maps end somewhere out here: a soft spot under each tree keeps it on the ground
    m.shadow(x + size * 0.1, y - size * 0.05, 0.2, size * 0.42, size * 0.34);
    tree(m, x, y, size, i * 13 + 1);
  }
  m.flat(cx, cy, -0.4, w + 6000, d + 6000, meadow);
}

/** The sliding panels follow the simulation's actual opening and lock state. */
export function drawOfficeDoors(m: Geometry, doors: readonly DoorState[]) {
  const rail = steel;
  for (const d of doors) {
    const side = d.side === 'w' || d.side === 'e';
    let x = (d.x + d.w / 2) * TILE,
      y = (d.y + d.h / 2) * TILE;
    if (side) x = d.also ? x : d.side === 'w' ? (d.x + 1) * TILE - THICK / 2 : d.x * TILE + THICK / 2;
    else y = d.side === 'n' ? (d.y + 2) * TILE - THICK / 2 : d.y * TILE + THICK / 2;
    m.at(x, y, 0, side ? -Math.PI / 2 : 0);
    const gap = (d.f / OPEN_LAST) * 11.5;
    const wide = 15 - gap;
    for (const k of [-1, 1]) {
      const at = (gap + wide / 2) * k;
      for (const e of [-1, 1]) m.box(at + e * (wide / 2 - 0.4), 0, 0.3, 0.8, 1.4, DOOR - 0.6, rail);
      m.box(at, 0, 0.3, wide, 1.4, 1.3, rail);
      m.box(at, 0, DOOR - 1.2, wide, 1.4, 1, rail);
      if (wide > 5) m.box(at - k * (wide / 2 - 1.8), 0, 12, 0.7, 2.6, 5, paint('#c9ccd1', M.metal));
      m.pane(at, 0, 1.5, wide - 1.4, DOOR - 2.8, paint('#a8cfd8', M.pane));
    }
  }
  m.at();
}
