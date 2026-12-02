// Pixel playing cards drawn in code (original artwork for ตั้งวง): an 18×24 card with a soft dark
// outline (20×26 in all), rank and suit in the corner, a big suit in the middle, a gold frame and crown on
// J/Q/K, and a red lattice back with a gold ring. Returned as data URLs, drawn once and cached.
/* eslint-disable */
const NAVY = '#2E2A44';
const RED = '#B5493F';
const RANK = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '##.', '..#', '##.'],
  6: ['.##', '#..', '###', '#.#', '###'],
  7: ['###', '..#', '.#.', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '##.'],
  10: ['#.###', '#.#.#', '#.#.#', '#.#.#', '#.###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  Q: ['.#.', '#.#', '#.#', '#.#', '.##'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
};
// suits by protocol index: 0 spade, 1 heart, 2 diamond, 3 club
const SUIT = [
  ['...#...', '..###..', '.#####.', '#######', '#######', '.#.#.#.', '..###..'],
  ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'],
  ['..###..', '..###..', '##.#.##', '#######', '##.#.##', '...#...', '..###..'],
];
const SUIT_S = [
  ['.#.', '###', '#.#'],
  ['#.#', '###', '.#.'],
  ['.#.', '###', '.#.'],
  ['.#.', '###', '.#.'],
];
const RANK_OF = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function draw(w, h, fn) {
  const c = mk(w, h);
  const g = c.getContext('2d');
  if (!g) return null;
  fn((x, y, ww, hh, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, ww, hh);
  });
  return c;
}
function pat(R, x, y, rows, col) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === '#') R(x + i, y + j, 1, 1, col);
  });
}
/** A one-pixel outline in a dark version of whatever colour it touches. */
function softOutline(src) {
  const w = src.width + 2,
    h = src.height + 2;
  const c = mk(w, h);
  const g = c.getContext('2d');
  g.drawImage(src, 1, 1);
  const d = g.getImageData(0, 0, w, h);
  const p = d.data;
  const o = new Uint8ClampedArray(p);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (p[i + 3]) continue;
      let best = -1,
        lum = 1e9;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = (ny * w + nx) * 4;
        if (p[j + 3] < 200) continue;
        const l = p[j] + p[j + 1] + p[j + 2];
        if (l < lum) {
          lum = l;
          best = j;
        }
      }
      if (best < 0) continue;
      o[i] = p[best] * 0.22 + 34;
      o[i + 1] = p[best + 1] * 0.2 + 30;
      o[i + 2] = p[best + 2] * 0.2 + 52;
      o[i + 3] = 255;
    }
  d.data.set(o);
  g.putImageData(d, 0, 0);
  return c;
}
function blank(R, face) {
  R(1, 0, 16, 24, face);
  R(0, 1, 18, 22, face);
  R(1, 23, 16, 1, '#D8D1C3');
  R(17, 1, 1, 22, '#E2DACB');
}
function face(r, s) {
  const rank = RANK_OF[r];
  const ink = s === 1 || s === 2 ? RED : NAVY;
  const c = draw(18, 24, (R) => {
    blank(R, '#EFE9DC');
    pat(R, 2, 2, RANK[rank], ink);
    pat(R, 2, 8, SUIT_S[s], ink);
    pat(R, 13, 19, [...SUIT_S[s]].reverse(), ink);
    if (r >= 11) {
      R(6, 4, 9, 16, '#E9DDB8');
      R(6, 4, 9, 1, '#BC9845');
      R(6, 19, 9, 1, '#BC9845');
      R(6, 4, 1, 16, '#BC9845');
      R(14, 4, 1, 16, '#BC9845');
      pat(R, 8, 6, ['#.#.#', '#####'], '#BC9845');
      pat(R, 7, 10, SUIT[s], ink);
    } else pat(R, 6, 9, SUIT[s], ink);
  });
  return c && softOutline(c);
}
function back() {
  const c = draw(18, 24, (R) => {
    blank(R, '#EFE9DC');
    R(2, 2, 14, 20, '#A04A42');
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 14; x++) if ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0) R(2 + x, 2 + y, 1, 1, '#B86A5C');
    // gold ring in the middle
    for (let y = -3; y <= 3; y++) {
      const w = Math.round(Math.sqrt(9 - y * y));
      R(9 - w, 12 + y, w * 2, 1, '#C9A24A');
    }
    R(8, 11, 2, 2, '#A04A42');
  });
  return c && softOutline(c);
}

const cache = new Map();
/** Data URL of a card by its code (`parseCode` result r, s), or of the back when r is 0. */
export function cardURL(r, s) {
  const key = r ? `${r}-${s}` : 'back';
  if (!cache.has(key)) {
    let url = '';
    try {
      const c = r ? face(r, s) : back();
      url = c ? c.toDataURL() : '';
    } catch {
      url = '';
    }
    cache.set(key, url);
  }
  return cache.get(key);
}
