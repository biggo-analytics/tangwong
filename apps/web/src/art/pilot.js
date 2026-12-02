// Style pilot (local only): a soft 3/4 top-down look with coloured outlines, 2–3 tone shading and
// drop shadows. Everything is drawn in code. Open /style-pilot.html on the dev server.
/* eslint-disable */
import { sprite as oldSprite } from './art.js';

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
  const c = mk(w, h),
    g = c.getContext('2d');
  fn((x, y, ww, hh, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, ww, hh);
  }, g);
  return c;
}

/** Outline in a dark version of the colour next to it (not flat black), with a slight cool tint. */
function softOutline(src) {
  const w = src.width + 2,
    h = src.height + 2,
    c = mk(w, h),
    g = c.getContext('2d');
  g.drawImage(src, 1, 1);
  const d = g.getImageData(0, 0, w, h),
    p = d.data,
    o = new Uint8ClampedArray(p);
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

/* ---------- character: chibi 16×26 — round head about 2/3 of the height, short round body ---------- */
const EYE = '#2A2440';
function person(p, dir, frame) {
  const sk = ramp(p.skin),
    hr = ramp(p.hair),
    sh = ramp(p.shirt),
    pt = ramp(p.pants);
  const flip = dir === 'right';
  const side = dir === 'left' || dir === 'right';
  const c = draw(16, 26, (R0) => {
    const R = (x, y, w, h, col) => R0(x, y + 2, w, h, col);
    const swing = frame === 1 ? -1 : frame === 3 ? 1 : 0;
    const l = frame === 1 ? 1 : 0,
      r = frame === 3 ? 1 : 0;
    // legs: short stubs
    if (!side) {
      R(4, 19, 3, 3 - l, pt.c);
      R(9, 19, 3, 3 - r, pt.lo);
      R(7, 19, 2, 1, pt.lo);
      R(4, 22 - l, 3, 1, p.shoe);
      R(9, 22 - r, 3, 1, p.shoe);
    } else if (frame === 0 || frame === 2) {
      R(5, 19, 6, 3, pt.c);
      R(8, 19, 3, 3, pt.lo);
      R(4, 22, 7, 1, p.shoe);
    } else {
      const a = frame === 1;
      R(a ? 3 : 8, 19, 4, 3, pt.c);
      R(a ? 8 : 4, 19, 4, 2, pt.lo);
      R(a ? 2 : 8, 22, 5, 1, p.shoe);
      R(a ? 8 : 4, 21, 4, 1, shade(p.shoe, 0.8));
    }
    // body: wide and round
    if (!side) {
      R(3, 13, 10, 7, sh.c);
      R(2, 14, 12, 5, sh.c);
      R(3, 14, 1, 4, sh.hi);
      R(12, 14, 2, 5, sh.lo);
      R(3, 19, 10, 1, sh.lo);
      // stubby arms with round hands
      R(1, 14 + swing, 2, 4, sh.c);
      R(1, 14 + swing, 1, 3, sh.hi);
      R(1, 18 + swing, 2, 2, sk.c);
      R(13, 14 - swing, 2, 4, sh.lo);
      R(13, 18 - swing, 2, 2, sk.lo);
      if (dir === 'down') {
        R(5, 13, 6, 1, sh.hi);
        R(7, 15, 2, 1, sh.dk);
        R(7, 17, 2, 1, sh.dk);
      }
    } else {
      R(4, 13, 8, 7, sh.c);
      R(3, 14, 10, 5, sh.c);
      R(3, 14, 1, 4, sh.hi);
      R(11, 14, 2, 5, sh.lo);
      R(4, 19, 8, 1, sh.lo);
    }
    // head: big round skin ball
    R(4, 0, 8, 1, sk.c);
    R(2, 1, 12, 1, sk.c);
    R(1, 2, 14, 9, sk.c);
    R(2, 11, 12, 1, sk.c);
    R(3, 12, 10, 1, sk.c);
    R(3, 12, 1, 1, sk.lo);
    R(12, 12, 1, 1, sk.lo);
    R(14, 4, 1, 7, sk.lo);
    if (dir === 'down') {
      // hair dome with a side-swept fringe, face low on the head
      R(4, 0, 8, 1, hr.c);
      R(2, 1, 12, 1, hr.c);
      R(1, 2, 14, 5, hr.c);
      R(1, 7, 2, 4, hr.c);
      R(13, 7, 2, 4, hr.lo);
      R(13, 2, 2, 5, hr.lo);
      R(3, 7, 5, 1, hr.c);
      R(9, 7, 4, 1, hr.c);
      R(3, 8, 2, 1, hr.c);
      R(11, 8, 2, 1, hr.lo);
      R(8, 7, 1, 1, sk.lo);
      R(5, 1, 5, 1, hr.hi);
      R(3, 2, 4, 1, hr.hi);
      R(9, 3, 3, 1, hr.hi);
      R(2, 5, 3, 1, hr.lo);
      R(6, 6, 4, 1, hr.lo);
      R(4, 8, 8, 1, sk.lo);
      R(5, 9, 1, 2, EYE);
      R(10, 9, 1, 2, EYE);
      R(5, 10, 1, 1, p.eye);
      R(10, 10, 1, 1, p.eye);
      R(4, 11, 2, 1, '#F29C9C');
      R(10, 11, 2, 1, '#F29C9C');
      if (p.style === 'long') {
        R(0, 6, 2, 10, hr.c);
        R(14, 6, 2, 10, hr.lo);
        R(0, 15, 2, 1, hr.lo);
      }
      if (p.style === 'bun') {
        R(5, -2, 6, 2, hr.c);
        R(6, -2, 3, 1, hr.hi);
      }
    } else if (dir === 'up') {
      R(4, 0, 8, 1, hr.c);
      R(2, 1, 12, 1, hr.c);
      R(1, 2, 14, 9, hr.c);
      R(2, 11, 12, 1, hr.lo);
      R(3, 12, 10, 1, hr.dk);
      R(5, 1, 5, 1, hr.hi);
      R(3, 2, 6, 2, hr.hi);
      R(12, 3, 2, 8, hr.lo);

      if (p.style === 'long') {
        R(1, 11, 14, 6, hr.c);
        R(1, 16, 14, 1, hr.lo);
        R(12, 11, 2, 5, hr.lo);
      }
      if (p.style === 'bun') {
        R(5, -2, 6, 2, hr.c);
        R(6, -2, 3, 1, hr.hi);
      }
    } else {
      // profile facing left: the hair is a big helmet over the top and back,
      // the face only shows in the lower front corner of the head
      R(4, 0, 8, 1, hr.c);
      R(2, 1, 12, 1, hr.c);
      R(1, 2, 14, 5, hr.c);
      R(1, 7, 3, 1, hr.c);
      R(5, 7, 10, 1, hr.c);
      R(6, 8, 9, 3, hr.c);
      R(6, 11, 8, 1, hr.c);
      R(6, 12, 7, 1, hr.lo);
      R(12, 3, 3, 8, hr.lo);
      R(6, 8, 1, 4, hr.lo);
      R(4, 1, 6, 1, hr.hi);
      R(3, 2, 7, 1, hr.hi);
      R(2, 3, 3, 1, hr.hi);
      R(2, 6, 3, 1, hr.lo);
      R(1, 8, 5, 1, sk.lo);
      R(3, 9, 1, 2, EYE);
      R(3, 10, 1, 1, p.eye);
      R(1, 11, 2, 1, '#F29C9C');
      if (p.style === 'long') {
        R(6, 12, 9, 6, hr.c);
        R(13, 11, 2, 7, hr.lo);
        R(6, 17, 9, 1, hr.lo);
      }
      if (p.style === 'bun') {
        R(10, -2, 5, 3, hr.c);
        R(11, -2, 2, 1, hr.hi);
      }
      // near arm, swinging
      R(6 + swing, 14, 3, 4, sh.lo);
      R(6 + swing, 14, 1, 3, sh.c);
      R(6 + swing, 18, 3, 2, sk.c);
    }
  });
  let out = c;
  if (flip) {
    out = mk(16, 26);
    const g = out.getContext('2d');
    g.translate(16, 0);
    g.scale(-1, 1);
    g.drawImage(c, 0, 0);
  }
  return softOutline(out);
}
const PEOPLE = [
  {
    skin: '#F1C7A1',
    hair: '#9A5E30',
    style: 'short',
    eye: '#4A78C0',
    shirt: '#3E7CC9',
    pants: '#3A3F55',
    shoe: '#4A3A36',
  },
  {
    skin: '#E3AE86',
    hair: '#7A3E2C',
    style: 'long',
    eye: '#3E8A6A',
    shirt: '#E4708A',
    pants: '#4A4F72',
    shoe: '#5A3A3A',
  },
  {
    skin: '#F6D3B3',
    hair: '#2A2230',
    style: 'bun',
    eye: '#6A4A3A',
    shirt: '#F0B53C',
    pants: '#3E5A48',
    shoe: '#3A3030',
  },
];
const sprites = PEOPLE.map((p) => {
  const m = {};
  for (const d of ['down', 'up', 'left', 'right']) m[d] = [0, 1, 2, 3].map((f) => person(p, d, f));
  return m;
});

/* ---------- objects ---------- */
const WOOD = ramp('#B9824E');
function floor(w, h) {
  const plank = ['#D9A86C', '#D2A066', '#DDAE73', '#CF9C61'];
  return draw(w, h, (R) => {
    for (let y = 0; y < h; y += 4) {
      const row = y / 4,
        off = (row * 7) % 16;
      R(0, y, w, 4, plank[row % 4]);
      R(0, y + 3, w, 1, '#B98450');
      for (let x = -off; x < w; x += 24) {
        R(x, y, 1, 3, '#B98450');
        R(x + 1, y, 1, 3, '#E6BC85');
      }
      for (let x = (row * 13) % 11; x < w; x += 11) R(x, y + 1, 2, 1, shade(plank[row % 4], 0.93));
    }
  });
}
function wall(w, th = {}) {
  const trim = ramp(th.trim ?? '#8E7A9A'),
    face = th.face ?? '#EDE3D2',
    lower = th.lower ?? '#E2D3BC',
    base = ramp(th.base ?? WOOD.c);
  return draw(w, 36, (R) => {
    R(0, 0, w, 4, trim.c);
    R(0, 0, w, 1, trim.hi);
    R(0, 3, w, 1, trim.lo);
    R(0, 4, w, 24, face);
    if (th.pattern === 'shoji') {
      // paper panels in a wooden lattice
      for (let x = 0; x < w; x += 6) R(x, 4, 1, 15, th.lattice);
      for (let y = 8; y < 19; y += 5) R(0, y, w, 1, th.lattice);
    } else for (let x = 0; x < w; x += 8) R(x, 4, 1, 24, shade(face, 0.96));
    R(0, 18, w, 1, shade(lower, 0.92));
    R(0, 19, w, 9, lower);
    if (th.pattern === 'stripe') for (let x = 0; x < w; x += 6) R(x, 19, 3, 9, th.stripe);
    else for (let x = 4; x < w; x += 8) R(x, 19, 1, 9, shade(lower, 0.95));
    R(0, 28, w, 5, base.c);
    R(0, 28, w, 1, base.hi);
    R(0, 32, w, 1, base.dk);
    R(0, 33, w, 3, 'rgba(60,40,50,.18)');
  });
}
const windowObj = softOutline(
  draw(28, 18, (R) => {
    R(0, 0, 28, 18, '#F4F1EA');
    R(2, 2, 24, 13, '#9FD3EE');
    R(2, 2, 24, 4, '#BFE4F5');
    R(13, 2, 2, 13, '#F4F1EA');
    R(2, 8, 24, 1, '#F4F1EA');
    R(4, 3, 3, 1, '#E8F7FD');
    R(16, 3, 2, 1, '#E8F7FD');
    R(0, 15, 28, 3, '#D8D1C3');
    R(0, 15, 28, 1, '#FFFFFF');
  }),
);
const desk = softOutline(
  draw(36, 22, (R) => {
    R(0, 0, 36, 12, WOOD.hi);
    R(0, 0, 36, 1, '#E2B585');
    R(0, 11, 36, 1, WOOD.c);
    for (let x = 3; x < 36; x += 9) R(x, 3, 5, 1, shade(WOOD.hi, 0.94));
    R(0, 12, 36, 6, WOOD.c);
    R(0, 17, 36, 1, WOOD.lo);
    R(14, 14, 8, 1, WOOD.dk);
    R(1, 18, 3, 4, WOOD.lo);
    R(32, 18, 3, 4, WOOD.lo);
    R(1, 18, 1, 4, WOOD.c);
  }),
);
const monitor = softOutline(
  draw(16, 15, (R) => {
    R(0, 0, 16, 11, '#3A3D4E');
    R(1, 1, 14, 8, '#4C8FD6');
    R(1, 1, 14, 3, '#6FB0EA');
    R(2, 5, 6, 1, '#D6ECFB');
    R(2, 7, 9, 1, '#A9D3F4');
    R(10, 2, 3, 1, '#D6ECFB');
    R(0, 10, 16, 1, '#2A2C3A');
    R(6, 11, 4, 2, '#5A5D70');
    R(4, 13, 8, 2, '#6A6D80');
    R(4, 13, 8, 1, '#8A8DA0');
  }),
);
const keyboard = softOutline(
  draw(12, 4, (R) => {
    R(0, 0, 12, 4, '#E4E6EE');
    for (let x = 1; x < 11; x += 2) {
      R(x, 1, 1, 1, '#B8BCCB');
      R(x, 2, 1, 1, '#B8BCCB');
    }
  }),
);
const mug = softOutline(
  draw(5, 5, (R) => {
    R(0, 1, 4, 4, '#F4F1EA');
    R(0, 1, 4, 1, '#6B3E2A');
    R(4, 2, 1, 2, '#F4F1EA');
    R(3, 2, 1, 3, '#D8D1C3');
  }),
);
function chair(back, col = '#4E5A78') {
  const fab = ramp(col);
  return softOutline(
    draw(14, 20, (R) => {
      if (back) {
        R(1, 0, 12, 10, fab.c);
        R(1, 0, 12, 1, fab.hi);
        R(2, 1, 1, 8, fab.hi);
        R(11, 1, 2, 9, fab.lo);
      }
      R(0, 9, 14, 5, fab.c);
      R(0, 9, 14, 1, fab.hi);
      R(0, 13, 14, 1, fab.lo);
      R(6, 14, 2, 3, '#3A3D4E');
      R(2, 17, 10, 1, '#3A3D4E');
      R(1, 18, 2, 2, '#2A2C3A');
      R(11, 18, 2, 2, '#2A2C3A');
      R(6, 18, 2, 2, '#2A2C3A');
    }),
  );
}
const plant = softOutline(
  draw(16, 24, (R) => {
    const lf = ramp('#5DAA4E');
    const blob = (x, y, w, h, c) => {
      R(x + 1, y, w - 2, h, c);
      R(x, y + 1, w, h - 2, c);
    };
    blob(3, 0, 6, 7, lf.lo);
    blob(8, 2, 7, 7, lf.c);
    blob(0, 4, 7, 7, lf.c);
    blob(4, 6, 8, 8, lf.hi);
    blob(9, 8, 6, 6, lf.lo);
    R(6, 8, 2, 1, '#A8D98A');
    R(5, 3, 2, 1, lf.c);
    R(10, 4, 2, 1, lf.hi);
    R(7, 13, 2, 3, '#4E7A3A');
    R(3, 15, 10, 2, '#C9653E');
    R(3, 15, 10, 1, '#E08A5E');
    R(4, 17, 8, 7, '#B85A36');
    R(4, 17, 2, 6, '#CC6E46');
    R(10, 17, 2, 7, '#9A4A2C');
  }),
);
const shelf = softOutline(
  draw(30, 38, (R) => {
    R(0, 0, 30, 38, WOOD.c);
    R(0, 0, 30, 2, WOOD.hi);
    R(28, 2, 2, 36, WOOD.lo);
    const books = ['#C8473E', '#3E7CC9', '#C9A24A', '#4F9A5A', '#8A5AB8', '#E4708A', '#3A3F55'];
    for (let s = 0; s < 3; s++) {
      const y = 3 + s * 11;
      R(2, y, 26, 9, '#6E4A30');
      R(2, y + 9, 26, 2, WOOD.hi);
      R(2, y + 10, 26, 1, WOOD.c);
      let x = 3,
        k = s * 3;
      while (x < 26) {
        const bw = 2 + ((k * 5) % 3),
          bh = 6 + ((k * 7) % 3),
          col = books[k % books.length];
        if (x + bw > 27) break;
        if (k % 6 === 5) {
          R(x, y + 7, 5, 2, col);
          R(x, y + 7, 5, 1, shade(col, 1.2));
          x += 6;
          k++;
          continue;
        }
        R(x, y + 9 - bh, bw, bh, col);
        R(x, y + 9 - bh, 1, bh, shade(col, 1.18));
        R(x, y + 10 - bh + 2, bw, 1, shade(col, 0.7));
        x += bw + (k % 4 === 3 ? 1 : 0);
        k++;
      }
    }
  }),
);
function rugOf(a = '#7E5BA6', b = '#E9DCC0', c = '#C9705A') {
  return draw(64, 36, (R) => {
    R(0, 0, 64, 36, a);
    R(2, 2, 60, 32, b);
    R(4, 4, 56, 28, c);
    R(6, 6, 52, 24, b);
    for (let x = 8; x < 56; x += 6) {
      R(x, 8, 3, 3, a);
      R(x + 1, 25, 3, 3, a);
    }
    R(26, 13, 12, 10, c);
    R(28, 15, 8, 6, '#C9A24A');
    R(31, 17, 2, 2, a);
    for (let x = 1; x < 64; x += 3) {
      R(x, 0, 1, 1, '#F4EEDF');
      R(x, 35, 1, 1, '#F4EEDF');
    }
  });
}
function sofaOf(col = '#5FA39A') {
  return softOutline(
    draw(40, 22, (R) => {
      const f = ramp(col);
      R(2, 0, 36, 9, f.c);
      R(2, 0, 36, 2, f.hi);
      R(19, 2, 1, 7, f.lo);
      R(0, 6, 5, 14, f.lo);
      R(35, 6, 5, 14, f.lo);
      R(0, 6, 5, 2, f.c);
      R(35, 6, 5, 2, f.c);
      R(5, 9, 30, 6, f.hi);
      R(5, 9, 30, 1, shade(f.hi, 1.1));
      R(19, 9, 1, 6, f.c);
      R(5, 15, 30, 5, f.c);
      R(5, 19, 30, 1, f.lo);
      R(2, 20, 3, 2, '#4A3A30');
      R(35, 20, 3, 2, '#4A3A30');
      R(8, 4, 7, 5, '#C9A24A');
      R(8, 4, 7, 1, '#F6D88A');
    }),
  );
}

/* ---------- card games: tables, mat, cards and chips ---------- */
const NAVY = '#2E2A44';
const RED = '#B5493F';
/** Paint a pattern of '#' cells. */
function pat(R, x, y, rows, col) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === '#') R(x + i, y + j, 1, 1, col);
  });
}
/** Filled ellipse, row by row. */
function oval(R, cx, cy, rx, ry, col) {
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    R(cx - w, cy + y, w * 2, 1, col);
  }
}
const SUIT = {
  s: ['...#...', '..###..', '.#####.', '#######', '#######', '.#.#.#.', '..###..'],
  h: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  d: ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'],
  c: ['..###..', '..###..', '##.#.##', '#######', '##.#.##', '...#...', '..###..'],
};
const SUIT_S = {
  s: ['.#.', '###', '#.#'],
  h: ['#.#', '###', '.#.'],
  d: ['.#.', '###', '.#.'],
  c: ['.#.', '###', '.#.'],
};
const RANK = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  Q: ['.#.', '#.#', '#.#', '#.#', '.##'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  9: ['###', '#.#', '###', '..#', '###'],
  8: ['###', '#.#', '###', '#.#', '###'],
  7: ['###', '..#', '.#.', '.#.', '.#.'],
};
/** A big playing card (18×24) as shown in the UI. */
function card(rank, suit) {
  const ink = suit === 'h' || suit === 'd' ? RED : NAVY;
  return softOutline(
    draw(18, 24, (R) => {
      R(1, 0, 16, 24, '#EFE9DC');
      R(0, 1, 18, 22, '#EFE9DC');
      R(1, 23, 16, 1, '#DCD3C2');
      R(17, 1, 1, 22, '#E8E0D0');
      pat(R, 2, 2, RANK[rank], ink);
      pat(R, 2, 8, SUIT_S[suit], ink);
      pat(R, 13, 19, [...SUIT_S[suit]].reverse(), ink);
      if ('KQJ'.includes(rank)) {
        // face cards: a gold frame and a little crown over the suit
        R(6, 4, 9, 16, '#E9DDB8');
        R(6, 4, 9, 1, '#BC9845');
        R(6, 19, 9, 1, '#BC9845');
        R(6, 4, 1, 16, '#BC9845');
        R(14, 4, 1, 16, '#BC9845');
        pat(R, 8, 6, ['#.#.#', '#####'], '#BC9845');
        pat(R, 7, 10, SUIT[suit], ink);
      } else pat(R, 6, 9, SUIT[suit], ink);
    }),
  );
}
function cardBack() {
  return softOutline(
    draw(18, 24, (R) => {
      R(1, 0, 16, 24, '#EFE9DC');
      R(0, 1, 18, 22, '#EFE9DC');
      R(2, 2, 14, 20, '#A04A42');
      for (let y = 0; y < 20; y++)
        for (let x = 0; x < 14; x++) if ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0) R(2 + x, 2 + y, 1, 1, '#B86A5C');
      oval(R, 9, 12, 3, 3, '#C9A24A');
      oval(R, 9, 12, 1, 1, '#A04A42');
    }),
  );
}
/** Small cards for the map: face up (white, suit dot) or face down (red). */
function mini(R, x, y, kind) {
  // 6×8 with a dark border: clearly bigger than a map chip (4×2)
  R(x, y, 6, 8, '#3A3450');
  if (kind === 'back') {
    R(x + 1, y + 1, 4, 6, '#C27A6A');
    R(x + 2, y + 2, 2, 4, '#A04A42');
  } else {
    const ink = kind === 'h' || kind === 'd' ? RED : NAVY;
    R(x + 1, y + 1, 4, 6, '#E6DFD0');
    R(x + 1, y + 6, 4, 1, '#CFC6B4');
    R(x + 1, y + 1, 1, 1, ink);
    pat(R, x + 2, y + 3, SUIT_S[kind], ink);
  }
}
const CHIP = { r: '#B5493F', b: '#4A73A8', g: '#4E8F62', k: '#3A3450', y: '#C9A24A' };
/**
 * A tiny flat chip stack for the map: a 5×2 face with rounded top corners and one 1-pixel edge per chip
 * (alternating shade, a cream mark), so a single chip is a flat 5×3 disc, lower than a 5×7 card.
 * Outlined in the chip's own dark tone. (x, y) is the bottom left.
 */
