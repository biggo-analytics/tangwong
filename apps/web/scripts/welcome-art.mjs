// A panorama with space for the headline on the left. Narrow screens frame the front garden below the text.
// Draw once at build time – the landing page needs neither the world renderer nor a live animation loop.
import fs from 'node:fs';
import path from 'node:path';
import { scene } from './pixel-scene.mjs';
import { makeFeatureArt } from './welcome-features.mjs';

const ink = '#493444';
const wood = '#97523d';
const honey = '#ffc471';
const cream = '#fff2bf';

function garden(night = false) {
  const w = 800;
  const canvas = scene(w, 220);
  const { rect: r, oval, person, sprite } = canvas;
  let seed = 112;
  function pick(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  function box(x, y, width, height, fill, edge = ink) {
    r(x, y, width, height, edge);
    r(x + 1, y + 1, width - 2, height - 2, fill);
  }
  // Small banks of clouds and overlapping ridgelines in the distance.
  function cloud(x, y, scale) {
    for (const [dx, dy, radius] of [
      [-11, 0, 6],
      [-5, -3, 7],
      [2, -5, 9],
      [10, -2, 6],
      [15, 0, 4],
    ]) {
      oval(x + dx * scale, y + dy * scale, radius * scale, radius * scale, '#fffdf1');
    }
    r(x - 20 * scale, y - 1, 42 * scale, 4 * scale, '#fffdf1');
    r(x - 20 * scale, y + 3 * scale, 40 * scale, 4 * scale, '#00000000');
    r(x - 12 * scale, y + scale * 3, 30 * scale, 3 * scale, '#e2f8ff');
    r(x - 26 * scale, y + 3, scale * 4, scale, '#fffdf1');
  }
  if (!night) {
    cloud(112, 54, 2);
    cloud(384, 25, 1);
    cloud(407, 54, 1);
    cloud(600, 25, 1);
    cloud(667, 58, 3);
    cloud(558, 70, 2);
    cloud(75, 106, 3);
  }
  for (const [level, amp, color] of [
    [152, 26, '#a1dcd8'],
    [158, 17, '#79c9bb'],
    [167, 11, '#65b894'],
  ]) {
    for (let x = 0; x < w; x += 2) {
      const rise = Math.min(1, Math.abs(x - 285) / 145);
      const y = Math.round(level - amp * rise * (1 + 0.5 * Math.sin(x * 0.045 + level) + 0.23 * Math.sin(x * 0.135)));
      r(x, y, 2, 180 - y, color);
      if (level > 155 && pick(4) === 0) {
        const h = pick(9) + 3;
        for (let j = 0; j < h; j++) r(x - (j >> 2), y - h + j, 2 + (j >> 2) * 2, 2, color);
      }
    }
  }
  r(0, 171, w, 49, '#95d358');
  r(0, 171, w, 4, '#d3eb75');
  for (let i = 0; i < 750; i++) r(pick(w), 173 + pick(46), pick(7) + 1, 1, pick(2) ? '#bce762' : '#76be53');
  // A curved sandy path between the flower beds.
  for (let y = 152; y < 220; y++) {
    const x = 501 + Math.round(17 * Math.sin((y - 151) / 15));
    const dx = 17 + Math.floor((y - 152) * 0.52) + pick(3);
    r(x - dx - 2, y, 2 * dx + 4, 1, '#79bc50');
    r(x - dx, y, 2 * dx, 1, '#e8b768');
    r(x - dx + 3, y, 2 * dx - 6, 1, '#ffda8b');
    for (let i = 0; i < 2; i++) r(x - dx + pick(2 * dx - 4), y, 1 + pick(4), 1, pick(2) ? '#ffeaa5' : '#ecba6d');
  }
  function flower(x, y) {
    const color = ['#fffbda', '#ffcd42', '#ff7b85'][pick(3)];
    r(x, y, 1, 4, '#408259');
    r(x - 1, y - 1, 3, 2, color);
    r(x, y - 2, 1, 3, color);
    r(x, y - 1, 1, 1, '#e57838');
  }
  // Scalloped crowns. Darker clumps sit behind the sunlit leaves.
  function leaves(x, y, size) {
    for (const [dy, shade] of [
      [2, '#306653'],
      [0, '#398759'],
      [-3, '#62b54c'],
      [-6, '#93d34d'],
    ]) {
      oval(x, y + dy, size, size - 2, shade);
      for (let i = 0; i < 22; i++) {
        const angle = (pick(360) * Math.PI) / 180;
        oval(
          x + Math.round((size - 1) * Math.cos(angle)),
          y + dy + Math.round((size - 3) * Math.sin(angle)),
          2 + pick(3),
          2 + pick(2),
          shade,
        );
      }
    }
    for (let i = 0; i < size * 3; i++) {
      const dx = pick(size * 2) - size;
      const dy = pick(size * 2) - size;
      if (dx * dx + dy * dy < size * size) r(x + dx, y + dy - 6, 1 + pick(3), 1, pick(2) ? '#bce751' : '#7aba42');
    }
  }
  function tree(x, y) {
    oval(x, y, 30, 5, '#58a954');
    box(x - 6, y - 52, 13, 53, wood);
    r(x - 5, y - 23, 4, 23, '#c27b45');
    for (let j = 0; j < 18; j++) {
      for (const side of [-1, 1]) {
        r(x + (j + 2) * side - 3, y - 20 - j * 2, 7, 2, ink);
        r(x + (j + 2) * side - 2, y - 20 - j * 2, 5, 2, wood);
      }
    }
    for (const [dx, dy, s] of [
      [-14, 2, 19],
      [16, -2, 20],
      [4, -19, 21],
      [-16, -20, 14],
      [-2, -36, 16],
    ])
      leaves(x + dx, y - 42 + dy + pick(9), s + pick(5));
  }
  for (const x of [128, 384, 574, 673]) sprite('trees/pine-green-2.png', x - 27, 92);
  for (const [x, y] of [
    [111, 169],
    [412, 161],
    [449, 146],
    [589, 158],
    [643, 178],
    [690, 170],
  ])
    tree(x, y);
  for (let x = 0; x < w; x += 15 + pick(8)) leaves(x, 171, 4 + pick(5));

  if (night) {
    const gardenSeed = seed;
    // Cool the landscape but leave the cottage windows and the characters in warm light.
    canvas.twilight();
    for (let i = 0; i < 240; i++) {
      const x = pick(w),
        y = pick(115);
      if ((x > 164 && x < 375) || (y > 46 && x > 380 && x < 690)) continue;
      r(x, y, 1, 1, '#f6f0ff');
      if (i % 6 === 0) {
        r(x - 1, y, 3, 1, '#ffe4a0');
        r(x, y - 2, 1, 5, '#fff5c8');
      }
    }
    oval(600, 28, 15, 15, '#ffe6a2');
    oval(606, 23, 14, 14, '#00000000');
    seed = gardenSeed;
  }
  function window(x, y, width, height) {
    box(x, y, width, height, wood);
    box(x + 2, y + 2, width - 4, height - 4, night ? '#ffcd68' : '#74c4db');
    r(x + 3, y + 3, width - 6, 3, night ? '#fb9743' : '#4a829f');
    for (let i = 0; i < width - 8; i++)
      r(x + 3 + i, y + height - 5 - (i % Math.min(8, height - 7)), 1, 2, night ? '#fff8ab' : '#c7f2ed');
    r(x + (width >> 1) - 1, y + 2, 2, height - 4, cream);
    r(x + 2, y + (height >> 1) - 1, width - 4, 2, cream);
    box(x - 2, y + height - 1, width + 4, 4, honey);
  }
  // A repeating course of overlapping terra-cotta tiles on the roof.
  function roof(left, top, width, rows) {
    for (let j = 0; j < rows; j++) {
      const x = left - (j >> 1),
        y = top + j * 6;
      box(x, y, width + 2 * (j >> 1), 9, '#d85937');
      for (let k = 1; k < width + 2 * (j >> 1) - 8; k += 8) {
        r(x + k, y + 1, 8, 5, ['#ff9350', '#fc7a42', '#ef6538'][pick(3)]);
        r(x + k, y + 5, 7, 1, '#c14d37');
        r(x + k + 1, y + 1, 6, 1, '#ffb261');
        r(x + k + 7, y + 2, 1, 4, '#d25232');
      }
    }
    box(left - (rows >> 1) - 1, top + rows * 6, width + rows + 2, 6, wood);
    r(left - (rows >> 1), top + rows * 6 + 1, width + rows, 2, honey);
  }
  function gable(x, y, size) {
    for (let j = 0; j <= size; j++) {
      r(x - j, y + j + 6, 2 * j + 1, 10, j % 5 === 0 ? '#f4b86b' : cream);
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j <= size + 4; j++) {
        const px = x + side * j;
        r(px, y + j, 1, 14, ink);
        r(px, y + j + 2, 1, 5, j % 6 === 2 ? '#e45835' : '#ff9751');
        r(px, y + j + 7, 1, 2, '#c64534');
        r(px, y + j + 9, 1, 2, honey);
        r(px, y + j + 11, 1, 2, wood);
      }
    }
  }
  // Cottage, chimney, two cross gables, front porch and a string of bunting.
  oval(514, 161, 85, 9, '#66ad50');
  box(447, 78, 133, 83, '#ffdf99');
  for (let j = 92; j < 156; j += 6) r(448, j, 131, 4, '#fff0be');
  for (const x of [448, 509, 572]) box(x, 82, 6, 76, wood);
  box(446, 155, 135, 7, wood);
  box(536, 27, 13, 27, '#d26947');
  for (let j = 0; j < 4; j++) r(537 + 5 * (j % 2), 31 + j * 4, 6, 3, '#ffb077');
  box(533, 24, 19, 6, '#c85640');
  r(534, 25, 17, 2, honey);
  roof(447, 38, 133, 9);
  box(444, 69, 73, 26, cream);
  for (let y = 72; y < 94; y += 6) r(445, y, 71, 2, '#ffdb95');
  for (const x of [446, 509]) box(x, 68, 5, 28, wood);

  gable(480, 21, 39);
  window(469, 54, 23, 24);
  for (const x of [463, 493]) box(x, 55, 5, 21, '#55aea4');
  box(461, 80, 39, 6, '#c97649');
  for (let j = 0; j < 13; j++) flower(462 + j * 3, 77 - pick(3));

  gable(551, 43, 18);
  window(544, 61, 15, 14);
  roof(444, 92, 139, 2);
  for (const x of [455, 522, 549]) {
    window(x, 116, 21, 23);
    box(x - 1, 140, 23, 6, '#c97649');
    for (let j = 0; j < 7; j++) flower(x + 1 + j * 3, 137 - pick(3));
  }
  box(484, 113, 28, 45, wood);
  box(487, 116, 22, 40, '#328283');
  for (let j = 0; j < 5; j++) r(488 + j * 4, 117, 3, 38, '#4bad9c');
  window(490, 120, 15, 13);
  box(502, 140, 5, 5, '#ffcd44');
  for (let j = 0; j < 3; j++) box(480 - j * 3, 155 + j * 4, 36 + j * 6, 5, honey);
  for (let j = 0; j < 16; j++) {
    const x = 445 + j * 9;
    const y = 103 + Math.round(5 * Math.abs(Math.sin((j * Math.PI) / 8)));
    r(x, y, 9, 1, ink);
    const color = ['#fc6552', '#65c9cc', '#ffbd36', '#9079da'][j % 4];
    for (let k = 0; k < 4; k++) r(x + 1 + k, y + k * 2 + 1, 7 - 2 * k, 2, color);
  }
  // Split rails leave the garden gate open.
  function fence(x, y, count) {
    for (const dy of [5, 13]) box(x, y + dy, count * 12, 6, '#e8a664', wood);
    for (let j = 0; j <= count; j++) {
      const px = x + 12 * j;
      box(px, y, 7, 22, '#e79c56', wood);
      r(px + 1, y + 1, 3, 20, '#ffd286');
      r(px + 2, y - 1, 3, 1, wood);
      r(px + 3, y + 7, 1, 1, wood);
    }
  }
  fence(25, 162, 13);
  fence(355, 160, 7);
  fence(574, 160, 18);
  for (const x of [140, 190, 364, 456, 632, 659]) leaves(x, 182, 10 + pick(5));
  for (let i = 0; i < 240; i++) {
    const x = pick(w),
      y = 183 + pick(36);
    if (x < 460 || x > 562) flower(x, y);
  }
  // Friends gathered by the gate, each composed from the same layers as the avatar editor.
  for (const [x, y, look, dir] of [
    [410, 189, [1, 0, 64, 31, 18], 0],
    [450, 203, [2, 0, 74, 85], 3],
    [528, 200, [0, 1, 66, 21], 3],
    [563, 188, [1, 0, 26, 45, 24], 2],
  ]) {
    oval(x + 16, y, 15, 4, '#52834a80');
    person(look, dir, x, y - 62, 2);
  }
  oval(506, 198, 15, 4, '#97523d5a');
  sprite('spy-drawn/dog.png', 488, 160, 2);
  // A heart and a reply.
  for (const [x, y] of [
    [410, 103],
    [570, 101],
  ]) {
    for (const [d, fill] of [
      [0, ink],
      [2, '#fffdf4'],
    ]) {
      for (const [i, j] of [
        [0, 4],
        [2, 2],
        [4, 0],
      ])
        r(x + i + d, y + j + d, 29 - 2 * i - 2 * d, 22 - 2 * j - 2 * d, fill);
      for (let j = 0; j < 6; j++) r(x + 10 + d, y + 22 - d + j, 9 - j - 2 * d, 1, fill);
    }
    if (x === 410) {
      for (let j = 0; j < 6; j++) r(x + 7 + j, y + 9 + j * 2, 15 - 2 * j, 2, '#f44d64');
      for (const dx of [8, 16]) r(x + dx, y + 6, 5, 4, '#f44d64');
      r(x + 9, y + 7, 2, 2, '#ffafb7');
    } else for (const dx of [7, 13, 19]) r(x + dx, y + 10, 3, 3, ink);
  }
  // Small birds in the open sky.
  if (!night)
    for (const [x, y] of [
      [410, 20],
      [422, 15],
      [638, 30],
    ]) {
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) r(x + side * i * 2, y - i, 2, 1, '#47729c');
    }
  return canvas.png();
}

