// Builds the lawn sheet from two bought LimeZu packs (not in this repo).
//   LIMEZU_EXTERIORS_DIR=/path/to/modernexteriors-win LIMEZU_FARM_DIR=/path/to/Modern_Farm_v1.3 node scripts/grass.mjs
// Writes public/rooms/limezu-grass-16.png (kept in tangwong-art), 16 px cells in one row: the tufted grass tile of
// Modern Exteriors, then the eleven Grass_Tufts_Flowers pieces of Modern Farm with their lawn green cleared.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const packs = path.join(os.homedir(), 'claude/office/Tileset');
const exteriors = process.env.LIMEZU_EXTERIORS_DIR ?? path.join(packs, 'modernexteriors-win');
const farm = process.env.LIMEZU_FARM_DIR ?? path.join(packs, 'Modern_Farm_v1.3');
const read = (file) => decodePng(fs.readFileSync(file));
const terrain = read(
  path.join(exteriors, 'Modern_Exteriors_16x16/ME_Theme_Sorter_16x16/1_Terrains_and_Fences_16x16.png'),
);
const tuft = (n) =>
  read(path.join(farm, `16x16/Single_Files_16x16/0_Complete_Tileset_Singles_16x16/Grass_Tufts_Flowers_16x16_${n}.png`));

const T = 16;
const CELLS = 12;
const W = CELLS * T;
const sheet = Buffer.alloc(W * T * 4);
/** One 16 px cell of a picture into the sheet, without its pixels of the colour `clear`. */
function put(cell, src, sx, sy, clear) {
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const from = ((sy + y) * src.w + sx + x) * 4;
      if (clear && src.px.subarray(from, from + 3).toString('hex') === clear) continue;
      src.px.copy(sheet, (y * W + cell * T + x) * 4, from, from + 4);
    }
}
put(0, terrain, 16, 112);
// the lawn's own green, as packGrass.base in src/art/themes.ts
for (let n = 1; n < CELLS; n++) put(n, tuft(n), 0, 0, '479757');

const out = path.join(here, '../public/rooms/limezu-grass-16.png');
fs.writeFileSync(out, encodePng(W, T, sheet));
console.log(`wrote ${out}`);
