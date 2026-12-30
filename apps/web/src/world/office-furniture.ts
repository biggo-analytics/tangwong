// The furniture, plants and trees of the 3D office. A piece is built where the map has it, at its size there, in the colours of
// its own picture. Common pieces have a model of their own; every other piece still looks like itself: a cupboard wears its
// picture on its front, and anything with an odd outline is blown up into a round figure from it.
import { type Derived, TILE, tableSize } from '@tangwong/protocol';
import * as A from '../art/art.js';
import { setSeats } from '../art/board-set';
import { type DecorItem, decorAs, decorFacing, decorUse } from '../art/decor';
import { gameSeats } from '../art/game-set';
import { spySeats } from '../art/spy-set';
import type { PlacedDecor } from './engine';
import type { Pool } from './office-gl';
import { as, blend, type Geometry, M, type Paint, paint, type SheetRect, type Side, shade } from './office-mesh';
import type { Pictures, Tones } from './office-picture';
import { type SeatFace, seatPose } from './seat';

export interface Spot {
  p: PlacedDecor;
  d: DecorItem;
  w: number;
  h: number;
}

const TURN = { down: 0, left: Math.PI / 2, up: Math.PI, right: -Math.PI / 2 };
/** The height of a desk or table: what stands on one starts here. */
export const TABLE = 13;

const white = paint('#f2efe8');
const enamel = paint('#eceef2', M.gloss);
const steel = paint('#454b54', M.metal);
const chrome = paint('#c3c8cf', M.metal);
const black = paint('#22252b', M.gloss);
const dark = paint('#2b2f37');
const oak = paint('#c98f5c', M.wood);
const walnut = paint('#7d523a', M.wood);
const clay = paint('#b9663f');
const earth = paint('#5a4132', M.soil);
const pulp = paint('#f7f4ec');
const greens = ['#4a7a3a', '#5d8c42', '#3b6a43', '#7b9c4a', '#6a8a3c'].map((c) => paint(c, M.leaf));
const petals = ['#e8604c', '#f5b83d', '#f3f0e6', '#d86aa8', '#8c6fd1', '#f08a4b'].map((c) => paint(c, M.leaf));
const spines = ['#b5473f', '#d99a3d', '#e9e0c9', '#3f7d74', '#36507c', '#7a4a6b', '#5d7d48', '#c9c2b4'].map((c) =>
  paint(c),
);

// ---- plants ------------------------------------------------------------------------------------------------------------------

/** A leafy ball: a rough round body with single leaves over it. */
function bush(m: Geometry, x: number, y: number, z: number, r: number, high: number, p: Paint, seed: number, n = 16) {
  const mid = z + high * 0.42,
    up = high * 0.56;
  m.ball(x, y, mid, r * 0.9, r * 0.86, up * 0.9, shade(p, 0.78), 8, -0.8, 1, 0.08, seed);
  if (m.detail) m.leaves(x, y, mid, r, r * 0.95, up, r * 0.62, m.detail === 2 ? n : n >> 1, p, seed, -0.45);
}

/** A tree with a bent trunk and a crown of several leafy balls, or a pine in rings. */
export function tree(m: Geometry, x: number, y: number, size: number, seed: number, id = '') {
  const random = A.mulberry32(Math.round(seed * 97) + 11);
  const bark = paint(/birch/.test(id) ? '#d8d2c6' : '#6b4f3d', M.wood);
  if (/pine|fir|spruce|xmas|christmas/.test(id)) {
    m.limb(x, y, -1, x, y, size * 0.4, size * 0.045, size * 0.03, bark, 6, false);
    const rings = m.detail ? 6 : 3;
    for (let i = 0; i < rings; i++) {
      const t = i / rings;
      const r = size * (0.27 - 0.21 * t);
      const z = size * (0.13 + 0.72 * t);
      const p = shade(greens[2]!, 0.8 + t * 0.3);
      m.lathe(x, y, z, [r, 0, r * 0.62, size * 0.08, r * 0.1, size * 0.24], p, 9, 1, true);
      if (m.detail)
        m.leaves(x, y, z + size * 0.02, r * 1.02, r * 1.02, size * 0.13, size * 0.09, 16 - i, p, seed + i, 0);
    }
    return;
  }
  if (/palm|coconut/.test(id)) {
    const lean = (random() - 0.5) * size * 0.2;
    m.limb(x, y, -1, x + lean * 0.4, y, size * 0.45, size * 0.05, size * 0.038, bark, 7, false);
    m.limb(x + lean * 0.4, y, size * 0.45, x + lean, y, size * 0.8, size * 0.038, size * 0.03, bark, 7);
    for (let i = 0; i < 11; i++)
      m.blade(
        x + lean,
        y,
        size * 0.8,
        i * 0.571 + random() * 0.3,
        size * 0.36,
        size * 0.05,
        size * 0.1,
        greens[i % 4]!,
        3.2,
      );
    return;
  }
  const bare = /dead|bare|winter/.test(id);
  const lean = (random() - 0.5) * size * 0.1;
  const fork = size * 0.36;
  m.limb(x, y, -1, x + lean, y, fork, size * 0.05, size * 0.034, bark, 7, false);
  const leaf = /pink|cherry|sakura/.test(id)
    ? paint('#e59ab8', M.leaf)
    : /orange|autumn|maple|red/.test(id)
      ? paint('#c97a3a', M.leaf)
      : /yellow|gold/.test(id)
        ? paint('#cfa53e', M.leaf)
        : greens[Math.floor(random() * greens.length)]!;
  const n = bare ? 7 : m.detail ? 6 : 3;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + random();
    const out = i === n - 1 ? 0 : size * (0.14 + random() * 0.08);
    const bx = x + lean + Math.cos(a) * out,
      by = y + Math.sin(a) * out;
    const bz = size * (i === n - 1 ? 0.78 : 0.54 + random() * 0.17);
    m.limb(x + lean, y, fork - 1, bx, by, bz, size * 0.022, size * 0.01, bark, 5, false);
    if (bare) continue;
    const r = size * (0.185 + random() * 0.05);
    const own = shade(leaf, 0.86 + random() * 0.26);
    m.ball(bx, by, bz, r * 0.92, r * 0.9, r * 0.78, shade(own, 0.74), 9, -1, 1, 0.12, seed + i * 3.1);
    if (m.detail)
      m.leaves(bx, by, bz, r, r * 0.96, r * 0.86, size * 0.088, m.detail === 2 ? 40 : 18, own, seed + i, -0.75);
  }
  if (/apple|peach|lemon|fruit|mango|cherry|orange-/.test(id)) {
    const ripe = paint(/lemon|mango/.test(id) ? '#f0c33c' : '#d8423a', M.gloss);
    for (let i = 0; i < 9; i++) {
      const a = random() * 6.28;
      m.ball(
        x + lean + Math.cos(a) * size * 0.31,
        y + Math.sin(a) * size * 0.31,
        size * (0.5 + random() * 0.32),
        1.3,
        1.3,
        1.3,
        ripe,
        6,
      );
    }
  }
}

/** A plant in a pot: tall blades, a small tree or a leafy bush, by the picture's height and name. */
export function planter(
  m: Geometry,
  x: number,
  y: number,
  r: number,
  z: number,
  seed: number,
  id = '',
  high = r * 5,
  pot = enamel,
) {
  const random = A.mulberry32(Math.round(seed * 31) + 3);
  const tall = Math.min(r * 1.25, high * 0.34);
  m.lathe(x, y, z, [r * 0.56, 0, r * 0.62, tall * 0.1, r * 0.82, tall, r * 0.72, tall, r * 0.72, tall * 0.86], pot, 14);
  m.disc(x, y, z + tall * 0.88, r * 0.74, earth, 12);
  const top = z + tall * 0.86;
  const up = Math.max(high - tall, r);
  if (/cactus/.test(id)) {
    const c = paint('#5c8f52', M.leaf);
    m.limb(x, y, top - 1, x, y, top + up * 0.8, r * 0.36, r * 0.32, c, 8);
    m.limb(x, y, top + up * 0.3, x + r * 0.7, y, top + up * 0.45, r * 0.2, r * 0.2, c, 6);
    m.limb(x + r * 0.7, y, top + up * 0.45, x + r * 0.7, y, top + up * 0.75, r * 0.2, r * 0.17, c, 6);
    return;
  }
  if (/small|snake|aloe|spider|dracaena|grass/.test(id) || (!id && seed % 3 === 0)) {
    const n = m.detail === 2 ? 15 : 8;
    for (let i = 0; i < n; i++) {
      const steep = i / n;
      m.blade(
        x,
        y,
        top,
        i * 2.4 + random() * 0.4,
        r * (0.35 + steep * 0.95),
        up * (0.98 - steep * 0.42) * (0.85 + random() * 0.3),
        r * 0.36,
        shade(greens[i % 3]!, 0.9 + random() * 0.3),
        0.25 + steep * 0.5,
      );
    }
    return;
  }
  if (/ficus|big|tree|hosp|bonsai/.test(id) || (!id && seed % 3 === 1)) {
    m.limb(x, y, top - 1, x + r * 0.1, y, top + up * 0.5, r * 0.09, r * 0.07, paint('#7a5a42', M.wood), 5, false);
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4 + random();
      const k = i === 4 ? 0 : r * 0.5;
      const lift = i === 4 ? 0.6 : 0.32 + random() * 0.16;
      bush(
        m,
        x + Math.cos(a) * k,
        y + Math.sin(a) * k,
        top + up * lift,
        r * 0.62,
        up * 0.42,
        shade(greens[i % 3]!, 0.9 + random() * 0.25),
        seed + i,
        22,
      );
    }
    return;
  }
  // broad leaves that open like a fountain
  const n = m.detail === 2 ? 20 : m.detail ? 12 : 7;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    m.blade(
      x,
      y,
      top + up * t * 0.4,
      i * 2.4 + random() * 0.3,
      r * (1.3 - t * 0.75),
      up * (0.34 + t * 0.3),
      r * (0.62 - t * 0.16),
      shade(greens[i % 3]!, 0.82 + t * 0.25 + random() * 0.18),
      0.95 - t * 0.5,
    );
  }
}

/** A tuft of ornamental grass. */
function tuft(m: Geometry, x: number, y: number, z: number, size: number, p: Paint, random: () => number) {
  const n = m.detail === 2 ? 11 : 6;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    m.blade(
      x,
      y,
      z,
      i * 2.4 + random(),
      size * (0.25 + t * 0.5),
      size * (1 - t * 0.35) * (0.85 + random() * 0.3),
      size * 0.1,
      shade(p, 0.85 + random() * 0.35),
      0.35 + t * 0.5,
    );
  }
}

/**
 * A bed of plants along a wall: stone rim, soil, and one of a few plantings chosen by `seed`. `dense` 1 is a bed in front of
 * a house, less is a strip behind one.
 */
