// Copy of the FIRST rooms-pilot (hand-made rooms), kept so Kitty can compare it with the prefab-based one. Writes src/art/pilot/rooms-v1/.
// Mockup only: draws example rooms for the "ตั้งวง" office from the LimeZu packs that were bought
// (Modern Office Revamped + Modern Interiors; not in this repo, private use only, credit limezu.itch.io).
//   LIMEZU_DIR=/path/to/Tileset node scripts/rooms-pilot.mjs
// Writes 1:1 pixel PNGs (16 px tiles) to src/art/pilot/rooms/ plus rooms.json (where every labelled object sits).
// rooms-pilot.html shows them at 2-3x. Nothing in the game imports these files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const TS = process.env.LIMEZU_DIR ?? path.join(os.homedir(), 'claude/office/Tileset');
const MO = path.join(TS, 'Modern_Office_Revamped_v1.2');
const MI = path.join(TS, 'moderninteriors-win/1_Interiors/16x16');
const OUT = path.join(here, '../src/art/pilot/rooms-v1');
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
const SINGLES = {
  mo: [path.join(MO, '4_Modern_Office_singles/16x16'), 'Modern_Office_Singles_'],
  bath: [path.join(MI, 'Theme_Sorter_Singles/3_Bathroom_Singles'), 'Bathroom_Singles_'],
  kit: [path.join(MI, 'Theme_Sorter_Singles/12_Kitchen_Singles'), 'Kitchen_Singles_'],
  liv: [path.join(MI, 'Theme_Sorter_Singles/2_Living_Room_Singles'), 'Living_Room_Singles_'],
  bed: [path.join(MI, 'Theme_Sorter_Singles/4_Bedroom_Singles'), 'Bedroom_Singles_'],
  lib: [path.join(MI, 'Theme_Sorter_Singles/5_Classroom_and_Library_Singles'), 'Classroom_and_Library_Singles_'],
  conf: [path.join(MI, 'Theme_Sorter_Singles/13_Conference_Hall_Singles'), 'Conference_Hall_Singles_'],
};

/** A sprite is { w, h, px } (RGBA). */
function crop(src, x, y, w, h) {
  const px = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) src.px.copy(px, j * w * 4, ((y + j) * src.w + x) * 4, ((y + j) * src.w + x + w) * 4);
  return { w, h, px };
}
/** Cut away the transparent border. */
function trim(s) {
  let x0 = s.w;
  let y0 = s.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++)
      if (s.px[(y * s.w + x) * 4 + 3] > 8) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return s;
  return crop(s, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}
/** A single sprite from a pack's "singles" folder, trimmed. */
const one = (set, n) => {
  const [dir, pre] = SINGLES[set];
  return trim(load(path.join(dir, `${pre}${n}.png`)));
};
/** A rectangle of a sheet in pixels, trimmed. */
const cut = (sheet, x, y, w, h) => trim(crop(load(SHEETS[sheet]), x, y, w, h));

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

// ---------- scene builder ----------
const rooms = {};
function room(id, title, cols, rows, opts, build) {
  const c = shell(cols, rows, opts);
  const items = [];
  const labels = [];
  const legend = [];
  const spots = {};
  const note = (text, box, pin = true) => {
    let e = legend.find((l) => l.text === text);
    if (!e) {
      e = { n: legend.length + 1, text, count: 0 };
      legend.push(e);
    }
    e.count++;
    if (pin && e.count === 1) labels.push({ n: e.n, x: box.x, y: box.y, w: box.w, h: box.h });
  };
  const FX = 16;
  const FY = 32;
  /** place a sprite; (x,y) = bottom-left corner in floor tiles (floats ok); anchor 'c' centres on x */
  const put = (s, tx, ty, o = {}) => {
    const x = Math.round(FX + tx * 16 - (o.a === 'c' ? s.w / 2 : 0));
    const yb = Math.round(FY + ty * 16);
    items.push({ s, x, y: yb - s.h + (o.dy ?? 0), z: yb + (o.z ?? 0), wall: !!o.wall });
    if (o.l) note(o.l, { x, y: yb - s.h, w: s.w, h: s.h }, o.pin !== false);
    if (o.spot) spots[o.spot] = { x, y: yb - s.h, w: s.w, h: s.h };
    return { x, y: yb - s.h, w: s.w, h: s.h };
  };
  /** place at an absolute pixel position of the canvas (top-left) */
  const abs = (s, x, y, o = {}) => {
    items.push({ s, x, y, z: y + s.h + (o.z ?? 0), wall: !!o.wall });
    if (o.l) note(o.l, { x, y, w: s.w, h: s.h }, o.pin !== false);
    return { x, y, w: s.w, h: s.h };
  };
  /** label something that is not a sprite (a door, an area): box in floor tiles */
  const mark = (text, tx, ty, tw, th, spot) => {
    const box = { x: FX + tx * 16, y: FY + ty * 16, w: tw * 16, h: th * 16 };
    note(text, box);
    if (spot) spots[spot] = box;
  };
  build({ put, abs, mark, c });
  items.sort((a, b) => (a.wall === b.wall ? a.z - b.z : a.wall ? -1 : 1));
  for (const it of items) c.blit(it.s, it.x, it.y);
  const file = `${id}.png`;
  fs.writeFileSync(path.join(OUT, file), encodePng(c.w, c.h, c.px));
  rooms[id] = { title, w: c.w, h: c.h, cols, rows, legend, labels, spots };
}

