// Builds the layered-character parts from the LimeZu "Modern Interiors" Character Generator (bought; not in this repo).
//   LIMEZU_DIR=/path/to/moderninteriors-win node scripts/chars.mjs
// For every part (body, eyes, outfit, hair, accessory) it writes:
//   public/chars/<layer>/<id>.png   the rows the game uses now (rows 0-5, first 24 frames = 384x192), loaded on demand
//   public/chars/full/<layer>/<id>.png  the whole sheet with every pose (see POSES), kept for later
//   public/chars/thumbs/<layer>.png one thumbnail atlas per layer, for the pickers
//   src/art/chars.json              the catalog: parts in order (the protocol's `lz` indexes into these lists)
// The pack's licence allows use in this project but not passing the files on: private repo only, credit LimeZu
// (limezu.itch.io) in the editor. Layer draw order: body, eyes, outfit, hair, acc.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.LIMEZU_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/moderninteriors-win');
const gen = path.join(root, '2_Characters/Character_Generator');
// The Modern Exteriors "Character Generator Addons" (bought; same folder layout as the Interiors one). Its sheets have the same
// frames in the same rows (checked: a hat from either pack sits on the same head in every frame), so they stack on the same
// bodies. They are put at the END of each layer's list: a saved look stores indexes into these lists, which never move.
const EXT_DIR = process.env.LIMEZU_EXT_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/modernexteriors-win');
const ext = path.join(EXT_DIR, 'Modern_Exteriors_16x16/Character_Generator_Addons_16x16');
if (!fs.existsSync(path.join(gen, 'Bodies/16x16'))) {
  console.error(`LimeZu character pack not found at ${root} (set LIMEZU_DIR)`);
  process.exit(1);
}

const SHEET_W = 384;
const SHEET_H = 192;
// the whole sheet (all poses), 56 frames × 20 rows of 16×32; a few source sheets are wider and the extra is unused
const FULL_W = 896;
const FULL_H = 640;
let fullBytes = 0;
/**
 * Every pose in a sheet: row, Thai name, frames, and how many directions they cover (frames split evenly in the
 * order right, up, left, down). Rows 0–5 are also in the small per-part files the game loads today.
 */
const POSES = [
  { row: 0, key: 'still', th: 'ภาพนิ่ง', frames: 4, dirs: 4 },
  { row: 1, key: 'idle', th: 'ยืน', frames: 24, dirs: 4 },
  { row: 2, key: 'walk', th: 'เดิน', frames: 24, dirs: 4 },
  { row: 3, key: 'sleep', th: 'นอน', frames: 6, dirs: 1 },
  { row: 4, key: 'sit', th: 'นั่ง', frames: 12, dirs: 2 },
  { row: 5, key: 'sit2', th: 'นั่ง แบบที่ 2', frames: 12, dirs: 2 },
  { row: 6, key: 'phone', th: 'เล่นมือถือ', frames: 12, dirs: 1 },
  { row: 7, key: 'read', th: 'อ่านหนังสือ', frames: 12, dirs: 1 },
  { row: 8, key: 'cart', th: 'เข็นรถเข็น', frames: 24, dirs: 4 },
  { row: 9, key: 'pickup', th: 'ก้มหยิบของ', frames: 48, dirs: 4 },
  { row: 10, key: 'gift', th: 'ยื่นของขวัญ', frames: 40, dirs: 4 },
  { row: 11, key: 'lift', th: 'ยกของ', frames: 56, dirs: 4 },
  { row: 12, key: 'throw', th: 'ขว้างของ', frames: 56, dirs: 4 },
  { row: 13, key: 'hit', th: 'โดนตี', frames: 24, dirs: 4 },
  { row: 14, key: 'punch', th: 'ต่อย', frames: 24, dirs: 4 },
  { row: 15, key: 'stab', th: 'แทง', frames: 24, dirs: 4 },
  { row: 16, key: 'draw-gun', th: 'ชักปืน', frames: 16, dirs: 4 },
  { row: 17, key: 'gun', th: 'ถือปืน', frames: 24, dirs: 4 },
  { row: 18, key: 'shoot', th: 'ยิง', frames: 12, dirs: 1 },
  { row: 19, key: 'hurt', th: 'เจ็บ', frames: 12, dirs: 1 },
];
const FW = 16;
// thumbnails: the front still frame, rows 8..31 (the head sits at row 10 and the feet at 31)
const TH = { w: FW, h: 24, y0: 8, cols: 20 };