export function bed(m: Geometry, x: number, y: number, w: number, d: number, seed: number, dense = 1) {
  if (w < 6 || d < 6) return;
  const random = A.mulberry32(Math.round(x * 13 + y * 7 + seed));
  const rim = paint('#bdb7ab', M.stone);
  const high = 3.4;
  for (const k of [0, 1]) m.box(x + w / 2, y + (k ? d - 1 : 1), 0, w, 2, high, rim, 0, 0.35);
  for (const k of [0, 1]) m.box(x + (k ? w - 1 : 1), y + d / 2, 0, 2, d - 3, high, rim, 0, 0.35);
  m.flat(x + w / 2, y + d / 2, high - 0.9, w - 3, d - 3, earth);
  const z = high - 1;
  const kind = Math.abs(Math.round(seed)) % 4;
  const base = greens[Math.floor(random() * greens.length)]!;
  /** Plants in a row from end to end, each a little out of line. */
  const row = (at: number, step: number, plant: (px: number, py: number, i: number) => void, loose = 0.3) => {
    const n = Math.max(1, Math.round((w - 6) / step));
    for (let i = 0; i < n; i++)
      plant(x + 3 + ((w - 6) * (i + 0.5 + (random() - 0.5) * loose)) / n, y + d * at + (random() - 0.5) * loose * 5, i);
  };
  if (dense < 1) {
    // behind a wall: one line of shrubs, or grass that looks over it
    if (kind % 2) row(0.5, 11, (px, py) => tuft(m, px, py, z, 11 + random() * 4, greens[3]!, random), 0.6);
    else
      row(
        0.5,
        12,
        (px, py, i) =>
          bush(
            m,
            px,
            py,
            z,
            4.6 + random() * 1.6,
            8 + random() * 3,
            shade(greens[(i >> 2) % 3]!, 0.9 + random() * 0.2),
            i,
            18,
          ),
        0.5,
      );
    return;
  }
  // a hedge along the house, clipped or loose
  if (kind !== 1) {
    m.box(x + w / 2, y + d * 0.24, z, w - 5, d * 0.27, 7.4, shade(base, 0.72), 0, 1.6);
    if (m.detail)
      row(0.24, m.detail === 2 ? 5 : 9, (px, py, i) =>
        m.leaves(px, py, z + 4, 3.4, d * 0.15, 4.2, 2.6, 13, base, i, -0.3),
      );
  } else
    row(
      0.26,
      9.5,
      (px, py) => tuft(m, px, py, z, 12 + random() * 4, blend(greens[3]!, paint('#c9b36a'), 0.3), random),
      0.6,
    );
  // in front of it: flowers in groups, low shrubs or stones between grasses
  if (kind === 0 || kind === 2) {
    const color = Math.floor(random() * petals.length);
    row(0.7, kind ? 7.5 : 6.4, (px, py, i) => {
      const c = petals[(color + Math.floor(i / 5)) % petals.length]!;
      const r = 2.7 + random() * 0.8;
      m.ball(px, py, z + 1.2, r, r, 2.4, shade(greens[i % 3]!, 0.8), 7, -0.3, 1, 0.1, i);
      if (m.detail) m.leaves(px, py, z + 1.6, r, r, 3.1, 1.7, m.detail === 2 ? 15 : 8, c, i, 0);
    });
  } else if (kind === 1) {
    row(
      0.72,
      15,
      (px, py, i) => {
        if (i % 3 === 1)
          m.ball(px, py, z, 3.4 + random() * 2, 2.6 + random(), 2.8, paint('#a19c92', M.stone), 8, -0.2, 1, 0.12, i);
        else tuft(m, px, py, z, 7 + random() * 3, greens[4]!, random);
      },
      0.7,
    );
  } else
    row(
      0.7,
      10,
      (px, py, i) =>
        bush(
          m,
          px,
          py,
          z - 0.4,
          3.6 + random() * 1.6,
          5.4 + random() * 2,
          shade(greens[(i * 2) % 5]!, 0.95 + random() * 0.2),
          i,
          16,
        ),
      0.5,
    );
}

// ---- on the walls --------------------------------------------------------------------------------------------------------------

/** A picture, board or window hung on a wall whose room side is at `y`, its middle at the height of the eyes. */
export function artwork(
  m: Geometry,
  x: number,
  y: number,
  w: number,
  h: number,
  rect: SheetRect | null,
  side: Side,
  frame = walnut,
  z = 21 - h / 2,
) {
  m.at(x, y, 0, 0).on(side, true);
  m.box(0, 0.5, z, w, 1.2, h, frame, 0, 0.3);
  if (rect) m.front(0, 1.14, z + 0.9, w - 1.8, h - 1.8, paint('#ffffff', M.sheet), rect);
  else {
    // without a picture: a white board with notes on it
    m.front(0, 1.14, z + 0.9, w - 1.8, h - 1.8, pulp);
    for (let i = 0; i < 6; i++) {
      const c = [petals[1]!, petals[0]!, paint('#7cc7c0'), paint('#8fb4ec')][i % 4]!;
      m.front(((i % 3) - 1) * w * 0.27, 1.2, z + h * (i < 3 ? 0.54 : 0.2), w * 0.17, h * 0.24, as(c, M.matte));
    }
  }
  m.at().on();
}

// ---- everything a house can hold -------------------------------------------------------------------------------------------------

type Cabinet = {
  doors?: number;
  drawers?: number;
  /** A strip of drawers above the doors. */
  over?: number;
  glass?: boolean;
  feet?: number;
  knob?: boolean;
  body?: Paint;
};

