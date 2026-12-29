// Builds the room builder's atlas from the LimeZu "Modern Interiors" Room Builder sheets (bought; not in this repo).
//   LIMEZU_DIR=/path/to/moderninteriors-win LIMEZU_EXTERIORS_DIR=/path/to/modernexteriors-win node scripts/rooms.mjs
// Reads Room_Builder_subfiles/Room_Builder_Floors_16x16.png and Room_Builder_Walls_16x16.png and writes:
//   public/rooms/limezu-rooms-16.png  one packed image (the game loads this)
//   src/art/rooms.json                where every floor style and wall piece sits in the atlas
// The pack's licence allows use in this project but not passing the files on, so the atlas must only live in a
// private repo or private storage, and the credit (limezu.itch.io) must stay on the credits page.
//
// How a LimeZu wall is put together (confirmed from the sheet, not guessed):
//   north wall face  2 tiles high: row 0 has the white cap, row 1 the face with a shadow at its foot. Three pieces
//                    L, M, R (the left and right ends carry the outline of the end), and S, a piece closed on both ends.
//   side wall        the plain stem of the T: a 16 px column, outlined on both sides (so it joins the face above).
//   south wall       the top row of the face strip (outline, cap, a bit of face), closed with one outline row.
//   door             not a piece: the wall is cut, and the cut ends are the R / L pieces, which carry their outline.
// Corners need no piece of their own: the face strip's end pieces and the side stem meet them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './icons.mjs';
import { FLOORS, GROUND_FLOORS, SPACE_FLOORS, SPACE_WALLS, WALLS } from './rooms-catalog.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.LIMEZU_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/moderninteriors-win');
const sub = path.join(root, '1_Interiors/16x16/Room_Builder_subfiles');
if (!fs.existsSync(sub)) {
  console.error(`LimeZu pack not found at ${root} (set LIMEZU_DIR)`);
  process.exit(1);
}
const exteriors = path.join(
  process.env.LIMEZU_EXTERIORS_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/modernexteriors-win'),
  'Modern_Exteriors_16x16',
);
if (!fs.existsSync(exteriors)) {
  console.error(`LimeZu exteriors pack not found at ${exteriors} (set LIMEZU_EXTERIORS_DIR)`);
  process.exit(1);
}
const autotiles = decodePng(fs.readFileSync(path.join(exteriors, 'Autotiles_16x16/Godot_Autotiles_16x16.png')));
const city = decodePng(fs.readFileSync(path.join(exteriors, 'ME_Theme_Sorter_16x16/2_City_Terrains_16x16.png')));
const floors = decodePng(fs.readFileSync(path.join(sub, 'Room_Builder_Floors_16x16.png')));
const walls = decodePng(fs.readFileSync(path.join(sub, 'Room_Builder_Walls_16x16.png')));

const W = 256;
const T = 16;
const FLOOR_ROWS = Math.ceil(FLOORS.length / 5);
// the ground floors go under the walls, so nothing already in the atlas moves (a client left open keeps its offsets)
const GROUND_Y = FLOOR_ROWS * 32 + WALLS.length * 48;
// the space theme's walls and then floors go under the ground floors, again so nothing already there moves
const SPACE_WALL_Y = GROUND_Y + Math.ceil(GROUND_FLOORS.length / 5) * 32;
const SPACE_FLOOR_Y = SPACE_WALL_Y + SPACE_WALLS.length * 48;
const H = SPACE_FLOOR_Y + Math.ceil(SPACE_FLOORS.length / 5) * 32;
const atlas = Buffer.alloc(W * H * 4);

/** Copy a w × h rectangle of a sheet into the atlas. */
function put(src, sx, sy, w, h, dx, dy) {
  for (let j = 0; j < h; j++)
    src.px.copy(atlas, ((dy + j) * W + dx) * 4, ((sy + j) * src.w + sx) * 4, ((sy + j) * src.w + sx + w) * 4);
}
const px = (x, y) => {
  const k = (y * W + x) * 4;
  return [atlas[k], atlas[k + 1], atlas[k + 2], atlas[k + 3]];
};
const hex = ([r, g, b]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
/** Paint one pixel row of the atlas with a colour. */
function fillRow(x, y, w, c) {
  for (let i = 0; i < w; i++) atlas.set(c, (y * W + x + i) * 4);
}

const out = {
  source: 'LimeZu Modern Interiors (limezu.itch.io), Room Builder 16×16',
  atlas: '/rooms/limezu-rooms-16.png',
  tile: T,
  floors: [],
  walls: [],
};

/**
 * The side wall's stem carries the face's horizontal stripes (a baseboard line, the shadow at the foot). Stacked tile
 * after tile they would read as a ladder, so a stem whose rows are all one colour each gets its rows evened out to
 * the commonest colour (textured walls such as the wood panel are left alone).
 */
function flattenStripes(x, y) {
  const rows = [];
  for (let j = 0; j < 16; j++) {
    const first = px(x + 1, y + j);
    for (let i = 1; i < 15; i++) {
      const p = px(x + i, y + j);
      if (p[0] !== first[0] || p[1] !== first[1] || p[2] !== first[2]) return;
    }
    rows.push(first);
  }
  const count = new Map();
  for (const r of rows) count.set(hex(r), (count.get(hex(r)) ?? 0) + 1);
  const mode = rows.find((r) => count.get(hex(r)) === Math.max(...count.values()));
  for (let j = 0; j < 16; j++) fillRow(x + 1, y + j, 14, mode);
}

/** A floor's entry: its place and its average colour, for builds without the pack. */
function addFloor(f, x, y) {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let j = 0; j < 32; j++)
    for (let k = 0; k < 48; k++) {
      const p = px(x + k, y + j);
      r += p[0];
      g += p[1];
      b += p[2];
    }
  const n = 48 * 32;
  out.floors.push({
    id: f.id,
    name: f.name,
    x,
    y,
    flat: hex([Math.round(r / n), Math.round(g / n), Math.round(b / n)]),
  });
}

