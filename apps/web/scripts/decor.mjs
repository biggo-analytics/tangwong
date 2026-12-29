// Builds the furniture atlas from the LimeZu "Modern Interiors" pack (bought; not in this repo).
//   LIMEZU_DIR=/path/to/moderninteriors-win node scripts/decor.mjs
// Reads the 16×16 singles listed in decor-catalog.mjs and writes:
//   public/decor/limezu-16.png  one packed image (the game loads this)
//   src/art/decor.json          id, names, category, kind and where each item sits in the atlas
// The pack's licence allows use in this project but not passing the files on, so the atlas must only live
// in a private repo or private storage, and the credit (limezu.itch.io) must stay on the credits page.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECOR } from './decor-catalog.mjs';
import { decodePng, encodePng } from './icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.LIMEZU_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/moderninteriors-win');
const singles = path.join(root, '1_Interiors/16x16/Theme_Sorter_Singles');
if (!fs.existsSync(singles)) {
  console.error(`LimeZu pack not found at ${root} (set LIMEZU_DIR)`);
  process.exit(1);
}

/** Trim fully transparent rows and columns, keeping the offset so items still line up on the grid. */
function trim(img) {
  let x0 = img.w;
  let y0 = img.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.px[(y * img.w + x) * 4 + 3]) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) throw new Error('empty image');
  return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// the "Modern Office" pack (bought separately from LimeZu): OFFICE_DIR, next to the Modern Interiors folder
const officeRoot = process.env.OFFICE_DIR ?? path.join(root, '../Modern_Office_Revamped_v1.2');
/** `office:<file under OFFICE_DIR>[#x,y,w,h]`: a file of the office pack, or a rectangle cut out of it. */
function fromOffice(src) {
  const [file, rect] = src.slice(7).split('#');
  const key = `office:${file}`;
  if (!sheets.has(key)) sheets.set(key, decodePng(fs.readFileSync(path.join(officeRoot, file))));
  const s = sheets.get(key);
  if (!rect) return s;
  const [x, y, w, h] = rect.split(',').map(Number);
  const px = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) s.px.copy(px, j * w * 4, ((y + j) * s.w + x) * 4, ((y + j) * s.w + x + w) * 4);
  return { w, h, px };
}

const sheets = new Map();
/** `sheet:<file>#x,y,w,h`: a rectangle cut out of a theme sheet. */
function fromSheet(src) {
  const [file, rect] = src.slice(6).split('#');
  const [x, y, w, h] = rect.split(',').map(Number);
  if (!sheets.has(file)) sheets.set(file, decodePng(fs.readFileSync(path.join(singles, '../Theme_Sorter', file))));
  const s = sheets.get(file);
  const px = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) s.px.copy(px, j * w * 4, ((y + j) * s.w + x) * 4, ((y + j) * s.w + x + w) * 4);
  return { w, h, px };
}

const dirs = new Map();
/** `t:<theme folder>#<number>`: a single of a theme, found by its number (the file names differ per theme). */
function fromTheme(src) {
  const [dir, n] = src.slice(2).split('#');
  if (!dirs.has(dir)) dirs.set(dir, fs.readdirSync(path.join(singles, dir)));
  const re = new RegExp(`_0*${n}\\.png$`);
  const hits = dirs.get(dir).filter((f) => re.test(f));
  if (hits.length !== 1) throw new Error(`${src}: ${hits.length} files match`);
  return decodePng(fs.readFileSync(path.join(singles, dir, hits[0])));
}

const seen = new Set();
const items = DECOR.map((d) => {
  if (seen.has(d.id)) throw new Error(`duplicate id ${d.id}`);
  seen.add(d.id);
  const load = (src) =>
    src.startsWith('t:')
      ? fromTheme(src)
      : src.startsWith('sheet:')
        ? fromSheet(src)
        : src.startsWith('office:')
          ? fromOffice(src)
          : decodePng(fs.readFileSync(path.join(singles, src)));
  const img = load(d.src);
  const turns = (d.turns ?? []).map((src) => {
    const t = load(src);
    return { img: t, box: trim(t) };
  });
  return { d, img, box: trim(img), turns };
});