export function furnish(
  m: Geometry,
  list: readonly Spot[],
  geo: Derived,
  pools: Pool[],
  night: boolean,
  pictures: Pictures | null,
) {
  const surfaces = list.filter(({ p }) => tableSize(p.item));
  const MODELS = models();
  // neighbours follow each other, so that a view of one room can leave the others out
  const cell = ({ p }: Spot) => Math.floor(p.y / 192) * 1000 + Math.floor(p.x / 192);
  for (const spot of [...list].sort((a, b) => cell(a) - cell(b))) {
    m.piece(spot.p.id);
    place(spot);
    m.at().on();
  }
  m.pieceEnd();

  /** The room (or the first house's floor) a point stands in, as the edges of its floor. */
  function roomOf(x: number, y: number) {
    for (const { inner: r } of geo.rooms) {
      const x0 = r.x * TILE,
        y0 = r.y * TILE,
        x1 = (r.x + r.w) * TILE,
        y1 = (r.y + r.h) * TILE;
      if (x >= x0 - 4 && x <= x1 + 4 && y >= y0 - 2 * TILE && y <= y1 + 6) return { x0, y0, x1, y1 };
    }
    if (x >= A.FX0 && x <= A.FX1 && y >= A.FY0 - 24 && y <= A.FY1)
      return { x0: A.FX0, y0: A.FY0, x1: A.FX1, y1: A.FY1 };
    return undefined;
  }

  /** Light from a lamp, a screen or a fire on the floor around it. */
  function shine(x: number, y: number, r: number, color: number, power: number) {
    pools.push({ x, y, rx: r, ry: r, color, power, room: roomOf(x, y) });
  }

  function look(d: DecorItem, turn = 0): Tones {
    return pictures?.tones(d, turn) ?? named(d);
  }

  function place({ p, d: base, w, h }: Spot) {
    const d = decorAs(base, p.at);
    const id = d.id;
    const turn = p.turn ?? 0;
    const x = p.x + w / 2,
      y = p.y;
    const onTop =
      p.desk !== undefined ||
      (d.top &&
        surfaces.some(({ p: s, w: sw, h: sh }) => s !== p && x >= s.x && x <= s.x + sw && y >= s.y - sh && y <= s.y));
    const z = onTop ? TABLE : 0;
    const tone = look(d, turn);

    if (d.grow || (d.own && id.startsWith('tree-')) || /^tree-/.test(id)) {
      tree(m, x, y - 3, Math.min(64, h * 0.92), p.id, id);
      return;
    }
    if (/xmas-tree|christmas-tree/.test(id)) return festive(id, x, y - Math.min(w * 0.34, 9), h * 0.9, p.id, tone);
    if (d.gameSet || d.boardSet) return games(d, p, w, h);
    if (d.kind === 'wall') return hang(d, p, w, h, tone);
    if (decorUse(d) === 'sit' && !d.swing) {
      const s = seatPose(p, { w, h }, decorFacing(d, turn, !!p.flip));
      seat(id, s, w, h, tone);
      return;
    }
    // grass and flowers that grow out of the ground
    if (d.kind === 'floor' && d.cat === 'plant') {
      const random = A.mulberry32(p.id);
      for (let i = 0; i < 3; i++) {
        const px = x + (i - 1) * w * 0.3,
          py = y - h * (0.2 + 0.6 * random());
        tuft(m, px, py, 0, 4 + random() * 2, greens[i]!, random);
        m.ball(px + 0.6, py + 0.8, 3 + random() * 1.4, 1, 1, 0.8, as(tone.accent, M.leaf), 7);
      }
      return;
    }
    if (d.kind === 'floor' && !/slipper/.test(id)) {
      if (h < 9 && w < 20) return void m.box(x, y - h / 2, 0, w * 0.8, h * 0.7, 0.8, as(tone.front, M.cloth), 0, 0.3);
      const rect = pictures?.sprite(d, turn, p.flip, w, h);
      m.box(x, y - h / 2, 0.12, w, h, 0.55, as(tone.front, M.cloth));
      if (rect) m.flat(x, y - h / 2, 0.7, w, h, paint('#ffffff', M.rug), rect);
      else m.flat(x, y - h / 2, 0.7, w - 4, h - 4, as(tone.accent, M.rug));
      return;
    }

    // a standing piece: its foot line is the bottom of its picture; keep its back inside the room
    const room = roomOf(x, y);
    const deep = depthOf(id, d, h, tone);
    const back = Math.max(y - deep, room ? room.y0 + 0.3 : Number.NEGATIVE_INFINITY);
    const D = Math.max(Math.min(deep, y - back), Math.min(deep, 8));
    const mid = back + D / 2;
    const H = Math.max(3, h - (tone.lid || Math.min(8, h * 0.25)));

    if ((d.cat === 'plant' || /^plant|flower|cactus|bonsai/.test(id)) && !/nightstand|table|shelf|cart/.test(id)) {
      const r = Math.min(z ? 3 : 7.4, w * 0.4);
      const vase = /vase|flower/.test(id);
      if (vase) return flowers(x, y - 4, z, Math.min(h, 14), tone);
      planter(m, x, Math.max(y - r, back + r * 0.8), r, z, p.id, id, h * 0.96, potOf(tone));
      return;
    }
    if (/^(pc-|monitor|laptop|imac|computer)/.test(id)) return computer(id, x, y - 5, z, w, p.id);
    if (d.cat === 'light') return lamp(id, x, y - Math.min(4, w / 3), z, w, h, tone, !!p.on);
    if (/dish-|plate|pizza|cake|food/.test(id)) return dish(x, y - 4, z, Math.min(w, 13), tone);
    if ((tableSize(id) || /table|desk-wide/.test(id)) && !/print|copier/.test(id))
      return table(id, d, x, y, w, h, tone);
    if (decorUse(d) === 'sleep' || /^bed-|-bed|futon|bunk/.test(id)) return bedstead(id, x, y, w, h, tone);

    m.at(x, mid, z);
    for (const [test, model] of MODELS)
      if (test.test(id)) {
        model({ id, d, p, w, D, H, h, tone, front: D / 2 });
        return;
      }
    if (z && h < 26) return small(d, p, w, h, tone);
    if (tone.full > 0.72 && (tone.lid || h > w * 0.8)) return fronted(d, p, w, D, H, tone);
    return figure(d, p, w, h, tone);
  }

  // ---- seats ----------------------------------------------------------------------------------------------------------------------

  function seat(id: string, s: { x: number; y: number; dir: SeatFace }, w: number, h: number, tone: Tones) {
    m.at(s.x, s.y, 0, TURN[s.dir]);
    const c = tone.front;
    const wide = s.dir === 'left' || s.dir === 'right' ? 13 : w;
    if (/office-chair|chair-big|gaming|boss|computer-chair/.test(id)) return officeChair(c);
    if (/stool|pouf|ottoman/.test(id)) return stool(tone, Math.min(5.6, w * 0.38), h);
    if (/bean/.test(id)) {
      m.ball(0, 0, 3.6, 7.6, 7.4, 4.6, as(c, M.cloth), 0, -0.8, 1, 0.03, 1);
      m.ball(0, -4.2, 7, 5.6, 3.4, 5, as(c, M.cloth), 0, -0.6, 1, 0.03, 2);
      return;
    }
    if (id === 'legacy-zaisu' || /floor-chair/.test(id)) {
      m.box(0, 0.6, 0.3, 11.5, 11.5, 1.6, as(c, M.cloth), 0, 0.7);
      m.box(0, -5.6, 1, 11, 1.4, 11, oak, 0, 0.5);
      return;
    }
    if (/sofa|couch|loveseat|armchair|wing|lounge|recliner|pod/.test(id) || (wide > 22 && !brown(c)))
      return sofa(Math.max(13, wide), as(c, M.cloth), tone);
    if (wide > 22) return bench(wide, as(c, M.wood));
    chair(
      as(brown(c) ? c : tone.accent, brown(c) || brown(tone.accent) ? M.wood : M.gloss),
      brown(c) ? undefined : as(c, M.cloth),
    );
  }

  function officeChair(c: Paint) {
    const cloth = as(c, M.cloth);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566 + 0.3;
      m.limb(0, 0, 1.7, Math.cos(a) * 4.7, Math.sin(a) * 4.7, 1.1, 0.62, 0.42, steel, 5, false);
      if (m.detail) m.ball(Math.cos(a) * 4.7, Math.sin(a) * 4.7, 0.75, 0.75, 0.75, 0.75, dark, 6);
    }
    m.cylinder(0, 0, 1.4, 0.75, 4, chrome, 0.75, 8);
    m.box(0, 0.4, 5.2, 10.4, 10, 2, cloth, 0, 0.95);
    m.limb(0, -4.6, 5.4, 0, -5.8, 9, 0.7, 0.6, steel, 5, false);
    m.box(0, -5.4, 8, 9.6, 1.9, 10.4, cloth, 0, 0.9);
    for (const k of [-1, 1]) {
      m.limb(k * 5.2, -1.4, 5.8, k * 5.8, -0.6, 9.3, 0.42, 0.42, steel, 5, false);
      m.box(k * 5.8, 0.2, 9.2, 1.5, 6, 0.8, dark, 0, 0.35);
    }
  }

  function legs(w: number, d: number, high: number, r: number, p: Paint, splay = 0) {
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        m.limb(i * (w / 2 + splay), j * (d / 2 + splay), 0, (i * w) / 2, (j * d) / 2, high, r * 0.8, r, p, 5, false);
  }

  function chair(frame: Paint, cushion?: Paint) {
    legs(7.6, 7.6, 6.2, 0.62, frame, 0.5);
    m.box(0, 0, 6, 9.8, 9.8, 0.9, frame, 0, 0.4);
    if (cushion) m.box(0, 0.2, 6.8, 9.2, 9.2, 1, cushion, 0, 0.5);
    for (const k of [-1, 1]) m.limb(k * 4, -4.4, 6.4, k * 4, -5.4, 16.5, 0.62, 0.55, frame, 5);
    if (cushion) m.box(0, -5, 10, 8.4, 1.1, 5.6, cushion, 0, 0.5);
    else for (let i = 0; i < 3; i++) m.box(0, -4.9 - i * 0.18, 9 + i * 2.7, 8, 0.7, 1.5, frame, 0, 0.3);
  }

  function stool(tone: Tones, r: number, h: number) {
    const wooden = brown(tone.front);
    const top = h > 18 ? 10.5 : 7;
    const leg = brown(tone.accent) || wooden ? as(wooden ? tone.front : tone.accent, M.wood) : chrome;
    for (let i = 0; i < 4; i++) {
      const a = i * 1.5708 + 0.785;
      m.limb(
        Math.cos(a) * r * 0.86,
        Math.sin(a) * r * 0.86,
        0,
        Math.cos(a) * r * 0.6,
        Math.sin(a) * r * 0.6,
        top - 1.4,
        0.55,
        0.6,
        leg,
        5,
        false,
      );
    }
    m.lathe(
      0,
      0,
      top - 1.8,
      [r * 0.9, 0, r, 0.5, r, 1.3, r * 0.86, 1.8],
      as(tone.front, wooden ? M.wood : M.cloth),
      0,
      1,
      true,
    );
    m.disc(0, 0, top, r * 0.86, as(tone.front, wooden ? M.wood : M.cloth));
  }

  function bench(w: number, p: Paint) {
    legs(w - 5, 6.5, 6, 0.8, shade(p, 0.8));
    for (const k of [-1, 0, 1]) m.box(0, k * 3.1, 6, w, 2.7, 1.1, p, 0, 0.35);
    for (const k of [-1, 1]) m.limb(k * (w / 2 - 3), -4, 6, k * (w / 2 - 3), -5.4, 14.5, 0.7, 0.6, shade(p, 0.8), 5);
    for (const i of [0, 1]) m.box(0, -5 - i * 0.3, 9 + i * 3, w - 2, 0.9, 2.2, p, 0, 0.35);
  }

  function sofa(w: number, c: Paint, tone: Tones) {
    const n = Math.max(1, Math.round((w - 6) / 13));
    const inner = w - 5.6;
    m.box(0, -0.5, 1.4, w, 13.5, 3.8, shade(c, 0.86), 0, 0.7);
    legs(w - 4, 9.5, 1.6, 0.6, walnut);
    for (let i = 0; i < n; i++) {
      const cx = -inner / 2 + (inner * (i + 0.5)) / n;
      m.box(cx, 0.9, 4.6, inner / n - 0.3, 10.6, 2.8, c, 0, 1.25);
      m.box(cx, -5.4, 6.6, inner / n - 0.4, 3.2, 8.6, c, 0, 1.4);
    }
    m.box(0, -7.2, 2, w, 2.4, 12.6, shade(c, 0.92), 0, 1);
    for (const k of [-1, 1]) m.box(k * (w / 2 - 1.5), -0.8, 1.6, 3, 13.4, 9.6, shade(c, 0.95), 0, 1.35);
    if (w > 24) {
      const pillow = as(dist(tone.accent, c) > 90 ? tone.accent : 0xd9a441, M.cloth);
      m.box(inner * 0.36, -2.6, 7.6, 5.6, 2.2, 5.2, pillow, 0.3, 1);
    }
  }

  // ---- tables and what stands on them ----------------------------------------------------------------------------------------------

  function table(id: string, d: DecorItem, x: number, y: number, w: number, h: number, tone: Tones) {
    const top = tone.top;
    const low = /low|coffee/.test(id);
    const high = low ? 7 : TABLE;
    const deep = d.stretch || /meeting|dining/.test(id) ? h : Math.min(h, 24);
    m.at(x, y - deep / 2);
    const slab = as(top, /glass/.test(id) ? M.glass : brown(top) || light(top) ? M.wood : M.gloss);
    if (/round/.test(id)) {
      const r = w / 2;
      m.lathe(0, 0, high - 1.4, [r - 0.5, 0, r, 0.4, r, 1, r - 0.4, 1.4], slab, 0, Math.min(1, deep / w + 0.1), true);
      m.disc(0, 0, high, r - 0.4, slab, 0, Math.min(1, deep / w + 0.1));
      m.lathe(0, 0, 0, [r * 0.5, 0, r * 0.44, 0.8, 1.6, 1.8, 1.3, high - 1.4], as(tone.accent, M.wood), 0, 1, true);
      return;
    }
    m.box(0, 0, high - 1.5, w, deep, 1.5, slab, 0, 0.45);
    if (w > 34 && !low && !/dining|wood/.test(id)) {
      // an office desk: steel legs, a screen at the back and a tray for the cables
      for (const k of [-1, 1]) {
        m.box(k * (w / 2 - 2.6), 0, 0, 1.4, deep - 3, 0.9, steel, 0, 0.3);
        m.box(k * (w / 2 - 2.6), 0, 0.8, 1.6, 2.2, high - 2.3, steel, 0, 0.3);
        m.box(k * (w / 2 - 2.6), 0, high - 2.4, 1.4, deep - 4, 0.9, steel);
      }
      if (deep < 30) m.box(0, -deep / 2 + 2, high - 7.5, w - 9, 0.7, 6, shade(as(top, M.matte), 0.96));
      if (deep >= 30) m.box(0, 0, high + 0.02, Math.min(26, w * 0.24), 4, 0.25, dark, 0, 0.1);
      return;
    }
    const leg = as(shade(top, 0.72), M.wood);
    m.box(0, 0, high - 2.9, w - 4, deep - 4, 1.4, leg);
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        m.limb(
          i * (w / 2 - 2),
          j * (deep / 2 - 2),
          0,
          i * (w / 2 - 2.2),
          j * (deep / 2 - 2.2),
          high - 1.5,
          0.75,
          1,
          leg,
          6,
          false,
        );
  }

  function monitor(x: number, y: number, z: number, w: number, high: number, rim: Paint, picture: number, angle = 0) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    m.box(x, y, z, w * 0.36, 4, 0.45, rim, angle, 0.2);
    m.box(x - s * -0.9, y - c * 0.9, z, 1.3, 0.9, high * 0.6, rim, angle);
    m.box(x, y, z + 2.6, w, 1, high, rim, angle, 0.35);
    const rect = pictures?.screen(picture);
    m.move(x, y, z, angle);
    m.front(0, 0.54, 3.1, w - 1, high - 1, paint(rect ? '#ffffff' : '#3f6d9c', rect ? M.screen : M.glow), rect);
    m.back();
  }

  function keyboard(x: number, y: number, z: number, w: number, p: Paint) {
    m.box(x, y, z, w, 3.1, 0.5, p, 0, 0.2);
    m.flat(x, y, z + 0.53, w - 0.8, 2.3, shade(p, 1.5));
  }

  function computer(id: string, x: number, y: number, z: number, w: number, seed: number) {
    m.at(x, y, z);
    // at night a screen lights the desk in front of it
    if (night) shine(x, y + 9, 24, 0x9cc4ff, 0.22);
    const rim = seed % 2 ? black : paint('#dfe2e6', M.gloss);
    if (/laptop/.test(id)) {
      m.box(0, 1.5, 0, 9, 6, 0.5, chrome, 0, 0.2);
      m.flat(0, 1.8, 0.53, 7.6, 3, dark);
      m.box(0, -1.7, 0.4, 9, 0.6, 6, chrome, 0, 0.2);
      const rect = pictures?.screen(seed);
      m.front(0, -1.36, 0.9, 8.2, 5, paint(rect ? '#ffffff' : '#3f6d9c', rect ? M.screen : M.glow), rect);
      return;
    }
    if (w < 18) {
      monitor(0, -1, 0, Math.max(9, w - 1), 8, rim, seed);
      return;
    }
    const two = /setup-2|dual/.test(id);
    if (two) {
      monitor(-8.6, -2, 0, 15.6, 9.4, rim, seed, -0.2);
      monitor(7.6, -2, 0, 15.6, 9.4, rim, seed + 2, 0.2);
      m.box(w / 2 - 2.6, 0.4, 0, 4, 8, 9.4, black, 0, 0.4);
      m.box(w / 2 - 2.6, 4.42, 7.4, 2.4, 0.1, 0.5, paint('#7fe0ff', M.glow));
    } else {
      monitor(-1.5, -2, 0, 17.5, 10, rim, seed);
      if (/printer/.test(id)) {
        m.box(-w / 2 + 4.4, -0.6, 0, 8.6, 8, 5.4, paint('#d9dce1', M.gloss), 0, 0.6);
        m.box(-w / 2 + 4.4, -2.6, 5.2, 6.6, 0.4, 3.4, pulp, 0);
        m.box(-w / 2 + 4.4, 3.8, 1.2, 6.4, 3, 0.3, pulp);
      } else {
        // a desk lamp on a jointed arm
        m.cylinder(w / 2 - 3, -2.4, 0, 1.9, 0.6, black, 1.7, 10);
        m.limb(w / 2 - 3, -2.4, 0.5, w / 2 - 1, -3, 6, 0.32, 0.32, chrome, 5);
        m.limb(w / 2 - 1, -3, 6, w / 2 - 5.4, -1, 10, 0.32, 0.32, chrome, 5);
        m.lathe(w / 2 - 6, -0.7, 8.4, [2, 0, 0.8, 2.2], chrome, 10);
      }
      m.box(w / 2 - 3.4, 3.4, 0, 4, 5.4, 0.35, pulp, 0.15);
    }
    keyboard(-2, 4.6, 0, 11, rim);
    m.ball(5.6, 4.8, 0.3, 0.9, 1.3, 0.6, rim, 8, 0);
    const cup = petals[seed % petals.length]!;
    m.cylinder(-w / 2 + 2, 4.6, 0, 1.15, 2.4, as(cup, M.gloss), 1.3, 10);
    m.disc(-w / 2 + 2, 4.6, 2.42, 1.05, paint('#4a3126', M.gloss), 10);
  }

  function dish(x: number, y: number, z: number, w: number, tone: Tones) {
    const r = w * 0.42;
    m.lathe(x, y, z, [r * 0.5, 0, r * 0.62, 0.35, r, 1.1, r * 0.92, 1.1, r * 0.6, 0.6], enamel, 16);
    m.disc(x, y, z + 0.62, r * 0.62, enamel, 16);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      const c = [tone.front, tone.accent, tone.top][i % 3]!;
      m.ball(
        x + Math.cos(a) * r * 0.38,
        y + Math.sin(a) * r * 0.38,
        z + 1,
        r * 0.27,
        r * 0.27,
        0.95,
        as(c, M.gloss),
        7,
        -0.4,
      );
    }
  }

  function flowers(x: number, y: number, z: number, h: number, tone: Tones) {
    const pot = light(tone.front) ? enamel : as(tone.front, M.gloss);
    m.lathe(x, y, z, [1.4, 0, 2.1, 1.6, 1.5, 3.6, 1.1, 4.4, 1.5, 5], pot, 12, 1, true);
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4;
      const px = x + Math.cos(a) * (i ? 2.2 : 0),
        py = y + Math.sin(a) * (i ? 2.2 : 0),
        pz = z + h * 0.78 + (i % 3);
      m.limb(x, y, z + 4.4, px, py, pz, 0.22, 0.2, greens[1]!, 4, false);
      m.ball(px, py, pz + 0.5, 1.25, 1.25, 1, as(tone.accent, M.leaf), 7);
      if (i < 4) m.blade(x, y, z + 4.6, a + 1, 2.6, 2.6, 1.1, greens[i]!, 0.8);
    }
  }

  /** A pine with baubles, small lights and a star. */
  function festive(id: string, x: number, y: number, size: number, seed: number, tone: Tones) {
    tree(m, x, y, size, seed, 'pine');
    if (/plain/.test(id)) return;
    const gold = paint('#ffcf5c', M.glow);
    const top = size * 1.02;
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.4 * i + 0.5);
      m.limb(x, y, top, x + Math.cos(a) * 2.6, y, top + Math.sin(a) * 2.6, 0.85, 0.12, gold, 4);
    }
    const own = /-(gold|blue|white|red)\b/.exec(id)?.[1];
    const word = { gold: '#e7b33f', blue: '#4f7fd6', white: '#f4f1ea', red: '#d5403a' }[own ?? 'red']!;
    const colors = own
      ? [paint(word, M.gloss)]
      : [paint(word, M.gloss), paint('#e7b33f', M.gloss), as(tone.accent, M.gloss)];
    const n = m.detail ? 34 : 14;
    for (let i = 0; i < n; i++) {
      // up the tree in a spiral, a little outside its needles
      const t = (i + 0.5) / n;
      const a = i * 2.39996;
      const r = size * (0.27 - 0.23 * t);
      const lamp = i % 3 === 0;
      const k = lamp ? 0.5 : 1;
      m.ball(
        x + Math.cos(a) * r,
        y + Math.sin(a) * r,
        size * (0.17 + 0.72 * t),
        k,
        k,
        k,
        lamp ? paint('#ffe2a0', M.glow) : colors[i % colors.length]!,
        6,
      );
    }
  }

  // ---- lamps -------------------------------------------------------------------------------------------------------------------------

  function lamp(id: string, x: number, y: number, z: number, w: number, h: number, tone: Tones, on: boolean) {
    m.at();
    const shadeColor = light(tone.top) || on ? blend(tone.top, paint('#fff1d2'), on ? 0.2 : 0) : tone.top;
    const lit = as(shadeColor, on ? M.glow : M.cloth);
    if (/string|fairy|garland/.test(id)) {
      const n = Math.max(4, Math.round(w / 6));
      for (let i = 0; i <= n; i++) {
        const t = i / n - 0.5;
        m.ball(x + t * w, y, 20 + 18 * t * t, 0.8, 0.8, 1, paint('#ffe0a0', M.glow), 6);
      }
      return;
    }
    if (/candle|torch|fire|lantern/.test(id)) {
      m.cylinder(x, y, z, 2, h * 0.45, as(tone.front, M.matte), 1.8, 10);
      m.ball(x, y, z + h * 0.5 + 1, 1.2, 1.2, 2.2, paint('#ffb347', M.glow), 8);
      if (on || night) shine(x, y, 64, 0xffa850, 0.5);
      return;
    }
    if (/street|post|park/.test(id)) {
      m.cylinder(x, y, 0, 1.8, 2, steel, 1.2, 10);
      m.cylinder(x, y, 2, 0.8, h - 10, steel, 0.6, 8);
      m.ball(x, y, h - 5, 3, 3, 3.4, on ? paint('#ffe9b8', M.glow) : enamel, 12);
    } else if (z || h < 24) {
      const top = z + h * 0.52;
      m.lathe(
        x,
        y,
        z,
        [2.6, 0, 2.6, 0.7, 0.8, 1.6, 1.5, h * 0.2, 0.5, h * 0.42, 0.5, h * 0.55],
        as(tone.accent, M.gloss),
        12,
        1,
        true,
      );
      m.lathe(x, y, top - h * 0.12, [w * 0.36, 0, w * 0.24, h * 0.42], lit, 16);
      m.disc(x, y, top + h * 0.3, w * 0.24, lit, 16);
    } else {
      const top = h * 0.66;
      const pole = brown(tone.front) ? walnut : chrome;
      m.lathe(x, y, 0, [4.2, 0, 4.2, 0.6, 1, 1.4, 0.6, 2.4, 0.55, top + 2], pole, 14, 1, true);
      const r = Math.min(7.4, w * 0.46);
      m.lathe(x, y, top - 1.5, [r, 0, r * 0.66, h * 0.26], lit, 18);
      m.disc(x, y, top - 1.5 + h * 0.26, r * 0.64, on ? paint('#fff6df', M.glow) : lit, 18);
    }
    if (on) {
      shine(x, y, 92, 0xffc27a, 0.72);
      if (night) m.halo(x, y, z + h * 0.7, 30, paint('#ffc27a'));
    }
  }

  // ---- beds, games ---------------------------------------------------------------------------------------------------------------------

  function bedstead(id: string, x: number, y: number, w: number, h: number, tone: Tones) {
    const mat = /futon|mat/.test(id);
    // a bed drawn wider than high lies across the view, with its head on the right
    const across = w > h;
    const long = across ? w : Math.max(h - 6, 28),
      wide = across ? Math.min(Math.max(h - 10, 15), 26) : w;
    m.at(x, y - (across ? wide / 2 : long / 2), 0, across ? Math.PI / 2 : 0);
    const cover = as(tone.front, M.cloth);
    if (!mat) {
      m.box(0, 0, 1.4, wide, long, 3, oak, 0, 0.5);
      legs(wide - 3, long - 3, 1.6, 0.8, walnut);
      m.box(0, -long / 2 + 0.6, 0, wide + 0.6, 1.6, 13, oak, 0, 0.6);
    }
    const z = mat ? 0.2 : 4.2;
    m.box(0, 0.5, z, wide - 1, long - 2, 3, white, 0, 0.9);
    m.box(0, long * 0.14, z + 1.2, wide - 0.4, long * 0.7, 2.5, cover, 0, 1);
    m.box(0, -long * 0.17, z + 3.3, wide - 0.6, 3.4, 0.8, shade(white, 0.98), 0, 0.35);
    const n = wide > 22 ? 2 : 1;
    for (let i = 0; i < n; i++)
      m.box(
        (i - (n - 1) / 2) * (wide / 2),
        -long / 2 + 5.4,
        z + 2.8,
        wide / n - 3,
        5.4,
        2,
        as(blend(tone.accent, pulp, 0.7), M.cloth),
        0,
        0.95,
      );
  }

  function games(d: DecorItem, p: PlacedDecor, w: number, h: number) {
    const spy = d.boardSet === 'spy';
    const seats = d.gameSet ? gameSeats(d.gameSet, h, p) : spy ? spySeats(p) : setSeats(p);
    const x = p.x + w / 2,
      cy = p.y - h / 2;
    const mat = d.gameSet?.game === 'pokdeng';
    const cot = d.gameSet?.game === 'dummy';
    if (mat) {
      const rect = pictures?.sprite(d, p.turn, p.flip);
      m.box(x, cy, 0.12, w - 2, h - 2, 0.5, paint('#b8b06e', M.cloth), 0, 0.2);
      if (!rect) m.flat(x, cy, 0.66, w - 8, h - 8, paint('#a9905a', M.rug));
    }
    const size = mat ? 27 : cot ? w - 2 : 44;
    const deep = mat ? 22 : cot ? 40 : 30;
    const high = mat ? 7 : cot ? 8 : TABLE;
    m.at(x, cy);
    if (cot) {
      // a bamboo platform
      const cane = paint('#d6b26a', M.wood);
      for (let i = 0; i < 12; i++)
        m.box(0, -deep / 2 + (deep * (i + 0.5)) / 12, high - 1.2, size, deep / 12 - 0.5, 1.2, cane, 0, 0.4);
      legs(size - 5, deep - 5, high - 1, 1.1, shade(cane, 0.8));
    } else {
      m.box(0, 0, high - 1.4, size, deep, 1.4, oak, 0, 0.5);
      legs(size - 5, deep - 5, high - 1, 0.9, walnut);
    }
    if (d.boardSet && !spy) {
      const n = d.boardSet === 'xo' ? 3 : 8;
      m.box(0, 0, high, 21, 21, 0.6, walnut, 0, 0.2);
      m.second(paint('#7a4c31')).at(x, cy);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const c = (i + j) % 2 ? paint('#6e4630', M.wood) : paint('#e6c79a', M.wood);
          m.flat(19 * ((i + 0.5) / n - 0.5), 19 * ((j + 0.5) / n - 0.5), high + 0.62, 19 / n, 19 / n, c);
        }
      if (n === 8 && m.detail)
        for (let i = 0; i < 8; i++)
          for (const j of [1, 6])
            m.lathe(
              19 * ((i + 0.5) / 8 - 0.5),
              19 * ((j + 0.5) / 8 - 0.5),
              high + 0.6,
              [0.7, 0, 0.45, 0.6, 0.3, 1.5],
              j < 4 ? black : enamel,
              8,
              1,
              true,
            );
    } else {
      m.box(0, 0, high, size * 0.74, deep * 0.66, 0.25, paint('#2f7a5b', M.cloth), 0, 0.1);
      for (let i = 0; i < 5; i++) m.box((i - 2) * 3.2, (i % 2) * 2 - 1, high + 0.26, 2, 2.9, 0.08, pulp, 0.3 * (i - 2));
    }
    for (const s of seats) {
      m.at(s.x, s.y, 0, TURN[s.dir]);
      if (mat || cot) m.box(0, 0, 0.4, 12, 11, 2.2, paint(mat ? '#b9524a' : '#3f7f86', M.cloth), 0, 1);
      else if (spy) sofa(13, paint('#5b6f8f', M.cloth), named(d));
      else chair(walnut, paint('#b9524a', M.cloth));
    }
  }

  // ---- on a wall --------------------------------------------------------------------------------------------------------------------------

  function hang(d: DecorItem, p: PlacedDecor, w: number, h: number, tone: Tones) {
    const id = d.id;
    const x = p.x + w / 2;
    // hung pieces are anchored somewhere on the two rows of wall, not on its inner edge
    const room = geo.rooms.find(
      ({ footprint: r }) =>
        p.y >= r.y * TILE && p.y <= (r.y + 2) * TILE + 6 && x >= r.x * TILE && x <= (r.x + r.w) * TILE,
    );
    const wall = room ? room.inner.y * TILE : p.y <= A.FY0 + 6 && p.y >= A.FY0 - 40 ? A.FY0 : p.y;
    const high = Math.min(Math.max(5, h), 27);
    const wide = Math.max(w, 5) * Math.min(1, high / h + 0.12);
    // how high it hangs on the map says how high it hangs here
    const up = Math.max(4, Math.min(34 - high, wall - p.y + 9));
    if (/string|fairy|garland/.test(id)) {
      m.at(x, wall + 0.8, 0).on('n', true);
      const n = Math.max(4, Math.round(w / 5));
      for (let i = 0; i <= n; i++) {
        const t = i / n - 0.5;
        m.ball(t * w, 0, 26 + 20 * t * t, 0.8, 0.8, 1, paint('#ffe0a0', M.glow), 6);
      }
      shine(x, wall + 8, 40, 0xffd08a, 0.25);
      return;
    }
    if (/window/.test(id)) {
      m.at(x, wall, 0).on('n', true);
      const frame = brown(tone.front) ? as(tone.front, M.wood) : white;
      m.front(0, 0.25, up, wide, high, paint('#a9cfe6', M.view));
      for (const k of [-1, 1]) m.box(k * (wide / 2 - 0.6), 0.6, up, 1.4, 1.5, high, frame, 0, 0.2);
      for (const k of [0, 1]) m.box(0, 0.6, up + k * (high - 1.2), wide, 1.5, 1.3, frame, 0, 0.2);
      m.box(0, 0.5, up, 0.9, 1.1, high, frame);
      m.box(0, 0.5, up + high * 0.5, wide, 1.1, 0.8, frame);
      m.box(0, 1.8, up - 1.2, wide + 2.4, 3.4, 1.2, frame, 0, 0.35);
      return;
    }
    const rect = pictures?.sprite(d, p.turn, p.flip, undefined, undefined, [1, 1, w - 2, h - 2]) ?? null;
    if (/shelf|plank/.test(id) && !rect) {
      m.at(x, wall, 0)
        .on('n', true)
        .box(0, 3, up + 2, wide, 6, 1.2, oak, 0, 0.3);
      return;
    }
    if (tone.full > 0.86) {
      const board = /board/.test(id);
      artwork(m, x, wall, wide, high, rect, 'n', board ? chrome : brown(tone.front) ? walnut : oak, up);
      if (board) {
        m.at(x, wall, 0).on('n', true);
        m.box(0, 1.8, up - 0.5, wide * 0.7, 2.2, 0.6, chrome, 0, 0.2);
      }
      return;
    }
    // an outline of its own: a shallow relief on the wall
    m.at(x, wall + 0.2, 0).on('n', true);
    if (rect) relief(d, p, tone, w, h, high / h, up, 2.2);
    else m.box(0, 1, up, wide, 2, high, tone.front, 0, 0.5);
  }

  // ---- pieces that wear their own picture ------------------------------------------------------------------------------------------------------

  /** A cupboard, machine or crate without a model of its own: a clean box with the picture's front on it. */
  function fronted(d: DecorItem, p: PlacedDecor, w: number, D: number, H: number, tone: Tones) {
    const h = H + (tone.lid || 0);
    const body = as(tone.front, brown(tone.front) ? M.wood : M.gloss);
    m.box(0, 0, 0, w - 0.6, D, H, body, 0, 0.45);
    const lid = tone.lid || Math.round(h * 0.25);
    const face = pictures?.sprite(d, p.turn, p.flip, w, h, [1, lid + 1, w - 2, h - lid - 2]);
    if (face) m.front(0, D / 2 + 0.08, 0.5, w - 1.9, H - 1, paint('#ffffff', M.sheet), face);
    else cabinetFront(w, D, H, { doors: Math.max(1, Math.round(w / 16)) }, body);
    if (lid > 4) {
      const top = pictures?.sprite(d, p.turn, p.flip, w, h, [1, 1, w - 2, lid - 2]);
      if (top) m.flat(0, 0, H + 0.06, w - 1.8, D - 1.2, paint('#ffffff', M.sheet), top);
    }
  }

  /** Anything with an odd outline: the picture blown up into a round figure, so it has a front, a back and a shadow. */
  function figure(d: DecorItem, p: PlacedDecor, w: number, h: number, tone: Tones) {
    if (!pictures || tone.full < 0.02) {
      m.box(0, 0, 0, w * 0.8, Math.min(12, w * 0.6), Math.min(30, h * 0.7), tone.front, 0, 1.2);
      return;
    }
    relief(d, p, tone, w, h, 0.94, 0, Math.min(9, w * 0.3));
  }

  function relief(d: DecorItem, p: PlacedDecor, tone: Tones, w: number, h: number, k: number, z: number, deep: number) {
    const rect = pictures?.sprite(d, p.turn, p.flip, w, h);
    const rows = p.flip ? tone.rows.map((r): Tones['rows'][number] => r && [w - r[1], w - r[0], r[2]]) : tone.rows;
    m.relief(rows, w, h, k, z, deep, as(tone.front, rect ? M.sheet : M.matte), rect ?? undefined);
  }

  /** A small thing on a table. */
  function small(d: DecorItem, p: PlacedDecor, w: number, h: number, tone: Tones) {
    if (tone.full > 0.72 && w > 7) {
      const H = Math.max(2, h - (tone.lid || 3));
      fronted(d, p, w, Math.min(8, Math.max(4, w * 0.6)), H, tone);
    } else figure(d, p, w, h, tone);
  }

  // ---- cupboards and machines -------------------------------------------------------------------------------------------------------------------

  function cabinetFront(w: number, D: number, H: number, c: Cabinet, body: Paint) {
    const front = D / 2;
    const face = shade(body, 1.1);
    const feet = c.feet ?? 0;
    const grip = c.knob ? as(paint('#e2b45c'), M.metal) : chrome;
    const z = feet + 0.8;
    const high = H - feet - 1.4;
    const drawers = (from: number, tall: number, n: number, across: number) => {
      for (let i = 0; i < n; i++)
        for (let j = 0; j < across; j++) {
          const fw = (w - 1.4) / across - 0.5,
            fx = -w / 2 + 0.7 + ((w - 1.4) * (j + 0.5)) / across,
            fz = from + (tall * i) / n;
          m.box(fx, front + 0.2, fz, fw, 0.7, tall / n - 0.45, face, 0, 0.25);
          if (c.knob) m.ball(fx, front + 0.8, fz + tall / n / 2, 0.55, 0.55, 0.55, grip, 6);
          else m.box(fx, front + 0.8, fz + tall / n - 1.6, fw * 0.4, 0.5, 0.5, grip, 0, 0.15);
        }
    };
    let rest = high;
    if (c.over) {
      const tall = Math.min(4.2, high * 0.3);
      drawers(z + high - tall, tall, 1, c.over);
      rest -= tall + 0.3;
    }
    if (c.drawers) {
      drawers(z, rest, c.drawers, 1);
      return;
    }
    const n = c.doors ?? 2;
    for (let j = 0; j < n; j++) {
      const fw = (w - 1.4) / n - 0.4,
        fx = -w / 2 + 0.7 + ((w - 1.4) * (j + 0.5)) / n;
      m.box(fx, front + 0.2, z, fw, 0.7, rest, face, 0, 0.25);
      if (c.glass) m.front(fx, front + 0.62, z + 1.4, fw - 2.4, rest - 2.8, paint('#b9d3da', M.glass));
      else if (fw > 5 && rest > 7) m.front(fx, front + 0.58, z + 1.2, fw - 2.6, rest - 2.4, shade(face, 0.95));
      const side = n === 1 ? 1 : j % 2 ? -1 : 1;
      if (c.knob) m.ball(fx + side * (fw / 2 - 1), front + 0.9, z + rest * 0.55, 0.55, 0.55, 0.55, grip, 6);
      else
        m.box(
          fx + side * (fw / 2 - 1),
          front + 0.9,
          z + rest * 0.5 - Math.min(3, rest * 0.2),
          0.5,
          0.6,
          Math.min(6, rest * 0.4),
          grip,
          0,
          0.15,
        );
    }
  }

  function cabinet(w: number, D: number, H: number, tone: Tones, c: Cabinet) {
    const color = c.body ?? tone.front;
    const body = as(color, brown(color) ? M.wood : light(color) ? M.gloss : M.gloss);
    const feet = c.feet ?? 0;
    if (feet) legs(w - 2.4, D - 2.4, feet + 0.6, 0.7, shade(body, 0.8));
    m.box(0, 0, feet, w - 0.4, D, H - feet - 0.8, body, 0, 0.3);
    m.box(0, 0.2, H - 1, w + 0.5, D + 0.9, 1.1, as(tone.top, brown(tone.top) ? M.wood : M.gloss), 0, 0.4);
    cabinetFront(w, D, H - 0.4, c, body);
  }

  function books(x: number, y: number, z: number, w: number, high: number, deep: number, seed: number) {
    const random = A.mulberry32(seed);
    let at = x - w / 2 + 0.4;
    const end = x + w / 2 - 1;
    const thick = m.detail === 2 ? 1.5 : 2.6;
    while (at < end) {
      const t = thick * (0.7 + random() * 0.8);
      if (random() < 0.1) {
        at += t * 1.6;
        continue;
      }
      const tall = high * (0.66 + random() * 0.28);
      const c = spines[Math.floor(random() * spines.length)]!;
      if (at + t > end + 0.6) break;
      m.box(at + t / 2, y, z, t * 0.9, deep * (0.8 + random() * 0.15), tall, c);
      at += t;
    }
  }

  function shelf(w: number, D: number, H: number, tone: Tones, id: string, seed: number) {
    const color = brown(tone.top) ? tone.top : brown(tone.front) ? tone.front : tone.top;
    const body = as(color, brown(color) ? M.wood : M.gloss);
    const inside = shade(body, 0.62);
    const n = Math.max(2, Math.round(H / 9.5));
    m.box(0, -D / 2 + 0.4, 0.4, w - 1, 0.8, H - 1, inside);
    for (const k of [-1, 1]) m.box(k * (w / 2 - 0.6), 0, 0, 1.2, D, H, body, 0, 0.25);
    for (let i = 0; i <= n; i++)
      m.box(0, 0, i === n ? H - 1 : 0.6 + (i * (H - 1.6)) / n, w - 1.4, D - 0.3, 1, body, 0, i === n ? 0.3 : 0);
    if (w > 26) m.box(0, 0.2, 0.6, 0.9, D - 0.8, H - 1.6, body);
    const half = w > 26 ? 2 : 1;
    const cell = (w - 2.6) / half;
    for (let i = 0; i < n; i++) {
      const z = 1.6 + (i * (H - 1.6)) / n;
      const high = (H - 1.6) / n - 1.2;
      for (let j = 0; j < half; j++) {
        const cx = half === 1 ? 0 : (j - 0.5) * cell;
        const kind = (seed + i * 3 + j * 5) % 7;
        if (/towel|linen/.test(id))
          for (let q = 0; q < 3; q++)
            m.box(
              cx + (q - 1) * cell * 0.3,
              0.6,
              z,
              cell * 0.26,
              D * 0.66,
              high * 0.6,
              spines[(i + q) % spines.length]!,
              0,
              0.5,
            );
        else if (kind === 5) {
          m.box(
            cx,
            0.8,
            z,
            cell * 0.62,
            D * 0.62,
            high * 0.7,
            paint(['#c9a36b', '#5f7f8e', '#b7b2a6'][i % 3]!, M.cloth),
            0,
            0.5,
          );
        } else if (kind === 6 && m.detail) {
          bush(m, cx, 0.6, z, Math.min(2.6, high * 0.4), high * 0.9, greens[i % 4]!, seed + i);
          books(cx - cell * 0.32, 0.5, z, cell * 0.3, high, D * 0.62, seed * 7 + i);
        } else books(cx, 0.5, z, cell - 0.6, high, D * 0.7, seed * 31 + i * 7 + j);
      }
    }
  }

  type Ctx = {
    id: string;
    d: DecorItem;
    p: PlacedDecor;
    w: number;
    D: number;
    H: number;
    h: number;
    tone: Tones;
    front: number;
  };
  /** Models by name, tried in this order. Each is drawn around the middle of its footprint, facing the viewer. */
  function models(): [RegExp, (c: Ctx) => void][] {
    const screenOn = (c: Ctx, x: number, y: number, z: number, w: number, high: number, i = c.p.id) => {
      const rect = pictures?.screen(i);
      m.front(x, y, z, w, high, paint(rect ? '#ffffff' : '#3f6d9c', rect ? M.screen : M.glow), rect);
    };
    const machine = (c: Ctx, color: Paint) => m.box(0, 0, 0.4, c.w - 0.4, c.D, c.H - 0.4, color, 0, 0.8);
    return [
      [
        /legacy-jar/,
        () => {
          m.lathe(
            0,
            0,
            0,
            [6.4, 0, 9.4, 4.4, 11, 10, 9.6, 15, 6.8, 18, 7.6, 19.4, 6.4, 19.4, 5.8, 17.4],
            paint('#8a4a2f', M.gloss),
            22,
            1,
            true,
          );
          m.disc(0, 0, 17, 6, paint('#7fb4c4', M.water), 20);
          m.lathe(0, 0, 11.4, [11, 0, 11.1, 0.6, 10.7, 1.2], paint('#d1a35c', M.gloss), 22);
        },
      ],
      [
        /legacy-stove/,
        (c) => {
          m.lathe(0, 0, 0, [7, 0, 8.6, 1, 9.6, 8.6, 9, 9.6, 7.4, 9.6, 7, 7], clay, 20);
          for (let i = 0; i < 7; i++) {
            const a = i * 0.9;
            m.ball(
              Math.cos(a) * 3.6,
              Math.sin(a) * 3.4,
              8,
              1.8,
              1.6,
              1.2,
              paint(i % 2 ? '#ff7a2e' : '#ffb14a', M.glow),
              6,
            );
          }
          m.lathe(0, 0, 10, [5, 0, 7.4, 1.6, 8, 5.6, 8, 8, 8.6, 8.4, 7.4, 8.4], paint('#9aa0a8', M.metal), 20, 1, true);
          m.disc(0, 0, 18, 7.4, paint('#b5673a', M.water), 18);
          shine(c.p.x + c.w / 2, c.p.y - 4, 86, 0xff8a3c, 0.75);
          if (night) m.halo(0, 0, 9, 26, paint('#ff8a3c'));
        },
      ],
      [/legacy-clothesline/, (c) => washing(c.w)],
      [
        /slipper|sandal|flip-flop/,
        (c) => {
          // a pair of rubber sandals: two soles and the straps over them
          const p = as(c.tone.accent, M.gloss);
          for (const k of [-1, 1]) {
            m.ball(k * 2.1, 0, 0.25, 1.5, 3.3, 0.55, shade(p, 0.8), 12, 0);
            for (const e of [-1, 1]) m.limb(k * 2.1, -1.5, 0.9, k * 2.1 + e * 1.2, 0.9, 0.7, 0.26, 0.26, p, 5, false);
          }
        },
      ],
      [/legacy-bike|motorbike|scooter|^bike|bicycle/, (c) => bike(c.w, as(c.tone.accent, M.gloss))],
      [
        /printer-desk|copier|^printer/,
        (c) => {
          const top = Math.min(12, c.H * 0.55);
          cabinet(c.w - 1, c.D, top, c.tone, { doors: 2, body: oak });
          m.box(1, -0.6, top, c.w - 6, c.D - 2.4, 6.4, paint('#4a4f59', M.gloss), 0, 0.8);
          m.box(1, -0.8, top + 6.2, c.w - 5, c.D - 2, 2, paint('#d9dce2', M.gloss), 0, 0.7);
          m.box(1, c.front - 1.2, top + 2.4, c.w - 12, 4, 0.3, pulp, 0);
          m.box(c.w / 2 - 6, c.front - 2, top + 6.6, 3.4, 1.4, 1.2, paint('#7fd0ff', M.glow), 0, 0.2);
        },
      ],
      [
        /vending/,
        (c) => {
          const color = paint(c.p.id % 2 ? '#c5463e' : '#2f6fae', M.gloss);
          machine(c, color);
          m.front(-c.w * 0.1, c.front + 0.06, c.H * 0.26, c.w * 0.64, c.H * 0.66, paint('#e8f4ff', M.glow));
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++)
              m.cylinder(
                -c.w * 0.1 + (i - 1.5) * c.w * 0.15,
                c.front + 0.5,
                c.H * (0.3 + j * 0.155),
                c.w * 0.05,
                c.H * 0.1,
                as(petals[(i + j * 2) % 6]!, M.gloss),
                c.w * 0.045,
                7,
              );
          for (let j = 0; j < 4; j++)
            m.box(-c.w * 0.1, c.front + 0.5, c.H * (0.285 + j * 0.155), c.w * 0.63, 1.2, 0.4, chrome);
          m.box(c.w * 0.36, c.front + 0.3, c.H * 0.5, c.w * 0.14, 0.8, c.H * 0.2, black, 0, 0.2);
          m.box(-c.w * 0.1, c.front + 0.2, c.H * 0.08, c.w * 0.5, 0.8, c.H * 0.11, black, 0, 0.2);
          if (night) shine(c.p.x + c.w / 2, c.p.y + 8, 46, 0xcfe6ff, 0.4);
        },
      ],
      [
        /fridge|freezer|refrigerator/,
        (c) => {
          const steelBody = /steel|double|dark/.test(c.id);
          const body = steelBody
            ? paint('#b9bec7', M.metal)
            : as(light(c.tone.front) ? c.tone.front : 0xe9ebef, M.gloss);
          machine(c, body);
          const two = c.w > 22;
          for (const k of two ? [-1, 1] : [0]) {
            const fw = (two ? c.w / 2 : c.w) - 1.4;
            const fx = (k * c.w) / 4;
            m.box(fx, c.front + 0.3, c.H * 0.34, fw, 1, c.H * 0.63, shade(body, 1.06), 0, 0.5);
            m.box(fx, c.front + 0.3, 1.2, fw, 1, c.H * 0.3, shade(body, 1.06), 0, 0.5);
            const hx = two ? fx - k * (fw / 2 - 1.2) : fw / 2 - 1.4;
            m.box(hx, c.front + 1.4, c.H * 0.42, 0.7, 0.9, c.H * 0.3, chrome, 0, 0.3);
            m.box(hx, c.front + 1.4, c.H * 0.17, 0.7, 0.9, c.H * 0.12, chrome, 0, 0.3);
          }
          if (!two)
            for (const [i, col] of petals.slice(0, 3).entries())
              m.box(-2.4 + i * 2, c.front + 0.9, c.H * (0.7 + (i % 2) * 0.07), 1.3, 0.2, 1.4, as(col, M.matte));
        },
      ],
      [
        /server|rack-/,
        (c) => {
          machine(c, paint('#2c3038', M.metal));
          const n = Math.floor((c.H - 4) / 3);
          for (let i = 0; i < n; i++) {
            m.box(0, c.front + 0.1, 2 + i * 3, c.w - 3, 0.7, 2.4, i % 3 === 2 ? steel : black, 0, 0.15);
            if (m.detail)
              for (let j = 0; j < 3; j++)
                m.box(
                  -c.w * 0.3 + j * 1.5,
                  c.front + 0.5,
                  3 + i * 3,
                  0.6,
                  0.2,
                  0.5,
                  paint((i + j) % 4 ? '#4be08a' : '#ffb347', M.glow),
                );
          }
        },
      ],
      [
        /water-cooler|bottle-cooler|^dispenser/,
        (c) => {
          m.box(0, 0, 0.3, c.w - 1, Math.min(c.D, 11), 17, as(c.tone.front, M.gloss), 0, 0.9);
          m.box(0, Math.min(c.D, 11) / 2, 10, c.w - 4, 0.8, 4.6, paint('#39414c', M.gloss), 0, 0.3);
          for (const [k, col] of [
            [-1, '#4a8fe0'],
            [1, '#e0574a'],
          ] as const)
            m.box(k * 1.8, Math.min(c.D, 11) / 2 + 0.8, 12.4, 1, 1, 1.1, paint(col, M.gloss), 0, 0.2);
          m.lathe(0, 0, 17.2, [2, 0, 2, 1, 4, 2.4, 4.2, 9, 3.6, 10.6, 1, 11], paint('#8fc4e8', M.glass), 16, 1, true);
        },
      ],
      [
        /wash|dryer|laundry-machine/,
        (c) => {
          const H = Math.min(c.H, 17);
          m.box(0, 0, 0.4, c.w - 0.6, c.D, H - 0.4, enamel, 0, 0.8);
          m.box(0, c.front + 0.1, H - 4, c.w - 2.4, 0.5, 2.6, paint('#d3d7de', M.gloss), 0, 0.2);
          m.box(c.w * 0.26, c.front + 0.4, H - 3.4, 2.6, 0.4, 1.4, paint('#6fe0c0', M.glow));
          port(c.front, H * 0.42, Math.min(5.2, c.w * 0.3));
          if (/basket/.test(c.id)) {
            m.lathe(0, 0, H, [4, 0, 5.2, 5, 4.6, 5, 3.6, 1], paint('#c79a62', M.cloth), 14);
            m.ball(0, 0, H + 3.8, 4.4, 4.2, 2.2, white, 10, 0, 1, 0.08, 3);
          }
        },
      ],
      [
        /oven|stove|cooker|range(?!-hood)/,
        (c) => {
          if (/wood-brick|fire/.test(c.id)) return hearth(c);
          const H = Math.min(c.H, 15);
          const body = as(light(c.tone.front) ? 0xd5d8de : 0x4c515c, M.gloss);
          m.box(0, 0, 0.4, c.w - 0.6, c.D, H - 0.4, body, 0, 0.6);
          m.box(0, 0, H, c.w - 0.4, c.D + 0.4, 0.7, black, 0, 0.3);
          for (const i of [-1, 1])
            for (const j of [-1, 1])
              m.lathe(i * c.w * 0.23, j * c.D * 0.22, H + 0.7, [2.2, 0, 2.2, 0.4, 1.5, 0.4, 1.5, 0], steel, 12);
          m.box(0, c.front + 0.2, 2, c.w - 3, 0.8, H * 0.5, black, 0, 0.3);
          m.front(0, c.front + 0.64, 3, c.w - 6, H * 0.34, paint('#ff9b45', c.p.id % 3 ? M.glass : M.glow));
          m.box(0, c.front + 1, H * 0.66, c.w - 4, 0.8, 0.7, chrome, 0, 0.3);
          for (let i = 0; i < 4; i++) m.ball((i - 1.5) * c.w * 0.18, c.front + 0.5, H - 1.7, 0.7, 0.6, 0.7, chrome, 8);
        },
      ],
      [
        /^(sink-vanity|vanity|bathroom-sink)/,
        (c) => {
          cabinet(c.w - 1, c.D, 12, c.tone, {
            doors: 2,
            body: as(brown(c.tone.front) ? c.tone.front : 0xc48a55, M.wood),
          });
          basin(0, 0.6, 12, Math.min(9, c.w * 0.3), c.D * 0.42);
          m.box(
            0,
            -c.front + 0.6,
            17,
            c.w * 0.72,
            1,
            11.5,
            as(c.tone.accent, brown(c.tone.accent) ? M.wood : M.metal),
            0,
            0.5,
          );
          m.front(0, -c.front + 1.2, 18, c.w * 0.72 - 2, 9.6, paint('#c9dbe6', M.glass));
        },
      ],
      [
        /sink/,
        (c) => {
          if (c.h < 18) {
            m.box(0, 0, 0, c.w - 1, 8, 1.4, enamel, 0, 0.5);
            basin(0, 0.4, 1.4, c.w * 0.32, 2.8);
            return;
          }
          cabinet(c.w, c.D, 12.4, c.tone, { doors: Math.max(1, Math.round(c.w / 14)) });
          basin(0, 0.6, 12.6, Math.min(8, c.w * 0.26), c.D * 0.36);
        },
      ],
      [
        /toilet-stall/,
        (c) => {
          const n = Math.max(1, Number(/\d+/.exec(c.id)?.[0] ?? Math.round(c.w / 18)));
          const cell = c.w / n;
          const wood = paint('#8fb2cf', M.gloss);
          for (let i = 0; i <= n; i++) m.box(-c.w / 2 + i * cell, 0, 2, 0.9, Math.max(c.D, 16), 27, wood, 0, 0.2);
          for (let i = 0; i < n; i++) {
            const x = -c.w / 2 + (i + 0.5) * cell;
            m.box(x, Math.max(c.D, 16) / 2, 3, cell - 2.6, 0.9, 24, shade(wood, 1.1), 0, 0.25);
            m.ball(x + cell * 0.3, Math.max(c.D, 16) / 2 + 0.8, 14, 0.6, 0.6, 0.6, chrome, 6);
            bowl(x, -1.5);
          }
        },
      ],
      [/toilet/, () => bowl(0, 0)],
      [
        /bathtub|^bath-|jacuzzi/,
        (c) => {
          const D = Math.min(Math.max(c.h - 8, 14), 24);
          m.at(c.p.x + c.w / 2, c.p.y - D / 2);
          m.box(0, 0, 0.6, c.w, D, 9, enamel, 0, 2.6);
          m.box(0, 0, 9.62, c.w - 4, D - 4, 0.12, paint('#8ccbe0', M.water), 0, 0);
          tap(c.w / 2 - 3.4, 0, 9.4);
        },
      ],
      [
        /shower/,
        (c) => {
          const D = Math.max(c.D, 16);
          m.box(0, 0, 0, c.w, D, 1.4, enamel, 0, 0.4);
          for (const i of [-1, 1])
            for (const j of [-1, 1]) m.box(i * (c.w / 2 - 0.6), j * (D / 2 - 0.6), 1, 0.9, 0.9, 29, chrome);
          m.pane(0, D / 2 - 0.6, 1.4, c.w - 1.6, 28, paint('#bfe0e6', M.pane));
          m.limb(-c.w * 0.3, -D / 2 + 1.4, 12, -c.w * 0.3, -D / 2 + 1.4, 27, 0.4, 0.4, chrome, 6);
          m.limb(-c.w * 0.3, -D / 2 + 1.4, 27, -c.w * 0.3, 0, 27.5, 0.4, 0.4, chrome, 6);
          m.cylinder(-c.w * 0.3, 0, 26.4, 2, 0.8, chrome, 1.2, 12);
        },
      ],
      [
        /^bin|trash|garbage|waste/,
        (c) => {
          const r = Math.min(4.6, c.w * 0.4);
          const p = as(c.tone.front, M.gloss);
          m.lathe(
            0,
            0,
            0,
            [r * 0.78, 0, r, c.H * 0.84, r * 1.06, c.H * 0.86, r * 1.06, c.H * 0.94, r * 0.86, c.H * 0.94],
            p,
            16,
          );
          m.disc(0, 0, c.H * 0.9, r * 0.88, dark, 16);
        },
      ],
      [
        /arcade|pinball/,
        (c) => {
          const p = as(c.tone.accent, M.gloss);
          m.box(0, 0, 0.3, c.w - 0.6, c.D, 13, black, 0, 0.5);
          m.box(0, -c.D * 0.18, 13, c.w - 0.6, c.D * 0.64, c.H - 13, black, 0, 0.5);
          for (const k of [-1, 1]) m.box(k * (c.w / 2 - 0.3), -c.D * 0.1, 0.3, 0.8, c.D * 0.84, c.H - 0.6, p, 0, 0.3);
          screenOn(c, 0, c.D * 0.14 + 0.08, 14.6, c.w - 3.4, 8, 5);
          m.front(0, c.D * 0.14 + 0.08, c.H - 4.4, c.w - 2.6, 3.4, as(c.tone.accent, M.glow));
          m.limb(-2.4, c.front - 2, 13, -2.4, c.front - 2, 15.4, 0.3, 0.3, chrome, 5);
          m.ball(-2.4, c.front - 2, 15.8, 0.9, 0.9, 0.9, paint('#e0483e', M.gloss), 8);
          for (let i = 0; i < 3; i++)
            m.ball(1 + i * 1.7, c.front - 1.8, 13.2, 0.6, 0.6, 0.4, as(petals[i]!, M.gloss), 7);
        },
      ],
      [
        /^clock|grandfather/,
        (c) => {
          const p = as(brown(c.tone.front) ? c.tone.front : 0x8a4f32, M.wood);
          m.box(0, 0, 0, c.w - 1, 8, 6, p, 0, 0.5);
          m.box(0, 0, 6, c.w - 5, 6.6, c.H - 14, p, 0, 0.4);
          m.box(0, 0, c.H - 9, c.w - 1.6, 8, 10, p, 0, 0.7);
          m.front(0, 3.4, 8, c.w - 8, c.H - 19, paint('#c9dbe6', M.glass));
          dial(0, 4.1, c.H - 4, Math.min(3.6, c.w * 0.3));
        },
      ],
      [/fireplace|hearth/, (c) => hearth(c)],
      [/^car-/, (c) => car(c)],
      [
        /legacy-cooler|cool-box|^cooler-/,
        (c) => {
          m.box(0, 0, 0, c.w - 1, 8, 8, as(c.tone.front, M.gloss), 0, 1);
          m.box(0, 0, 8, c.w - 0.4, 8.6, 2.2, as(c.tone.top, M.gloss), 0, 0.8);
          m.limb(-c.w * 0.3, 4.6, 7, c.w * 0.3, 4.6, 7, 0.4, 0.4, enamel, 5);
        },
      ],
      [
        /telescope/,
        (c) => {
          for (let i = 0; i < 3; i++)
            m.limb(Math.cos(i * 2.09) * 5, Math.sin(i * 2.09) * 5, 0, 0, 0, c.H * 0.6, 0.5, 0.6, walnut, 5);
          m.limb(
            -5,
            -3,
            c.H * 0.5,
            5.4,
            3.4,
            c.H * 0.86,
            1.6,
            2.4,
            light(c.tone.front) ? enamel : as(c.tone.front, M.gloss),
            12,
          );
        },
      ],
      [
        /guitar/,
        (c) => {
          const p = as(brown(c.tone.front) ? c.tone.front : 0xb06a34, M.gloss);
          m.ball(0, 0, 5, 4.6, 1.6, 4.4, p, 16);
          m.ball(0, 0, 10.4, 3.5, 1.5, 3.4, p, 16);
          m.box(0, 0.6, 12, 1.5, 1, c.h - 15, walnut, 0, 0.3);
          m.disc(0, 1.7, 7.6, 1.4, black, 12);
        },
      ],
      [
        /bookshelf|bookcase|shelf|shelves/,
        (c) => shelf(c.w, Math.min(c.D, 11), Math.min(c.H, 33), c.tone, c.id, c.p.id),
      ],
      [
        /nightstand|bedside/,
        (c) => {
          const high = Math.min(c.H, 11);
          const bloom = BLOOMS.find(([name]) => c.id.includes(`-${name}`))?.[1];
          cabinet(c.w, c.D, high, bloom ? { ...c.tone, top: c.tone.front } : c.tone, {
            drawers: 2,
            feet: 1.6,
            knob: true,
          });
          if (!bloom) return;
          m.at();
          flowers(c.p.x + c.w / 2, c.p.y - c.D / 2, high + 0.8, 8, { ...c.tone, front: clay, accent: paint(bloom) });
        },
      ],
      [
        /^drawer|dresser|filing|chest/,
        (c) => cabinet(c.w, c.D, c.H, c.tone, { drawers: Math.max(2, Math.round(c.H / 5.4)), body: c.tone.front }),
      ],
      [/locker/, (c) => cabinet(c.w, c.D, c.H, c.tone, { doors: Math.max(1, Math.round(c.w / 9)) })],
      [
        /wardrobe|closet/,
        (c) =>
          cabinet(c.w, c.D, c.H, c.tone, {
            doors: Math.max(2, Math.round(c.w / 15)),
            feet: 1.2,
            knob: brown(c.tone.front),
          }),
      ],
      [
        /cabinet-glass|display|showcase/,
        (c) => cabinet(c.w, c.D, c.H, c.tone, { doors: Math.max(2, Math.round(c.w / 14)), glass: true, feet: 1 }),
      ],
      [
        /^counter/,
        (c) => {
          cabinet(c.w, Math.max(c.D, 13), TABLE, c.tone, {
            doors: Math.max(1, Math.round(c.w / 14)),
            over: Math.max(1, Math.round(c.w / 14)),
          });
          if (/sink/.test(c.id)) basin(0, 0.6, TABLE + 0.1, 6, 4);
        },
      ],
      [
        /sideboard|cabinet|cupboard|console(?!le)|tv-stand|credenza/,
        (c) => {
          if (/bridge-console/.test(c.id)) {
            m.box(0, 0, 0, c.w - 1, c.D, 9, paint('#5c6575', M.metal), 0, 1);
            for (let i = 0; i < 3; i++) screenOn(c, (i - 1) * c.w * 0.3, c.front - 3, 9.4, c.w * 0.27, 5, i + 1);
            m.box(0, c.front - 1.4, 9, c.w - 3, 3, 0.4, paint('#6fe0ff', M.glow));
            return;
          }
          cabinet(c.w, c.D, c.H, c.tone, {
            doors: Math.max(2, Math.round(c.w / 14)),
            feet: 1.2,
            knob: brown(c.tone.front),
          });
        },
      ],
      [
        /crate|basket|firewood/,
        (c) => {
          const p = as(brown(c.tone.front) ? c.tone.front : 0xb98a58, M.wood);
          const H = Math.min(c.H * 0.6, 12);
          for (const k of [-1, 1])
            for (let i = 0; i < 3; i++)
              m.box(0, (k * (c.D - 1)) / 2, (i * H) / 3, c.w - 1, 0.9, H / 3 - 0.5, p, 0, 0.2);
          for (const k of [-1, 1]) m.box((k * (c.w - 1)) / 2, 0, 0, 0.9, c.D - 1, H, p, 0, 0.2);
          const log = /fire/.test(c.id);
          for (let i = 0; i < 10; i++) {
            const x = ((i % 5) - 2) * c.w * 0.17,
              y = (i > 4 ? 1 : -1) * c.D * 0.18;
            if (log)
              m.limb(x, -c.D * 0.36, H * 0.5 + (i % 3) * 2, x, c.D * 0.36, H * 0.5 + (i % 3) * 2, 1.7, 1.6, walnut, 7);
            else
              m.ball(
                x,
                y,
                H,
                c.w * 0.1,
                c.w * 0.1,
                c.w * 0.1,
                as([c.tone.accent, petals[0]!, petals[1]!, greens[3]!][i % 4]!, M.gloss),
                8,
              );
          }
        },
      ],
      [
        /kettle|teapot/,
        (c) => {
          const p = as(c.tone.front, M.gloss);
          m.lathe(0, 0, 0, [2.4, 0, 3, 1.4, 2.7, 3.6, 1.4, 4.8, 0.5, 5.4], p, 14, 1, true);
          m.limb(2.4, 0, 2.6, 4.4, 0, 4.6, 0.6, 0.4, p, 6);
          m.limb(-2.4, 0, 1.6, -4, 0, 3, 0.35, 0.35, black, 5);
          m.limb(-4, 0, 3, -2.2, 0, 4.4, 0.35, 0.35, black, 5);
        },
      ],
      [
        /fruit/,
        () => {
          m.lathe(0, 0, 0, [2.4, 0, 3.2, 0.6, 5, 3.2, 4.4, 3.2, 3, 1.2], paint('#a8743f', M.cloth), 14, 1, true);
          for (let i = 0; i < 7; i++) {
            const a = i * 0.9;
            const r = i === 6 ? 0 : 2.5;
            m.ball(
              Math.cos(a) * r,
              Math.sin(a) * r,
              i === 6 ? 5 : 3.6,
              1.6,
              1.6,
              1.5,
              as([petals[0]!, petals[1]!, greens[3]!, petals[5]!][i % 4]!, M.gloss),
              8,
            );
          }
        },
      ],
      [
        /bottles/,
        () => {
          for (let i = 0; i < 3; i++)
            m.lathe(
              (i - 1) * 2.9,
              (i % 2) - 0.5,
              0,
              [1.2, 0, 1.3, 0.4, 1.3, 4.6, 0.6, 6, 0.6, 7],
              paint('#7db4dc', M.gloss),
              10,
              1,
              true,
            );
        },
      ],
      [
        /toaster/,
        (c) => {
          m.box(0, 0, 0.3, Math.min(c.w, 11), 5.4, 5, as(c.tone.front, M.metal), 0, 1.2);
          m.box(0, 0, 5.24, 6.6, 1, 0.12, black);
          m.box(0, 0, 5, 5.6, 0.7, 1.4, paint('#d9a25e'), 0, 0.3);
        },
      ],
      [
        /mixer|espresso|coffee-m/,
        (c) => {
          const p = as(c.tone.front, M.gloss);
          m.box(0, 0, 0, c.w * 0.74, 7, 1, p, 0, 0.4);
          m.box(0, -2, 1, c.w * 0.62, 3, 6, p, 0, 0.6);
          m.box(0, 0, 6.4, c.w * 0.7, 6.6, 2.6, p, 0, 0.9);
          m.lathe(0, 1.6, 1, [1.3, 0, 2, 1.4, 2.2, 3, 1.9, 3], chrome, 12);
        },
      ],
      [
        /bread|burger|tray/,
        (c) => {
          m.box(0, 0, 0, c.w * 0.86, 7, 0.6, paint('#c7ccd2', M.gloss), 0, 0.3);
          for (let i = 0; i < 3; i++)
            m.ball(
              (i - 1) * c.w * 0.24,
              0,
              1.4,
              c.w * 0.13,
              1.9,
              1.3,
              as(brown(c.tone.front) ? c.tone.front : 0xd39a52, M.cloth),
              9,
            );
        },
      ],
      [
        /globe/,
        () => {
          m.cylinder(0, 0, 0, 2, 0.7, walnut, 1.6, 12);
          m.limb(0, -0.6, 0.6, 0, -1, 2.4, 0.4, 0.4, walnut, 5);
          m.ball(0, 0, 4.8, 2.8, 2.8, 2.8, paint('#3f8fc0', M.gloss), 16);
          m.ball(0.5, 0.7, 5.2, 2.2, 2.3, 1.7, paint('#5aa35c'), 10);
        },
      ],
      [
        /radio|speaker|stereo/,
        (c) => {
          const H = Math.min(c.H, 8);
          m.box(0, 0, 0, c.w - 1, 5, H, as(c.tone.front, brown(c.tone.front) ? M.wood : M.gloss), 0, 0.6);
          for (const k of [-1, 1]) m.box(k * c.w * 0.26, 2.5, H * 0.2, c.w * 0.26, 0.3, H * 0.5, dark, 0, 0.1);
          m.box(0, 2.6, H * 0.7, c.w * 0.5, 0.2, 1, paint('#ffcf7a', M.glow));
        },
      ],
      [
        /range-hood/,
        (c) => {
          m.at(c.p.x + c.w / 2, c.p.y - c.D / 2, 19).lathe(
            0,
            0,
            0,
            [c.w * 0.48, 0, c.w * 0.48, 1.2, 2.4, 6, 2.4, 14],
            paint('#aeb4bd', M.metal),
            4,
          );
        },
      ],
      [
        /sleep-pod/,
        (c) => {
          const H = Math.min(c.H + 6, 36);
          m.box(0, 0, 0, c.w - 1, 14, H, paint('#d9dde6', M.gloss), 0, 3);
          m.box(0, 7.1, 6, c.w - 6, 0.4, H - 11, paint('#7a6fb8', M.cloth), 0, 0.2);
          m.front(0, 7.6, 6.6, c.w - 7.4, H - 12.4, paint('#a8d8f0', M.glass));
          m.box(-3, 7.2, 3, 3, 0.4, 1.2, paint('#7de04a', M.glow));
          m.box(2, 7.2, 3, 3, 0.4, 1.2, paint('#ffcf4a', M.glow));
        },
      ],
    ];

    function port(y: number, z: number, r: number) {
      // a round door, standing upright
      const n = 16;
      for (const [k, p] of [
        [1, chrome],
        [0.74, paint('#2a3442', M.glass)],
      ] as const) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.2832,
            b = ((i + 1) / n) * 6.2832;
          const o = k === 1 ? 0.7 : 0.9;
          m.wedge(0, y + o, z, Math.cos(a) * r * k, Math.sin(a) * r * k, Math.cos(b) * r * k, Math.sin(b) * r * k, p);
        }
      }
    }
    function dial(x: number, y: number, z: number, r: number) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * 6.2832,
          b = ((i + 1) / 16) * 6.2832;
        m.wedge(x, y, z, Math.cos(a) * r, Math.sin(a) * r, Math.cos(b) * r, Math.sin(b) * r, pulp);
      }
      m.box(x, y + 0.2, z, 0.35, 0.15, r * 0.75, black);
      m.box(x + r * 0.24, y + 0.2, z, r * 0.5, 0.15, 0.35, black);
    }
    function basin(x: number, y: number, z: number, rx: number, ry: number) {
      m.ball(x, y, z + 0.1, rx, ry, 1.2, enamel, 16, 0, 1);
      m.disc(x, y, z + 1.36, rx * 0.72, paint('#a9c9d6', M.water), 16, ry / rx);
      tap(x, y - ry - 0.4, z);
    }
    function tap(x: number, y: number, z: number) {
      m.limb(x, y, z, x, y, z + 3.6, 0.45, 0.4, chrome, 6);
      m.limb(x, y, z + 3.6, x, y + 2.4, z + 3.4, 0.4, 0.35, chrome, 6);
    }
    function bowl(x: number, y: number) {
      m.box(x, y - 4, 4, 8, 3, 9, enamel, 0, 0.8);
      m.lathe(x, y + 1.5, 0, [2.8, 0, 2.5, 2.4, 4.2, 5.4, 4.4, 6.6, 3.2, 6.6], enamel, 16, 1.2, true);
      m.disc(x, y + 1.5, 6.2, 3.2, paint('#b5d3de', M.water), 14, 1.2);
    }
    function hearth(c: Ctx) {
      const brick = light(c.tone.front) ? as(c.tone.front, M.stone) : paint('#9c5444', M.brick);
      m.box(0, 0, 0, c.w - 1, Math.max(c.D, 11), Math.min(c.H, 24), brick, 0, 0.3);
      const f = Math.max(c.D, 11) / 2;
      m.front(0, f + 0.06, 1.6, c.w * 0.5, 9, paint('#1c1412'));
      // two logs, and flames that lick up from them: orange behind, yellow in front
      for (const k of [-1, 1])
        m.limb(-c.w * 0.17, f - 0.4 + k * 0.5, 2.5, c.w * 0.17, f - 0.2 - k * 0.5, 2.7, 0.8, 0.7, walnut, 6);
      for (let i = 0; i < 7; i++) {
        const front = i > 3;
        const h = (front ? 3.4 : 5.6) + Math.sin(i * 2.7 + c.p.id) * 1.1;
        const x = (front ? i - 5 : i - 1.5) * c.w * 0.085;
        m.lathe(
          x,
          f - (front ? 0.1 : 0.7),
          2.4,
          [0.5, 0, 1.15, h * 0.22, 0.95, h * 0.48, 0.4, h * 0.8, 0, h],
          paint(front ? '#ffcf5a' : '#ff7a2e', M.glow),
          7,
          0.6,
          true,
        );
      }
      m.box(0, 0.6, Math.min(c.H, 24), c.w + 1, Math.max(c.D, 11) + 2, 1.6, walnut, 0, 0.5);
      shine(c.p.x + c.w / 2, c.p.y + 10, 84, 0xff9040, 0.7);
      if (night) m.halo(0, f, 6, 28, paint('#ff9040'));
    }
    function washing(w: number) {
      const pole = paint('#b99a63', M.wood);
      for (const k of [-1, 1]) m.limb(k * (w / 2 - 3), 0, 0, k * (w / 2 - 3), 0, 27, 0.9, 0.7, pole, 6);
      m.limb(-w / 2 + 3, 0, 26, w / 2 - 3, 0, 26, 0.22, 0.22, dark, 4, false);
      const cloths = ['#e36b5b', '#f2efe6', '#4f86c6', '#f0c04a', '#7fb58a'];
      cloths.forEach((c, i) => {
        const x = (i - 2) * (w * 0.165);
        m.box(x, 0, 11 + (i % 2) * 3, w * 0.13, 0.6, 15 - (i % 2) * 3, paint(c, M.cloth), 0, 0.25);
        if (i % 2) for (const k of [-1, 1]) m.box(x + k * w * 0.075, 0, 21, 3, 0.6, 5, paint(c, M.cloth), 0, 0.2);
      });
    }
    function bike(w: number, p: Paint) {
      const r = 6.2;
      for (const k of [-1, 1]) {
        const n = 12;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.2832,
            b = ((i + 1) / n) * 6.2832;
          m.limb(
            k * (w / 2 - r - 1) + Math.cos(a) * r * 0.82,
            0,
            r + Math.sin(a) * r * 0.82,
            k * (w / 2 - r - 1) + Math.cos(b) * r * 0.82,
            0,
            r + Math.sin(b) * r * 0.82,
            1.1,
            1.1,
            dark,
            5,
            false,
          );
        }
        m.limb(k * (w / 2 - r - 1), -0.8, r, k * (w / 2 - r - 1), 0.8, r, 1.8, 1.8, chrome, 8);
      }
      const far = w / 2 - r - 1;
      m.box(-1, 0, 6, w * 0.42, 5, 7, p, 0, 1.8);
      m.ball(3, 0, 13, 6, 2.8, 3, p, 12);
      m.box(-7, 0, 13, 12, 5, 2.2, dark, 0, 0.9);
      m.limb(far, 0, r, far - 4, 0, 18, 0.7, 0.8, chrome, 6);
      m.limb(far - 4.4, -5, 18.6, far - 4.4, 5, 18.6, 0.5, 0.5, dark, 6);
      m.ball(far - 1.6, 0, 15, 1.8, 1.8, 1.8, enamel, 10);
      m.limb(-far, 0, r, -4, 0, 7, 0.9, 1.2, steel, 6);
    }
    function car(c: Ctx) {
      // the picture says which way it points: a long one is seen from its side
      const along = c.w > c.h * 0.95;
      const long = along ? c.w - 2 : Math.max(44, c.h * 0.9),
        wide = along ? 22 : c.w - 3;
      m.at(c.p.x + c.w / 2, c.p.y - (along ? wide / 2 : long / 2), 0, along ? -Math.PI / 2 : 0);
      const p = as(c.tone.front, M.gloss);
      m.box(0, 0, 2.6, wide, long, 7.4, p, 0, 2.4);
      m.box(0, -long * 0.03, 9.4, wide - 3, long * 0.52, 6.6, paint('#22303c', M.glass), 0, 2.6);
      m.box(0, -long * 0.03, 15.2, wide - 6, long * 0.36, 1, p, 0, 0.5);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          m.limb(
            i * (wide / 2 - 2),
            j * long * 0.31,
            3.6,
            i * (wide / 2 + 0.2),
            j * long * 0.31,
            3.6,
            3.6,
            3.6,
            dark,
            12,
          );
          m.limb(
            i * (wide / 2 + 0.2),
            j * long * 0.31,
            3.6,
            i * (wide / 2 + 0.7),
            j * long * 0.31,
            3.6,
            1.9,
            1.7,
            chrome,
            8,
          );
          m.box(
            i * (wide / 2 - 3.6),
            j * (long / 2 - 0.4),
            6,
            4,
            1,
            1.8,
            paint(j > 0 ? '#fff3cf' : '#e0483e', M.glow),
            0,
            0.4,
          );
        }
    }
  }
}

