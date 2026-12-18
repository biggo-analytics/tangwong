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

function ai({ rect: r, oval }) {
  const violet = '#7755cf';
  const lilac = '#b092ff';
  // A sound wave enters the mic from the left.
  for (const [i, h] of [2, 5, 10, 4, 7, 3].entries()) {
    const x = 5 + i * 4;
    r(x, 23 - h, 3, h * 2 + 1, '#24749b');
    r(x, 23 - h, 2, h * 2, i % 2 ? '#45d8ce' : '#62afff');
    r(x, 23 - h, 2, 2, '#a1f9ee');
  }
  // Desktop stand, yoke and the rounded head of the microphone.
  oval(45, 42, 15, 2, shadow);
  r(42, 32, 7, 9, ink);
  r(44, 33, 3, 8, lilac);
  r(34, 40, 23, 4, ink);
  r(36, 39, 19, 5, ink);
  r(36, 41, 19, 1, lilac);
  r(33, 33, 26, 4, ink);
  r(34, 34, 24, 1, lilac);
  for (const x of [29, 54]) {
    r(x + 2, 21, 5, 13, ink);
    r(x + 3, 26, 2, 8, lilac);
    r(x, 18, 9, 9, ink);
    r(x + 1, 19, 7, 6, violet);
    r(x + 2, 20, 5, 4, '#ffbd52');
    r(x + 2, 20, 4, 1, '#ffec99');
  }
  for (const [d, color] of [ink, violet, lilac].entries()) {
    r(39, 4 + d, 14, 28 - d * 2, color);
    r(36 + d, 6 + d, 20 - d * 2, 24 - d * 2, color);
    r(34 + d, 9, 24 - d * 2, 18, color);
  }
  r(39, 6, 13, 1, '#eee0ff');
  for (const y of [9, 12, 26]) r(40, y, 12, 2, violet);
  r(37, 15, 18, 9, ink);
  r(38, 14, 16, 11, ink);
  for (const x of [40, 49]) {
    r(x, 17, 3, 4, '#78f6da');
    r(x, 17, 2, 1, '#ffffff');
    r(x, 22, 3, 1, '#ff90ae');
  }
  for (const x of [44, 47]) r(x, 20, 1, 1, '#78f6da');
  r(45, 21, 2, 1, '#78f6da');
  // Spiral checklist with two completed actions and an open one.
  r(65, 12, 20, 29, ink);
  r(66, 13, 18, 26, '#c09cf3');
  r(66, 13, 17, 24, '#fffdf6');
  r(66, 13, 17, 4, '#ff8d83');
  for (const x of [68, 73, 78]) r(x, 10, 2, 5, ink);
  for (const y of [19, 25, 31]) {
    r(74, y + 1, 7, 2, '#9c98c4');
    if (y === 31) {
      r(68, y, 4, 4, ink);
      r(69, y + 1, 2, 2, '#fffdf6');
    } else {
      for (const [i, dy] of [1, 2, 1, 0, -1].entries()) r(68 + i, y + dy, 1, 2, '#1fa78a');
    }
  }
  for (const [x, y] of [
    [19, 7],
    [61, 6],
    [89, 23],
    [23, 36],
  ]) {
    r(x - 3, y, 7, 1, '#ff983c');
    r(x, y - 3, 1, 7, '#ff983c');
    r(x - 1, y - 1, 3, 3, '#ffca42');
    r(x, y, 1, 1, '#fff8bf');
  }
}

export function makeFeatureArt(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const catalog = JSON.parse(fs.readFileSync(new URL('../src/art/decor.json', import.meta.url)));
  const atlas = decodePng(fs.readFileSync(new URL(`../public${catalog.atlas}`, import.meta.url)));
  for (const [name, paint] of Object.entries({ chat, work, play, decor, ai })) {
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