const ACC_TH = {
  Ladybug: 'เต่าทอง',
  Bee: 'ผึ้ง',
  Backpack: 'เป้',
  Snapback: 'หมวกแก๊ป',
  Dino_Snapback: 'หมวกไดโน',
  Policeman_Hat: 'หมวกตำรวจ',
  Bataclava: 'โม่ง',
  Detective_Hat: 'หมวกนักสืบ',
  Zombie_Brain: 'สมองซอมบี้',
  Bolt: 'สลักหัว',
  Beanie: 'หมวกไหมพรม',
  Mustache: 'หนวด',
  Beard: 'เครา',
  Gloves: 'ถุงมือ',
  Glasses: 'แว่น',
  Monocle: 'แว่นข้างเดียว',
  Medical_Mask: 'หน้ากากอนามัย',
  Chef: 'หมวกเชฟ',
  Party_Cone: 'หมวกปาร์ตี้',
};

const LAYERS = [
  { key: 'body', dir: 'Bodies', re: /^Body_(\d+)$/ },
  { key: 'eyes', dir: 'Eyes', re: /^Eyes_(\d+)$/ },
  { key: 'outfit', dir: 'Outfits', re: /^Outfit_(\d+)_(\d+)$/ },
  { key: 'hair', dir: 'Hairstyles', re: /^Hairstyle_(\d+)_(\d+)$/ },
  { key: 'acc', dir: 'Accessories', re: /^Accessory_(\d+)_(.+)_(\d+)$/ },
];

/**
 * The Exteriors pieces, in list order. \`g\` is the style group and \`c\` the colour number (the pickers group by them; the
 * groups continue after the last Interiors one, 33 for outfits and 19 for accessories), \`th\` the Thai name.
 */
const EXT_PARTS = {
  body: [
    { file: 'Body_10_Ghost_White_16x16.png', id: 'Ext_Body_Ghost_White', label: 'ผี สีขาว' },
    { file: 'Body_10_Ghost_Green_16x16.png', id: 'Ext_Body_Ghost_Green', label: 'ผี สีเขียว' },
  ],
  outfit: [
    { file: 'Outfit_Firefighter_16x16.png', id: 'Ext_Outfit_Firefighter', g: 34, c: 1, th: 'ชุดดับเพลิง' },
    { file: 'Outfit_Military_General_16x16.png', id: 'Ext_Outfit_General', g: 35, c: 1, th: 'ชุดนายพล' },
    { file: 'Outfit_Postman_16x16.png', id: 'Ext_Outfit_Postman', g: 36, c: 1, th: 'ชุดบุรุษไปรษณีย์' },
    { file: 'Outfit_Postman_With_Hat_16x16.png', id: 'Ext_Outfit_Postman_Hat', g: 37, c: 1, th: 'ชุดบุรุษไปรษณีย์พร้อมหมวก' },
    { file: 'Outfit_Scout_16x16_1.png', id: 'Ext_Outfit_Scout_1', g: 38, c: 1, th: 'ชุดสเกาต์' },
    { file: 'Outfit_Scout_16x16_2.png', id: 'Ext_Outfit_Scout_2', g: 38, c: 2, th: 'ชุดสเกาต์' },
    { file: 'Outfit_Scout_16x16_3.png', id: 'Ext_Outfit_Scout_3', g: 38, c: 3, th: 'ชุดสเกาต์' },
    { file: 'Outfit_Soldier_16x16.png', id: 'Ext_Outfit_Soldier', g: 39, c: 1, th: 'ชุดทหาร' },
  ],
  acc: [
    { file: 'Accessory_20_Worker_Helmet_16x16.png', id: 'Ext_Acc_Worker_Helmet', g: 20, c: 1, th: 'หมวกนิรภัย' },
    { file: 'Accessory_21_Worker_Jacket_16x16.png', id: 'Ext_Acc_Worker_Jacket', g: 21, c: 1, th: 'เสื้อคนงาน' },
    { file: 'Accessory_22_Scout_Snapback_16x16.png', id: 'Ext_Acc_Scout_Snapback', g: 22, c: 1, th: 'หมวกสเกาต์' },
    { file: 'Accessory_24_Pumpkin_Head_16x16.png', id: 'Ext_Acc_Pumpkin_1', g: 24, c: 1, th: 'หัวฟักทอง' },
    { file: 'Accessory_24_Pumpkin_Head_16x16_2.png', id: 'Ext_Acc_Pumpkin_2', g: 24, c: 2, th: 'หัวฟักทอง' },
    { file: 'Accessory_25_Black_Cylinder_16x16.png', id: 'Ext_Acc_Black_Cylinder', g: 25, c: 1, th: 'หมวกทรงสูง' },
    {
      file: 'Accessory_26_Postman_Hat_and_Bag_16x16.png',
      id: 'Ext_Acc_Postman_Hat_Bag',
      g: 26,
      c: 1,
      th: 'หมวกและกระเป๋าไปรษณีย์',
    },
    { file: 'Accessory_27_Soldier_Helmet_16x16.png', id: 'Ext_Acc_Soldier_Helmet', g: 27, c: 1, th: 'หมวกทหาร' },
    { file: 'Accessory_28_Military_General_Hat_16x16.png', id: 'Ext_Acc_General_Hat', g: 28, c: 1, th: 'หมวกนายพล' },
  ],
};