/** How deep a standing piece is, from its kind: the picture only shows a front and a strip of the top. */
function depthOf(id: string, d: DecorItem, h: number, tone: Tones) {
  if (/shelf|bookcase|clock|locker|mirror/.test(id)) return 11;
  if (d.cat === 'vehicle') return h;
  return Math.max(8, Math.min(16, (tone.lid || 8) * 1.45));
}

const channel = (c: Paint) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;
const dist = (a: Paint, b: Paint) => {
  const [r, g, l] = channel(a),
    [s, t, u] = channel(b);
  return Math.abs(r - s) + Math.abs(g - t) + Math.abs(l - u);
};
/** Is this the colour of wood? */
export const brown = (c: Paint) => {
  const [r, g, b] = channel(c);
  return r > g && g > b && r - b > 34 && g > r * 0.42 && g < r * 0.93;
};
const light = (c: Paint) => Math.min(...channel(c)) > 165;
const potOf = (t: Tones) =>
  brown(t.accent) && !light(t.accent) ? clay : light(t.front) || dist(t.accent, 0x9aa0b8) < 90 ? enamel : clay;

/** The flowers on a bedside table, by the word at the end of its name. */
const BLOOMS = [
  ['sunflower', '#f0b02e'],
  ['pink', '#ee9dbb'],
  ['red', '#d5463e'],
  ['blue', '#6d98dd'],
  ['green', '#7fb56c'],
  ['white', '#f4f1ea'],
] as const;

/** Colours from a piece's name, for the moment before its picture has loaded. */
export function named(d: Pick<DecorItem, 'id' | 'w' | 'h'>): Tones {
  const id = d.id;
  const pick = (list: [RegExp, string][], other: string) => paint(list.find(([r]) => r.test(id))?.[1] ?? other);
  const front = pick(
    [
      [/white|cream|fridge|bath|sink|toilet/, '#e4e1e6'],
      [/beige|tan|light/, '#d6be96'],
      [/steel|grey|gray|silver/, '#6a6e7c'],
      [/black|dark|server/, '#3f434e'],
      [/navy|blue/, '#4f7fb5'],
      [/red|maroon/, '#b8483f'],
      [/orange/, '#cf7434'],
      [/yellow|gold/, '#dcae4a'],
      [/green|plant|tree/, '#4f8f55'],
      [/pink/, '#dc8fa6'],
      [/purple/, '#7d6bb0'],
      [/teal/, '#3f908f'],
    ],
    '#b98352',
  );
  return { front, top: front, accent: paint('#c9803f'), lid: Math.round(Math.min(9, d.h * 0.28)), full: 0.9, rows: [] };
}
