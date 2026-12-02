// Mockup only: draws the five ready-made rooms of the "ตั้งวง" office from the LimeZu packs that were bought
// (Modern Office Revamped + Modern Interiors; not in this repo, private use only, credit limezu.itch.io).
//   LIMEZU_DIR=/path/to/Tileset node scripts/rooms-pilot.mjs   (needs public/decor/limezu-16.png: run scripts/decor.mjs first)
// The rooms are not drawn by hand any more: they are painted from the same list the game places
// (packages/protocol/src/prefab.ts) with the same furniture atlas, so the mockup and the game always agree.
// Writes 1:1 pixel PNGs (16 px tiles) to src/art/pilot/rooms/ plus rooms.json (where every labelled object sits).
// rooms-pilot.html shows them at 2-3x. Nothing in the game imports these files.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './icons.mjs';
import { FLOORS, WALLS } from './rooms-catalog.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const TS = process.env.LIMEZU_DIR ?? path.join(os.homedir(), 'claude/office/Tileset');
const MO = path.join(TS, 'Modern_Office_Revamped_v1.2');
const MI = path.join(TS, 'moderninteriors-win/1_Interiors/16x16');
const OUT = path.join(here, '../src/art/pilot/rooms');
if (!fs.existsSync(MO) || !fs.existsSync(MI)) {
  console.error(`LimeZu packs not found under ${TS} (set LIMEZU_DIR)`);
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });

// ---------- images ----------
const cache = new Map();
const load = (f) => {
  if (!cache.has(f)) cache.set(f, decodePng(fs.readFileSync(f)));
  return cache.get(f);
};
const SHEETS = {
  mo: path.join(MO, 'Modern_Office_16x16.png'),
  gen: path.join(MI, 'Theme_Sorter/1_Generic_16x16.png'),
  kit: path.join(MI, 'Theme_Sorter/12_Kitchen_16x16.png'),
  bath: path.join(MI, 'Theme_Sorter/3_Bathroom_16x16.png'),
  bed: path.join(MI, 'Theme_Sorter/4_Bedroom_16x16.png'),
  liv: path.join(MI, 'Theme_Sorter/2_LivingRoom_16x16.png'),
  rbo: path.join(MO, '1_Room_Builder_Office/Room_Builder_Office_16x16.png'),
  floors: path.join(MI, 'Room_Builder_subfiles/Room_Builder_Floors_16x16.png'),
  walls: path.join(MI, 'Room_Builder_subfiles/Room_Builder_Walls_16x16.png'),
};
/** A sprite is { w, h, px } (RGBA). */
function crop(src, x, y, w, h) {
  const px = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) src.px.copy(px, j * w * 4, ((y + j) * src.w + x) * 4, ((y + j) * src.w + x + w) * 4);
  return { w, h, px };
}
function flip(s) {
  const px = Buffer.alloc(s.px.length);
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++)
      s.px.copy(px, (y * s.w + x) * 4, (y * s.w + (s.w - 1 - x)) * 4, (y * s.w + (s.w - x)) * 4);
  return { w: s.w, h: s.h, px };
}

// ---------- canvas ----------
class Canvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.px = Buffer.alloc(w * h * 4);
  }
  blit(s, x, y) {
    for (let j = 0; j < s.h; j++) {
      const dy = y + j;
      if (dy < 0 || dy >= this.h) continue;
      for (let i = 0; i < s.w; i++) {
        const dx = x + i;
        if (dx < 0 || dx >= this.w) continue;
        const k = (j * s.w + i) * 4;
        const a = s.px[k + 3];
        if (!a) continue;
        const d = (dy * this.w + dx) * 4;
        if (a === 255) s.px.copy(this.px, d, k, k + 4);
        else {
          const ia = this.px[d + 3];
          const oa = a + (ia * (255 - a)) / 255;
          for (let c = 0; c < 3; c++) this.px[d + c] = (s.px[k + c] * a + (this.px[d + c] * ia * (255 - a)) / 255) / oa;
          this.px[d + 3] = oa;
        }
      }
    }
  }
  rect(x, y, w, h, [r, g, b, a = 255]) {
    this.blit({ w, h, px: Buffer.from(Array.from({ length: w * h }, () => [r, g, b, a]).flat()) }, x, y);
  }
}