function chips(R, x, y, n, col) {
  const c = ramp(CHIP[col]);
  const px = new Map();
  const put = (i, j, colr) => px.set(`${i},${j}`, [i, j, colr]);
  // a flat 4×2 disc: the face row, then one edge row per chip
  for (let i = 0; i < 4; i++) put(i, 0, i === 1 ? '#EFE9DC' : c.hi);
  for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) put(i, 1 + k, i === 2 - (k % 2) ? '#EFE9DC' : c.lo);
  const oy = y - n;
  for (const [i, j] of px.values())
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      if (!px.has(`${i + di},${j + dj}`)) R(x + i + di, oy + j + dj, 1, 1, c.dk);
  for (const [i, j, colr] of px.values()) R(x + i, oy + j, 1, 1, colr);
}
/** Woven floor mat (เสื่อ) with a red border, for sitting on the floor. */
const mat = draw(60, 38, (R) => {
  R(0, 0, 60, 38, '#A8483E');
  R(1, 1, 58, 36, '#D4B66A');
  R(3, 3, 54, 32, '#C4A35A');
  for (let y = 3; y < 35; y++)
    for (let x = 3; x < 57; x++) if (((x >> 1) + (y >> 1)) % 2 === 0) R(x, y, 1, 1, '#CDAE64');
  R(3, 8, 54, 2, '#4E8F62');
  R(3, 28, 54, 2, '#4E8F62');
  R(3, 9, 54, 1, '#3E7050');
  R(3, 29, 54, 1, '#3E7050');
  for (let x = 1; x < 60; x += 3) {
    R(x, 0, 1, 1, '#F4EEDF');
    R(x, 37, 1, 1, '#F4EEDF');
  }
});
/** Thai triangle cushion (หมอนขวาน) seen from the front. */
const pillow = softOutline(
  draw(16, 14, (R) => {
    for (let y = 0; y < 10; y++) {
      const w = 4 + y;
      R(8 - Math.ceil(w / 2), y, w, 1, y % 3 === 1 ? '#C9A24A' : '#B04A42');
    }
    R(1, 10, 14, 4, '#94403A');
    R(1, 10, 14, 1, '#C9A24A');
    R(1, 12, 14, 1, '#C9A24A');
    R(6, 2, 2, 1, '#D9C07A');
  }),
);
const matSet = draw(64, 44, (R, g) => {
  g.drawImage(mat, 2, 4);
  // cards being dealt on the mat (ป๊อกเด้ง)
  mini(R, 27, 15, 'back');
  mini(R, 13, 19, 'h');
  mini(R, 19, 19, 'd');
  mini(R, 37, 19, 'back');
  mini(R, 43, 19, 'back');
  mini(R, 23, 28, 's');
  mini(R, 29, 28, 'c');
  chips(R, 9, 33, 1, 'r');
  chips(R, 48, 33, 1, 'b');
  chips(R, 35, 30, 2, 'y');
  g.drawImage(pillow, 4, 0);
  g.drawImage(pillow, 44, 0);
});