/** Floors of the room sheet, five blocks to a row from `top` down. */
function roomFloors(list, top) {
  list.forEach((f, i) => {
    const x = (i % 5) * 48;
    const y = top + Math.floor(i / 5) * 32;
    put(floors, f.g * 64, (2 + 2 * f.r) * T, 48, 32, x, y);
    addFloor(f, x, y);
  });
}
roomFloors(FLOORS, 0);

/**
 * A ground floor is one tile. Lay it over the block and shade it as the room sheet shades its own floors: under the
 * wall above (7 rows of the first tile row) and beside the wall on the left (6 columns of the first tile column).
 */
GROUND_FLOORS.forEach((f, i) => {
  const x = (i % 5) * 48;
  const y = GROUND_Y + Math.floor(i / 5) * 32;
  const [src, sx, sy] = f.city ? [city, ...f.city] : [autotiles, 144, f.auto * 64 + 32];
  for (let j = 0; j < 32; j += T) for (let k = 0; k < 48; k += T) put(src, sx, sy, T, T, x + k, y + j);
  for (let j = 0; j < 32; j++)
    for (let k = 0; k < 48; k++) {
      const [r, g, b, a] = px(x + k, y + j);
      if (a !== 255) throw new Error(`floor ${f.id} has a hole at ${k},${j}`);
      if (j < 7 || k < 6)
        atlas.set(
          [r, g, b].map((v) => Math.round(v * 0.885)),
          ((y + j) * W + x + k) * 4,
        );
    }
  addFloor(f, x, y);
});

roomFloors(SPACE_FLOORS, SPACE_FLOOR_Y);

[...WALLS, ...SPACE_WALLS].forEach((w, j) => {
  const bx = w.g * 176;
  const by = w.r * 32;
  const x0 = 0;
  const y0 = j < WALLS.length ? FLOOR_ROWS * 32 + j * 48 : SPACE_WALL_Y + (j - WALLS.length) * 48;
  // wall face L, M, R and the closed piece S: 16 × 32 each
  put(walls, bx, by, 48, 32, x0, y0);
  put(walls, bx + 48, by, 16, 32, x0 + 48, y0);
  // side wall (the stem) and its two cut ends
  put(walls, bx + 80, by + 16, 16, 16, x0 + 64, y0);
  flattenStripes(x0 + 64, y0);
  for (const dx of [80, 96])
    for (let r = 0; r < 16; r++)
      atlas.copy(atlas, ((y0 + r) * W + x0 + dx) * 4, ((y0 + r) * W + x0 + 64) * 4, ((y0 + r) * W + x0 + 80) * 4);
  const outline = px(x0, y0); // the top-left pixel of the face is the outline colour
  fillRow(x0 + 80, y0, 16, outline);
  fillRow(x0 + 96, y0 + 15, 16, outline);
  // south wall: the top row of the face strip, closed underneath
  put(walls, bx, by, 48, 16, x0, y0 + 32);
  put(walls, bx + 48, by, 16, 16, x0 + 48, y0 + 32);
  fillRow(x0, y0 + 47, 64, outline);
  out.walls.push({
    id: w.id,
    name: w.name,
    x: x0,
    y: y0,
    // the wall face colour and the cap, for builds without the pack
    flat: hex(px(x0 + 24, y0 + 20)),
    cap: hex(px(x0 + 24, y0 + 3)),
    outline: hex(outline),
  });
});

const pub = path.join(here, '../public/rooms');
fs.mkdirSync(pub, { recursive: true });
fs.writeFileSync(path.join(pub, 'limezu-rooms-16.png'), encodePng(W, H, atlas));
fs.writeFileSync(path.join(here, '../src/art/rooms.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(`rooms atlas: ${out.floors.length} floors, ${out.walls.length} walls, ${W}×${H}`);
