// Cuts the legacy house's LimeZu pieces out of the bought packs (not in this repo) into src/art/house/*.png.
//   LIMEZU_DIR=/path/to/moderninteriors-win OFFICE_DIR=/path/to/Modern_Office_Revamped_v1.2 node scripts/house.mjs
// Each piece is trimmed to its pixels (the singles sit on 32x32 / 32x48 canvases). Private repo only: the
// licence does not allow passing the files on. Credit: limezu.itch.io (see docs/ASSET_LICENSES.md).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const lz = process.env.LIMEZU_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/moderninteriors-win');
const office = process.env.OFFICE_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/Modern_Office_Revamped_v1.2');
const S = path.join(lz, '1_Interiors/16x16/Theme_Sorter_Singles');
const O = path.join(office, '4_Modern_Office_singles/16x16');
const single = (dir, stem, n) => path.join(S, dir, `${stem}_${n}.png`);
const L = (n) => single('2_Living_Room_Singles', 'Living_Room_Singles', n);
const B = (n) => single('14_Basement_Singles', 'Basement_Singles', n);
const J = (n) => single('20_Japanese_Interiors_Singles', 'Japanese_Interiors_Singles', n);
const C = (n) => single('5_Classroom_and_Library_Singles', 'Classroom_and_Library_Singles', n);
const D = (n) => single('26_Condominium_Singles', 'Condominium_Singles', n);
const OF = (n) => path.join(O, `Modern_Office_Singles_${n}.png`);

if (!fs.existsSync(S) || !fs.existsSync(O)) {
  console.error('LimeZu packs not found (set LIMEZU_DIR and OFFICE_DIR)');
  process.exit(1);
}
const load = (f) => decodePng(fs.readFileSync(f));
/** Crop to the opaque pixels. */
function trim(im) {
  let x0 = im.w,
    y0 = im.h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < im.h; y++)
    for (let x = 0; x < im.w; x++)
      if (im.px[(y * im.w + x) * 4 + 3]) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  const w = x1 - x0 + 1,
    h = y1 - y0 + 1,
    px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) im.px.copy(px, y * w * 4, ((y0 + y) * im.w + x0) * 4, ((y0 + y) * im.w + x0 + w) * 4);
  return { w, h, px };
}
/**
 * A wooden house post on a stone foot, 12 x 31, drawn in the pack's own palette (outline #3a3a50, wood #e0b870 /
 * #c78c59 / #a85f46 / #7b5b3a, greys of the stone pieces). The pack has no post this thick; grain and knots are
 * scattered by a fixed seed so it is not perfectly clean.
 */
function pillar() {
  const w = 12,
    h = 31,
    px = Buffer.alloc(w * h * 4);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const put = (x, y, c) => {
    const n = parseInt(c.slice(1), 16);
    px.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], (y * w + x) * 4);
  };
  const OL = '#3a3a50';
  // the foot: stone block y 22..28 (light top face, shaded front), soft shadow under it
  for (let x = 0; x < w; x++) put(x, 30, '#a79796');
  for (let y = 22; y <= 29; y++)
    for (let x = 0; x < w; x++) {
      const edge = x === 0 || x === w - 1 || y === 22 || y === 29;
      put(
        x,
        y,
        edge ? OL : y < 25 ? (x < 4 ? '#d8d0e0' : '#b2aecb') : x < 3 ? '#b2aecb' : x > 8 ? '#6c6e85' : '#989ebe',
      );
    }
  put(0, 22, '#a79796');
  put(11, 22, '#a79796');
  // the post: x 2..9, y 0..22
  for (let y = 0; y <= 22; y++)
    for (let x = 2; x <= 9; x++) {
      const edge = x === 2 || x === 9 || y === 0;
      let c = x === 3 ? '#e0b870' : x < 6 ? '#c78c59' : x < 8 ? '#a85f46' : '#7b5b3a';
      if (!edge && rnd() < 0.12) c = x < 6 ? '#e0b870' : '#7b5b3a'; // grain
      put(x, y, edge ? OL : c);
    }
  for (let x = 3; x <= 8; x++) put(x, 1, '#e0b870'); // lit top
  for (let x = 3; x <= 8; x++) put(x, 21, '#7b5b3a'); // shadow where it meets the foot
  for (const [x, y] of [
    [4, 8],
    [5, 8],
    [6, 9],
    [7, 15],
    [6, 15],
  ])
    put(x, y, '#7b5b3a'); // knots
  put(5, 9, '#7b5b3a');
  put(4, 16, '#e0b870');
  return { w, h, px };
}
const out = path.join(here, '../src/art/house');
fs.mkdirSync(out, { recursive: true });
const save = (name, im) => fs.writeFileSync(path.join(out, `${name}.png`), encodePng(im.w, im.h, im.px));
const T1 = (f) => trim(load(f));

// stairs: the condo wooden stair (left rail piece 10, right rail piece 12; 16 x 64 each, a 6 px step repeating),
// stretched to 125 rows: the top end (rows 4-10), the repeating step (rows 11-16) 17 times, the foot (rows 47-62)
const sl = load(D(10)),
  sr = load(D(12));
const rows = [];
for (let y = 4; y <= 10; y++) rows.push(y);
for (let k = 0; k < 17; k++) for (let y = 11; y <= 16; y++) rows.push(y);
for (let y = 47; y <= 62; y++) rows.push(y);
const stairPx = Buffer.alloc(32 * rows.length * 4);
rows.forEach((sy, i) => {
  sl.px.copy(stairPx, i * 32 * 4, sy * 16 * 4, (sy + 1) * 16 * 4);
  sr.px.copy(stairPx, (i * 32 + 16) * 4, sy * 16 * 4, (sy + 1) * 16 * 4);
});
save('stairs', { w: 32, h: rows.length, px: stairPx });
const pieces = {
  tv: T1(B(164)),
  'tv-cabinet': T1(L(57)),
  'cabinet-glass': T1(L(40)),
  'low-table-b': T1(J(26)),
  calendar: T1(OF(114)),
  radio: T1(OF(161)),
  board: T1(C(33)),
  plank: T1(J(60)),
  pillar: pillar(),
};
for (const [name, im] of Object.entries(pieces)) save(name, im);
console.log(
  Object.entries(pieces)
    .map(([k, v]) => `${k} ${v.w}x${v.h}`)
    .join(', '),
);