// shelf packing (every picture, turns included), tallest first, with a 1px gap so neighbours never bleed
// A picture that grew after it shipped (`moved`) keeps its first slot, cut to its first height, so no other piece moves
// and the atlas keeps its size (a web client left open still has the old positions). The whole picture goes in a free spot.
const slots = items.map((it) => (it.d.moved ? { img: it.img, box: { ...it.box, h: it.d.moved.slotH } } : it));
const pics = items.flatMap((it, i) => [slots[i], ...it.turns]);
const W = 512;
const order = [...pics].sort((a, b) => b.box.h - a.box.h || b.box.w - a.box.w);
let x = 0;
let y = 0;
let shelf = 0;
for (const it of order) {
  if (x + it.box.w > W) {
    x = 0;
    y += shelf + 1;
    shelf = 0;
  }
  it.at = { x, y };
  x += it.box.w + 1;
  shelf = Math.max(shelf, it.box.h);
}
const H = y + shelf;
const atlas = Buffer.alloc(W * H * 4);
const moved = items.filter((it) => it.d.moved);
for (const it of moved) {
  const { x: mx, y: my } = it.d.moved;
  const { w, h } = it.box;
  const hit = pics.some(
    (p) => mx <= p.at.x + p.box.w && p.at.x <= mx + w && my <= p.at.y + p.box.h && p.at.y <= my + h,
  );
  if (hit || mx + w > W || my + h > H) throw new Error(`${it.d.id}: no free room at ${mx},${my}`);
  it.at = { x: mx, y: my };
}
for (const it of [...pics, ...moved])
  for (let j = 0; j < it.box.h; j++)
    it.img.px.copy(
      atlas,
      ((it.at.y + j) * W + it.at.x) * 4,
      ((it.box.y0 + j) * it.img.w + it.box.x0) * 4,
      ((it.box.y0 + j) * it.img.w + it.box.x0 + it.box.w) * 4,
    );

const pub = path.join(here, '../public/decor');
fs.mkdirSync(pub, { recursive: true });
fs.writeFileSync(path.join(pub, 'limezu-16.png'), encodePng(W, H, atlas));
const catalog = {
  source: 'LimeZu Modern Interiors (limezu.itch.io), 16×16 singles',
  atlas: '/decor/limezu-16.png',
  size: [W, H],
  items: items.map(({ d, at, box, turns }, i) => ({
    id: d.id,
    th: d.th,
    en: d.en,
    cat: d.cat,
    kind: d.kind,
    // where it is in the atlas, and its size in pixels
    x: (at ?? slots[i].at).x,
    y: (at ?? slots[i].at).y,
    w: box.w,
    h: box.h,
    ...(d.stretch ? { stretch: true } : {}),
    ...(d.use ? { use: d.use } : {}),
    ...(d.faces ? { faces: d.faces } : {}),
    ...(d.foot ? { foot: d.foot } : {}),
    ...(d.top ? { top: true } : {}),
    ...(d.kw ? { kw: d.kw } : {}),
    // the piece facing other ways, in turning order (absent when the pack has only one view)
    ...(turns.length ? { turns: turns.map((t) => ({ x: t.at.x, y: t.at.y, w: t.box.w, h: t.box.h })) } : {}),
  })),
};
const jsonPath = path.join(here, '../src/art/decor.json');
fs.writeFileSync(jsonPath, `${JSON.stringify(catalog, null, 2)}\n`);
// keep it in the repo formatter's (Biome) style so lint stays clean after a rebuild
try {
  execFileSync('pnpm', ['exec', 'biome', 'format', '--write', jsonPath], { stdio: 'ignore' });
} catch {
  console.warn('decor: could not run biome format on decor.json');
}
console.log(`decor: ${items.length} items, atlas ${W}×${H}`);
