// Builds the farm pieces used by the farming poses (watering, digging, chopping, harvesting, fishing) from the LimeZu
// "Modern Farm" Farmer Generator pieces (bought; not in this repo).
//   LIMEZU_FARM_DIR=/path/to/Modern_Farm_v1.3 node scripts/farm.mjs
// It copies the sheets to public/chars/farm/<layer>/<id>.png (896x352: 56 frames x 11 rows of 16x32, each row a pose in
// 4 directions, right, up, left, down, like the Interiors generator) and public/chars/farm/tool/<name>.png, and writes
// src/art/farm.json: the pieces in order with their average colour, so a person's own look can be matched to the nearest
// farm pieces while they do the pose (src/art/farm-pose.ts). The images go to the private repo tangwong-art.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from './icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.LIMEZU_FARM_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/Modern_Farm_v1.3');
const pieces = path.join(root, 'Farmer_Generator_Pieces');
const outDir = path.join(here, '../public/chars/farm');
if (!fs.existsSync(path.join(pieces, 'Character Pieces'))) {
  console.error(`LimeZu farm pack not found at ${root} (set LIMEZU_FARM_DIR)`);
  process.exit(1);
}

/** Average colour of the opaque pixels of the front still frame (row 0, column 3). */
function avg(file) {
  const img = decodePng(fs.readFileSync(file));
  const px = img.px;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = 0; y < 32; y++)
    for (let x = 48; x < 64; x++) {
      const i = (y * img.w + x) * 4;
      if (px[i + 3] < 200) continue;
      r += px[i];
      g += px[i + 1];
      b += px[i + 2];
      n++;
    }
  return n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : null;
}

const LAYERS = [
  { key: 'body', dir: 'Bodies', re: /^Body_([2-9])\.png$/ },
  { key: 'eyes', dir: 'Eyes', re: /^Eyes_(\w+)\.png$/ },
  { key: 'outfit', dir: 'Outfits', re: /^Outfit_(\w+)\.png$/ },
  { key: 'hair', dir: 'Hairstyles', re: /^Hairstyle_([A-Za-z]+)_(\w+)\.png$/ },
];
const catalog = { dir: '/chars/farm' };
let bytes = 0;
for (const L of LAYERS) {
  const src = path.join(pieces, 'Character Pieces', L.dir, '16x16');
  fs.mkdirSync(path.join(outDir, L.key), { recursive: true });
  const parts = [];
  for (const f of fs.readdirSync(src).sort()) {
    const m = L.re.exec(f);
    if (!m) continue; // Body_1 is a double-width sheet, not used
    const id = f.replace(/\.png$/, '');
    fs.copyFileSync(path.join(src, f), path.join(outDir, L.key, f));
    bytes += fs.statSync(path.join(src, f)).size;
    const part = { id, rgb: avg(path.join(src, f)) };
    if (L.key === 'hair') part.style = m[1];
    parts.push(part);
  }
  catalog[L.key] = parts;
}
// tools: the third row (y 96..144) of axe, shovel and watering can is the pose's animation (48 x 48 frames); the rod's
// frames are 80 x 80 (throw, idle, pull the hook and caught, from y 96 on)
fs.mkdirSync(path.join(outDir, 'tool'), { recursive: true });
const TOOLS = { axe: 'Tool_Axe', shovel: 'Tool_Shovel', can: 'Tool_Watering_Can', rod: 'Tool_Fishing_Rod' };
for (const [k, f] of Object.entries(TOOLS)) {
  fs.copyFileSync(path.join(pieces, 'Tools/16x16', `${f}.png`), path.join(outDir, 'tool', `${k}.png`));
  bytes += fs.statSync(path.join(outDir, 'tool', `${k}.png`)).size;
}
catalog.tool = Object.keys(TOOLS);
fs.writeFileSync(path.join(here, '../src/art/farm.json'), `${JSON.stringify(catalog, null, 1)}\n`);
console.log(
  `farm: body ${catalog.body.length}, eyes ${catalog.eyes.length}, outfit ${catalog.outfit.length}, hair ${catalog.hair.length}, ${Object.keys(TOOLS).length} tools; ${bytes} bytes`,
);
