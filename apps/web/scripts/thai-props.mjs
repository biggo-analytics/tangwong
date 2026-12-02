// PROPOSAL art for the legacy house's Thai pieces the LimeZu packs do not have (mats, cot, hammock, jar, charcoal
// stove, motorbike, bamboo screens, slippers, XO board, clothesline). Hand-authored pixel drawing, no canvas, written
// to src/art/house/proposal/*.png and shown on thai-props-pilot.html. NOT wired into the game until the owner picks.
//   node scripts/thai-props.mjs
// Style: LimeZu-like 3/4 top-down, outline #343246, cool purple/teal shadows, warm highlights, grain that is a bit uneven.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './icons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '../src/art/house/proposal');
fs.mkdirSync(OUT, { recursive: true });
const OL = '#343246';
const rgb = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
let seed = 1;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};

class Img {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.px = Buffer.alloc(w * h * 4);
  }
  set(x, y, c, a = 255) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !c) return;
    this.px.set([...rgb(c), a], (y * this.w + x) * 4);
  }
  at(x, y) {
    const k = (y * this.w + x) * 4;
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.px[k + 3];
  }
  rect(x, y, w, h, c, a) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a);
  }
  ell(cx, cy, rx, ry, c, a) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
        if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.set(x, y, c, a);
  }
  line(x0, y0, x1, y1, c) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
  }
  paste(o, dx, dy) {
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++) {
        const k = (y * o.w + x) * 4;
        if (o.px[k + 3])
          this.set(
            x + dx,
            y + dy,
            `#${[...o.px.subarray(k, k + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
            o.px[k + 3],
          );
      }
  }
  /** alpha-composite another picture on top (keeps what is underneath showing through soft shadow pixels). */
  over(o, dx, dy) {
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++) {
        const k = (y * o.w + x) * 4,
          a = o.px[k + 3] / 255,
          tx = x + dx,
          ty = y + dy;
        if (!a || tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) continue;
        const t = (ty * this.w + tx) * 4,
          ta = this.px[t + 3] / 255,
          oa = a + ta * (1 - a);
        for (let c = 0; c < 3; c++) this.px[t + c] = Math.round((o.px[k + c] * a + this.px[t + c] * ta * (1 - a)) / oa);
        this.px[t + 3] = Math.round(oa * 255);
      }
  }
  /** bounding box of the solid pixels: [x0, y0, x1, y1) */
  bbox() {
    let x0 = this.w,
      y0 = this.h,
      x1 = 0,
      y1 = 0;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (this.px[(y * this.w + x) * 4 + 3] >= 200) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x + 1);
          y1 = Math.max(y1, y + 1);
        }
    return [x0, y0, x1, y1];
  }
  /** a 1 px outline round everything solid (alpha >= 200); the picture grows by 2 px each way. */
  outlined() {
    const o = new Img(this.w + 2, this.h + 2);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const k = (y * this.w + x) * 4;
        if (this.px[k + 3]) this.px.copy(o.px, ((y + 1) * o.w + x + 1) * 4, k, k + 4);
      }
    const edge = [];
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++) {
        if (o.at(x, y) >= 200) continue;
        if (
          [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => o.at(x + dx, y + dy) >= 200)
        )
          edge.push([x, y]);
      }
    for (const [x, y] of edge) o.set(x, y, OL);
    return o;
  }
  save(name) {
    fs.writeFileSync(path.join(OUT, `${name}.png`), encodePng(this.w, this.h, this.px));
  }
}
const SHADOW = '#4a3f72';
/** soft cool shadow under an object: ellipse, low alpha */
const shadow = (im, cx, cy, rx, ry) => {
  im.ell(cx, cy, rx, ry, SHADOW, 70);
  im.ell(cx, cy, rx - 2, ry - 1, SHADOW, 40);
};

const WOOD = ['#f6d896', '#e0b870', '#c78c59', '#a85f46', '#7b5b3a'];
const REED = ['#f2e2a8', '#dcc27a', '#c4a35c', '#9c8456'];
const RED = ['#f0786a', '#d64f45', '#9a3447'],
  GRN = ['#68b878', '#3f8f5a', '#2a6a50'],
  BLU = ['#8fb0f0', '#3f66c0', '#2c4590'],
  YEL = ['#ffe9a0', '#f2c04a', '#c8922e'];

/** a woven (basket) mat: 4 px cells alternate horizontal / vertical strands; odd bits are a shade off. */
function weave(im, x, y, w, h, c1, c2, c3) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const cell = ((i >> 2) + (j >> 2)) & 1;
      let c = cell ? (j & 1 ? c1 : c2) : i & 1 ? c1 : c2;
      if (rnd() < 0.025) c = c3;
      im.set(x + i, y + j, c);
    }
}
const card = (im, x, y, red, back) => {
  im.rect(x, y, 5, 7, back ? RED[1] : '#fffaf0');
  if (back) {
    im.rect(x + 1, y + 1, 3, 5, RED[0]);
    im.rect(x + 2, y + 2, 1, 3, RED[2]);
  } else {
    im.rect(x, y + 6, 5, 1, '#c9bfd4');
    im.set(x + 1, y + 1, red ? RED[1] : OL);
    im.set(x + 2, y + 3, red ? RED[1] : OL);
    im.set(x + 3, y + 4, red ? RED[1] : OL);
  }
  im.rect(x + 5, y + 1, 1, 6, '#8a7fa0');
  im.rect(x + 1, y + 7, 5, 1, '#8a7fa0');
};
const chip = (im, x, y, c) => {
  im.rect(x, y, 4, 3, c[2]);
  im.rect(x, y, 4, 2, c[1]);
  im.rect(x + 1, y, 2, 1, c[0]);
};
const cushion = (im, x, y, w, h, c) => {
  im.rect(x + 1, y + h, w - 1, 2, SHADOW, 80);
  im.rect(x, y, w, h, c[1]);
  im.rect(x, y, w, 1, c[0]);
  im.rect(x, y + h - 1, w, 1, c[2]);
  im.rect(x, y, 1, h, c[0]);
  im.rect(x + w - 1, y, 1, h, c[2]);
  im.set(x + (w >> 1), y + (h >> 1), c[2]);
};

/* ---------------- 1. pok deng mat: ก natural reed with woven stripe borders, ข printed plastic mat ---------------- */
/** cards and chips on top of the LimeZu low table: table top face is x 44..69, y 29..43 on the mat; everything stays inside */
function pokTop(m) {
  card(m, 47, 31, true);
  card(m, 54, 32, false);
  card(m, 60, 31, false, true);
  chip(m, 48, 40, YEL);
  chip(m, 56, 40, RED);
  chip(m, 62, 40, BLU);
}
function pokMat(opt) {
  const W = 112,
    H = 80,
    m = new Img(W, H);
  if (opt === 'a') {
    weave(m, 0, 0, W, H, REED[1], REED[2], REED[3]);
    const band = (y) => {
      for (let x = 0; x < W; x++) {
        const k = (x >> 1) & 1;
        m.rect(x, y, 1, 2, k ? RED[1] : GRN[1]);
        m.set(x, y + 2, k ? GRN[1] : RED[1]);
        m.set(x, y - 1, REED[3]);
        m.set(x, y + 3, REED[3]);
      }
    };
    band(11);
    band(64);
    // woven edge
    m.rect(0, 0, W, 2, REED[3]);
    m.rect(0, H - 2, W, 2, REED[3]);
    m.rect(0, 0, 2, H, REED[3]);
    m.rect(W - 2, 0, 2, H, REED[3]);
    m.rect(1, 1, W - 2, 1, REED[0]);
  } else {
    // printed plastic mat: cream ground, pink / teal check with a flower in each pink square
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const c = ((i >> 3) + (j >> 3)) & 1;
        m.set(i, j, c ? '#f6c9cf' : '#fff4e6');
      }
    for (let j = 0; j < H; j += 8)
      for (let i = 0; i < W; i += 8) {
        if (((i >> 3) + (j >> 3)) & 1) {
          m.set(i + 3, j + 3, '#d64f7a');
          m.set(i + 4, j + 3, '#d64f7a');
          m.set(i + 3, j + 4, '#d64f7a');
          m.set(i + 4, j + 4, '#f2c04a');
          m.set(i + 2, j + 3, '#e86a8f');
          m.set(i + 5, j + 4, '#e86a8f');
        } else {
          m.set(i + 3, j + 4, '#7fbfb0');
          m.set(i + 4, j + 3, '#7fbfb0');
        }
      }
    m.rect(0, 0, W, 3, '#3f8f8a');
    m.rect(0, H - 3, W, 3, '#3f8f8a');
    m.rect(0, 0, 3, H, '#3f8f8a');
    m.rect(W - 3, 0, 3, H, '#3f8f8a');
    m.rect(0, 3, W, 1, '#2a6a6a');
    m.rect(0, H - 4, W, 1, '#2a6a6a');
    m.rect(3, 0, 1, H, '#2a6a6a');
    m.rect(W - 4, 0, 1, H, '#2a6a6a');
    for (let k = 0; k < 40; k++) m.set(rnd() * W, rnd() * H, '#e8d2c0'); // worn
  }
  // a little curl at the lower right corner
  for (let i = 0; i < 4; i++) m.rect(W - 4 + i, H - 4 + i, 4 - i, 1, '#dcc27a');
  // REAL LimeZu pieces: 4 purple floor poufs (Living Room single 8) round a low wooden table (Japanese Interiors single 38)
  const pouf = lz('2_Living_Room_Singles', 8);
  const table = lz(JP, 38); // content x 5..30, y 3..24
  m.over(table, 56 - 17, 40 - 14);
  m.over(pouf, 48, 10);
  m.over(pouf, 48, 54);
  m.over(pouf, 22, 32);
  m.over(pouf, 74, 32);
  pokTop(m);
  const o = m.outlined();
  // drop shadow along the bottom edge, so the mat sits on the floor
  const out = new Img(o.w, o.h + 2);
  out.rect(2, o.h - 1, o.w - 2, 3, SHADOW, 60);
  out.paste(o, 0, 0);
  return out;
}

/* ---------------- 2. dummy cot (แคร่ไม้ไผ่) ---------------- */
function cot() {
  const W = 96,
    H = 44,
    m = new Img(W, H);
  shadow(m, 48, 40, 47, 3);
  // legs (front face visible below the platform)
  for (const x of [3, 90]) {
    m.rect(x, 32, 3, 9, REED[3]);
    m.rect(x, 32, 1, 9, REED[1]);
    m.rect(x, 40, 3, 1, OL);
  }
  m.rect(6, 36, 84, 2, REED[3]);
  m.rect(6, 36, 84, 1, REED[2]);
  // platform front edge (a thick bamboo pole)
  m.rect(0, 28, W, 5, REED[2]);
  m.rect(0, 28, W, 1, REED[0]);
  m.rect(0, 29, W, 1, REED[1]);
  m.rect(0, 32, W, 1, REED[3]);
  for (let x = 6; x < W; x += 14) m.rect(x, 28, 1, 5, REED[3]);
  // slatted top
  m.rect(0, 0, W, 28, REED[3]);
  for (let x = 2; x < W - 2; x += 4) {
    m.rect(x, 2, 3, 24, REED[1]);
    m.rect(x, 2, 1, 24, REED[0]);
    m.rect(x + 2, 2, 1, 24, REED[2]);
    if (rnd() < 0.5) m.rect(x + 1, 2 + rnd() * 20, 1, 2, REED[2]);
  }
  m.rect(0, 0, W, 2, REED[2]);
  m.rect(0, 0, W, 1, REED[0]);
  m.rect(0, 26, W, 2, REED[2]);
  m.rect(0, 0, 2, 28, REED[2]);
  m.rect(W - 2, 0, 2, 28, REED[2]);
  for (let y = 2; y < 26; y += 3) {
    m.set(0, y, REED[3]);
    m.set(W - 1, y, REED[3]);
  }
  // cards, laid out like a game of dummy
  [
    [8, 8, 1],
    [14, 9, 1],
    [20, 8, 0],
  ].forEach(([x, y, r]) => {
    card(m, x, y, !!r);
  });
  [
    [40, 6, 0],
    [46, 8, 1],
    [52, 6, 0],
  ].forEach(([x, y, r]) => {
    card(m, x, y, !!r);
  });
  [
    [8, 17, 0],
    [14, 17, 1],
    [20, 16, 0],
    [26, 17, 0],
  ].forEach(([x, y, r]) => {
    card(m, x, y, !!r);
  });
  for (let i = 0; i < 6; i++) card(m, 62 + i * 4, 13 + (i & 1), i % 2 === 0);
  card(m, 86, 8, false, true);
  card(m, 84, 18, false, true);
  return m.outlined();
}

/* ---------------- 3. hammock (เปลญวน): rope net with coloured weave, fringe, ropes to rings ---------------- */
function hammock() {
  const W = 72,
    H = 26,
    m = new Img(W, H);
  shadow(m, 36, 20, 28, 3);
  const cols = [RED, YEL, GRN, BLU];
  for (let x = 0; x < 48; x++) {
    const sag = Math.round(2.5 * Math.sin((Math.PI * x) / 47));
    const c = cols[(x >> 2) % 4];
    for (let y = 0; y < 12 + (x % 8 === 0 ? 0 : 0); y++) {
      const yy = 5 + sag + y;
      const lit = y < 2 ? c[0] : y > 9 ? c[2] : c[1];
      m.set(12 + x, yy, (x + y) % 5 === 0 ? c[2] : lit);
    }
    m.set(12 + x, 5 + sag + 12, c[2]);
  }
  // fringe at both short ends
  for (const x0 of [8, 60])
    for (let k = 0; k < 6; k++) {
      m.line(x0 + (x0 < 30 ? 3 : 0), 8 + k * 2, x0 + (x0 < 30 ? 0 : 3), 8 + k * 2 + 1, cols[k % 4][1]);
    }
  // ropes to the wall hooks (rings)
  for (let k = 0; k < 4; k++) {
    m.line(12, 8 + k * 3, 3, 13, '#d8cfb8');
    m.line(59, 8 + k * 3, 68, 13, '#d8cfb8');
  }
  m.rect(1, 12, 3, 3, '#c9bfd4');
  m.set(2, 13, OL);
  m.rect(67, 12, 3, 3, '#c9bfd4');
  m.set(68, 13, OL);
  return m.outlined();
}

/* ---------------- 4. water jar (โอ่ง) ---------------- */
function jar() {
  const W = 26,
    H = 28,
    m = new Img(W, H);
  shadow(m, 13, 24, 11, 3);
  m.ell(13, 16, 11, 9, '#4a3a4a');
  m.ell(13, 15, 10.5, 9, '#7a4a3a');
  m.ell(11, 14, 9, 7.5, '#9a5e44');
  for (let k = 0; k < 22; k++) {
    const a = rnd() * 6.28,
      r = rnd() * 8;
    m.set(13 + Math.cos(a) * r, 16 + Math.sin(a) * r * 0.8, rnd() < 0.5 ? '#b97a52' : '#7a4a3a');
  }
  // glaze drip and a painted band of waves
  for (let x = 5; x < 22; x += 3) {
    m.set(x, 17 + ((x / 3) & 1), '#e0b870');
    m.set(x + 1, 17 + ((x / 3) & 1), '#e0b870');
  }
  m.rect(7, 21, 12, 1, '#5a3030');
  // rim and the water inside
  m.ell(13, 8, 9, 6, '#4a3a4a');
  m.ell(13, 8, 8.5, 5.5, '#c8825a');
  m.ell(13, 8, 7, 4.2, '#2a3a5a');
  m.ell(13, 8.5, 6, 3.2, '#4f86b0');
  m.rect(9, 7, 4, 1, '#a8d8e8');
  m.set(15, 9, '#7fb0d0');
  m.set(11, 9, '#2f5f8f');
  // aluminium dipper (กะลา / ขัน) across the rim
  m.ell(19, 5, 3.5, 2.2, '#8a90a6');
  m.ell(19, 5, 3, 1.7, '#cfd6e6');
  m.line(16, 7, 12, 10, '#9aa0b6');
  return m.outlined();
}

/* ---------------- 5. charcoal stove (เตาถ่าน) with an aluminium pot ---------------- */
function stove(withSmoke) {
  const W = 24,
    H = 34,
    m = new Img(W, H);
  const oy = 12;
  shadow(m, 12, oy + 18, 10, 3);
  // clay body: red-brown cylinder with a darker belt and two handles
  m.rect(3, oy + 6, 18, 11, '#b8583a');
  m.ell(12, oy + 17, 9, 2.5, '#8a3a32');
  m.rect(3, oy + 6, 18, 11, '#b8583a');
  m.rect(3, oy + 6, 3, 11, '#da7a52');
  m.rect(18, oy + 6, 3, 11, '#8a3a32');
  for (let k = 0; k < 16; k++) m.set(4 + rnd() * 16, oy + 7 + rnd() * 9, rnd() < 0.5 ? '#da7a52' : '#8a3a32');
  m.rect(3, oy + 11, 18, 2, '#8a3a32');
  m.rect(3, oy + 11, 18, 1, '#6a2a30');
  m.rect(0, oy + 9, 3, 2, '#6a2a30');
  m.rect(21, oy + 9, 3, 2, '#6a2a30');
  m.ell(12, oy + 17, 9, 2, '#6a2a30', 255);
  // top ring with a grate and glowing coals
  m.ell(12, oy + 5, 9.5, 5, '#8a3a32');
  m.ell(12, oy + 5, 8.5, 4.2, '#2a2438');
  for (let k = 0; k < 10; k++) {
    const a = rnd() * 6.28,
      r = rnd() * 6;
    m.set(12 + Math.cos(a) * r, oy + 5 + Math.sin(a) * r * 0.5, rnd() < 0.5 ? '#ff7a3a' : '#ffc060');
  }
  // pot on top (aluminium)
  m.ell(12, oy + 1, 7.5, 4.5, '#6c6e85');
  m.rect(5, oy - 6, 15, 7, '#9aa0b6');
  m.rect(5, oy - 6, 4, 7, '#cfd6e6');
  m.rect(17, oy - 6, 3, 7, '#6c6e85');
  m.ell(12, oy - 6, 7.5, 3.5, '#b8bed0');
  m.ell(12, oy - 6, 6, 2.6, '#6c6e85');
  m.ell(12, oy - 6.5, 4.5, 1.6, '#2a2438');
  m.rect(2, oy - 4, 3, 2, '#6c6e85');
  m.rect(20, oy - 4, 3, 2, '#6c6e85');
  if (withSmoke) {
    for (const [x, y, a] of [
      [12, 7, 190],
      [13, 4, 140],
      [11, 1, 90],
    ])
      m.rect(x, y, 2, 2, '#f4f4f8', a);
  }
  return m.outlined();
}

/* ---------------- 6. motorbike (facing up), ก red underbone ("Wave"), ข green scooter with a basket ---------------- */
function bike(opt) {
  const W = 20,
    H = 46,
    m = new Img(W, H);
  const body = opt === 'a' ? RED : GRN,
    trim = opt === 'a' ? '#f4eee0' : '#f4eee0';
  shadow(m, 10, 40, 8, 4);
  // wheels (front y 7..14 narrow top view, rear y 33..42)
  m.rect(8, 6, 4, 9, '#2a2438');
  m.rect(8, 6, 1, 9, '#4a4660');
  m.rect(7, 31, 6, 12, '#2a2438');
  m.rect(7, 31, 1, 12, '#4a4660');
  // front fork, headlight, handlebar with mirrors
  m.rect(9, 13, 2, 7, '#8a90a6');
  m.rect(9, 13, 1, 7, '#cfd6e6');
  m.rect(7, 9, 6, 3, '#f6e8b0');
  m.rect(8, 9, 3, 1, '#ffffff');
  m.rect(7, 11, 6, 1, '#c8a050');
  m.rect(1, 17, 18, 2, '#3a3650');
  m.rect(1, 17, 18, 1, '#6c6e85');
  m.rect(0, 16, 2, 4, '#2a2438');
  m.rect(18, 16, 2, 4, '#2a2438');
  m.rect(2, 12, 2, 5, '#8a90a6');
  m.rect(16, 12, 2, 5, '#8a90a6');
  m.rect(1, 11, 3, 2, '#3a3650');
  m.rect(16, 11, 3, 2, '#3a3650');
  // body
  if (opt === 'a') {
    m.rect(5, 19, 10, 12, body[1]);
    m.rect(5, 19, 3, 12, body[0]);
    m.rect(13, 19, 2, 12, body[2]);
    m.rect(6, 24, 8, 12, '#3a3650');
    m.rect(6, 24, 8, 2, '#6c6e85');
    m.rect(7, 26, 2, 9, '#4a4660'); // seat
    m.rect(5, 36, 10, 5, body[1]);
    m.rect(5, 36, 3, 5, body[0]);
    m.rect(13, 36, 2, 5, body[2]);
    m.rect(7, 40, 6, 2, '#ff5a4a'); // tail
    m.rect(14, 30, 4, 10, '#8a90a6');
    m.rect(14, 30, 1, 10, '#cfd6e6'); // exhaust
    m.rect(9, 20, 2, 4, trim); // stripe
  } else {
    m.rect(4, 19, 12, 9, body[1]);
    m.rect(4, 19, 3, 9, body[0]);
    m.rect(14, 19, 2, 9, body[2]);
    m.rect(9, 20, 2, 7, trim);
    m.rect(4, 28, 12, 9, '#3a3650');
    m.rect(4, 28, 12, 2, '#6c6e85');
    m.rect(3, 37, 14, 5, body[1]);
    m.rect(3, 37, 3, 5, body[0]);
    m.rect(15, 37, 2, 5, body[2]);
    m.rect(7, 41, 6, 1, '#ff5a4a');
    // front basket
    m.rect(5, 1, 10, 7, '#c4a35c');
    m.rect(5, 1, 10, 1, '#f2e2a8');
    for (let x = 6; x < 15; x += 2) m.rect(x, 2, 1, 6, '#9c8456');
    m.rect(5, 7, 10, 1, '#9c8456');
  }
  // helmet hanging off the handlebar
  m.ell(3, 22, 3, 3, '#fffaf0');
  m.rect(1, 23, 4, 2, '#3f66c0');
  return m.outlined();
}

/* ---------------- 7. whisper room (ห้องกระซิบ): bamboo screens. ก = bamboo poles tied with rattan, ข = woven panels in a frame ---------------- */
function whisper(opt, raw = false) {
  const W = 68,
    H = 96,
    m = new Img(W, H);
  // floor: soft woven cushions floor inside
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++)
      if (i > 4 && i < W - 5 && j > 8 && j < H - 6) {
        const c = ((i >> 3) + (j >> 3)) & 1;
        m.set(i, j, c ? '#e6dcc6' : '#d6caae');
      }
  const screenH = (x, y, w) => {
    // a screen seen from above/front: face 9 high
    if (opt === 'a') {
      m.rect(x, y, w, 9, REED[3]);
      for (let i = 1; i < w; i += 4) {
        m.rect(x + i, y + 1, 3, 8, REED[1]);
        m.rect(x + i, y + 1, 1, 8, REED[0]);
        m.rect(x + i + 2, y + 1, 1, 8, REED[2]);
        if (rnd() < 0.4) m.set(x + i + 1, y + 2 + rnd() * 5, REED[2]);
      }
      m.rect(x, y + 3, w, 1, '#7a5a40');
      m.rect(x, y + 6, w, 1, '#7a5a40'); // rattan ties
      for (let i = 2; i < w; i += 9) {
        m.set(x + i, y + 3, '#b8603a');
        m.set(x + i, y + 6, '#b8603a');
      }
      m.rect(x, y, w, 1, REED[0]);
    } else {
      m.rect(x, y, w, 9, WOOD[4]);
      m.rect(x + 1, y + 1, w - 2, 7, WOOD[2]);
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < w - 2; i++) m.set(x + 1 + i, y + 1 + j, ((i + j) & 3) < 2 ? REED[1] : REED[2]); // diagonal weave
      m.rect(x + 1, y + 1, w - 2, 1, REED[0]);
      m.rect(x, y, w, 1, WOOD[1]);
      m.rect(x, y + 8, w, 1, WOOD[4]);
      for (let i = 8; i < w; i += 22) m.rect(x + i, y, 2, 9, WOOD[3]);
    }
  };
  const screenV = (x, y, h) => {
    if (opt === 'a') {
      m.rect(x, y, 6, h, REED[3]);
      for (let j = 0; j < h; j += 5) {
        m.rect(x + 1, y + j, 4, 4, REED[1]);
        m.rect(x + 1, y + j, 4, 1, REED[0]);
        m.rect(x + 1, y + j + 3, 4, 1, REED[2]);
      }
    } else {
      m.rect(x, y, 6, h, WOOD[3]);
      m.rect(x + 1, y, 4, h, REED[1]);
      for (let j = 0; j < h; j++) m.set(x + 1 + (j & 1) * 2, y + j, REED[2]);
      m.rect(x, y, 1, h, WOOD[1]);
      m.rect(x + 5, y, 1, h, WOOD[4]);
    }
  };
  screenH(0, 0, W);
  screenV(0, 9, 40);
  screenV(0, 62, 34);
  screenV(W - 6, 9, H - 9);
  screenH(0, H - 9, W);
  // door posts
  m.rect(0, 47, 6, 3, WOOD[4]);
  m.rect(0, 59, 6, 3, WOOD[4]);
  // low round table and two cushions inside
  shadow(m, 34, 56, 11, 4);
  m.ell(34, 50, 9, 7, WOOD[4]);
  m.ell(34, 49, 9, 6.3, WOOD[2]);
  m.ell(33, 47, 6, 3.5, WOOD[1]);
  m.rect(31, 48, 4, 3, '#f6e8b0');
  cushion(m, 26, 22, 16, 6, RED);
  cushion(m, 26, 74, 16, 6, BLU);
  return raw ? m : m.outlined();
}

/* ---------------- 8. slippers ---------------- */
function slippers() {
  const m = new Img(12, 10);
  const pair = (x, y, c) => {
    for (const dx of [0, 5]) {
      m.rect(x + dx, y, 4, 7, '#f4eee0');
      m.rect(x + dx, y + 5, 4, 2, '#c9bfd4');
      m.rect(x + dx, y + 1, 1, 1, c[1]);
      m.rect(x + dx + 3, y + 1, 1, 1, c[1]);
      m.rect(x + dx + 1, y + 2, 2, 1, c[1]);
      m.rect(x + dx + 1, y + 3, 1, 1, c[2]);
      m.rect(x + dx, y + 7, 4, 1, SHADOW, 80);
    }
  };
  pair(1, 1, BLU);
  return m.outlined();
}

/* ---------------- 9. XO board (ลานโอเอ็กซ์): chalkboard in a wooden frame on a low crate + two plastic stools ---------------- */
function xo() {
  const W = 76,
    H = 36,
    m = new Img(W, H);
  // plastic stools (domed, red and blue)
  const stool = (cx, cy, c) => {
    shadow(m, cx, cy + 6, 7, 3);
    m.ell(cx, cy + 3, 6, 5, c[2]);
    m.rect(cx - 6, cy, 12, 4, c[2]);
    m.ell(cx, cy, 6, 5, c[1]);
    m.ell(cx - 1, cy - 1, 4, 3, c[0]);
    m.rect(cx - 1, cy - 1, 2, 2, c[2]);
  };
  stool(7, 16, BLU);
  stool(69, 14, RED);
  // board on a crate
  shadow(m, 38, 31, 22, 3);
  m.rect(18, 26, 40, 5, WOOD[3]);
  m.rect(18, 26, 40, 1, WOOD[1]);
  m.rect(18, 30, 40, 1, WOOD[4]);
  m.rect(20, 29, 3, 3, WOOD[4]);
  m.rect(53, 29, 3, 3, WOOD[4]);
  m.rect(16, 3, 44, 24, WOOD[4]);
  m.rect(17, 4, 42, 22, WOOD[2]);
  m.rect(17, 4, 42, 1, WOOD[0]);
  m.rect(17, 25, 42, 1, WOOD[3]);
  m.rect(21, 7, 34, 16, '#2f5a4a');
  m.rect(21, 7, 34, 1, '#244a40');
  m.rect(21, 22, 34, 1, '#4f7a66');
  for (let k = 0; k < 18; k++) m.set(21 + rnd() * 34, 8 + rnd() * 14, '#4f7a66'); // chalk dust
  for (const x of [32, 43]) m.rect(x, 8, 1, 14, '#f0eadc');
  for (const y of [13, 18]) m.rect(22, y, 32, 1, '#f0eadc');
  const X = (x, y) => {
    for (let i = 0; i < 5; i++) {
      m.set(x + i, y + i, '#ff7a7a');
      m.set(x + 4 - i, y + i, '#ff7a7a');
    }
  };
  const O = (x, y) => {
    m.rect(x + 1, y, 3, 1, '#9ad0ff');
    m.rect(x + 1, y + 4, 3, 1, '#9ad0ff');
    m.rect(x, y + 1, 1, 3, '#9ad0ff');
    m.rect(x + 4, y + 1, 1, 3, '#9ad0ff');
  };
  X(24, 8);
  O(34, 8);
  X(45, 14);
  O(24, 14.5);
  X(34, 14.5);
  O(46, 8);
  X(24, 19);
  O(45, 19);
  m.rect(22, 24, 4, 1, '#f0eadc'); // chalk stub
  return m.outlined();
}

/* ---------------- 10. clothesline (ราวตากผ้า) between two bamboo poles ---------------- */
function line() {
  const W = 68,
    H = 40,
    m = new Img(W, H);
  shadow(m, 34, 37, 32, 2);
  for (const x of [3, 62]) {
    m.rect(x, 4, 3, 33, REED[2]);
    m.rect(x, 4, 1, 33, REED[0]);
    m.rect(x + 2, 4, 1, 33, REED[3]);
    for (let y = 10; y < 36; y += 9) m.rect(x, y, 3, 1, REED[3]);
    m.rect(x - 1, 3, 1, 3, REED[3]);
    m.rect(x + 3, 3, 1, 3, REED[3]);
  }
  const sag = (x) => Math.round(2 * Math.sin((Math.PI * (x - 5)) / 58));
  for (let x = 5; x < 63; x++) m.set(x, 5 + sag(x), '#e6dcc8');
  const cloth = (x, w, h, c, pat) => {
    const y0 = 7 + sag(x + (w >> 1));
    m.rect(x, y0, w, h, c[1]);
    m.rect(x, y0, w, 1, c[0]);
    m.rect(x, y0 + h - 1, w, 1, c[2]);
    m.rect(x + w - 1, y0, 1, h, c[2]);
    if (pat === 'stripe') for (let j = 3; j < h - 2; j += 4) m.rect(x, y0 + j, w, 1, '#fffaf0');
    if (pat === 'shirt') {
      m.rect(x - 3, y0, 3, 4, c[1]);
      m.rect(x + w, y0, 3, 4, c[1]);
      m.rect(x + (w >> 1) - 1, y0, 2, 2, c[2]);
    }
    m.set(x + 1, y0 - 1, '#d8cfb8');
    m.set(x + w - 2, y0 - 1, '#d8cfb8');
  };
  cloth(8, 9, 14, BLU, 'shirt');
  cloth(22, 10, 9, YEL, 'stripe');
  cloth(37, 8, 16, RED, 'stripe');
  cloth(50, 8, 11, ['#fffaf0', '#f0e8d8', '#c9bfd4'], 'shirt');
  return m.outlined();
}

/* ================= ROUND 2 (รอบ 2): owner feedback fixes. Uses REAL LimeZu singles where they exist. ================= */
const LZ_ROOT = process.env.LIMEZU_DIR ?? path.join(os.homedir(), 'claude/office/Tileset/moderninteriors-win');
const SINGLES = path.join(LZ_ROOT, '1_Interiors/16x16/Theme_Sorter_Singles');
/** a LimeZu single as an Img; the pack is read from outside the repo (LIMEZU_DIR), never copied wholesale. */
function lz(theme, n) {
  const name = theme.replace(/^\d+_/, '');
  const d = decodePng(fs.readFileSync(path.join(SINGLES, theme, `${name}_${n}.png`)));
  const im = new Img(d.w, d.h);
  im.px = Buffer.from(d.px);
  return im;
}
const JP = '20_Japanese_Interiors_Singles';
const CL = '21_Clothing_Store_Singles';

/* ---- R2-1. motorbike, SIDE view facing right (LimeZu has no vehicles in these packs, so drawn in its style) ---- */
const TYRE = '#2a2438';
const STEEL = ['#e4e8f2', '#aab0c4', '#6c6e85'];
function wheel(m, cx, cy, r) {
  m.ell(cx, cy, r, r, TYRE);
  m.ell(cx - 0.5, cy - 0.5, r - 1.5, r - 1.5, '#4a4660');
  m.ell(cx, cy, r - 2.5, r - 2.5, STEEL[1]);
  m.ell(cx - 0.5, cy - 0.5, r - 3.5, r - 3.5, STEEL[0]);
  m.rect(Math.round(cx) - 1, Math.round(cy) - 1, 2, 2, TYRE);
  for (const [dx, dy] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ])
    m.set(cx + dx * (r - 3.2), cy + dy * (r - 3.2), STEEL[2]);
}
function bikeSide(opt) {
  const W = 44,
    H = 26,
    m = new Img(W, H);
  const body = opt === 'a' ? RED : GRN;
  shadow(m, 22, 24, 19, 2);
  const RX = 9,
    FX = 35,
    WY = 18;
  wheel(m, RX, WY, 6);
  wheel(m, FX, WY, 6);
  if (opt === 'a') {
    // underbone "Wave": exhaust, engine, thin frame, tank cover, seat, tail, fenders, forks
    m.rect(5, 19, 13, 2, STEEL[1]);
    m.rect(5, 19, 13, 1, STEEL[0]);
    m.rect(3, 18, 3, 3, STEEL[2]);
    m.rect(14, 14, 9, 7, '#4a4660'); // engine
    m.rect(14, 14, 9, 1, '#6c6e85');
    m.rect(16, 16, 4, 3, STEEL[1]);
    m.rect(17, 17, 2, 1, STEEL[0]);
    m.rect(13, 12, 11, 2, body[2]); // frame
    m.rect(22, 9, 7, 8, body[1]); // leg shield
    m.rect(22, 9, 2, 8, body[0]);
    m.rect(27, 9, 2, 8, body[2]);
    m.rect(8, 8, 15, 3, '#3a3650'); // seat
    m.rect(8, 8, 15, 1, '#6c6e85');
    m.rect(5, 10, 13, 3, body[1]); // tail cowl
    m.rect(5, 10, 13, 1, body[0]);
    m.rect(5, 12, 13, 1, body[2]);
    m.rect(3, 9, 3, 2, '#ff5a4a'); // tail light
    m.rect(3, 7, 7, 2, body[1]); // rear fender
    m.rect(3, 7, 7, 1, body[0]);
    m.line(31, 7, 35, 18, STEEL[1]); // front fork
    m.line(32, 7, 36, 18, STEEL[0]);
    m.rect(29, 6, 5, 2, '#3a3650'); // handlebar
    m.rect(27, 5, 3, 2, '#2a2438'); // grip
    m.rect(33, 7, 4, 4, '#fff4c0'); // headlight
    m.rect(33, 7, 2, 2, '#ffffff');
    m.rect(36, 8, 1, 2, '#c8a050');
    m.rect(31, 10, 9, 2, body[1]); // front fender
    m.rect(31, 10, 9, 1, body[0]);
    m.rect(37, 11, 4, 1, body[2]);
    m.rect(10, 20, 2, 3, STEEL[2]); // stand
  } else {
    // scooter: step-through floorboard, big front shield, rear body, basket
    m.rect(4, 8, 17, 8, body[1]); // rear body
    m.rect(4, 8, 17, 2, body[0]);
    m.rect(4, 15, 17, 1, body[2]);
    m.rect(2, 9, 3, 2, '#ff5a4a');
    m.rect(7, 5, 14, 3, '#3a3650'); // seat
    m.rect(7, 5, 14, 1, '#6c6e85');
    m.rect(3, 12, 8, 3, body[1]); // rear wheel cover
    m.rect(3, 12, 8, 1, body[0]);
    m.rect(9, 16, 20, 3, body[2]); // floorboard
    m.rect(9, 16, 20, 1, body[1]);
    m.rect(21, 18, 8, 3, '#4a4660');
    m.rect(26, 4, 7, 14, body[1]); // front shield
    m.rect(26, 4, 2, 14, body[0]);
    m.rect(31, 4, 2, 14, body[2]);
    m.line(33, 3, 35, 18, STEEL[1]);
    m.rect(29, 2, 6, 2, '#3a3650'); // handlebar
    m.rect(27, 1, 3, 2, '#2a2438');
    m.rect(33, 5, 4, 4, '#fff4c0'); // headlight
    m.rect(33, 5, 2, 2, '#ffffff');
    m.rect(31, 11, 9, 2, body[1]); // front fender
    m.rect(31, 11, 9, 1, body[0]);
    m.rect(36, 9, 7, 5, '#c4a35c'); // basket
    m.rect(36, 9, 7, 1, '#f2e2a8');
    for (let x = 37; x < 43; x += 2) m.rect(x, 10, 1, 4, '#9c8456');
    m.rect(36, 13, 7, 1, '#9c8456');
  }
  return m.outlined();
}

/* ---- R2-2. whisper room: same bamboo room, REAL LimeZu zaisu floor chairs + low table inside, 2 seats facing each other ---- */
function whisper2(opt) {
  const base = whisper(opt, true); // the screens + floor of round 1 (its own cushions/table are cleared below)
  const m = new Img(base.w, base.h);
  m.px = Buffer.from(base.px);
  // wipe the interior (round-1 table + cushions) and redraw the floor there
  for (let j = 14; j < base.h - 12; j++)
    for (let i = 9; i < base.w - 8; i++) {
      const c = (((i - 1) >> 3) + ((j - 1) >> 3)) & 1;
      m.set(i, j, c ? '#e6dcc6' : '#d6caae');
    }
  const table = lz(JP, opt === 'a' ? 20 : 23);
  // singles 120 / 123 have the backrest on the LEFT, 119 / 124 on the RIGHT: backrests go on the outside, seats face the table
  const seatL = lz(JP, opt === 'a' ? 120 : 123);
  const seatR = lz(JP, opt === 'a' ? 119 : 124);
  const out = m.outlined(); // outline the room first, then lay the real LimeZu pieces (own outlines) on top, +1 px offset
  const ty = 34;
  const tatami = lz(JP, opt === 'a' ? 2 : 13); // real tatami mat under the sitting group
  out.paste(tatami, 6 + 1, ty - 3 + 1);
  out.paste(tatami, 30 + 1, ty - 3 + 1);
  // lay the group out from the real solid boxes: both chairs touch the table's side edges, same height (centred on
  // the table's body), the whole row centred between the two screens (floor x 6..61)
  const [tx0, tTop, tx1, tBot] = table.bbox();
  const [lx0, lTop, lx1] = seatL.bbox();
  const [rx0, , rx1] = seatR.bbox();
  const tw = tx1 - tx0,
    cw = lx1 - lx0 + (rx1 - rx0) + tw;
  const gx = 6 + Math.floor((56 - cw) / 2); // left edge of the left chair's solid box
  const cy = ty + tTop + Math.round((tBot - tTop - (seatL.bbox()[3] - lTop)) / 2) - lTop; // chair image y
  const tabX = gx + (lx1 - lx0) - tx0;
  out.paste(table, tabX + 1, ty + 1);
  if (opt === 'b') {
    // tea things on the table top (ข's table is a plain slab): a small jar (Japanese single 35) and a white mug
    // (Kitchen single 394), both inside the top face
    out.paste(lz(JP, 35), tabX + 2 + 1, ty - 2 + 1);
    out.over(lz('12_Kitchen_Singles', 394), tabX + 13 + 1, ty + 6 + 1);
  }
  out.paste(seatL, gx - lx0 + 1, cy + 1);
  out.paste(seatR, gx + (lx1 - lx0) + tw - rx0 + 1, cy + 1);
  return out;
}

/* ---- R2-3. XO board: clean 3x3 grid, each mark centred in its cell ---- */
function xo2() {
  const W = 41,
    H = 40,
    m = new Img(W, H);
  // stand: two legs and a foot rail
  shadow(m, 20, 38, 14, 2);
  for (const x of [7, 31]) {
    m.rect(x, 29, 3, 9, WOOD[3]);
    m.rect(x, 29, 1, 9, WOOD[1]);
    m.rect(x + 2, 29, 1, 9, WOOD[4]);
  }
  m.rect(7, 34, 27, 2, WOOD[3]);
  m.rect(7, 34, 27, 1, WOOD[1]);
  // frame 41 x 31, slate inside 29 x 23 at (6,4)
  m.rect(0, 0, 41, 31, WOOD[4]);
  m.rect(1, 1, 39, 29, WOOD[2]);
  m.rect(1, 1, 39, 1, WOOD[0]);
  m.rect(1, 29, 39, 1, WOOD[3]);
  const bx = 6,
    by = 4,
    bw = 29,
    bh = 23;
  m.rect(bx, by, bw, bh, '#2f5a4a');
  m.rect(bx, by, bw, 1, '#244a40');
  m.rect(bx, by + bh - 1, bw, 1, '#4f7a66');
  for (let k = 0; k < 8; k++) m.set(bx + 1 + rnd() * (bw - 2), by + 1 + rnd() * (bh - 2), '#3d6a58');
  // grid: cells 9 x 7, lines 1 px; lines run end to end
  const gx = [bx + 9, bx + 10 + 9],
    gy = [by + 7, by + 8 + 7];
  for (const x of gx) m.rect(x, by + 1, 1, bh - 2, '#f0eadc');
  for (const y of gy) m.rect(bx + 1, y, bw - 2, 1, '#f0eadc');
  // cell origins (inside each cell: 9 x 7 area starting after the line)
  const cx0 = [bx, gx[0] + 1, gx[1] + 1],
    cy0 = [by, gy[0] + 1, gy[1] + 1];
  const cellW = [9, 9, 9],
    cellH = [7, 7, 7];
  const markPos = (i, j, s) => [cx0[i] + ((cellW[i] - s) >> 1), cy0[j] + ((cellH[j] - s) >> 1)];
  const X = (i, j) => {
    const [x, y] = markPos(i, j, 5);
    for (let k = 0; k < 5; k++) {
      m.set(x + k, y + k, '#ff7a7a');
      m.set(x + 4 - k, y + k, '#ff7a7a');
    }
  };
  const O = (i, j) => {
    const [x, y] = markPos(i, j, 5);
    m.rect(x + 1, y, 3, 1, '#9ad0ff');
    m.rect(x + 1, y + 4, 3, 1, '#9ad0ff');
    m.rect(x, y + 1, 1, 3, '#9ad0ff');
    m.rect(x + 4, y + 1, 1, 3, '#9ad0ff');
  };
  X(0, 0);
  O(1, 0);
  X(2, 0);
  O(0, 1);
  X(1, 1);
  O(1, 2);
  X(2, 2);
  m.rect(bx + 2, by + bh - 3, 4, 1, '#f0eadc'); // chalk stub on the ledge
  // two REAL LimeZu school chairs (Classroom singles 4 = backrest left / faces right, 3 = backrest right / faces left),
  // mirrored round the board: 3 px gap each side, 1 px clear of the canvas edge, each centred on the board's middle.
  // Teal-green backrests; no red/blue pair exists.
  const board = m.outlined(); // 43 x 42, frame is the top 33 rows
  const out = new Img(75, board.h);
  out.paste(board, 16, 0);
  const chairY = 5; // chair solid rows 1..22 (centre 11.5) against the frame's centre (16.5)
  out.over(lz('5_Classroom_and_Library_Singles', 4), 1 - 3, chairY);
  out.over(lz('5_Classroom_and_Library_Singles', 3), 16 + 43 + 3 - 1, chairY);
  return out;
}

/* ---- R2-4. clothesline: REAL LimeZu Clothing_Store garments (draped shirts + hanger tees) on a rope between bamboo poles ---- */
function line2() {
  const W = 84,
    H = 34,
    m = new Img(W, H);
  shadow(m, 42, 31, 38, 2);
  for (const x of [3, 79]) {
    m.rect(x, 3, 3, 28, REED[2]);
    m.rect(x, 3, 1, 28, REED[0]);
    m.rect(x + 2, 3, 1, 28, REED[3]);
    for (let y = 9; y < 30; y += 9) m.rect(x, y, 3, 1, REED[3]);
    m.rect(x - 1, 2, 1, 3, REED[3]);
    m.rect(x + 3, 2, 1, 3, REED[3]);
  }
  const ropeY = (x) => 5 + Math.round(1.5 * Math.sin((Math.PI * (x - 5)) / 76));
  for (let x = 5; x < 80; x++) {
    m.set(x, ropeY(x), '#e6dcc8');
    m.set(x, ropeY(x) + 1, '#a89878', 120);
  }
  // draped shirts sit on the rope (art top at y 10), hanger tees hang from it (hook top at y 13)
  const drape = (n, x) => {
    const g = lz(CL, n);
    m.paste(g, x, ropeY(x + 8) - 10);
  };
  const hang = (n, x) => {
    const g = lz(CL, n);
    m.paste(g, x, ropeY(x + 8) - 13);
  };
  drape(405, 6);
  hang(187, 20);
  drape(414, 34);
  hang(188, 49);
  drape(417, 62);
  return m.outlined();
}

seed = 11;
pokMat('a').save('pok-a');
seed = 12;
pokMat('b').save('pok-b');
seed = 13;
cot().save('cot');
seed = 14;
hammock().save('hammock');
seed = 15;
jar().save('jar');
seed = 16;
stove(false).save('stove');
seed = 16;
stove(true).save('stove-smoke');
seed = 17;
bike('a').save('bike-a');
seed = 18;
bike('b').save('bike-b');
seed = 19;
whisper('a').save('whisper-a');
seed = 20;
whisper('b').save('whisper-b');
slippers().save('slippers');
seed = 21;
xo().save('xo');
seed = 22;
line().save('clothesline');
seed = 31;
bikeSide('a').save('bike-a2');
seed = 32;
bikeSide('b').save('bike-b2');
seed = 33;
whisper2('a').save('whisper-a2');
seed = 34;
whisper2('b').save('whisper-b2');
seed = 35;
xo2().save('xo2');
seed = 36;
line2().save('clothesline2');
console.log('proposal sprites written to', OUT);