function crop(img, x0, y0, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    if (y0 + y >= img.h) break;
    const n = Math.min(w, img.w - x0);
    img.px.copy(out, y * w * 4, ((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x0 + n) * 4);
  }
  return out;
}

/** Alpha-over `src` onto `dst` (same size, RGBA). */
function over(dst, src) {
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3] / 255;
    if (!a) continue;
    const b = dst[i + 3] / 255;
    const o = a + b * (1 - a);
    for (let k = 0; k < 3; k++) dst[i + k] = Math.round((src[i + k] * a + dst[i + k] * b * (1 - a)) / o);
    dst[i + 3] = Math.round(o * 255);
  }
}

const num = (s) => Number.parseInt(s, 10);
const catalog = {
  source: 'LimeZu Modern Interiors Character Generator (limezu.itch.io), 16x16',
  dir: '/chars',
  // every pose, from the full sheets at `${fullDir}/<layer>/<id>.png` (FULL_W × FULL_H)
  fullDir: '/chars/full',
  poses: POSES,
};
const sheets = {}; // layer -> [{ id, px }] for thumbnails
let totalBytes = 0;
let biggest = { size: 0, file: '' };

for (const L of LAYERS) {
  const src = path.join(gen, L.dir, '16x16');
  const files = fs
    .readdirSync(src)
    .filter((f) => f.endsWith('.png'))
    .sort()
    .map((f) => ({ id: f.replace(/\.png$/, ''), file: path.join(src, f) }));
  for (const e of EXT_PARTS[L.key] ?? []) files.push({ id: e.id, file: path.join(ext, e.file), ext: e });
  const out = path.join(here, '../public/chars', L.key);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const fullOut = path.join(here, '../public/chars/full', L.key);
  fs.rmSync(fullOut, { recursive: true, force: true });
  fs.mkdirSync(fullOut, { recursive: true });
  const parts = [];
  sheets[L.key] = [];
  for (const f of files) {
    const id = f.id;
    const m = f.ext ? null : L.re.exec(id);
    if (!m && !f.ext) throw new Error(`unexpected file name ${id}`);
    if (f.ext && !fs.existsSync(f.file)) throw new Error(`Exteriors addon not found: ${f.file} (set LIMEZU_EXT_DIR)`);
    const sheet = decodePng(fs.readFileSync(f.file));
    const px = crop(sheet, 0, 0, SHEET_W, SHEET_H);
    const png = encodePng(SHEET_W, SHEET_H, px);
    fs.writeFileSync(path.join(out, `${id}.png`), png);
    // every pose, kept for later (see POSES): not loaded by the game until a pose needs it
    const full = encodePng(FULL_W, FULL_H, crop(sheet, 0, 0, FULL_W, FULL_H));
    fs.writeFileSync(path.join(fullOut, `${id}.png`), full);
    fullBytes += full.length;
    totalBytes += png.length;
    if (png.length > biggest.size) biggest = { size: png.length, file: `${L.key}/${id}.png` };
    sheets[L.key].push({ id, px });
    const part = { id };
    if (f.ext) {
      const e = f.ext;
      if (L.key === 'body') part.label = e.label;
      else if (L.key === 'outfit') Object.assign(part, { g: e.g, c: e.c, label: `${e.th} · สี ${e.c}` });
      else Object.assign(part, { g: e.g, c: e.c, name: e.th, label: `${e.th} · สี ${e.c}` });
    } else if (L.key === 'body') part.label = `สีผิว ${num(m[1])}`;
    else if (L.key === 'eyes') part.label = `ตา ${num(m[1])}`;
    else if (L.key === 'outfit')
      Object.assign(part, { g: num(m[1]), c: num(m[2]), label: `ชุด ${num(m[1])} · สี ${num(m[2])}` });
    else if (L.key === 'hair')
      Object.assign(part, { g: num(m[1]), c: num(m[2]), label: `ทรง ${num(m[1])} · สี ${num(m[2])}` });
    else {
      const th = ACC_TH[m[2]];
      if (!th) throw new Error(`no Thai name for accessory ${m[2]}`);
      Object.assign(part, { g: num(m[1]), c: num(m[3]), name: th, label: `${th} · สี ${num(m[3])}` });
    }
    // the part's average colour (opaque pixels of the front still frame): styles do not share colour
    // numbers (a few hairstyles only come in bright colours), so pickers match colours by this instead
    let r = 0,
      gg = 0,
      bb = 0,
      n = 0;
    for (let yy = 0; yy < 32; yy++)
      for (let xx = 48; xx < 64; xx++) {
        const i = (yy * SHEET_W + xx) * 4;
        if (px[i + 3] < 200) continue;
        r += px[i];
        gg += px[i + 1];
        bb += px[i + 2];
        n++;
      }
    if (n) part.rgb = [Math.round(r / n), Math.round(gg / n), Math.round(bb / n)];
    parts.push(part);
  }
  catalog[L.key] = parts;
}