export function makeWelcomeArt(dir) {
  makeFeatureArt(dir);
  fs.writeFileSync(path.join(dir, 'welcome-garden.png'), garden());
  fs.writeFileSync(path.join(dir, 'welcome-night.png'), garden(true));
  // A matching little house for the wordmark.
  const house = scene(22, 22);
  const { rect: r } = house;
  r(2, 8, 18, 13, ink);
  r(4, 9, 14, 10, cream);
  r(4, 13, 14, 1, honey);
  r(14, 2, 4, 6, ink);
  r(15, 3, 2, 5, wood);
  for (let i = 0; i < 9; i++) r(10 - i, 5 + i, i * 2 + 2, 1, cream);
  for (let i = 0; i < 10; i++) {
    for (const side of [-1, 1]) {
      const x = 10 + (side > 0 ? 1 : 0) + i * side;
      r(x, 1 + i, 1, 5, ink);
      r(x, 2 + i, 1, 3, '#f06a3b');
      r(x, 3 + i, 1, 1, '#ffa34b');
    }
  }
  r(6, 12, 6, 8, ink);
  r(7, 13, 4, 6, wood);
  r(10, 16, 1, 1, honey);
  r(13, 12, 4, 5, ink);
  r(14, 13, 2, 3, '#7ae1ef');
  fs.writeFileSync(path.join(dir, 'welcome-house.png'), house.png());
}