/* ---------- scene ---------- */
const W = 192,
  H = 144;
const T = {};
const FLOOR = floor(W, H);
function shadow(g, cx, cy, rx, ry) {
  g.fillStyle = 'rgba(70,40,60,.22)';
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry + 0.01)));
    g.fillRect(cx - w, cy + y, w * 2, 1);
  }
}
/* Tables in the Modern Interiors manner: rectangular, a big flat top with striped grain, a dark seam,
   a thin front edge and short stubby legs; muted colours; benches and a rug make a set. */
const TW = ramp('#A8744A');
const SEAM = '#3A3450';
const FELT2 = ramp('#4E8F62');
function grain(R, x, y, w, h) {
  for (let j = 0; j < h; j++) R(x, y + j, w, 1, j % 3 === 0 ? TW.hi : j % 3 === 1 ? TW.c : shade(TW.c, 1.06));
  for (let j = 1; j < h; j += 3) R(x + ((j * 7) % (w - 6)) + 2, y + j, 4, 1, shade(TW.c, 0.94));
}
function leg(R, x, y, h = 3) {
  R(x, y, 3, h, TW.dk);
  R(x, y, 1, h - 1, TW.lo);
}
/** Wooden card table with a green felt inset. */
const pokerTable = softOutline(
  draw(40, 27, (R) => {
    grain(R, 0, 0, 40, 18);
    R(3, 3, 34, 12, FELT2.dk);
    R(4, 4, 32, 10, FELT2.c);
    R(4, 4, 32, 1, FELT2.lo);
    R(4, 5, 1, 9, FELT2.lo);
    R(5, 13, 31, 1, FELT2.hi);
    R(0, 18, 40, 1, SEAM);
    R(0, 19, 40, 3, TW.lo);
    R(0, 19, 40, 1, TW.c);
    R(0, 22, 40, 1, SEAM);
    leg(R, 2, 23, 4);
    leg(R, 35, 23, 4);
    mini(R, 5, 5, 'h');
    mini(R, 11, 5, 's');
    mini(R, 17, 5, 'back');
    mini(R, 23, 5, 'back');
    mini(R, 29, 5, 'back');
  }),
);
/** Table under a green felt cloth that hangs over the front, folds and all. */
const squareTable = softOutline(
  draw(40, 27, (R) => {
    R(0, 0, 40, 17, FELT2.c);
    for (let y = 1; y < 16; y += 4) for (let x = (y >> 2) % 2 ? 2 : 4; x < 40; x += 4) R(x, y, 1, 1, FELT2.hi);
    R(0, 0, 40, 1, FELT2.hi);
    R(0, 17, 40, 1, SEAM);
    R(0, 18, 40, 5, FELT2.lo);
    for (let x = 3; x < 40; x += 6) R(x, 18, 1, 5, FELT2.dk);
    for (let x = 0; x < 40; x += 4) R(x, 23, 2, 1, FELT2.lo);
    leg(R, 3, 24, 3);
    leg(R, 34, 24, 3);
    mini(R, 6, 3, 'd');
    mini(R, 12, 3, 'c');
    mini(R, 19, 2, 'back');
    mini(R, 25, 3, 'back');
    mini(R, 31, 3, 'back');
    chips(R, 10, 15, 1, 'r');
    chips(R, 28, 15, 1, 'y');
  }),
);
/** Long bench: plank top, seam, thin front, stubby legs. */
const bench = softOutline(
  draw(40, 12, (R) => {
    grain(R, 0, 0, 40, 6);
    R(0, 6, 40, 1, SEAM);
    R(0, 7, 40, 2, TW.lo);
    leg(R, 2, 9);
    leg(R, 35, 9);
  }),
);
/** Small square stool for the ends of the table. */
const stool = softOutline(
  draw(12, 12, (R) => {
    grain(R, 0, 0, 12, 6);
    R(0, 6, 12, 1, SEAM);
    R(0, 7, 12, 2, TW.lo);
    leg(R, 0, 9);
    leg(R, 9, 9);
  }),
);
function rugUnder(w, h) {
  return draw(w, h, (R) => {
    R(0, 0, w, h, '#B8963E');
    R(1, 1, w - 2, h - 2, '#A69350');
    R(2, 2, w - 4, 1, '#6F7F8C');
    R(2, h - 3, w - 4, 1, '#6F7F8C');
    R(2, 2, 1, h - 4, '#6F7F8C');
    R(w - 3, 2, 1, h - 4, '#6F7F8C');
    R(4, 4, w - 8, h - 8, '#B09A58');
    R(4, 4, w - 8, 1, '#6F7F8C');
    R(4, h - 5, w - 8, 1, '#6F7F8C');
  });
}
/** A whole card corner: rug, bench behind, the table, a bench in front, stools at the ends. */
function tableSet(table) {
  return draw(68, 58, (_R, g) => {
    g.drawImage(rugUnder(60, 46), 4, 8);
    g.drawImage(bench, 13, 0);
    shadow(g, 34, 38, 20, 1);
    g.drawImage(table, 13, 11);
    g.drawImage(stool, 0, 22);
    g.drawImage(stool, 54, 22);
    g.drawImage(bench, 13, 44);
  });
}
const pokerSet = tableSet(pokerTable);
const clothSet = tableSet(squareTable);