// ---------- the rooms ----------
// (x, y) of put() are in floor tiles from the top-left of the floor, y = the foot line of the object.

if (process.env.SWATCH) {
  for (const f of Object.keys(FLOOR_STYLES)) room(`sw-f-${f}`, f, 6, 4, { floor: f, wall: 'grey' }, () => {});
  for (const w of Object.keys(WALL_STYLES)) room(`sw-w-${w}`, w, 6, 2, { floor: 'grey-soft', wall: w }, () => {});
}
room(
  'office',
  'ห้องออฟฟิศทำงาน 8 ที่นั่ง',
  17,
  11,
  { floor: 'grey-carpet', wall: 'grey', doors: [{ side: 'S', at: 6, w: 2 }] },
  ({ put, abs, mark }) => {
    // 8 desks, two rows, everybody faces north. Deskmates use different monitors so it does not look copy-pasted.
    const desks = [
      [258, 225, 101],
      [289, 227, 107],
      [263, 233, 102],
      [248, 229, 108],
      [289, 231, 107],
      [258, 235, 101],
      [248, 227, 102],
      [263, 225, 108],
    ];
    desks.forEach(([d, m, ch], i) => {
      const tx = 0.75 + (i % 4) * 3.25;
      const bottom = i < 4 ? 4.5 : 8.2;
      const D = put(one('mo', d), tx, bottom, { l: 'โต๊ะทำงาน (8 ตัว)', pin: i === 0, spot: `desk${i}` });
      const sp = one('mo', m);
      abs(sp, D.x + Math.round((D.w - sp.w) / 2), D.y + 11 - sp.h, { z: 60 });
      put(one('mo', ch), tx + 1, bottom + 1.05, { a: 'c', z: 60, l: 'เก้าอี้ (ที่นั่ง)', pin: i === 0, spot: `chair${i}` });
    });
    // north wall: whiteboards, poster, shelf, plant
    put(one('mo', 98), 0.2, 1.2, { l: 'ต้นไม้ในกระถาง' });
    abs(one('mo', 171), 16 + 40, 5, { wall: true, l: 'ไวท์บอร์ด' });
    put(cut('mo', 113, 200, 30, 30), 4.6, 1.2, { l: 'ชั้นหนังสือ/เอกสาร' });
    abs(one('mo', 164), 16 + 118, 6, { wall: true, l: 'โปสเตอร์ทีม' });
    abs(one('mo', 172), 16 + 154, 5, { wall: true, l: 'ไวท์บอร์ด' });
    abs(one('mo', 96), 16 + 200, 8, { wall: true, l: 'กรอบรูป' });
    // service strip on the right
    put(one('mo', 175), 13.7, 1.9, { l: 'ตู้ขายของ/ขนม' });
    put(one('mo', 173), 15.4, 1.7, { l: 'ตู้กดน้ำ' });
    put(one('mo', 323), 13.8, 6.2, { l: 'เครื่องพิมพ์' });
    put(one('mo', 168), 15.6, 6.1, { l: 'ตู้เก็บเอกสาร' });
    // lounge corner
    put(one('mo', 205), 13.3, 10.45, { l: 'โซฟานั่งรอ' });
    put(one('mo', 98), 15.9, 10.9, { pin: false, l: 'ต้นไม้ในกระถาง' });
    put(one('mo', 99), 0.2, 10.6, { pin: false, l: 'ต้นไม้ในกระถาง' });
    mark('ประตูเข้า (ทางเดิน)', 6, 11, 2, 1, 'door');
  },
);