// ---------- room shell ----------
// Room Builder wall sheet: 3 column groups (176 px apart), a style = 10 x 2 tiles at y = r * 32 (see scripts/rooms.mjs)
const IW = (g, r) => ['walls', g * 176, r * 32];
const WALL_STYLES = {
  grey: IW(0, 2),
  cream: IW(0, 3),
  beige: IW(0, 5),
  tan: IW(0, 11),
  'wall-dark': IW(0, 15),
  'brick-tan': IW(0, 8),
  wood: IW(1, 0),
  'wood-dark': IW(1, 7),
  'wood-red': IW(1, 11),
  sky: IW(2, 4),
  'tile-grid': IW(2, 7),
  'tile-check': IW(2, 8),
  teal: IW(2, 6),
  mint: IW(2, 9),
  sage: IW(2, 10),
  'pale-blue': IW(2, 16),
  white: IW(0, 1),
  rose: IW(2, 1),
  lilac: IW(2, 3),
};
const IF = (g, r) => ['floors', g * 64, (2 + 2 * r) * 16];
const FLOOR_STYLES = {
  // Modern Interiors Room Builder floors: a 3 x 2 tile block that repeats (rooms-catalog.mjs)
  'wood-gold': IF(0, 5),
  'wood-brown': IF(1, 5),
  cream: IF(1, 0),
  'tile-white': IF(0, 1),
  herringbone: IF(2, 4),
  stone: IF(3, 2),
  sand: IF(1, 2),
  'wood-red': IF(2, 5),
  brick: IF(2, 6),
  'tile-yellow': IF(0, 3),
  'check-pink': IF(2, 0),
  'tile-blue': IF(0, 0),
  'grey-soft': IF(1, 14),
  'grey-carpet': IF(1, 15),
  'grey-dark': IF(3, 3),
  'white-soft': IF(1, 13),
  'wood-pale': IF(0, 10),
  'checker-blue': IF(2, 14),
  // Modern Office Room Builder: same block shape, tiles 10-15 of rows 5-12
  'carpet-light': ['rbo', 160, 80],
  'carpet-grey': ['rbo', 160, 112],
  'carpet-olive': ['rbo', 208, 112],
  'carpet-slate': ['rbo', 160, 144],
};
/**
 * One room: floor cols x rows tiles, north wall 2 tiles tall, thin walls on the other sides.
 * doors: [{ side: 'S'|'N'|'W'|'E', at: tileIndex, w: tiles }] cuts the wall.
 */
function shell(cols, rows, { floor, wall, doors = [], floorTint }) {
  const W = (cols + 2) * 16;
  const H = (rows + 3) * 16;
  const c = new Canvas(W, H);
  const [fs_, fx, fy] = FLOOR_STYLES[floor];
  const fl = load(SHEETS[fs_]);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      c.blit(crop(fl, fx + (i % 3) * 16, fy + (j % 2) * 16, 16, 16), 16 + i * 16, 32 + j * 16);
  const [ws, bx, by] = WALL_STYLES[wall];
  const wsh = load(SHEETS[ws]);
  const P = (x, y, w, h) => crop(wsh, bx + x, by + y, w, h);
  const L = P(0, 0, 16, 32);
  const M = P(16, 0, 16, 32);
  const R = P(32, 0, 16, 32);
  const stem = P(80, 16, 16, 16);
  const cutS = (side, t) => doors.some((d) => d.side === side && t >= d.at && t < d.at + d.w);
  // north wall
  for (let t = 0; t < cols + 2; t++) {
    const x = t * 16;
    const gap = t >= 1 && t <= cols && cutS('N', t - 1);
    if (gap) continue;
    const prevGap = t > 0 && t - 1 >= 1 && t - 1 <= cols && cutS('N', t - 2);
    const nextGap = t + 1 <= cols && t + 1 >= 1 && cutS('N', t);
    c.blit(t === 0 || prevGap ? L : t === cols + 1 || nextGap ? R : M, x, 0);
  }
  // side walls
  for (let j = 0; j < rows; j++) {
    if (!cutS('W', j)) c.blit(stem, 0, 32 + j * 16);
    if (!cutS('E', j)) c.blit(stem, (cols + 1) * 16, 32 + j * 16);
  }
  // south wall: top row of the face strip plus an outline row
  const sy = 32 + rows * 16;
  const sCap = P(0, 0, 16, 16);
  const outline = P(0, 0, 1, 1).px;
  for (let t = 0; t < cols + 2; t++) {
    if (t >= 1 && t <= cols && cutS('S', t - 1)) continue;
    const tile = crop(wsh, bx + (t === 0 ? 0 : t === cols + 1 ? 32 : 16), by, 16, 16);
    c.blit(tile, t * 16, sy);
    for (let i = 0; i < 16; i++) c.blit({ w: 1, h: 1, px: outline }, t * 16 + i, sy + 15);
  }
  // the cut in the south wall: the floor runs out through the door
  for (let t = 1; t <= cols; t++)
    if (cutS('S', t - 1)) c.blit(crop(fl, fx + ((t - 1) % 3) * 16, fy + (rows % 2) * 16, 16, 16), t * 16, sy);
  void sCap;
  void floorTint;
  return c;
}

