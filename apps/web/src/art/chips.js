// Flat round pixel chips drawn in code (original artwork for ตั้งวง), ported from the style pilot: a wide
// oval face with cream edge marks and a darker inlay ring, and a thin curved edge per chip with colour blocks
// alternating with cream. Returned as data URLs, drawn once and cached.
/* eslint-disable */
const CHIP = { w: '#E4DED2', r: '#B5493F', b: '#4A73A8', g: '#4E8F62', k: '#3A3450', y: '#C9A24A' };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  return (
    '#' +
    [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map((v) =>
        clamp(Math.round(v * k), 0, 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
const ramp = (c) => ({ hi: shade(c, 1.16), c, lo: shade(c, 0.8), dk: shade(c, 0.62) });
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
/** A one-pixel outline in a dark version of whatever colour it touches. */
function softOutline(src) {
  const w = src.width + 2;
  const h = src.height + 2;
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
      let best = -1;
      let lum = 1e9;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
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

/**
 * What each colour is worth, biggest first, the way a real chip set is laid out. Amounts are shown as
 * stacks of these (white chips carry their marks in blue so they read on the cream edge colour).
 */
export const CHIP_VALUES = [
  { c: 'y', v: 1000, name: 'ทอง' },
  { c: 'k', v: 500, name: 'ดำ' },
  { c: 'g', v: 100, name: 'เขียว' },
  { c: 'b', v: 50, name: 'น้ำเงิน' },
  { c: 'r', v: 10, name: 'แดง' },
  { c: 'w', v: 5, name: 'ขาว' },
];

/**
 * An amount as stacks of chips, one colour per stack, biggest value first (fewest chips). At most
 * `maxPerStack` chips are drawn in a stack and at most `maxStacks` stacks; the rest is left out of the
 * picture (the exact number is always written next to it).
 */
export function chipStacksFor(amount, maxPerStack = 8, maxStacks = 4) {
  const out = [];
  let left = Math.max(0, Math.floor(amount));
  for (const { c, v } of CHIP_VALUES) {
    const n = Math.floor(left / v);
    if (!n) continue;
    left -= n * v;
    out.push({ c, n: Math.min(n, maxPerStack) });
    if (out.length === maxStacks) break;
  }
  return out;
}

const SW = 10;
/** A small stack of `n` chips of one colour: a 10×4 oval face and a 2-pixel edge per chip. */
function smallStack(col, n) {
  const CREAM = ramp('#EFE9DC');
  const k = ramp(CHIP[col]);
  // white chips get blue marks; every other colour gets cream marks
  const mark = col === 'w' ? ramp('#4A73A8') : CREAM;
  const cy = 2;
  const half = (x, rx, ry) => {
    const d = (x + 0.5 - SW / 2) / rx;
    return Math.abs(d) >= 1 ? -1 : ry * Math.sqrt(1 - d * d);
  };
  const topOf = (x) => Math.round(cy - half(x, 5, 2.2));
  const botOf = (x) => Math.round(cy + half(x, 5, 2.2));
  const c = draw(SW, 5 + n * 2, (R) => {
    for (let j = n - 1; j >= 0; j--)
      for (let x = 0; x < SW; x++) {
        const y = botOf(x) + 1 + j * 2;
        const striped = Math.floor((x + (j % 2) * 2) / 2) % 2 === 1;
        R(x, y, 1, 1, striped ? mark.c : k.c);
        if (x > 0 && x < SW - 1) R(x, y + 1, 1, 1, k.dk);
      }
    for (let x = 0; x < SW; x++) R(x, topOf(x), 1, botOf(x) - topOf(x) + 1, k.c);
    // marks on the rim at the four sides, and a lighter inlay in the middle (kept plain so it never reads as a face)
    for (const x of [4, 5]) {
      R(x, topOf(x), 1, 1, mark.c);
      R(x, botOf(x), 1, 1, mark.c);
    }
    R(0, cy, 1, 1, mark.c);
    R(SW - 1, cy, 1, 1, mark.c);
    R(3, cy, 4, 1, k.hi);
    R(4, cy - 1, 2, 1, k.hi);
    R(4, cy + 1, 2, 1, k.hi);
  });
  return c && softOutline(c);
}

/** Size in art pixels (outline included) of a small stack of n chips. */
export function smallStackSize(n) {
  return { w: SW + 2, h: 5 + n * 2 + 2 };
}

const small = new Map();
/** Data URL of a small stack of `n` chips of one colour (half a card wide), drawn once. */
export function smallStackURL(col, n) {
  const key = `${col}${n}`;
  if (!small.has(key)) {
    let url = '';
    try {
      const c = n > 0 ? smallStack(col, n) : null;
      url = c ? c.toDataURL() : '';
    } catch {
      url = '';
    }
    small.set(key, url);
  }
  return small.get(key);
}