// thumbnails: front still frame (row 0, frame 3), over a default body + eyes (+ plain outfit for hair/acc/eyes)
const base = (key, id) => sheets[key].find((s) => s.id === id)?.px;
const DEF = { body: 'Body_04', eyes: 'Eyes_01', outfit: 'Outfit_01_01' };
const front = (px) => crop({ w: SHEET_W, h: SHEET_H, px }, 3 * FW, TH.y0, TH.w, TH.h);
const compose = (ids) => {
  const buf = Buffer.alloc(TH.w * TH.h * 4);
  for (const [k, id] of ids) over(buf, front(base(k, id)));
  return buf;
};
fs.mkdirSync(path.join(here, '../public/chars/thumbs'), { recursive: true });
for (const L of LAYERS) {
  const parts = catalog[L.key];
  const rows = Math.ceil(parts.length / TH.cols);
  const atlas = Buffer.alloc(TH.cols * TH.w * rows * TH.h * 4);
  parts.forEach((p, i) => {
    const stack = [['body', DEF.body]];
    if (L.key === 'body') stack[0] = ['body', p.id];
    if (L.key !== 'body') stack.push(['eyes', L.key === 'eyes' ? p.id : DEF.eyes]);
    if (L.key === 'eyes') stack.push(['outfit', DEF.outfit]);
    if (L.key === 'body') stack.push(['eyes', DEF.eyes], ['outfit', DEF.outfit]);
    if (L.key === 'outfit') stack.push(['outfit', p.id]);
    if (L.key === 'hair' || L.key === 'acc') stack.push(['outfit', DEF.outfit]);
    if (L.key === 'acc') stack.push(['hair', 'Hairstyle_01_01']);
    if (L.key === 'hair') stack.push(['hair', p.id]);
    if (L.key === 'acc') stack.push(['acc', p.id]);
    const tile = compose(stack);
    const x = (i % TH.cols) * TH.w;
    const y = Math.floor(i / TH.cols) * TH.h;
    for (let j = 0; j < TH.h; j++)
      tile.copy(atlas, ((y + j) * TH.cols * TH.w + x) * 4, j * TH.w * 4, (j + 1) * TH.w * 4);
    p.x = x;
    p.y = y;
  });
  const png = encodePng(TH.cols * TH.w, rows * TH.h, atlas);
  fs.writeFileSync(path.join(here, '../public/chars/thumbs', `${L.key}.png`), png);
  totalBytes += png.length;
  catalog[`${L.key}Thumb`] = {
    src: `/chars/thumbs/${L.key}.png`,
    w: TH.w,
    h: TH.h,
    size: [TH.cols * TH.w, rows * TH.h],
  };
}

const jsonPath = path.join(here, '../src/art/chars.json');
fs.writeFileSync(jsonPath, `${JSON.stringify(catalog, null, 2)}\n`);
try {
  execFileSync('pnpm', ['exec', 'biome', 'format', '--write', jsonPath], { stdio: 'ignore' });
} catch {
  console.warn('chars: could not run biome format on chars.json');
}
console.log(`chars: full sheets with every pose ${(fullBytes / 1024 / 1024).toFixed(1)} MB`);
console.log(
  `chars: ${LAYERS.map((L) => `${L.key} ${catalog[L.key].length}`).join(', ')}; ${totalBytes} bytes, biggest ${biggest.file} ${biggest.size}`,
);