room(
  'pantry',
  'ห้องแพนทรี',
  12,
  7,
  { floor: 'wood-brown', wall: 'tan', doors: [{ side: 'S', at: 5, w: 2 }] },
  ({ put, abs, mark }) => {
    // north wall: fridge, tall cupboard, counter run with sink, water cooler
    put(cut('kit', 144, 375, 16, 36), 0.3, 1.5, { l: 'ตู้เย็น' });
    put(cut('kit', 224, 22, 32, 42), 1.5, 1.7, { l: 'ตู้เก็บของสูง' });
    put(cut('kit', 133, 113, 24, 14), 3.65, 1.5, { l: 'ซิงค์ล้างจาน' });
    put(cut('kit', 162, 118, 29, 14), 5.2, 1.5, { l: 'เคาน์เตอร์/ตู้ล่าง' });
    put(cut('kit', 162, 118, 29, 14), 7.05, 1.5, { pin: false, l: 'เคาน์เตอร์/ตู้ล่าง' });
    put(cut('kit', 240, 382, 15, 15), 5.5, 1.5, { z: 40, dy: -9, l: 'เครื่องชงกาแฟ' });
    put(cut('kit', 146, 98, 13, 11), 7.6, 1.5, { z: 40, dy: -9, l: 'ไมโครเวฟ' });
    put(cut('kit', 195, 217, 11, 18), 6.7, 1.5, { z: 40, dy: -8, l: 'น้ำดื่ม' });
    put(one('mo', 173), 9.1, 1.7, { l: 'ตู้กดน้ำ' });
    put(cut('mo', 72, 384, 18, 23), 10.4, 1.7, { l: 'ตู้แช่เครื่องดื่ม' });
    abs(cut('kit', 0, 279, 32, 14), 16 + 96, 10, { wall: true, l: 'ที่แขวนอุปกรณ์ครัว' });
    abs(cut('gen', 5, 218, 21, 13), 16 + 150, 8, { wall: true, l: 'ภาพแขวนผนัง' });
    // dining area: two tables with four chairs each
    for (const tx of [2.2, 7.0]) {
      put(cut('kit', 57, 240, 30, 42), tx, 6.1, { l: 'โต๊ะกินข้าว (2 ตัว)', pin: tx < 3 });
      for (const dy of [4.3, 5.4]) {
        put(cut('kit', 66, 177, 13, 21), tx - 0.55, dy + 0.55, { l: 'เก้าอี้นั่ง', pin: false });
        put(flip(cut('kit', 66, 177, 13, 21)), tx + 1.85, dy + 0.55, { l: 'เก้าอี้นั่ง', pin: false });
      }
    }
    put(one('mo', 98), 11.1, 6.9, { l: 'ต้นไม้ในกระถาง' });
    mark('ประตู', 5, 7, 2, 1, 'door');
  },
);

room(
  'bath',
  'ห้องน้ำ',
  9,
  5,
  { floor: 'tile-white', wall: 'tile-grid', doors: [{ side: 'S', at: 3, w: 2 }] },
  ({ put, abs, mark }) => {
    put(cut('bath', 13, 263, 61, 51), 0.4, 2.0, { l: 'ห้องสุขา (3 ห้อง)' });
    abs(cut('bath', 196, 88, 25, 13), 16 + 83, 9, { wall: true, l: 'กระจกเหนือซิงค์' });
    abs(cut('bath', 228, 88, 25, 13), 16 + 114, 9, { wall: true, pin: false, l: 'กระจกเหนือซิงค์' });
    put(cut('bath', 113, 96, 31, 28), 4.95, 2.2, { l: 'อ่างล้างมือ' });
    put(cut('bath', 145, 96, 31, 28), 6.9, 2.2, { pin: false, l: 'อ่างล้างมือ' });
    put(cut('bath', 129, 196, 14, 17), 8.2, 4.8, { l: 'ถังขยะ' });
    put(cut('bath', 195, 59, 26, 15), 5.6, 3.9, { z: -80, l: 'พรมเช็ดเท้า' });
    put(cut('bath', 51, 2, 12, 8), 5.6, 1.5, { z: 40, dy: -12, l: 'กล่องกระดาษทิชชู' });
    put(one('mo', 98), 0.3, 4.9, { l: 'ต้นไม้ในกระถาง' });
    mark('ประตู', 3, 5, 2, 1, 'door');
  },
);