/* ---------- stretchable tables: fixed corner posts, edges and plank top that stretch to any size ---------- */
const SKINS = {
  grey: { top: '#6C6D8C', post: '#7A7B9A' },
  wood: { top: '#A8744A', post: '#B5825A' },
  dark: { top: '#6A4A3A', post: '#7A5844' },
};
/**
 * A table w×h pixels. Like an autotile: the 5×5 corner posts never stretch, the edges and the plank top
 * repeat to fill the rest. `felt` lays a green inset into the top (for card games).
 */
function stretchTable(w, h, skin = 'grey', felt = false) {
  const k = SKINS[skin];
  const t = ramp(k.top),
    p = ramp(k.post);
  let seed = w * 131 + h * 17 + skin.length;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const top = h - 7; // rows of top surface; the last 7 are the front: apron and legs
  return softOutline(
    draw(w, h, (R) => {
      // plank top: a lighter stripe every 3 rows, with darker grain dashes here and there
      for (let y = 0; y < top; y++) R(0, y, w, 1, y % 3 === 2 ? t.lo : y % 3 === 0 ? shade(t.c, 1.05) : t.c);
      for (let y = 1; y < top; y += 3) {
        for (let x = 0; x < w; x += 6 + Math.floor(rnd() * 8)) {
          const len = 2 + Math.floor(rnd() * 6);
          if (rnd() < 0.55) R(x, y, Math.min(len, w - x), 1, rnd() < 0.5 ? t.dk : shade(t.c, 0.9));
        }
      }
      R(0, 0, w, 1, t.hi);
      if (felt) {
        const f = ramp('#4E8F62');
        R(6, 4, w - 12, top - 8, f.dk);
        R(7, 5, w - 14, top - 10, f.c);
        R(7, 5, w - 14, 1, f.lo);
        R(7, top - 6, w - 14, 1, f.hi);
      }
      // corner posts on the top (fixed size, both back corners and both front corners)
      for (const x of [0, w - 5]) {
        for (const y of [0, top - 5]) {
          R(x, y, 5, 4, p.c);
          R(x, y, 5, 1, p.hi);
          R(x, y + 4, 5, 1, SEAM);
        }
      }
      // front: a seam, the apron between the legs, and open space under it
      R(5, top, w - 10, 1, SEAM);
      R(5, top + 1, w - 10, 2, t.lo);
      for (let x = 7; x < w - 7; x += 5 + Math.floor(rnd() * 4)) R(x, top + 1, 2, 1, t.dk);
      R(5, top + 3, w - 10, 1, SEAM);
      // legs: the front posts carry on down to the floor
      for (const x of [0, w - 5]) {
        R(x, top, 5, 7, p.lo);
        R(x, top, 5, 1, SEAM);
        R(x + 1, top + 1, 1, 5, p.c);
        R(x, top + 6, 5, 1, p.dk);
      }
    }),
  );
}

// props sorted by their base (feet) y together with people
const PROPS = [
  { y: 39, draw: (g) => g.drawImage(shelf, 10, 2) },
  { y: 39, draw: (g) => g.drawImage(shelf, 41, 2) },
  {
    y: 44,
    draw: (g) => {
      shadow(g, 168, 44, 7, 2);
      g.drawImage(plant, 160, 20);
    },
  },
  {
    y: 74,
    draw: (g) => {
      shadow(g, 86, 74, 19, 3);
      g.drawImage(desk, 67, 52);
      g.drawImage(monitor, 77, 41);
      g.drawImage(keyboard, 79, 56);
      g.drawImage(mug, 96, 53);
    },
  },
  {
    y: 92,
    draw: (g) => {
      shadow(g, 86, 92, 7, 2);
      g.drawImage(T.chair, 79, 72);
    },
  },
  { y: 96, draw: (g) => g.drawImage(T.set, 118, 40) },
  {
    y: 132,
    draw: (g) => {
      shadow(g, 148, 132, 21, 3);
      g.drawImage(T.sofa, 127, 110);
    },
  },
  {
    y: 134,
    draw: (g) => {
      shadow(g, 16, 134, 7, 2);
      g.drawImage(plant, 8, 110);
    },
  },
];
const PATH = [
  [40, 72],
  [40, 104],
  [112, 104],
  [112, 46],
  [40, 46],
];
const walkers = [
  { who: 0, i: 0, x: 40, y: 70, t: 0 },
  { who: 1, i: 2, x: 112, y: 104, t: 0 },
];