const rooms = {};
function writeSwatch(id, c) {
  fs.writeFileSync(path.join(OUT, `${id}.png`), encodePng(c.w, c.h, c.px));
  rooms[id] = { title: id, w: c.w, h: c.h, cols: 0, rows: 0, legend: [], labels: [], spots: {} };
}

// ---------- rooms ----------
if (process.env.SWATCH) {
  for (const f of Object.keys(FLOOR_STYLES)) writeSwatch(`sw-f-${f}`, shell(6, 4, { floor: f, wall: 'grey' }));
  for (const w of Object.keys(WALL_STYLES)) writeSwatch(`sw-w-${w}`, shell(6, 2, { floor: 'grey-soft', wall: w }));
}

// ---------- the rooms, from the game's own template list ----------
// bundle packages/protocol/src/prefab.ts (TypeScript) and read PREFABS out of it
const bundle = execFileSync(
  path.join(here, '../node_modules/.bin/esbuild'),
  [
    path.join(here, '../../../packages/protocol/src/prefab.ts'),
    '--bundle',
    '--format=esm',
    '--platform=node',
    '--log-level=error',
  ],
  { encoding: 'utf8', maxBuffer: 1 << 26 },
);
const { PREFABS } = await import(`data:text/javascript;base64,${Buffer.from(bundle).toString('base64')}`);
const DECOR = JSON.parse(fs.readFileSync(path.join(here, '../src/art/decor.json'), 'utf8'));
const BY_ID = new Map(DECOR.items.map((d) => [d.id, d]));
const ATLAS = decodePng(fs.readFileSync(path.join(here, '../public/decor/limezu-16.png')));
const TOP_BIAS = 16;

// the room styles of the game (ids of rooms.json) as shell() styles
for (const [i, f] of FLOORS.entries()) FLOOR_STYLES[`game-${i}`] = IF(f.g, f.r);
for (const [i, w] of WALLS.entries()) WALL_STYLES[`game-${i}`] = IW(w.g, w.r);

/** a picture of the atlas for a piece: the view `turn`, mirrored when `flip` */
function atlasPic(d, turn, flipped) {
  const views = [d, ...(d.turns ?? [])];
  const p = views[((turn % views.length) + views.length) % views.length];
  const s = crop(ATLAS, p.x, p.y, p.w, p.h);
  return flipped ? flip(s) : s;
}

// what each piece is called in the room's legend (Thai); anything not listed uses its catalog name
const LABELS = [
  [/^desk-straight/, 'โต๊ะทำงาน'],
  [/^office-chair/, 'เก้าอี้ทำงาน'],
  [/^plant|^bonsai|^palm/, 'ต้นไม้ในกระถาง'],
  [/^(chart|pie|blank)-board/, 'ไวท์บอร์ด'],
  [/^office-shelf$/, 'ชั้นวางของ/เอกสาร'],
  [/^team-photo$/, 'โปสเตอร์ทีม'],
  [/^(art-|window-|sea-picture|landscape-pic)/, 'ภาพ/หน้าต่างบนผนัง'],
  [/^vending$/, 'ตู้ขายของ/ขนม'],
  [/^water-cooler$/, 'ตู้กดน้ำ'],
  [/^printer/, 'เครื่องพิมพ์'],
  [/^drawer-/, 'ตู้เก็บเอกสาร'],
  [/^sofa|^armchair/, 'โซฟา/เก้าอี้นวม'],
  [/^bookshelf/, 'ชั้นหนังสือ'],
  [/^(rug-)/, 'พรม'],
  [/^doormat/, 'พรมเช็ดเท้า'],
  [/^floor-lamp|^lamp/, 'โคมไฟ'],
  [/^bed-/, 'เตียงนอน'],
  [/^nightstand/, 'ตู้ข้างเตียง'],
  [/^wardrobe/, 'ตู้เสื้อผ้า'],
  [/^string-lights/, 'ไฟประดับ'],
  [/^fridge-white-tall|^fridge-grey-tall/, 'ตู้เย็น'],
  [/^fridge-double-steel/, 'ตู้เย็นใหญ่เก็บอาหาร'],
  [/^fridge-mini/, 'ตู้แช่เล็ก'],
  [/^wall-cabinet/, 'ตู้แขวนผนัง'],
  [/^counter-wood-sink/, 'ซิงค์ล้างจาน'],
  [/^counter-/, 'เคาน์เตอร์/ตู้ล่าง'],
  [/^espresso/, 'เครื่องชงกาแฟ'],
  [/^kettle/, 'กาต้มน้ำ'],
  [/^microwave/, 'ไมโครเวฟ'],
  [/^hang-utensils/, 'ที่แขวนอุปกรณ์ครัว'],
  [/^dining-table/, 'โต๊ะกินข้าว'],
  [/^chair-side/, 'เก้าอี้นั่ง'],
  [/^dish-|^tray-|^fruit|^donut|^bread/, 'อาหารบนโต๊ะ'],
  [/^toilet/, 'ห้องสุขา'],
  [/^sink-vanity/, 'อ่างล้างมือพร้อมกระจก'],
  [/^bin-/, 'ถังขยะ'],
];
const labelOf = (id) => LABELS.find(([re]) => re.test(id))?.[1] ?? BY_ID.get(id)?.th ?? id;
const NO_PIN = /^monitor|^lamp-/; // things on another piece: counted in the legend, no pin of their own