// private rooms: the same shell, two moods
room(
  'private-work',
  'ห้องทำงานส่วนตัว',
  9,
  7,
  { floor: 'wood-gold', wall: 'cream', doors: [{ side: 'S', at: 3, w: 2 }] },
  ({ put, abs, mark }) => {
    abs(cut('gen', 86, 775, 35, 25), 16 + 24, 3, { wall: true, l: 'หน้าต่างพร้อมม่าน' });
    abs(cut('gen', 66, 219, 28, 13), 16 + 66, 6, { wall: true, l: 'ภาพแขวนผนัง' });
    const D = put(one('mo', 289), 1.5, 3.3, { l: 'โต๊ะทำงานประจำ', spot: 'desk' });
    abs(one('mo', 227), D.x, D.y + 11 - 23, { z: 60 });
    put(one('mo', 107), 2.5, 4.35, { a: 'c', z: 60, l: 'เก้าอี้', spot: 'chair' });
    put(one('lib', 74), 5.6, 1.9, { l: 'ชั้นหนังสือ' });
    put(one('liv', 17), 8.3, 2.1, { l: 'ต้นไม้ในกระถาง' });
    put(one('mo', 168), 0.2, 2.3, { l: 'ตู้เก็บเอกสาร' });
    put(cut('gen', 146, 116, 60, 40), 4.2, 6.65, { z: -80, l: 'พรม' });
    put(one('mo', 205), 4.6, 6.3, { l: 'โซฟาอ่านหนังสือ' });
    put(one('liv', 87), 8.0, 6.3, { l: 'โคมไฟตั้งพื้น' });
    put(one('mo', 98), 0.2, 6.9, { pin: false, l: 'ต้นไม้ในกระถาง' });
    mark('ประตู + ป้ายชื่อเจ้าของห้อง', 3, 7, 2, 1, 'door');
  },
);

room(
  'private-rest',
  'ห้องพักผ่อน',
  9,
  7,
  { floor: 'sand', wall: 'lilac', doors: [{ side: 'S', at: 3, w: 2 }] },
  ({ put, abs, mark }) => {
    abs(one('liv', 12), 16 + 6, 3, { wall: true, l: 'ไฟประดับ' });
    abs(cut('gen', 99, 695, 25, 20), 16 + 60, 6, { wall: true, l: 'หน้าต่าง' });
    put(one('bed', 11), 0.3, 2.45, { l: 'เตียงนอน' });
    put(one('liv', 65), 2.65, 2.0, { l: 'ตู้ข้างเตียง' });
    put(one('liv', 74), 2.85, 2.0, { dy: -10, z: 5, l: 'โคมไฟตั้งโต๊ะ' });
    put(one('liv', 103), 6.1, 2.3, { l: 'ตู้เสื้อผ้า' });
    put(cut('gen', 146, 68, 60, 40), 2.4, 5.6, { z: -80, l: 'พรม' });
    put(one('mo', 205), 3.0, 6.7, { l: 'โซฟา' });
    put(one('mo', 206), 1.0, 6.4, { l: 'เก้าอี้นวม' });
    put(one('liv', 14), 8.1, 6.7, { l: 'ต้นไม้ในกระถาง' });
    put(one('liv', 87), 8.0, 4.2, { l: 'โคมไฟตั้งพื้น' });
    mark('ประตู + ป้ายชื่อเจ้าของห้อง', 3, 7, 2, 1, 'door');
  },
);

fs.writeFileSync(path.join(OUT, 'rooms.json'), `${JSON.stringify(rooms, null, 1)}\n`);
console.log(`rooms pilot: ${Object.keys(rooms).join(', ')}`);