const cv = document.getElementById('scene');
const g = cv.getContext('2d');
g.imageSmoothingEnabled = false;
function tick(t) {
  g.setTransform(4, 0, 0, 4, 0, 0);
  g.drawImage(T.floor, 0, 0);
  g.drawImage(T.wall, 0, 0);
  g.drawImage(windowObj, 86, 6);
  g.drawImage(windowObj, 120, 6);
  g.drawImage(T.rug, 64, 96);
  const things = [...PROPS];
  for (const w of walkers) {
    const [tx, ty] = PATH[(w.i + 1) % PATH.length];
    const dx = Math.sign(tx - w.x),
      dy = Math.sign(ty - w.y);
    w.x += dx * 0.5;
    w.y += dy * 0.5;
    if (w.x === tx && w.y === ty) w.i = (w.i + 1) % PATH.length;
    w.dir = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down';
    const frame = Math.floor(t / 140) % 4;
    things.push({
      y: w.y,
      draw: (gg) => {
        shadow(gg, Math.round(w.x), Math.round(w.y), 5, 1);
        gg.drawImage(sprites[w.who][w.dir][frame], Math.round(w.x) - 9, Math.round(w.y) - 27);
      },
    });
  }
  for (const o of things.sort((a, b) => a.y - b.y)) o.draw(g);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* ---------- sheet: every direction and frame, plus the current look for comparison ---------- */
const sheet = document.getElementById('sheet');
const sg = sheet.getContext('2d');
sg.imageSmoothingEnabled = false;
sg.scale(4, 4);
sg.fillStyle = '#F3EBDD';
sg.fillRect(0, 0, 200, 120);
sprites.forEach((m, row) => {
  ['down', 'left', 'right', 'up'].forEach((d, di) => {
    shadow(sg, 12 + di * 22, 34 + row * 38, 5, 1);
    sg.drawImage(m[d][0], 3 + di * 22, 7 + row * 38);
  });
});
const anim = document.getElementById('anim');
const ag = anim.getContext('2d');
ag.imageSmoothingEnabled = false;
function animTick(t) {
  ag.setTransform(6, 0, 0, 6, 0, 0);
  ag.fillStyle = '#F3EBDD';
  ag.fillRect(0, 0, 120, 40);
  const f = Math.floor(t / 140) % 4;
  ['down', 'left', 'right', 'up'].forEach((d, i) => {
    shadow(ag, 12 + i * 22, 33, 5, 1);
    ag.drawImage(sprites[0][d][f], 3 + i * 22, 6);
  });
  requestAnimationFrame(animTick);
}
requestAnimationFrame(animTick);
const cmp = document.getElementById('cmp');
const cg = cmp.getContext('2d');
cg.imageSmoothingEnabled = false;
cg.scale(6, 6);
cg.fillStyle = '#F3EBDD';
cg.fillRect(0, 0, 60, 40);
cg.drawImage(oldSprite('me', 'down', 0, false), 5, 9);
cg.drawImage(sprites[0].down[0], 32, 6);

/* ---------- card set sheet ---------- */
const cs = document.getElementById('cards');
const cgs = cs.getContext('2d');
cgs.imageSmoothingEnabled = false;
cgs.scale(4, 4);
cgs.fillStyle = '#D9A86C';
cgs.fillRect(0, 0, 240, 150);
cgs.drawImage(FLOOR, 0, 0, 192, 144, 0, 0, 240, 150);
cgs.drawImage(pokerSet, 4, 2);
cgs.drawImage(clothSet, 78, 2);
cgs.drawImage(matSet, 150, 6);
const HAND = [
  ['A', 's'],
  ['K', 'h'],
  ['Q', 'd'],
  ['J', 'c'],
  ['9', 'h'],
  ['8', 's'],
  ['7', 'd'],
];
HAND.forEach(([r, s], i) => {
  cgs.drawImage(card(r, s), 6 + i * 22, 70);
});
cgs.drawImage(cardBack(), 6 + 7 * 22, 70);
cgs.drawImage(cardBack(), 9 + 7 * 22, 68);
/**
 * A stack of wide flat chips. `cols` lists the chips from the top down ('r','b','g','k','y'), so a stack can
 * mix colours. The top chip shows its face: a wide oval with white edge marks and a darker inlay ring;
 * every chip shows a thin edge with colour blocks alternating with cream, offset chip to chip.
 */
function chipStack(cols) {
  const n = cols.length;
  const CW = 16;
  const CREAM = ramp('#EFE9DC');
  const face = ramp(CHIP[cols[0]]);
  // an oval 16 wide and 7 tall; every column knows where the oval's top and bottom are
  const cy = 3;
  const half = (x, rx, ry) => {
    const d = (x + 0.5 - CW / 2) / rx;
    return Math.abs(d) >= 1 ? -1 : ry * Math.sqrt(1 - d * d);
  };
  const topOf = (x) => Math.round(cy - half(x, 8, 3.5));
  const botOf = (x) => Math.round(cy + half(x, 8, 3.5));
  return softOutline(
    draw(CW, 8 + n * 3, (R) => {
      // edges follow the curve of the oval's front, bottom chip first
      for (let k = n - 1; k >= 0; k--) {
        const c = ramp(CHIP[cols[k]]);
        for (let x = 0; x < CW; x++) {
          const y = botOf(x) + 1 + k * 3;
          const white = Math.floor((x + (k % 2) * 2) / 3) % 2 === 1;
          R(x, y, 1, 1, white ? CREAM.c : c.c);
          R(x, y + 1, 1, 1, white ? CREAM.lo : c.lo);
          if (x > 0 && x < CW - 1) R(x, y + 2, 1, 1, c.dk);
        }
      }
      // the round face of the top chip
      for (let x = 0; x < CW; x++) R(x, topOf(x), 1, botOf(x) - topOf(x) + 1, face.c);
      for (const x of [5, 6, 9, 10]) R(x, topOf(x), 1, 1, CREAM.c);
      for (const x of [3, 4, 11, 12]) R(x, botOf(x), 1, 1, CREAM.c);
      R(0, cy - 1, 1, 2, CREAM.c);
      R(CW - 1, cy - 1, 1, 2, CREAM.c);
      // inlay: a darker ring and a light centre
      for (let x = 3; x < CW - 3; x++) {
        const h = half(x, 5, 2);
        if (h < 0) continue;
        const t = Math.round(cy - h),
          bt = Math.round(cy + h);
        R(x, t, 1, bt - t + 1, face.dk);
        if (bt - t >= 2) R(x, t + 1, 1, bt - t - 1, face.hi);
      }
      R(7, cy - 1, 2, 1, CREAM.c);
    }),
  );
}
// single chips lying flat, one of each colour
['r', 'b', 'g', 'k', 'y'].forEach((c, i) => {
  cgs.drawImage(chipStack([c]), 6 + i * 20, 104);
});
// stacks of one colour
[
  ['r', 3],
  ['b', 5],
  ['y', 4],
].forEach(([c, n], i) => {
  const st = chipStack(Array(n).fill(c));
  cgs.drawImage(st, 6 + i * 20, 146 - st.height);
});
// a pile of mixed stacks, back to front
{
  const pile = [
    [['b', 'b', 'y', 'r', 'y'], 112, 140],
    [['y', 'r', 'y', 'r', 'y', 'r', 'y'], 126, 136],
    [['r', 'y', 'r', 'g', 'g', 'g'], 140, 140],
    [['b', 'b', 'b'], 104, 148],
    [['r', 'y', 'k'], 122, 149],
  ];
  for (const [cols, x, bottom] of pile) {
    const st = chipStack(cols);
    cgs.drawImage(st, x, bottom - st.height);
  }
}

/* ---------- stretchable table sheet ---------- */
{
  const st = document.getElementById('stretch');
  const sg2 = st.getContext('2d');
  sg2.imageSmoothingEnabled = false;
  sg2.scale(4, 4);
  sg2.drawImage(FLOOR, 0, 0, 192, 144, 0, 0, 240, 180);
  const put = (c, x, y) => {
    shadow(sg2, x + c.width / 2, y + c.height - 1, c.width / 2 - 2, 1);
    sg2.drawImage(c, x, y);
  };
  put(stretchTable(32, 28, 'grey'), 6, 6);
  put(stretchTable(64, 28, 'grey'), 46, 6);
  put(stretchTable(112, 24, 'wood'), 118, 6);
  put(stretchTable(48, 44, 'wood'), 6, 44);
  const card = stretchTable(80, 44, 'dark', true);
  put(card, 62, 44);
  // cards on the felt of the card table
  sg2.save();
  sg2.translate(62 + 1 + 14, 44 + 1 + 10);
  const Rm = (x, y, w, h, col) => {
    sg2.fillStyle = col;
    sg2.fillRect(x, y, w, h);
  };
  mini(Rm, 4, 4, 'h');
  mini(Rm, 10, 4, 's');
  mini(Rm, 22, 4, 'back');
  mini(Rm, 36, 4, 'back');
  mini(Rm, 42, 4, 'back');
  chips(Rm, 10, 18, 1, 'r');
  chips(Rm, 38, 18, 2, 'y');
  sg2.restore();
  put(stretchTable(24, 60, 'grey'), 156, 44);
  put(stretchTable(40, 40, 'dark'), 190, 44);
  put(stretchTable(96, 32, 'grey', true), 6, 104);
  put(stretchTable(56, 28, 'wood', true), 110, 104);
}

/* ---------- colour themes for the room ---------- */
function floorOf(kind, w, h) {
  if (kind === 'wood') return floor(w, h);
  return draw(w, h, (R) => {
    if (kind === 'tatami') {
      // 32×16 mats in a running bond, woven rush, dark cloth edges on the long sides
      for (let row = 0; row * 16 < h; row++) {
        for (let x = row % 2 ? -16 : 0; x < w; x += 32) {
          const y = row * 16;
          R(x, y, 32, 16, '#C8B98A');
          for (let j = 1; j < 14; j += 2) R(x + 1, y + 1 + j, 30, 1, '#BCAC7C');
          R(x, y, 32, 1, '#4A4F4F');
          R(x, y + 15, 32, 1, '#4A4F4F');
          R(x, y, 1, 16, '#A8996C');
          R(x + 1, y + 1, 30, 1, '#D4C79A');
        }
      }
    } else if (kind === 'tile') {
      for (let y = 0; y < h; y += 16)
        for (let x = 0; x < w; x += 16) {
          R(x, y, 16, 16, '#C9CBD3');
          R(x + 1, y + 1, 14, 1, '#D6D8DF');
          R(x + 1, y + 1, 1, 14, '#D2D4DB');
          R(x, y + 15, 16, 1, '#B2B5C0');
          R(x + 15, y, 1, 16, '#B2B5C0');
        }
    } else if (kind === 'checker') {
      for (let y = 0; y < h; y += 8)
        for (let x = 0; x < w; x += 8) {
          const on = ((x + y) >> 3) % 2;
          R(x, y, 8, 8, on ? '#E8A3B8' : '#F3E6CF');
          R(x, y + 7, 8, 1, on ? '#D990A6' : '#E6D6BB');
        }
    } else {
      // office carpet: olive with a fine fleck
      R(0, 0, w, h, '#5A5C4E');
      let s2 = 7;
      for (let i = 0; i < (w * h) / 6; i++) {
        s2 = (s2 * 1103515245 + 12345) & 0x7fffffff;
        const x = s2 % w,
          y = (s2 >> 8) % h;
        R(x, y, 1, 1, i % 2 ? '#646657' : '#515346');
      }
    }
  });
}
const THEMES = {
  default: {
    name: 'เดิม',
    floor: 'wood',
    wall: {},
    rug: ['#7E5BA6', '#E9DCC0', '#C9705A'],
    sofa: '#5FA39A',
    chair: '#4E5A78',
    table: 'dark',
  },
  japan: {
    name: 'บ้านญี่ปุ่น',
    floor: 'tatami',
    wall: { trim: '#4A4F4F', face: '#E6E1CF', lower: '#C98A3E', base: '#8A5A2E', pattern: 'shoji', lattice: '#C98A3E' },
    rug: ['#4A4F4F', '#E6E1CF', '#B5493F'],
    sofa: '#4F8A3A',
    chair: '#4A4F4F',
    table: 'honey',
  },
  shop: {
    name: 'ร้านของที่ระลึก',
    floor: 'tile',
    wall: { trim: '#9A98B0', face: '#F2F2F5', lower: '#DCDAE6', base: '#9A98B0' },
    rug: ['#7F9CC9', '#EDEDF3', '#7FA86A'],
    sofa: '#7F9CC9',
    chair: '#9A98B0',
    table: 'lav',
  },
  ice: {
    name: 'ร้านไอศกรีม',
    floor: 'checker',
    wall: { trim: '#3E7274', face: '#4E8E90', lower: '#F3E6CF', base: '#E8A3B8', pattern: 'stripe', stripe: '#E8A3B8' },
    rug: ['#E8A3B8', '#FFF4DC', '#D9A25A'],
    sofa: '#E8A3B8',
    chair: '#4E8E90',
    table: 'cone',
  },
  office: {
    name: 'ออฟฟิศ',
    floor: 'carpet',
    wall: { trim: '#8A8C96', face: '#EEEEF0', lower: '#DADBE0', base: '#8A8C96' },
    rug: ['#3B5FC0', '#C9CBD3', '#5A5C4E'],
    sofa: '#3B5FC0',
    chair: '#3B5FC0',
    table: 'grey',
  },
};
SKINS.honey = { top: '#C98A3E', post: '#D29A52' };
SKINS.lav = { top: '#B4B3C8', post: '#C2C1D4' };
SKINS.cone = { top: '#D9A25A', post: '#E2B06A' };
function applyTheme(id) {
  const th = THEMES[id];
  T.floor = floorOf(th.floor, W, H);
  T.wall = wall(W, th.wall);
  T.rug = rugOf(...th.rug);
  T.sofa = sofaOf(th.sofa);
  T.chair = chair(true, th.chair);
  T.set = tableSet(stretchTable(40, 27, th.table, true));
  {
    const sg = T.set.getContext('2d');
    const R = (x, y, w, h, col) => {
      sg.fillStyle = col;
      sg.fillRect(x, y, w, h);
    };
    mini(R, 22, 18, 'h');
    mini(R, 28, 18, 's');
    mini(R, 35, 18, 'back');
    chips(R, 42, 25, 1, 'r');
    chips(R, 42, 21, 1, 'y');
  }
  for (const b of document.querySelectorAll('#themes button'))
    b.setAttribute('aria-pressed', String(b.dataset.theme === id));
}
const bar = document.getElementById('themes');
for (const [id, th] of Object.entries(THEMES)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.theme = id;
  b.textContent = th.name;
  b.addEventListener('click', () => applyTheme(id));
  bar.append(b);
}
applyTheme('default');

/* ---------- dealing: the dealer slides one card at a time around the table, two rounds.
   The bottom seat is you: once everything is dealt you pick up and turn your cards over one by one
   (lift, turn with perspective and shading, settle) and can read them: rank, suit and your pokdeng score. */
{
  const dc = document.getElementById('deal');
  const dg = dc.getContext('2d');
  dg.imageSmoothingEnabled = false;
  const info = document.getElementById('dealInfo');
  const table = stretchTable(182, 122, 'dark', true);
  // the detailed cards: 18×24 plus their outline
  const CWD = 20,
    CHT = 26;
  const SYM = { h: '♥', d: '♦', s: '♠', c: '♣' };
  const BACK = cardBack();
  const faceCache = {};
  const FACE = (rank, suit) => {
    faceCache[rank + suit] ??= card(rank, suit);
    return faceCache[rank + suit];
  };
  const TX = 4,
    TY = 3; // where the table sits
  const DECK = [84, 50];
  // other players' two cards lie overlapped; yours sit apart so you can read both
  const SEATS = {
    left: [
      [18, 50],
      [25, 52],
    ],
    top: [
      [80, 12],
      [87, 14],
    ],
    right: [
      [143, 50],
      [150, 52],
    ],
    me: [
      [71, 86],
      [97, 86],
    ],
  };
  const ORDER = ['left', 'top', 'right', 'me'];
  const DEALS = [...ORDER, ...ORDER].map((seat, i) => ({ seat, slot: i < 4 ? 0 : 1 }));
  const SLIDE = 450,
    PER = 560,
    DEALT = DEALS.length * PER,
    TURN = 950,
    FLIP_AT = [DEALT + 300, DEALT + 300 + TURN + 150],
    CYCLE = FLIP_AT[1] + TURN + 3200;
  const RANKS = ['A', 'K', 'Q', 'J', '9', '8', '7'];
  const SUITS = ['h', 'd', 's', 'c'];
  const pts = (r) => (r === 'A' ? 1 : 'KQJ'.includes(r) ? 0 : Number(r));
  let handOf = -1,
    hand = [];
  const ease = (p) => 1 - (1 - p) ** 2.4;
  function shadowCard(x, y, w, h, a = 0.35) {
    dg.fillStyle = `rgba(20,35,25,${a})`;
    dg.fillRect(x + 1, y + 1, w, h);
  }
  /**
   * A card turning over, drawn with a canvas transform so it moves smoothly between pixels: it rises and
   * grows a touch, turns about its vertical axis (eased at both ends), leans a little for perspective,
   * dims while edge-on, and settles back on the felt.
   */
  function turning(front, x, y, f) {
    const lift = Math.sin(Math.PI * f);
    const u = Math.min(1, Math.max(0, (f - 0.08) / 0.84));
    const ang = ((1 - Math.cos(Math.PI * u)) / 2) * Math.PI;
    const cos = Math.cos(ang),
      sin = Math.sin(ang);
    const sx = Math.max(0.04, Math.abs(cos)) * (1 + 0.08 * lift);
    const sy = 1 + 0.08 * lift + 0.05 * sin;
    const cx = x + CWD / 2,
      cy = y + CHT / 2 - 6 * lift;
    const sw = CWD * Math.max(0.2, Math.abs(cos));
    shadowCard(cx - sw / 2 + 2 * lift, y + 2 * lift, sw, CHT, 0.22 + 0.12 * lift);
    dg.save();
    dg.translate(cx, cy);
    dg.transform(sx, (cos > 0 ? -1 : 1) * 0.1 * sin, 0, sy, 0, 0);
    dg.filter = `brightness(${1 - 0.3 * sin})`;
    dg.drawImage(cos > 0 ? BACK : front, -CWD / 2, -CHT / 2);
    dg.restore();
  }
  function frame(now) {
    const n = Math.floor(now / CYCLE),
      t = now % CYCLE;
    if (n !== handOf) {
      handOf = n;
      let seed = (n + 3) * 2654435761;
      const rnd = (m) => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed % m;
      };
      hand = [0, 1].map(() => [RANKS[rnd(RANKS.length)], SUITS[rnd(4)]]);
      if (info) info.textContent = 'แจกไพ่…';
    }
    dg.setTransform(4, 0, 0, 4, 0, 0);
    dg.fillStyle = '#3D3D52';
    dg.fillRect(0, 0, 190, 130);
    dg.drawImage(table, TX, TY);
    // the deck: a second card peeking out lower-left, like a squared-up pile
    shadowCard(DECK[0] - 3, DECK[1] + 3, CWD, CHT);
    dg.drawImage(BACK, DECK[0] - 3, DECK[1] + 3);
    dg.drawImage(BACK, DECK[0], DECK[1]);
    const flying = [];
    DEALS.forEach((d, i) => {
      const start = i * PER;
      if (t < start) return;
      const [tx, ty] = SEATS[d.seat][d.slot];
      const p = Math.min(1, (t - start) / SLIDE);
      const e = ease(p);
      const x = DECK[0] + (tx - DECK[0]) * e,
        y = DECK[1] + (ty - DECK[1]) * e;
      if (d.seat === 'me' && t >= FLIP_AT[d.slot]) {
        const f = Math.min(1, (t - FLIP_AT[d.slot]) / TURN);
        const front = FACE(...hand[d.slot]);
        if (f < 1) flying.push(() => turning(front, tx, ty, f));
        else {
          shadowCard(tx, ty, CWD, CHT);
          dg.drawImage(front, tx, ty);
        }
        return;
      }
      shadowCard(x, y, CWD, CHT);
      dg.drawImage(BACK, x, y);
    });
    // a card in the air is drawn last so it passes over the others
    for (const f of flying) f();
    if (info && t >= FLIP_AT[1] + TURN && !info.dataset.done) {
      const total = (pts(hand[0][0]) + pts(hand[1][0])) % 10;
      const pok = total >= 8 ? ` · ป๊อก ${total}!` : '';
      const deng = hand[0][1] === hand[1][1] || hand[0][0] === hand[1][0] ? ' · สองเด้ง' : '';
      info.textContent = `ไพ่ของคุณ: ${hand[0][0]}${SYM[hand[0][1]]}  ${hand[1][0]}${SYM[hand[1][1]]}  =  ${total} แต้ม${pok}${deng}`;
      info.dataset.done = '1';
    }
    if (info && t < FLIP_AT[1] + TURN) delete info.dataset.done;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* ---------- dealing (earlier version, kept): players around the table, cards fly in an arc, then all reveal ---------- */
{
  const dc = document.getElementById('dealPlayers');
  const dg = dc.getContext('2d');
  dg.imageSmoothingEnabled = false;
  const R = (x, y, w, h, col) => {
    dg.fillStyle = col;
    dg.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const table = stretchTable(88, 52, 'dark', true);
  const fourth = {
    skin: '#C98F66',
    hair: '#1A1414',
    style: 'short',
    eye: '#3A2A22',
    shirt: '#5FA39A',
    pants: '#3A3F55',
    shoe: '#3A3030',
  };
  const look = (who, dir) => (who === 3 ? person(fourth, dir, 0) : sprites[who][dir][0]);
  const DECK = [67, 60];
  const SEATS = {
    left: {
      cards: [
        [36, 60],
        [43, 60],
      ],
      img: look(1, 'right'),
      at: [8, 50],
      back: false,
    },
    top: {
      cards: [
        [60, 48],
        [67, 48],
      ],
      img: look(2, 'down'),
      at: [61, 14],
      back: true,
    },
    right: {
      cards: [
        [90, 60],
        [97, 60],
      ],
      img: look(0, 'left'),
      at: [114, 50],
      back: false,
    },
    bottom: {
      cards: [
        [60, 72],
        [67, 72],
      ],
      img: look(3, 'up'),
      at: [61, 82],
      back: false,
    },
  };
  const ORDER = ['left', 'top', 'right', 'bottom'];
  const DEALS = [...ORDER, ...ORDER].map((seat, i) => ({ seat, slot: i < 4 ? 0 : 1 }));
  const FACES = { left: ['h', 's'], top: ['d', 'd'], right: ['c', 'h'], bottom: ['s', 'c'] };
  const FLY = 380,
    PER = 520,
    DEALT = DEALS.length * PER,
    HOLD = 900,
    SHOW = 1700,
    CYCLE = DEALT + HOLD + SHOW;
  const ease = (p) => 1 - (1 - p) ** 3;
  function frame(now) {
    const t = now % CYCLE;
    const reveal = t > DEALT + HOLD;
    dg.setTransform(5, 0, 0, 5, 0, 0);
    dg.drawImage(FLOOR, 0, 0, 140, 116, 0, 0, 140, 116);
    for (const s of Object.values(SEATS)) if (s.back) dg.drawImage(s.img, s.at[0], s.at[1]);
    shadow(dg, 70, 92, 40, 2);
    dg.drawImage(table, 26, 40);
    mini(R, DECK[0], DECK[1], 'back');
    R(DECK[0], DECK[1] + 8, 6, 1, '#E6DFD0');
    R(DECK[0], DECK[1] + 9, 6, 1, '#CFC6B4');
    R(DECK[0], DECK[1] + 10, 6, 1, '#3A3450');
    for (let i = 0; i < DEALS.length; i++) {
      const d = DEALS[i];
      const start = i * PER;
      if (t < start) continue;
      const [tx, ty] = SEATS[d.seat].cards[d.slot];
      const p = Math.min(1, (t - start) / FLY);
      if (p < 1) {
        const e = ease(p);
        const x = DECK[0] + (tx - DECK[0]) * e;
        const y = DECK[1] + (ty - DECK[1]) * e - Math.sin(Math.PI * p) * 6;
        shadow(dg, Math.round(x + 3), Math.round(DECK[1] + (ty - DECK[1]) * e + 8), 3, 1);
        mini(R, x, y, 'back');
      } else mini(R, tx, ty, reveal ? FACES[d.seat][d.slot] : 'back');
    }
    for (const s of Object.values(SEATS)) if (!s.back) dg.drawImage(s.img, s.at[0], s.at[1]);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* ---------- cutting the deck: pick the cut on the deck itself (or with the slider), knock, or reshuffle ---------- */
{
  const cv2 = document.getElementById('cut');
  const g = cv2.getContext('2d');
  g.imageSmoothingEnabled = false;
  const BACK = cardBack(); // 20×26 with outline
  const W2 = 160,
    H2 = 90;
  const felt = stretchTable(W2 - 8, H2 - 6, 'dark', true);
  const CX = 70,
    BASE = 66; // the deck's bottom edge
  const thick = (n) => Math.max(1, Math.round(n / 2)); // 52 cards = 26px of edges, so a cut shows clearly
  /** A pile of n cards, bottom edge at y: card edges seen from the side, the top card's back on top. */
  function pile(x, y, n, tilt = 0, glow = false) {
    if (n <= 0) return;
    const t = thick(n);
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(20,35,25,.3)';
    g.fillRect(-8, -1, 21, 3);
    for (let i = 0; i < t; i++) {
      g.fillStyle = i % 2 ? '#D8D1C3' : '#EFE9DC';
      g.fillRect(-9, -1 - i, 18, 1);
    }
    g.fillStyle = '#3A3450';
    g.fillRect(-10, -t, 1, t);
    g.fillRect(9, -t, 1, t);
    g.fillRect(-9, 0, 18, 1);
    g.rotate(tilt);
    g.drawImage(BACK, -10, -t - 26 + 1);
    if (glow) {
      g.fillStyle = 'rgba(255,236,170,.25)';
      g.fillRect(-9, -t - 24, 18, 24);
    }
    g.restore();
  }
  const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
  const seg = (t, a, b) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
  let act = null; // { kind, at, n }
  let cutAt = 28;
  let hover = null; // 'edge' | 'top' | null
  const label = document.getElementById('cutLabel');
  const slider = document.getElementById('cutRange');
  const cutBtn = document.getElementById('cutGo');
  const setCut = (n) => {
    cutAt = Math.max(1, Math.min(51, n));
    if (slider) slider.value = String(cutAt);
    if (cutBtn) cutBtn.textContent = `ตัดที่ใบ ${cutAt}`;
  };
  slider?.addEventListener('input', () => setCut(Number(slider.value)));
  const startCut = () => {
    act = { kind: 'cut', at: performance.now(), n: cutAt };
  };
  cutBtn?.addEventListener('click', startCut);
  // gestures on the deck itself: the card edges pick the cut (higher = fewer cards) and a click cuts there;
  // a click on the top card knocks (no cut); dragging the deck sideways splits it for a reshuffle
  const world = (e) => {
    const r = cv2.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W2, ((e.clientY - r.top) / r.height) * H2];
  };
  const edgeTop = BASE - thick(52);
  const deckTop = edgeTop - 25;
  const zone = (x, y) => {
    if (Math.abs(x - CX) > 12) return null;
    if (y >= edgeTop - 1 && y <= BASE + 2) return 'edge';
    if (y >= deckTop - 2 && y < edgeTop - 1) return 'top';
    return null;
  };
  const busy = () => act && performance.now() - act.at < DUR[act.kind];
  let drag = null; // { x0, dx }
  cv2.addEventListener('pointerdown', (e) => {
    if (busy()) return;
    const [x, y] = world(e);
    if (!zone(x, y)) return;
    drag = { x0: x, dx: 0 };
    cv2.setPointerCapture(e.pointerId);
  });
  cv2.addEventListener('pointermove', (e) => {
    if (busy()) return;
    const [x, y] = world(e);
    if (drag) {
      drag.dx = x - drag.x0;
      if (Math.abs(drag.dx) > 16) {
        drag = null;
        hover = null;
        act = { kind: 'shuffle', at: performance.now() };
      }
      return;
    }
    hover = zone(x, y);
    cv2.style.cursor = hover ? 'grab' : 'default';
    if (hover === 'edge') setCut(Math.round(((y - edgeTop) / (BASE - edgeTop)) * 52));
  });
  cv2.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const moved = Math.abs(drag.dx);
    drag = null;
    if (moved > 3) return;
    const [x, y] = world(e);
    const z = zone(x, y);
    if (z === 'edge') startCut();
    else if (z === 'top') act = { kind: 'knock', at: performance.now() };
    hover = null;
  });
  cv2.addEventListener('pointerleave', () => {
    if (!drag) hover = null;
  });
  document.getElementById('cutKnock')?.addEventListener('click', () => {
    act = { kind: 'knock', at: performance.now() };
  });
  document.getElementById('cutShuffle')?.addEventListener('click', () => {
    act = { kind: 'shuffle', at: performance.now() };
  });
  const DUR = { cut: 1900, knock: 900, shuffle: 2600 };
  function card(x, y, a) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = 'rgba(20,35,25,.3)';
    g.fillRect(-8, -11, 20, 26);
    g.drawImage(BACK, -10, -13);
    g.restore();
  }
  /** While the pointer is on the deck: arrows either side and a line under it, so people find the drag. */
  function dragHint(now) {
    const nudge = Math.round(Math.sin(now / 180) * 1.5);
    g.fillStyle = 'rgba(244,238,223,.85)';
    for (const side of [-1, 1]) {
      const x = CX + side * (17 + nudge);
      const y = BASE - 22;
      // a small pixel arrow pointing away from the deck
      for (let i = 0; i < 4; i++) g.fillRect(x + side * i, y - 3 + i, 1, 7 - i * 2);
      g.fillRect(side > 0 ? x - 4 : x + 1, y - 1, 4, 3);
    }
    g.font = '6px "Pixelify Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText('ลากเพื่อสับ', CX, BASE + 9);
    g.textAlign = 'start';
  }
  function frame(now) {
    g.setTransform(4, 0, 0, 4, 0, 0);
    g.fillStyle = '#3D3D52';
    g.fillRect(0, 0, W2, H2);
    g.drawImage(felt, 3, 2);
    const t = act ? (now - act.at) / DUR[act.kind] : 1;
    if (!act || t >= 1) {
      if (hover && !drag) dragHint(now);
      if (drag && Math.abs(drag.dx) > 1) {
        // dragging: the deck comes apart into two halves, ready to riffle
        const d = Math.min(16, Math.abs(drag.dx));
        pile(CX - d, BASE - d / 4, 26);
        pile(CX + d, BASE - d / 4, 26);
        if (label) label.textContent = 'ลากต่ออีกนิดเพื่อสับใหม่';
      } else if (hover === 'top') {
        pile(CX, BASE - 3, 52);
        g.fillStyle = '#F4EEDF';
        g.font = '6px "Pixelify Sans", sans-serif';
        g.fillText('เคาะ', CX + 14, edgeTop - 14);
        if (label) label.textContent = 'คลิกที่ไพ่ใบบนเพื่อเคาะ (ไม่ตัด) · ลากกองไปข้าง ๆ เพื่อสับใหม่';
      } else if (hover === 'edge') {
        // preview: the part above the pointer is lifted off a little
        const rest = 52 - cutAt;
        pile(CX, BASE, rest);
        pile(CX, BASE - thick(rest) - 9, cutAt);
        g.fillStyle = '#F4EEDF';
        g.font = '6px "Pixelify Sans", sans-serif';
        g.fillText(`${cutAt} ใบ`, CX + 16, BASE - thick(rest) - 14);
        if (label) label.textContent = `เลื่อนขึ้นลงที่ขอบไพ่เพื่อเลือก · คลิกเพื่อตัดที่ใบ ${cutAt}`;
      } else {
        pile(CX, BASE, 52);
        if (label)
          label.textContent = act
            ? { cut: `ตัดที่ใบ ${act.n} แล้ว`, knock: 'เคาะแล้ว ไม่ตัด', shuffle: 'สับใหม่แล้ว' }[act.kind]
            : 'ชี้ที่ขอบไพ่เพื่อเลือกจุดตัด · คลิกไพ่ใบบนเพื่อเคาะ · ลากกองไปข้าง ๆ เพื่อสับ';
      }
    } else if (act.kind === 'cut') {
      // someone lifts the top n cards and sets them down to the right; the rest goes on top; squared back
      const top = act.n,
        rest = 52 - top;
      const a = seg(t, 0, 0.34),
        b = seg(t, 0.4, 0.74),
        c = seg(t, 0.8, 1);
      const lifted = Math.sin(Math.PI * Math.min(1, t / 0.34));
      const tx = CX + 32 * a - 32 * c;
      const ty = BASE - (thick(rest) + 4) * (1 - a) - lifted * 6;
      if (b < 1) {
        pile(CX + 32 * b - 32 * c, BASE - Math.sin(Math.PI * b) * 10 - thick(top) * b, rest);
        pile(tx, ty, top);
        // draw the moving part last while it is in the air
        if (b > 0) pile(CX + 32 * b, BASE - Math.sin(Math.PI * b) * 10 - thick(top) * b, rest);
      } else pile(tx, BASE, 52);
      if (label) label.textContent = `ตัดที่ใบ ${act.n}…`;
    } else if (act.kind === 'knock') {
      const tap = (p0) => Math.max(0, 1 - Math.abs(t - p0) / 0.12);
      const s = tap(0.2) + tap(0.55);
      g.save();
      g.translate(CX, BASE);
      g.scale(1 + 0.04 * s, 1 - 0.08 * s);
      g.translate(-CX, -BASE);
      pile(CX, BASE, 52);
      g.restore();
      for (const p0 of [0.2, 0.55]) {
        const q = (t - p0) / 0.35;
        if (q < 0 || q > 1) continue;
        g.strokeStyle = `rgba(244,238,223,${1 - q})`;
        g.lineWidth = 1;
        g.beginPath();
        g.ellipse(CX, BASE - 26, 12 + q * 14, 8 + q * 9, 0, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = `rgba(244,238,223,${1 - q})`;
        g.font = '6px "Pixelify Sans", sans-serif';
        g.fillText('ก๊อก', CX + 14 + q * 4, BASE - 42 - q * 6);
      }
      if (label) label.textContent = 'เคาะ…';
    } else {
      // riffle: the deck splits into a left and a right half, then cards stream in from both sides,
      // one side then the other, and build the new pile in the middle; squared up at the end
      const split = seg(t, 0, 0.2),
        flow = Math.min(1, Math.max(0, (t - 0.22) / 0.6)),
        square = seg(t, 0.86, 1);
      const FLY = 0.07; // share of the stream one card spends in the air
      const landed = Math.min(52, Math.floor((52 * Math.max(0, flow - FLY)) / (1 - FLY)));
      const started = Math.min(52, Math.floor((52 * flow) / (1 - FLY)));
      const fromLeft = Math.ceil((52 - started) / 2),
        fromRight = 52 - started - fromLeft;
      const SIDE = 30;
      pile(CX - SIDE * split * (1 - square), BASE, fromLeft);
      pile(CX + SIDE * split * (1 - square), BASE, fromRight);
      if (landed > 0) pile(CX, BASE, landed);
      // the cards in the air, each sliding from its half toward the middle pile
      for (let i = landed; i < started; i++) {
        const side = i % 2 ? 1 : -1;
        const start = (i / 52) * (1 - FLY);
        const k = Math.min(1, Math.max(0, (flow - start) / FLY));
        const x = CX + side * SIDE * (1 - k);
        const fromY = BASE - thick(26) - 12;
        const toY = BASE - thick(landed + 1) - 12;
        const y = fromY + (toY - fromY) * k - Math.sin(Math.PI * k) * 5;
        card(x, y, side * 0.15 * (1 - k));
      }
      if (label) label.textContent = 'สับไพ่ใหม่…';
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
