// Small, transparent scenes for the welcome cards. All positions are native art pixels.
import fs from 'node:fs';
import path from 'node:path';
import { decodePng } from './icons.mjs';
import { scene } from './pixel-scene.mjs';

const ink = '#3a3555';
const shadow = '#49345732';

function heart({ rect }, x, y) {
  for (const [i, w] of [7, 7, 5, 3, 1].entries()) rect(x - (w >> 1), y + i + 1, w, 1, '#f35677');
  for (const dx of [-2, 1]) rect(x + dx, y, 2, 1, '#f35677');
  rect(x - 2, y + 1, 1, 1, '#ffb5c2');
}

function chat(s) {
  const { oval, sprite, rect, person } = s;
  oval(48, 39, 41, 6, '#65b676');
  oval(48, 37, 41, 6, '#a9d968');
  sprite('trees/round-1.png', 2, 1);
  sprite('trees/pine-1.png', 68, 10);
  for (const x of [37, 58]) oval(x, 41, 8, 2, '#7bb15e');
  person([2, 1, 13, 143], 0, 29, 10);
  person([1, 1, 66, 187], 2, 50, 11);
  for (const [x, y] of [
    [16, 38],
    [23, 36],
    [71, 39],
    [79, 37],
  ]) {
    rect(x, y - 1, 1, 5, '#509056');
    rect(x - 1, y, 3, 1, '#fff5cf');
    rect(x, y - 1, 1, 3, '#fff5cf');
    rect(x, y, 1, 1, '#e88238');
  }
  for (const [x, y] of [
    [30, 3],
    [50, 1],
  ]) {
    rect(x + 2, y, 13, 12, ink);
    rect(x + 1, y + 1, 15, 10, ink);
    rect(x, y + 2, 17, 8, ink);
    rect(x + 7, y + 11, 3, 3, ink);
    rect(x + 1, y + 2, 15, 8, '#ffffff');
    rect(x + 2, y + 1, 13, 10, '#ffffff');
    rect(x + 8, y + 10, 1, 3, '#ffffff');
  }
  for (const x of [33, 37, 41]) rect(x, 8, 2, 2, ink);
  heart(s, 58, 4);
}

function work({ rect, prop, person, oval }) {
  prop('plant-museum-palm', 8, 13);
  prop('desk-wide-beige', 29, 19);
  rect(33, 4, 30, 22, ink);
  rect(35, 6, 26, 16, '#8cd8ff');
  person([1, 1, 54, 143], 3, 40, -3);
  rect(33, 22, 30, 4, ink);
  rect(43, 26, 10, 2, '#747394');
  rect(40, 28, 16, 1, ink);
  rect(36, 23, 2, 1, '#80ffc1');
  rect(45, 2, 6, 3, ink);
  rect(47, 3, 2, 1, '#52c1fa');
  rect(39, 30, 18, 5, ink);
  for (const y of [31, 33]) for (let x = 40; x < 56; x += 2) rect(x, y, 1, 1, '#cdcde2');
  oval(60, 32, 1, 2, ink);
  oval(72, 42, 9, 2, shadow);
  person([2, 0, 66, 6], 2, 64, 11);
}

function play(s) {
  const { prop, rect, oval, person } = s;
  for (const x of [31, 49]) {
    prop('arcade-1', x, 5);
    const color = x === 31 ? '#ff686d' : '#7656db';
    rect(x + 1, 7, 14, 4, color);
    rect(x + 3, 7, 6, 1, '#ffe4e6');
    rect(x + 2, 18, 12, 7, ink);
    if (x === 31) heart(s, x + 8, 18);
    else {
      rect(x + 7, 18, 2, 7, '#ffbe42');
      rect(x + 5, 20, 6, 3, '#ffbe42');
      rect(x + 4, 21, 8, 1, '#ffef8f');
    }
    rect(x + 3, 32, 10, 5, color);
    rect(x + 6, 33, 4, 3, ink);
    rect(x + 8, 34, 1, 1, '#ffc539');
    for (const dx of [1, 14]) rect(x + dx, 13, 1, 15, color);
  }
  for (const x of [23, 73]) oval(x, 41, 9, 2, shadow);
  person([1, 1, 13, 192], 0, 14, 10);
  person([2, 1, 54, 191], 2, 66, 10);
  for (const [x, y] of [
    [12, 19],
    [20, 10],
    [76, 11],
    [84, 19],
  ]) {
    rect(x - 2, y, 5, 1, '#ed892c');
    rect(x, y - 2, 1, 5, '#ed892c');
    rect(x, y, 1, 1, '#ffed92');
  }
}

function decor(s) {
  const { prop } = s;
  prop('bookshelf-oak', 9, 3);
  prop('palm', 65, 9);
  prop('rug-pink-long', 33, 31);
  // Extend the striped upholstery between the two armrests to make a sofa.
  prop('armchair-round-yellow', 28, 17, 0, 10);
  for (const x of [38, 46, 54]) prop('armchair-round-yellow', x, 17, 6, 8);
  prop('armchair-round-yellow', 62, 17, 10, 10);
  prop('black-cat', 38, 20);
  prop('pot-flower-1', 14, 29);
  heart(s, 54, 7);
}

export function makeFeatureArt(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const catalog = JSON.parse(fs.readFileSync(new URL('../src/art/decor.json', import.meta.url)));
  const atlas = decodePng(fs.readFileSync(new URL(`../public${catalog.atlas}`, import.meta.url)));
  for (const [name, paint] of Object.entries({ chat, work, play, decor })) {
    const s = scene(96, 48);
    s.oval(48, 41, 39, 4, shadow);
    const prop = (id, x, y, left = 0, width) => {
      const item = catalog.items.find((i) => i.id === id);
      s.blit(atlas, item.x + left, item.y, width ?? item.w, item.h, x, y);
    };
    paint({ ...s, prop });
    fs.writeFileSync(path.join(dir, `welcome-${name}.png`), s.png());
  }
}