for (const p of PREFABS) {
  const cols = p.w - 2;
  const rows = p.h - 3;
  const c = shell(cols, rows, {
    floor: `game-${p.floor}`,
    wall: `game-${p.wall}`,
    doors: p.doors.map((d) => ({ side: 'S', at: d.x - 1, w: d.w })),
  });
  // interior walls (the stalls of the bathroom): the side-wall piece, with the outline row under the last tile
  const wsh = load(SHEETS.walls);
  const [, bx, by] = WALL_STYLES[`game-${p.wall}`];
  const stem = crop(wsh, bx + 80, by + 16, 16, 16);
  const outline = crop(wsh, bx, by, 1, 1).px;
  for (const w of p.walls)
    for (let ty = w.y; ty < w.y + w.h; ty++)
      for (let tx = w.x; tx < w.x + w.w; tx++) {
        c.blit(stem, tx * 16, ty * 16);
        if (ty === w.y + w.h - 1)
          for (let i = 0; i < 16; i++) c.blit({ w: 1, h: 1, px: outline }, tx * 16 + i, ty * 16 + 15);
      }
  const legend = [];
  const labels = [];
  const spots = {};
  const note = (text, box, pin) => {
    let e = legend.find((l) => l.text === text);
    if (!e) {
      e = { n: legend.length + 1, text, count: 0 };
      legend.push(e);
    }
    e.count++;
    if (pin && e.count === 1) labels.push({ n: e.n, ...box });
  };
  // draw: flat and hung pieces first, then standing ones from back to front (a plate on a table is sorted lower)
  const order = p.pieces.map((q, i) => {
    const d = BY_ID.get(q.item);
    if (!d) throw new Error(`prefab ${p.id}: unknown item ${q.item}`);
    return { q, i, d, key: q.dy + (d.top ? TOP_BIAS : 0) };
  });
  const rank = (k) => (k === 'stand' ? 1 : 0);
  order.sort((a, b) => rank(a.q.kind) - rank(b.q.kind) || (a.q.kind === 'stand' ? a.key - b.key : 0) || a.i - b.i);
  for (const { q, d } of order)
    c.blit(atlasPic(d, q.turn ?? 0, !!q.flip), q.dx, q.dy - atlasPic(d, q.turn ?? 0, false).h);
  // legend and pins in list order
  const seen = { desk: 0, chair: 0 };
  for (const q of p.pieces) {
    const d = BY_ID.get(q.item);
    const pic = atlasPic(d, q.turn ?? 0, false);
    const box = { x: q.dx, y: q.dy - pic.h, w: pic.w, h: pic.h };
    const text = labelOf(q.item);
    note(text, box, !NO_PIN.test(q.item));
    if (/^desk-straight/.test(q.item)) spots[p.id === 'office-8' ? `desk${seen.desk++}` : 'desk'] = box;
    if (/^office-chair/.test(q.item)) spots[p.id === 'office-8' ? `chair${seen.chair++}` : 'chair'] = box;
  }
  const doorText =
    p.id === 'office-8' ? 'ประตูเข้า (ทางเดิน)' : p.id.startsWith('private') ? 'ประตู + ป้ายชื่อเจ้าของห้อง' : 'ประตู';
  for (const d of p.doors) {
    const box = { x: d.x * 16, y: d.y * 16, w: d.w * 16, h: 16 };
    note(doorText, box, true);
    spots.door = box;
  }
  const id = {
    'office-8': 'office',
    'private-work': 'private-work',
    'private-rest': 'private-rest',
    'private-suite': 'private-suite',
    pantry: 'pantry',
    bath: 'bath',
  }[p.id];
  fs.writeFileSync(path.join(OUT, `${id}.png`), encodePng(c.w, c.h, c.px));
  rooms[id] = { title: p.name, w: c.w, h: c.h, cols, rows, legend, labels, spots };
}

fs.writeFileSync(path.join(OUT, 'rooms.json'), `${JSON.stringify(rooms, null, 1)}\n`);
// keep it in the repo formatter's (Biome) style so lint stays clean after a rebuild
try {
  execFileSync('pnpm', ['exec', 'biome', 'format', '--write', path.join(OUT, 'rooms.json')], { stdio: 'ignore' });
} catch {
  console.warn('rooms pilot: could not run biome format on rooms.json');
}
console.log(`rooms pilot: ${Object.keys(rooms).join(', ')}`);
