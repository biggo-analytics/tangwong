// Hand-drawn signature pieces for the "หาสายลับ" location cards (src/art/spy-scenes.ts puts them in the scenes).
// LimeZu has no train, plane, rocket, fountain, pump ... so these are drawn in the pack's style: dark outline #3a3a50,
// the pack's own colours, 2-3 tone shading (light top, dark bottom), no anti-aliasing, 16 px grid scale.
// Pieces are painted with small integer-pixel helpers below; the mock-up page (spy-pilot.html) tags each one "วาดเอง".

const OL = '#3a3a50';
const WH = '#f8f8f8';
const LG = '#d8d0e0';
const MG = '#8b8bab';
const DG = '#565972';
const RED = '#e63f38';
const DRED = '#ab4a36';
const BLU = '#4995e3';
const DBLU = '#4280dd';
const SKY = '#a4bbd5';
const LSKY = '#cce6ec';
const GRN = '#568d61';
const LGRN = '#9bc246';
const DGRN = '#4e6e61';
const YEL = '#f2b22b';
const LYEL = '#f8d239';
const ORG = '#ed931e';
const WOOD = '#c78c59';
const DWOOD = '#a85f46';
const TAN = '#e0b870';
const CREAM = '#eee1b7';
const PINK = '#eea5b8';
const SAND = '#d0be9c';

const hex = (c: string) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const x = hex(a);
  const y = hex(b);
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};
const lite = (c: string) => mix(c, '#ffffff', 0.32);
const dark = (c: string) => mix(c, OL, 0.34);

/** A pixel canvas with a 1 px margin kept free for the outline. Coordinates are relative to the inner box. */
class Pix {
  d: string[];
  cw: number;
  ch: number;
  constructor(
    public w: number,
    public h: number,
  ) {
    this.cw = w + 2;
    this.ch = h + 2;
    this.d = new Array<string>(this.cw * this.ch).fill('');
  }
  px(x: number, y: number, c: string) {
    x += 1;
    y += 1;
    if (x < 0 || y < 0 || x >= this.cw || y >= this.ch) return;
    this.d[y * this.cw + x] = c;
  }
  get(x: number, y: number) {
    x += 1;
    y += 1;
    if (x < 0 || y < 0 || x >= this.cw || y >= this.ch) return '';
    return this.d[y * this.cw + x]!;
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }
  /** A filled block: light top row, dark bottom row. */
  box(x: number, y: number, w: number, h: number, c: string, hi = lite(c), sh = dark(c)) {
    this.rect(x, y, w, h, c);
    if (h > 2) {
      this.rect(x, y, w, 1, hi);
      this.rect(x, y + h - 1, w, 1, sh);
    }
  }
  ell(cx: number, cy: number, rx: number, ry: number, c: string, shade = false) {
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        const dx = (i + 0.5 - cx - 0.5) / (rx + 0.2);
        const dy = (j + 0.5 - cy - 0.5) / (ry + 0.2);
        if (dx * dx + dy * dy <= 1) {
          let col = c;
          if (shade) {
            if (dy < -0.45) col = lite(c);
            else if (dy > 0.5) col = dark(c);
          }
          this.px(i, j, col);
        }
      }
  }
  ring(cx: number, cy: number, r: number, t: number, c: (i: number, j: number) => string) {
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        const d = Math.hypot(i - cx, j - cy);
        if (d <= r && d > r - t) this.px(i, j, c(i, j));
      }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 0; k <= n; k++) {
      const t = n === 0 ? 0 : k / n;
      this.px(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), c);
    }
  }
  outline(c = OL) {
    const out = this.d.slice();
    for (let y = 0; y < this.ch; y++)
      for (let x = 0; x < this.cw; x++) {
        if (this.d[y * this.cw + x]) continue;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < this.cw && ny < this.ch && this.d[ny * this.cw + nx]) {
            out[y * this.cw + x] = c;
            break;
          }
        }
      }
    this.d = out;
  }
  canvas() {
    const c = document.createElement('canvas');
    c.width = this.cw;
    c.height = this.ch;
    const g = c.getContext('2d')!;
    const im = g.createImageData(this.cw, this.ch);
    this.d.forEach((col, i) => {
      if (!col) return;
      const [r, gg, b] = hex(col);
      im.data.set([r!, gg!, b!, 255], i * 4);
    });
    g.putImageData(im, 0, 0);
    return c;
  }
}

/** 3x5 pixel digits (scoreboard, platform sign). */
const DIGITS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  ':': ['0', '1', '0', '1', '0'],
};
const digit = (p: Pix, ch: string, x: number, y: number, c: string) => {
  DIGITS[ch]!.forEach((row, j) => {
    [...row].forEach((v, i) => {
      if (v === '1') p.px(x + i, y + j, c);
    });
  });
};

export interface DrawnDef {
  th: string;
  w: number;
  h: number;
  /** No dark outline (floor overlays and strips). */
  flat?: boolean;
  draw: (p: Pix) => void;
}

const sector = (i: number, j: number, cx: number, cy: number, n: number) =>
  Math.floor(((Math.atan2(j - cy, i - cx) + Math.PI) / (Math.PI * 2)) * n) % n;

const seaView = (p: Pix, h: number, foam: boolean) => {
  const W = 112;
  const sky = [
    '#50a7e8',
    '#50a7e8',
    '#50a7e8',
    '#6db4e8',
    '#6db4e8',
    '#7cb6e6',
    '#7cb6e6',
    '#9ccbe9',
    '#9ccbe9',
    '#b6d9ec',
    '#cce6ec',
    '#cce6ec',
  ];
  for (let j = 0; j < 12; j++) p.rect(0, j, W, 1, sky[j]!);
  for (const [cx, cy, rx] of [
    [18, 3, 9],
    [30, 4, 6],
    [72, 2, 8],
    [96, 6, 7],
  ] as const) {
    p.ell(cx, cy, rx, 2.2, WH);
    p.rect(cx - rx + 2, cy + 2, rx * 2 - 3, 1, LG);
  }
  const bands = [
    '#4280dd',
    '#4280dd',
    '#4995e3',
    '#4995e3',
    '#4995e3',
    '#50a7e8',
    '#50a7e8',
    '#50a7e8',
    '#6db4e8',
    '#6db4e8',
  ];
  const bandH = foam ? 2 : 2;
  for (let j = 12; j < h; j++) p.rect(0, j, W, 1, bands[Math.min(bands.length - 1, Math.floor((j - 12) / bandH))]!);
  p.rect(0, 12, W, 1, '#2e6fc0');
  // wave crests
  let s = 11;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let k = 0; k < 34; k++) {
    const y = 14 + Math.floor(rnd() * (h - (foam ? 9 : 14)));
    const x = Math.floor(rnd() * 104);
    const len = 3 + Math.floor(rnd() * 3);
    p.rect(x, y, len, 1, y > 20 ? WH : '#7cb6e6');
    if (y > 20) p.rect(x + 1, y + 1, len - 1, 1, '#9ccbe9');
  }
  // a gull
  for (const [x, y] of [
    [54, 5],
    [58, 7],
  ] as const) {
    p.px(x, y, WH);
    p.px(x + 1, y + 1, WH);
    p.px(x + 2, y, WH);
  }
  if (foam) {
    for (let i = 0; i < W; i++) {
      const y = h - 5 + Math.round(Math.sin(i / 5) * 1.2);
      p.rect(i, y, 1, 1, WH);
      p.rect(i, y + 1, 1, 1, '#cce6ec');
      p.rect(i, y + 2, 1, 1, '#b99e86');
      p.rect(i, y + 3, 1, h - y - 3, '#c9b494');
      if (rnd() < 0.2) p.px(i, y - 1, '#cce6ec');
    }
  } else {
    p.rect(0, h - 2, W, 2, '#2e6fc0');
  }
};

const hen = (p: Pix, body: string, shade: string) => {
  p.ell(5, 6, 4.4, 3.6, body, true);
  p.rect(7, 2, 3, 3, body);
  p.rect(8, 0, 2, 2, RED);
  p.px(10, 3, ORG);
  p.px(10, 4, ORG);
  p.px(9, 3, OL);
  p.rect(8, 5, 2, 2, RED);
  p.rect(0, 3, 2, 4, shade);
  p.rect(3, 6, 4, 2, shade);
  p.px(4, 10, ORG);
  p.px(6, 10, ORG);
  p.px(4, 9, ORG);
  p.px(6, 9, ORG);
};

const treeArt = (p: Pix, w: number, h: number) => {
  const tw = Math.round(w / 6);
  const tx = Math.floor((w - tw) / 2);
  const th = Math.round(h * 0.4);
  p.rect(tx, h - th, tw, th, WOOD);
  p.rect(tx, h - th, 1, th, lite(WOOD));
  p.rect(tx + tw - 1, h - th, 1, th, dark(WOOD));
  p.rect(tx - 2, h - 2, tw + 4, 2, DWOOD);
  const cw = w / 2;
  const ch = h * 0.33;
  const blobs: [number, number, number, number][] = [
    [cw, ch + 1, cw - 1, ch],
    [cw * 0.55, ch * 1.45, cw * 0.55, ch * 0.7],
    [cw * 1.45, ch * 1.45, cw * 0.55, ch * 0.7],
  ];
  for (const [x, y, rx, ry] of blobs) p.ell(x, y, rx, ry, GRN);
  for (const [x, y, rx, ry] of blobs) p.ell(x - 1.5, y - 2, rx * 0.7, ry * 0.6, '#6aa85a');
  p.ell(cw - 3, ch * 0.5 + 1, cw * 0.4, ch * 0.3, LGRN);
  for (let k = 0; k < 6; k++) {
    const x = Math.round(cw * (0.5 + (k % 3) * 0.45));
    const y = Math.round(ch * (1.2 + Math.floor(k / 3) * 0.5));
    p.rect(x, y, 2, 1, DGRN);
  }
};

const issRack = (p: Pix, stripe: string, accent: string) => {
  p.box(0, 0, 18, 32, LG, WH, MG);
  p.rect(1, 2, 16, 1, WH);
  p.rect(2, 4, 6, 5, '#23233f');
  p.rect(10, 4, 6, 5, '#23233f');
  p.rect(3, 6, 4, 1, LGRN);
  p.rect(11, 5, 4, 1, LGRN);
  p.rect(11, 7, 3, 1, LYEL);
  p.rect(1, 11, 16, 2, stripe);
  p.rect(1, 11, 16, 1, lite(stripe));
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 5; i++) p.px(3 + i * 3, 15 + j * 3, (i + j) % 3 === 0 ? accent : (i + j) % 3 === 1 ? LGRN : MG);
  p.rect(1, 25, 16, 1, MG);
  p.rect(2, 26, 6, 4, MG);
  p.rect(10, 26, 6, 4, MG);
  p.rect(3, 27, 4, 1, LG);
  p.rect(11, 27, 4, 1, LG);
  p.rect(0, 31, 18, 1, DG);
  p.line(16, 20, 17, 24, accent);
};

export const DRAWN: Record<string, DrawnDef> = {
  // ---------- สนามบิน : an aeroplane outside the terminal window
  'plane-window': {
    th: 'หน้าต่างเห็นเครื่องบิน',
    w: 34,
    h: 24,
    draw: (p) => {
      p.box(0, 0, 34, 24, LG);
      // glass: sky, far buildings, tarmac with a yellow line
      for (let j = 0; j < 17; j++) p.rect(2, 2 + j, 30, 1, j < 5 ? '#50a7e8' : j < 11 ? '#7cb6e6' : LSKY);
      p.rect(2, 13, 30, 3, '#9da3b7');
      p.rect(5, 12, 4, 1, MG);
      p.rect(24, 11, 5, 2, MG);
      p.rect(26, 10, 2, 1, MG);
      p.rect(2, 16, 30, 4, MG);
      p.rect(2, 16, 30, 1, DG);
      for (let x = 4; x < 30; x += 6) p.rect(x, 18, 3, 1, LYEL);
      // the aeroplane, nose to the right
      p.rect(7, 5, 21, 5, WH);
      p.rect(7, 9, 21, 1, LG);
      p.rect(28, 6, 2, 3, WH);
      p.px(30, 7, LG);
      p.rect(6, 6, 1, 3, WH);
      p.rect(4, 1, 4, 7, BLU); // tail fin
      p.rect(4, 1, 1, 7, DBLU);
      p.rect(5, 8, 3, 1, WH);
      p.rect(14, 10, 9, 1, LG); // wing
      p.rect(12, 11, 9, 1, MG);
      p.rect(10, 12, 5, 1, MG);
      p.rect(9, 7, 20, 1, BLU); // cheat line
      for (let x = 12; x < 27; x += 2) p.px(x, 6, DBLU);
      p.rect(28, 6, 1, 1, DG);
      p.rect(2, 20, 30, 2, LG);
      p.rect(2, 21, 30, 1, MG);
    },
  },

  // ---------- ชายหาด
  surfboard: {
    th: 'กระดานโต้คลื่น',
    w: 8,
    h: 28,
    draw: (p) => {
      p.ell(3.5, 13.5, 3.8, 14, YEL, true);
      p.rect(3, 2, 2, 24, WH);
      p.rect(3, 6, 2, 3, RED);
      p.rect(3, 14, 2, 3, RED);
      p.px(3, 26, DG);
      p.px(4, 26, DG);
    },
  },
  'beach-ball': {
    th: 'ลูกบอลชายหาด',
    w: 10,
    h: 10,
    draw: (p) => {
      p.ell(4.5, 4.5, 4.7, 4.7, WH);
      const cols = [RED, WH, BLU, WH, YEL, WH];
      for (let j = 0; j < 10; j++)
        for (let i = 0; i < 10; i++) if (p.get(i, j)) p.px(i, j, cols[sector(i, j, 4.5, 4.5, 6)]!);
      p.rect(4, 4, 2, 2, WH);
      p.px(2, 1, WH);
      p.px(3, 1, WH);
      for (let i = 2; i < 8; i++) if (p.get(i, 9) && p.get(i, 9) !== WH) p.px(i, 9, dark(p.get(i, 9)));
    },
  },

  // ---------- โรงหนัง : a screen between red curtains

  // ---------- สวนสัตว์
  giraffe: {
    th: 'ยีราฟ',
    w: 22,
    h: 36,
    draw: (p) => {
      // legs
      for (const x of [7, 9, 16, 18]) {
        p.rect(x, 24, 2, 11, TAN);
        p.rect(x, 33, 2, 2, DG);
      }
      p.rect(9, 24, 1, 9, dark(TAN));
      p.rect(18, 24, 1, 9, dark(TAN));
      // body
      p.rect(6, 15, 15, 10, TAN);
      p.rect(6, 15, 15, 2, lite(TAN));
      p.rect(7, 23, 14, 2, dark(TAN));
      p.px(6, 16, '');
      // tail
      p.line(21, 17, 21, 22, DWOOD);
      p.px(21, 23, DG);
      // neck and head (looking left)
      p.rect(7, 5, 4, 12, TAN);
      p.rect(7, 5, 1, 12, lite(TAN));
      p.rect(2, 2, 8, 5, TAN);
      p.rect(2, 2, 8, 1, lite(TAN));
      p.rect(0, 4, 3, 3, CREAM);
      p.px(0, 5, DG);
      p.px(4, 3, OL);
      p.rect(7, 0, 1, 2, DWOOD);
      p.rect(9, 0, 1, 2, DWOOD);
      p.px(7, 0, DG);
      p.px(9, 0, DG);
      p.px(10, 3, DWOOD);
      // spots
      for (const [x, y] of [
        [8, 8],
        [9, 12],
        [8, 15],
        [11, 17],
        [14, 16],
        [17, 18],
        [13, 21],
        [19, 20],
        [9, 21],
      ] as const)
        p.rect(x, y, 2, 2, DWOOD);
    },
  },
  'zoo-sign': {
    th: 'ป้ายสวนสัตว์ (รอยเท้าสัตว์)',
    w: 20,
    h: 22,
    draw: (p) => {
      p.rect(3, 10, 2, 12, WOOD);
      p.rect(15, 10, 2, 12, WOOD);
      p.rect(3, 10, 1, 12, lite(WOOD));
      p.rect(15, 10, 1, 12, lite(WOOD));
      p.box(0, 0, 20, 13, GRN, LGRN, DGRN);
      p.rect(1, 1, 18, 1, LGRN);
      p.ell(10, 8, 3.2, 2.4, WH);
      for (const [x, y] of [
        [4, 5],
        [7, 3],
        [11, 3],
        [14, 5],
      ] as const)
        p.rect(x, y, 2, 2, WH);
    },
  },

  // ---------- สถานีรถไฟ
  'train-carriage': {
    th: 'ตู้รถไฟจอดที่ชานชาลา',
    w: 108,
    h: 30,
    draw: (p) => {
      p.rect(0, 0, 108, 3, LG);
      p.rect(0, 0, 108, 1, WH);
      p.rect(0, 3, 108, 20, BLU);
      p.rect(0, 3, 108, 2, lite(BLU));
      p.rect(0, 15, 108, 3, WH);
      p.rect(0, 18, 108, 2, YEL);
      p.rect(0, 20, 108, 3, DBLU);
      for (let i = 0; i < 4; i++) {
        for (const x0 of [6 + i * 11, 63 + i * 11]) {
          p.rect(x0, 6, 9, 8, LSKY);
          p.rect(x0, 6, 9, 2, '#7cb6e6');
          p.rect(x0, 13, 9, 1, SKY);
          p.rect(x0 + 4, 6, 1, 8, BLU);
        }
      }
      // door, left of the middle
      p.rect(47, 4, 14, 19, '#2e6fc0');
      p.rect(48, 5, 5, 16, LSKY);
      p.rect(55, 5, 5, 16, LSKY);
      p.rect(48, 5, 5, 3, '#7cb6e6');
      p.rect(55, 5, 5, 3, '#7cb6e6');
      p.rect(53, 5, 2, 16, DBLU);
      p.rect(47, 21, 14, 2, DG);
      // underframe, wheels and rail
      p.rect(0, 23, 108, 2, DG);
      p.rect(0, 23, 108, 1, MG);
      for (const cx of [11, 22, 85, 96]) {
        p.ell(cx, 27, 3, 3, DG, true);
        p.px(cx, 27, MG);
      }
      p.rect(0, 29, 108, 1, MG);
    },
  },
  'platform-sign': {
    th: 'ป้ายชานชาลา 3',
    w: 16,
    h: 14,
    draw: (p) => {
      p.rect(3, 0, 1, 3, DG);
      p.rect(12, 0, 1, 3, DG);
      p.box(0, 3, 16, 11, BLU, lite(BLU), DBLU);
      p.rect(1, 4, 14, 1, WH);
      p.rect(1, 12, 14, 1, WH);
      p.rect(1, 4, 1, 9, WH);
      p.rect(14, 4, 1, 9, WH);
      digit(p, '3', 6, 6, WH);
    },
  },
  'platform-edge': {
    th: 'เส้นเหลืองขอบชานชาลา',
    w: 112,
    h: 5,
    flat: true,
    draw: (p) => {
      p.rect(0, 0, 112, 1, DG);
      p.rect(0, 1, 112, 4, LYEL);
      p.rect(0, 1, 112, 1, '#f8e57a');
      p.rect(0, 4, 112, 1, ORG);
      for (let x = 1; x < 112; x += 3) {
        p.px(x, 2, ORG);
        p.px(x + 1, 3, ORG);
      }
    },
  },

  // ---------- งานแต่ง
  'flower-arch': {
    th: 'ซุ้มดอกไม้งานแต่ง',
    w: 44,
    h: 52,
    draw: (p) => {
      p.box(1, 12, 4, 40, WH, WH, LG);
      p.box(39, 12, 4, 40, WH, WH, LG);
      p.rect(3, 12, 1, 40, LG);
      p.rect(41, 12, 1, 40, LG);
      p.rect(0, 49, 6, 3, LG);
      p.rect(38, 49, 6, 3, LG);
      for (let j = 0; j < 22; j++)
        for (let i = 0; i < 44; i++) {
          const d = Math.hypot((i - 21.5) / 20.5, (j - 21) / 20);
          if (d <= 1 && d > 0.84 && j <= 21) p.px(i, j, d > 0.93 ? WH : LG);
        }
      const f = (x: number, y: number, c: string) => {
        p.ell(x, y, 2.2, 2.2, c);
        p.px(x, y, YEL);
      };
      const leaves: [number, number][] = [
        [3, 15],
        [6, 9],
        [11, 5],
        [17, 2],
        [26, 2],
        [32, 5],
        [37, 9],
        [40, 15],
        [22, 1],
      ];
      for (const [x, y] of leaves) {
        p.rect(x - 1, y + 1, 3, 2, GRN);
        p.px(x - 2, y + 2, LGRN);
        p.px(x + 2, y, LGRN);
      }
      const fl: [number, number, string][] = [
        [4, 12, PINK],
        [6, 7, WH],
        [10, 3, PINK],
        [15, 1, WH],
        [22, 0, PINK],
        [29, 1, WH],
        [33, 3, PINK],
        [37, 7, WH],
        [39, 12, PINK],
        [3, 20, WH],
        [41, 20, PINK],
        [3, 28, PINK],
        [41, 28, WH],
      ];
      for (const [x, y, c] of fl) f(x, y, c);
      // flowers at the feet
      for (const [x, y, c] of [
        [2, 47, PINK],
        [5, 46, WH],
        [38, 47, WH],
        [41, 46, PINK],
        [3, 44, RED],
        [40, 44, RED],
      ] as [number, number, string][]) {
        p.rect(x - 1, y + 1, 3, 2, GRN);
        f(x, y, c);
      }
    },
  },

  // ---------- สวนสนุก
  'ferris-wheel': {
    th: 'ชิงช้าสวรรค์',
    w: 44,
    h: 48,
    draw: (p) => {
      const cx = 21.5;
      const cy = 18.5;
      p.line(22, 19, 9, 47, DG);
      p.line(21, 19, 8, 47, MG);
      p.line(22, 19, 35, 47, DG);
      p.line(21, 19, 36, 47, MG);
      p.rect(7, 46, 4, 2, DG);
      p.rect(33, 46, 4, 2, DG);
      p.line(14, 33, 29, 33, DG);
      p.ring(cx, cy, 17, 1.6, (_i, j) => (j < cy ? MG : DG));
      p.ring(cx, cy, 11, 1.2, () => LG);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        p.line(cx, cy, cx + Math.cos(a) * 17, cy + Math.sin(a) * 17, MG);
        const gx = Math.round(cx + Math.cos(a) * 17);
        const gy = Math.round(cy + Math.sin(a) * 17);
        const c = [RED, YEL, BLU, GRN][k % 4]!;
        p.box(gx - 2, gy, 5, 5, c);
        p.rect(gx - 2, gy, 5, 1, DG);
      }
      p.ell(cx, cy, 2.5, 2.5, RED, true);
    },
  },

  // ---------- ร้านตัดผม
  'barber-pole': {
    th: 'เสาบาร์เบอร์',
    w: 8,
    h: 30,
    draw: (p) => {
      p.box(0, 0, 8, 4, YEL, LYEL, ORG);
      p.rect(1, 4, 6, 22, WH);
      for (let j = 4; j < 26; j++)
        for (let i = 1; i < 7; i++) {
          const b = (i + j) % 8;
          p.px(i, j, b < 2 ? RED : b > 3 && b < 6 ? BLU : i === 6 ? LG : WH);
        }
      p.box(0, 26, 8, 4, YEL, LYEL, ORG);
    },
  },
  'scissors-sign': {
    th: 'ป้ายกรรไกรตัดผม',
    w: 16,
    h: 14,
    draw: (p) => {
      p.rect(7, 0, 2, 2, DG);
      p.box(0, 2, 16, 12, YEL, LYEL, ORG);
      p.rect(2, 4, 12, 8, '#2e4a8c');
      p.line(4, 5, 11, 10, WH);
      p.line(11, 5, 4, 10, WH);
      for (const x of [3, 11]) {
        p.ring(x + 1, 10, 1.6, 1.6, () => LG);
      }
      p.px(4, 5, LG);
      p.px(11, 5, LG);
    },
  },

  // ---------- ปั๊มน้ำมัน
  'gas-pump': {
    th: 'ตู้จ่ายน้ำมัน',
    w: 14,
    h: 32,
    draw: (p) => {
      p.box(0, 0, 14, 4, DG, MG, dark(DG));
      p.box(1, 4, 12, 26, RED);
      p.rect(2, 6, 8, 6, LSKY);
      p.rect(2, 6, 8, 1, WH);
      p.px(3, 8, OL);
      p.px(4, 8, OL);
      p.px(6, 8, OL);
      p.px(7, 8, OL);
      p.px(8, 10, OL);
      p.rect(2, 14, 8, 9, WH);
      p.rect(2, 22, 8, 1, LG);
      p.rect(5, 15, 2, 1, BLU);
      p.rect(4, 16, 4, 3, BLU);
      p.rect(5, 19, 2, 1, BLU);
      p.rect(0, 29, 14, 3, DG);
      // nozzle holder and hose
      p.rect(10, 13, 4, 5, DG);
      p.rect(12, 18, 1, 4, OL);
      p.line(13, 22, 13, 28, OL);
      p.rect(11, 6, 2, 4, DRED);
    },
  },

  // ---------- เรือสำราญ
  'life-ring': {
    th: 'ห่วงชูชีพ',
    w: 14,
    h: 14,
    draw: (p) => {
      p.ring(6.5, 6.5, 7, 3.4, (i, j) => (sector(i, j, 6.5, 6.5, 8) % 2 ? WH : RED));
      p.px(6, 0, LG);
      p.px(0, 6, LG);
    },
  },

  // ---------- ฟาร์ม
  cow: {
    th: 'วัว',
    w: 28,
    h: 20,
    draw: (p) => {
      for (const x of [7, 10, 20, 23]) {
        p.rect(x, 12, 3, 7, WH);
        p.rect(x, 17, 3, 2, DG);
      }
      p.rect(10, 12, 1, 6, LG);
      p.rect(23, 12, 1, 6, LG);
      p.rect(6, 3, 21, 10, WH);
      p.rect(6, 3, 21, 1, WH);
      p.rect(6, 12, 21, 1, LG);
      for (const [x, y, w, h] of [
        [9, 4, 5, 4],
        [17, 6, 5, 5],
        [23, 3, 3, 4],
        [13, 9, 3, 3],
      ] as const)
        p.rect(x, y, w, h, DG);
      p.rect(0, 4, 8, 8, WH);
      p.rect(0, 9, 4, 3, PINK);
      p.px(1, 10, DRED);
      p.rect(5, 3, 3, 4, DG);
      p.rect(1, 1, 1, 3, CREAM);
      p.rect(6, 1, 1, 3, CREAM);
      p.rect(4, 4, 1, 1, OL);
      p.rect(2, 3, 2, 1, OL);
      p.line(27, 5, 27, 12, DG);
      p.rect(26, 12, 2, 2, DG);
      p.rect(14, 12, 4, 2, PINK);
    },
  },
  'hay-bale': {
    th: 'ฟ่อนฟาง',
    w: 20,
    h: 14,
    draw: (p) => {
      p.box(0, 1, 20, 13, TAN, '#f1ce8e', dark(TAN));
      p.rect(0, 1, 20, 3, '#f1ce8e');
      for (const [x, y, w] of [
        [2, 5, 4],
        [8, 7, 5],
        [14, 5, 4],
        [4, 9, 5],
        [11, 11, 5],
        [1, 12, 3],
      ] as const)
        p.rect(x, y, w, 1, WOOD);
      p.rect(5, 1, 1, 13, DWOOD);
      p.rect(14, 1, 1, 13, DWOOD);
      p.px(3, 0, TAN);
      p.px(10, 0, '#f1ce8e');
      p.px(17, 0, TAN);
    },
  },

  // ---------- สปา

  // ---------- สวนสาธารณะ
  grass: {
    th: 'พื้นหญ้าและทางเดิน',
    w: 112,
    h: 48,
    flat: true,
    draw: (p) => {
      const base = '#8bb84c';
      p.rect(0, 0, 112, 48, base);
      let s = 7;
      const rnd = () => {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        return s / 0x7fffffff;
      };
      for (let k = 0; k < 120; k++) {
        const x = Math.floor(rnd() * 108);
        const y = Math.floor(rnd() * 46) + 1;
        p.px(x, y, '#78a540');
        p.px(x + 1, y - 1, '#78a540');
        p.px(x + 2, y, '#78a540');
        if (rnd() < 0.35) p.px(x + 1, y, '#a6cc5c');
      }
      for (const [x, y, c] of [
        [6, 20, WH],
        [30, 8, YEL],
        [60, 10, WH],
        [84, 22, PINK],
        [100, 6, YEL],
        [14, 6, PINK],
        [96, 42, WH],
      ] as [number, number, string][]) {
        p.px(x, y, c);
        p.px(x + 1, y + 1, c);
      }
      // a sand path with a stone edge across the middle
      p.rect(0, 29, 112, 17, SAND);
      p.rect(0, 29, 112, 1, '#b99e86');
      p.rect(0, 45, 112, 1, '#b99e86');
      for (let x = 0; x < 112; x += 2) {
        if (rnd() < 0.5) p.px(x, 28 + Math.floor(rnd() * 2) * 17, '#b99e86');
      }
      for (let k = 0; k < 40; k++) p.px(Math.floor(rnd() * 112), 31 + Math.floor(rnd() * 13), '#c0ad8a');
    },
  },
  'park-lamp': {
    th: 'เสาไฟสวนสาธารณะ',
    w: 10,
    h: 44,
    draw: (p) => {
      p.rect(4, 12, 2, 28, DG);
      p.rect(4, 12, 1, 28, MG);
      p.box(2, 38, 6, 6, DG, MG, dark(DG));
      p.rect(3, 30, 4, 2, DG);
      p.box(1, 3, 8, 10, LYEL, '#f8e57a', YEL);
      p.rect(2, 4, 6, 8, '#f8e57a');
      p.rect(4, 4, 2, 8, WH);
      p.rect(0, 12, 10, 2, DG);
      p.rect(1, 1, 8, 2, DG);
      p.rect(3, 0, 4, 1, DG);
    },
  },
  fountain: {
    th: 'น้ำพุ',
    w: 32,
    h: 26,
    draw: (p) => {
      p.ell(15.5, 20, 15.5, 5.8, LG, true);
      p.ell(15.5, 19, 13, 4, '#50a7e8');
      p.ell(15.5, 19, 9, 2, LSKY);
      p.rect(13, 9, 6, 11, LG);
      p.rect(13, 9, 2, 11, WH);
      p.rect(18, 9, 1, 11, MG);
      p.ell(15.5, 9, 7.5, 2.4, LG, true);
      p.ell(15.5, 8.5, 5.5, 1.4, '#50a7e8');
      p.rect(14, 2, 4, 6, LG);
      // water jets
      for (const [x, y, c] of [
        [15, 0, WH],
        [16, 0, WH],
        [15, 1, LSKY],
        [16, 1, LSKY],
        [13, 1, LSKY],
        [18, 1, LSKY],
        [11, 3, LSKY],
        [20, 3, LSKY],
        [9, 6, WH],
        [22, 6, WH],
        [12, 2, WH],
        [19, 2, WH],
        [10, 4, WH],
        [21, 4, WH],
      ] as [number, number, string][])
        p.px(x, y, c);
      p.ell(5, 21, 2, 1, WH);
    },
  },

  // ---------- ค่ายทหาร
  'army-tent': {
    th: 'เต็นท์ทหาร',
    w: 38,
    h: 28,
    draw: (p) => {
      const cols = ['#6f8a52', '#587545', '#7d9a5a'];
      for (let j = 0; j < 28; j++) {
        const hw = 2 + (j * 17) / 27;
        for (let i = 0; i < 38; i++) {
          if (Math.abs(i - 18.5) <= hw) {
            const camo = (Math.floor(i / 4) * 3 + Math.floor(j / 3) * 5) % 7;
            p.px(i, j, cols[camo < 3 ? 0 : camo < 5 ? 1 : 2]!);
          }
        }
      }
      // door opening and the front flap
      for (let j = 12; j < 28; j++) {
        const hw = 2 + ((j - 12) * 4) / 15;
        p.rect(Math.round(18.5 - hw), j, Math.round(hw * 2), 1, '#2a2a3c');
      }
      p.line(18, 0, 7, 27, '#98b36c');
      p.line(19, 0, 31, 27, '#43593a');
      p.rect(0, 27, 38, 1, '#43593a');
      p.rect(18, 0, 2, 2, DWOOD);
    },
  },
  sandbags: {
    th: 'กองกระสอบทราย',
    w: 30,
    h: 15,
    draw: (p) => {
      const bag = (x: number, y: number, w: number) => {
        p.rect(x + 1, y, w - 2, 5, SAND);
        p.rect(x, y + 1, w, 3, SAND);
        p.rect(x + 1, y, w - 2, 1, '#e8dcc0');
        p.rect(x, y + 4, w, 1, '#b99e86');
        p.rect(x + 1, y + 5, w - 2, 1, '#b99e86');
        p.px(x + 3, y + 2, '#b99e86');
        p.px(x + w - 4, y + 2, '#b99e86');
      };
      for (let k = 0; k < 4; k++) bag(k * 7, 9, 8);
      for (let k = 0; k < 3; k++) bag(3 + k * 7, 4, 8);
      for (let k = 0; k < 2; k++) bag(7 + k * 7, 0, 8);
    },
  },

  // ---------- สถานีอวกาศ
  porthole: {
    th: 'หน้าต่างกลมเห็นโลกและดาว',
    w: 28,
    h: 28,
    draw: (p) => {
      p.ell(13.5, 13.5, 14, 14, MG, true);
      p.ell(13.5, 13.5, 11.2, 11.2, LG);
      p.ell(13.5, 13.5, 9.5, 9.5, '#23233f');
      for (const [x, y, c] of [
        [7, 6, WH],
        [11, 4, LYEL],
        [16, 7, WH],
        [8, 11, WH],
        [19, 12, LYEL],
        [6, 15, WH],
        [11, 20, WH],
        [20, 17, WH],
        [4, 9, MG],
        [17, 4, MG],
      ] as [number, number, string][])
        p.px(x, y, c);
      // the Earth
      p.ell(15, 16, 5.5, 5.5, BLU);
      for (const [x, y, w, h] of [
        [13, 13, 3, 2],
        [16, 15, 3, 3],
        [12, 17, 2, 3],
      ] as const)
        p.rect(x, y, w, h, LGRN);
      p.px(12, 14, WH);
      p.px(13, 13, WH);
      p.line(8, 11, 11, 8, '#4a4a70');
      for (const [x, y] of [
        [2, 13],
        [25, 13],
        [13, 2],
        [13, 25],
        [5, 5],
        [21, 5],
        [5, 21],
        [21, 21],
      ] as const)
        p.px(x, y, DG);
    },
  },
  astronaut: {
    th: 'ชุดนักบินอวกาศ',
    w: 16,
    h: 32,
    draw: (p) => {
      p.rect(10, 12, 5, 9, LG);
      p.rect(3, 22, 4, 7, WH);
      p.rect(9, 22, 4, 7, WH);
      p.rect(8, 22, 1, 7, LG);
      p.rect(3, 28, 4, 3, DG);
      p.rect(9, 28, 4, 3, DG);
      p.rect(3, 26, 4, 1, MG);
      p.rect(9, 26, 4, 1, MG);
      p.rect(2, 12, 12, 11, WH);
      p.rect(2, 12, 12, 1, WH);
      p.rect(2, 21, 12, 2, LG);
      p.rect(0, 13, 2, 8, WH);
      p.rect(14, 13, 2, 8, LG);
      p.rect(0, 20, 2, 2, DG);
      p.rect(14, 20, 2, 2, DG);
      p.rect(5, 14, 6, 4, MG);
      p.px(6, 15, RED);
      p.px(8, 15, LGRN);
      p.px(9, 15, BLU);
      p.rect(1, 15, 1, 2, RED);
      p.rect(2, 19, 12, 1, ORG);
      p.ell(7.5, 6.5, 6.5, 6.5, WH, true);
      p.ell(7.5, 7, 4.6, 3.8, '#c78c59');
      p.ell(7.5, 6.6, 4.6, 3.4, TAN);
      p.rect(5, 5, 2, 1, WH);
      p.px(10, 8, DWOOD);
      p.rect(3, 12, 10, 1, MG);
    },
  },

  // ---------- ศาสนสถาน (วัด/โบสถ์)
  'buddha-altar': {
    th: 'พระพุทธรูปบนแท่น',
    w: 26,
    h: 36,
    draw: (p) => {
      // altar
      p.box(0, 26, 26, 10, DRED, RED, dark(DRED));
      p.rect(0, 26, 26, 2, YEL);
      p.rect(2, 30, 22, 1, YEL);
      p.rect(2, 33, 22, 1, YEL);
      for (let x = 4; x < 22; x += 4) p.rect(x, 31, 2, 2, ORG);
      // lotus seat
      p.ell(12.5, 25, 10.5, 2.4, PINK);
      p.ell(12.5, 25, 8, 1.4, lite(PINK));
      // halo
      p.ring(12.5, 7.5, 7, 1.2, () => LYEL);
      // body
      p.ell(12.5, 21, 9.4, 3.6, YEL, true);
      p.rect(8, 11, 9, 11, YEL);
      p.rect(8, 11, 3, 11, LYEL);
      p.rect(15, 12, 2, 10, ORG);
      p.rect(10, 18, 6, 3, ORG);
      p.rect(3, 19, 4, 2, ORG);
      p.rect(19, 19, 4, 2, ORG);
      // head
      p.ell(12.5, 7.5, 4.4, 4.8, YEL, true);
      p.rect(11, 1, 3, 2, YEL);
      p.px(12, 0, LYEL);
      p.px(11, 8, DWOOD);
      p.px(14, 8, DWOOD);
      p.px(12, 10, DRED);
    },
  },
  'incense-bowl': {
    th: 'กระถางธูปและดอกไม้',
    w: 18,
    h: 14,
    draw: (p) => {
      p.rect(4, 0, 1, 7, DRED);
      p.rect(8, 0, 1, 8, DRED);
      p.rect(12, 0, 1, 7, DRED);
      for (const x of [4, 8, 12]) p.px(x, 0, ORG);
      p.ell(8.5, 8, 7.5, 2.4, SAND);
      p.box(1, 8, 15, 6, '#b5754d', WOOD, DWOOD);
      p.rect(2, 9, 13, 1, YEL);
      p.rect(0, 8, 17, 1, WOOD);
      // marigold at the side
      for (const [x, y] of [
        [15, 9],
        [16, 11],
      ] as const)
        p.ell(x, y, 1.8, 1.8, ORG);
    },
  },

  // ---------- สนามกีฬา
  scoreboard: {
    th: 'กระดานคะแนน',
    w: 36,
    h: 16,
    draw: (p) => {
      p.rect(8, 12, 2, 4, DG);
      p.rect(26, 12, 2, 4, DG);
      p.box(0, 0, 36, 13, DG, MG, dark(DG));
      p.rect(2, 2, 32, 8, '#23233f');
      digit(p, '2', 9, 3, LYEL);
      digit(p, ':', 17, 3, LYEL);
      digit(p, '1', 22, 3, LYEL);
      p.rect(3, 3, 3, 3, RED);
      p.rect(30, 3, 3, 3, BLU);
      p.rect(3, 7, 3, 2, LYEL);
      p.rect(30, 7, 3, 2, LYEL);
    },
  },
  'soccer-goal': {
    th: 'ประตูฟุตบอล',
    w: 36,
    h: 24,
    draw: (p) => {
      // net: a 2 px checker, darker toward the back
      for (let j = 2; j < 22; j++) for (let i = 2; i < 34; i++) if ((i + j) % 2 === 0) p.px(i, j, j > 14 ? LG : WH);
      p.rect(2, 18, 32, 1, DG);
      p.rect(0, 0, 36, 2, WH);
      p.rect(0, 1, 36, 1, LG);
      p.rect(0, 0, 2, 22, WH);
      p.rect(34, 0, 2, 22, WH);
      p.rect(1, 0, 1, 22, LG);
      p.rect(35, 0, 1, 22, LG);
      p.rect(0, 22, 36, 2, LG);
      p.rect(0, 23, 36, 1, MG);
    },
  },

  // ---------- คลินิกสัตว์
  'paw-cross': {
    th: 'ป้ายกากบาทเขียว + รอยเท้าสัตว์',
    w: 16,
    h: 16,
    draw: (p) => {
      p.box(5, 0, 6, 16, GRN, LGRN, DGRN);
      p.box(0, 5, 16, 6, GRN, LGRN, DGRN);
      p.rect(5, 5, 6, 6, GRN);
      p.rect(6, 7, 4, 3, WH);
      p.rect(5, 6, 1, 1, WH);
      p.rect(7, 5, 1, 1, WH);
      p.rect(8, 5, 1, 1, WH);
      p.rect(10, 6, 1, 1, WH);
    },
  },
  dog: {
    th: 'น้องหมานั่ง',
    w: 16,
    h: 18,
    draw: (p) => {
      p.rect(4, 9, 8, 8, TAN);
      p.rect(6, 11, 4, 6, WH);
      p.rect(4, 9, 8, 1, lite(TAN));
      p.rect(4, 16, 3, 2, WH);
      p.rect(9, 16, 3, 2, WH);
      p.ell(7.5, 5.5, 5.2, 4.6, TAN, true);
      p.rect(1, 2, 3, 7, DWOOD);
      p.rect(12, 2, 3, 7, DWOOD);
      p.rect(1, 2, 1, 7, lite(DWOOD));
      p.rect(6, 5, 4, 4, WH);
      p.rect(7, 5, 2, 1, OL);
      p.px(5, 4, OL);
      p.px(10, 4, OL);
      p.px(8, 9, PINK);
      p.px(8, 10, PINK);
      p.rect(13, 13, 2, 1, WOOD);
      p.rect(14, 11, 1, 3, WOOD);
    },
  },
  // ======== round 2 (owner feedback) ========
  'sea-beach': {
    th: 'ทะเลเปิด คลื่นชนชายหาด',
    w: 112,
    h: 34,
    flat: true,
    draw: (p) => seaView(p, 34, true),
  },
  'sea-deck': {
    th: 'ทะเลเปิด (มองจากดาดฟ้า)',
    w: 112,
    h: 28,
    flat: true,
    draw: (p) => seaView(p, 28, false),
  },
  'cinema-wide': {
    th: 'จอหนังใหญ่ (ฉากการ์ตูน ไม่ใช่ทิวทัศน์)',
    w: 100,
    h: 28,
    draw: (p) => {
      p.rect(0, 25, 100, 3, DG);
      p.rect(0, 25, 100, 1, MG);
      // screen: a dark frame with film perforations and a pixel hero scene
      p.rect(8, 3, 84, 22, '#23233f');
      for (let x = 10; x < 90; x += 4) {
        p.rect(x, 4, 2, 2, WH);
        p.rect(x, 22, 2, 2, WH);
      }
      p.rect(10, 7, 80, 14, '#3d3a8a');
      p.rect(10, 7, 80, 4, '#4b4aa8');
      p.rect(10, 17, 80, 4, '#2e2f6b');
      for (const [x, y] of [
        [16, 9],
        [26, 12],
        [72, 9],
        [82, 13],
        [62, 18],
        [34, 17],
      ] as const) {
        p.rect(x, y, 2, 2, LYEL);
        p.px(x - 1, y, YEL);
        p.px(x + 2, y, YEL);
        p.px(x, y - 1, YEL);
        p.px(x, y + 2, YEL);
      }
      // the hero: a kid in a red cap, arms up
      const hx = 44;
      p.rect(hx + 3, 9, 8, 3, RED);
      p.rect(hx + 1, 11, 6, 2, RED);
      p.rect(hx + 3, 12, 8, 5, '#ffc9a8');
      p.px(hx + 5, 14, OL);
      p.px(hx + 8, 14, OL);
      p.rect(hx + 5, 16, 4, 1, DRED);
      p.rect(hx + 2, 17, 10, 4, BLU);
      p.rect(hx + 2, 17, 10, 1, lite(BLU));
      p.rect(hx, 12, 2, 6, '#ffc9a8');
      p.rect(hx + 12, 12, 2, 6, '#ffc9a8');
      p.rect(hx + 3, 21, 3, 1, '#2e6fc0');
      p.rect(hx + 8, 21, 3, 1, '#2e6fc0');
      // a speech bubble with a heart
      p.rect(64, 9, 12, 7, WH);
      p.px(65, 16, WH);
      p.px(64, 17, WH);
      p.rect(67, 11, 2, 2, RED);
      p.rect(70, 11, 2, 2, RED);
      p.rect(67, 13, 5, 1, RED);
      p.rect(68, 14, 3, 1, RED);
      // title card words as blocks
      p.rect(16, 18, 6, 2, WH);
      p.rect(24, 18, 4, 2, WH);
      p.rect(30, 18, 5, 2, WH);
      // curtains and valance
      for (const x0 of [0, 92]) {
        p.rect(x0, 0, 8, 25, RED);
        for (const f of [1, 4, 6]) p.rect(x0 + f, 3, 1, 22, DRED);
        p.rect(x0 + 2, 3, 1, 22, lite(RED));
        p.rect(x0, 23, 8, 2, DRED);
      }
      p.rect(0, 0, 100, 3, DRED);
      for (let x = 0; x < 100; x += 4) p.rect(x, 2, 4, 1, RED);
      p.rect(0, 0, 100, 1, RED);
    },
  },
  'cinema-seat': {
    th: 'เก้าอี้โรงหนัง (มองจากด้านหลัง)',
    w: 16,
    h: 15,
    draw: (p) => {
      p.rect(1, 0, 14, 11, RED);
      p.rect(1, 0, 14, 2, lite(RED));
      p.rect(3, 2, 10, 3, '#f06a5e');
      p.rect(1, 9, 14, 2, DRED);
      p.rect(0, 5, 2, 10, DRED);
      p.rect(14, 5, 2, 10, DRED);
      p.rect(0, 5, 2, 1, RED);
      p.rect(14, 5, 2, 1, RED);
      p.rect(2, 11, 12, 4, DRED);
      p.rect(2, 11, 12, 1, RED);
    },
  },
  'zoo-fence': {
    th: 'รั้วไม้คอกสัตว์',
    w: 112,
    h: 14,
    draw: (p) => {
      p.rect(0, 3, 112, 2, WOOD);
      p.rect(0, 3, 112, 1, lite(WOOD));
      p.rect(0, 9, 112, 2, WOOD);
      p.rect(0, 9, 112, 1, lite(WOOD));
      p.rect(0, 10, 112, 1, dark(WOOD));
      for (let x = 1; x < 112; x += 18) {
        p.rect(x, 0, 4, 14, DWOOD);
        p.rect(x, 0, 1, 14, WOOD);
        p.rect(x, 0, 4, 1, lite(DWOOD));
      }
    },
  },
  elephant: {
    th: 'ช้าง',
    w: 34,
    h: 26,
    draw: (p) => {
      const G = '#9da3b7';
      for (const x of [7, 12, 21, 26]) {
        p.rect(x, 17, 4, 8, G);
        p.rect(x, 17, 1, 8, lite(G));
        p.rect(x, 24, 4, 1, '#cfc7d6');
      }
      p.rect(12, 17, 1, 8, dark(G));
      p.rect(26, 17, 1, 8, dark(G));
      p.ell(14, 12, 12, 8, G, true);
      p.ell(27, 10, 6.5, 6.5, G, true);
      p.ell(22, 11, 4, 6, '#6c6e85');
      p.ell(22, 10, 3, 5, '#8b8bab');
      p.rect(29, 14, 4, 9, G); // trunk
      p.rect(31, 14, 2, 9, dark(G));
      p.rect(30, 23, 4, 2, G);
      p.px(31, 9, OL);
      p.rect(32, 15, 2, 1, WH); // tusk
      p.px(33, 16, WH);
      p.line(2, 8, 0, 14, '#6c6e85'); // tail
      p.px(0, 14, DG);
    },
  },
  zebra: {
    th: 'ม้าลาย',
    w: 28,
    h: 22,
    draw: (p) => {
      for (const x of [7, 10, 19, 22]) {
        p.rect(x, 12, 2, 9, WH);
        p.rect(x, 19, 2, 2, DG);
      }
      p.rect(7, 4, 18, 9, WH);
      p.rect(7, 12, 18, 1, LG);
      for (let x = 9; x < 24; x += 3) p.rect(x, 4, 1, 9, DG);
      p.rect(4, 0, 4, 9, WH);
      p.rect(4, 1, 1, 8, DG);
      p.rect(0, 2, 6, 5, WH);
      p.rect(0, 5, 3, 3, DG);
      p.rect(3, 1, 2, 1, DG);
      p.px(3, 3, OL);
      p.rect(6, 0, 1, 7, DG);
      p.rect(25, 5, 2, 7, DG);
      p.rect(7, 4, 18, 1, WH);
    },
  },
  car: {
    th: 'รถยนต์จอดที่ปั๊ม',
    w: 48,
    h: 24,
    draw: (p) => {
      p.rect(2, 10, 44, 8, BLU);
      p.rect(2, 10, 44, 2, lite(BLU));
      p.rect(2, 16, 44, 2, DBLU);
      p.rect(10, 3, 26, 8, BLU);
      p.rect(10, 3, 26, 1, lite(BLU));
      p.rect(12, 4, 10, 6, LSKY);
      p.rect(24, 4, 10, 6, LSKY);
      p.rect(12, 4, 10, 2, '#7cb6e6');
      p.rect(24, 4, 10, 2, '#7cb6e6');
      p.rect(22, 4, 2, 7, DBLU);
      p.rect(0, 12, 3, 3, LYEL); // headlight
      p.rect(45, 12, 3, 3, RED);
      p.rect(0, 15, 48, 2, MG);
      p.rect(0, 15, 48, 1, LG);
      p.rect(8, 13, 3, 1, DBLU);
      p.rect(30, 13, 3, 1, DBLU);
      for (const cx of [11, 37]) {
        p.ell(cx, 19, 4.6, 4.6, DG, true);
        p.ell(cx, 19, 2.2, 2.2, LG);
        p.px(cx, 19, MG);
      }
    },
  },
  pig: {
    th: 'หมู',
    w: 26,
    h: 15,
    draw: (p) => {
      for (const x of [6, 9, 18, 21]) {
        p.rect(x, 10, 3, 5, '#d97c95');
        p.rect(x, 14, 3, 1, DG);
      }
      p.ell(14, 7, 10.5, 6.5, PINK, true);
      p.ell(4.5, 7, 4.8, 4.8, PINK, true);
      p.rect(0, 7, 3, 3, '#f7c1cf');
      p.px(1, 8, '#b95c7a');
      p.px(2, 8, '#b95c7a');
      p.px(3, 3, '#d97c95');
      p.px(5, 2, '#d97c95');
      p.px(4, 2, '#d97c95');
      p.px(4, 5, OL);
      p.px(24, 5, '#d97c95');
      p.px(25, 4, '#d97c95');
      p.px(25, 6, '#d97c95');
      p.rect(10, 11, 8, 1, '#d97c95');
    },
  },
  'hen-white': { th: 'ไก่ขาว', w: 11, h: 11, draw: (p) => hen(p, WH, LG) },
  'hen-brown': { th: 'ไก่น้ำตาล', w: 11, h: 11, draw: (p) => hen(p, WOOD, DWOOD) },
  tree: {
    th: 'ต้นไม้ใหญ่',
    w: 30,
    h: 40,
    draw: (p) => treeArt(p, 30, 40),
  },
  'tree-small': {
    th: 'ต้นไม้เล็ก',
    w: 22,
    h: 30,
    draw: (p) => treeArt(p, 22, 30),
  },
  'ship-rail': {
    th: 'ราวกั้นดาดฟ้าเรือ',
    w: 112,
    h: 16,
    draw: (p) => {
      p.rect(0, 0, 112, 2, WH);
      p.rect(0, 1, 112, 1, LG);
      p.rect(0, 7, 112, 1, WH);
      p.rect(0, 12, 112, 1, WH);
      for (let x = 1; x < 112; x += 14) {
        p.rect(x, 0, 3, 16, WH);
        p.rect(x + 2, 0, 1, 16, LG);
        p.rect(x - 1, 14, 5, 2, MG);
      }
    },
  },
  'iss-rack-a': { th: 'ตู้อุปกรณ์สถานีอวกาศ (ฟ้า)', w: 18, h: 32, draw: (p) => issRack(p, BLU, RED) },
  'iss-rack-b': { th: 'ตู้อุปกรณ์สถานีอวกาศ (เหลือง)', w: 18, h: 32, draw: (p) => issRack(p, YEL, BLU) },
  handrail: {
    th: 'ราวจับ',
    w: 112,
    h: 5,
    draw: (p) => {
      p.rect(0, 1, 112, 3, YEL);
      p.rect(0, 1, 112, 1, LYEL);
      p.rect(0, 3, 112, 1, ORG);
      for (let x = 6; x < 112; x += 24) {
        p.rect(x, 0, 3, 5, MG);
        p.rect(x, 4, 3, 1, DG);
      }
    },
  },
  hatch: {
    th: 'ประตูช่องต่อโมดูล',
    w: 26,
    h: 30,
    draw: (p) => {
      p.ell(12.5, 14.5, 13, 15, LG, true);
      p.ell(12.5, 14.5, 10, 12, MG);
      p.ell(12.5, 14.5, 8, 10, LG);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        p.px(Math.round(12.5 + Math.cos(a) * 11.2), Math.round(14.5 + Math.sin(a) * 13.2), DG);
      }
      p.line(12, 6, 12, 23, DG);
      p.line(5, 14, 20, 14, DG);
      p.ell(12.5, 14.5, 2.4, 2.4, YEL, true);
      p.rect(9, 3, 7, 2, YEL);
      p.rect(9, 3, 7, 1, LYEL);
    },
  },
  'aisle-runner': {
    th: 'พรมแดงทางเดินงานแต่ง',
    w: 30,
    h: 46,
    flat: true,
    draw: (p) => {
      p.rect(0, 0, 30, 46, '#b04a3c');
      p.rect(0, 0, 30, 1, '#c85a4a');
      p.rect(0, 0, 1, 46, YEL);
      p.rect(29, 0, 1, 46, YEL);
      p.rect(1, 0, 1, 46, '#8e3a30');
      p.rect(28, 0, 1, 46, '#8e3a30');
      for (let y = 3; y < 46; y += 6) for (let x = 5; x < 26; x += 5) p.px(x, y, '#c85a4a');
      p.rect(0, 45, 30, 1, '#8e3a30');
    },
  },
  'float-shadow': {
    th: 'เงาใต้นักบินลอย',
    w: 16,
    h: 4,
    flat: true,
    draw: (p) => p.ell(7.5, 1.5, 7.5, 1.6, '#8b8bab'),
  },
};

// ---------- wedding outfits, drawn over the player's body (front frame, 16 x 32) ----------
// The avatar keeps its own body, eyes and hair; only the clothes are drawn (rows 23-31 of the frame, plus veil, crown and
// bouquet over the hair). Colours: X outline, w white, l shaded white, p pink, g green, n navy, N lapel, k black, r red, s skin.
const WED_PAL: Record<string, string> = {
  X: OL,
  w: WH,
  l: '#8f87b0',
  p: PINK,
  P: '#d97c95',
  g: GRN,
  G: LGRN,
  n: '#2c3150',
  N: '#4a5280',
  k: '#1b1b2a',
  r: RED,
  s: '#ffb893',
  v: '#ebe4f2',
  y: YEL,
};
const WED: Record<'bride' | 'groom', { under: string[]; over: string[] }> = {
  bride: {
    under: [
      '.ll..........ll.',
      '.lwwwwwwwwwwwwl.',
      '..wwwwwwwwwwww..',
      '...pppppppppp...',
      '.XwwwwwwwwwwwwX.',
      'XwwwlwwwwwwlwwwX',
      'XwwwlwwwwwwlwwwX',
      'XwlwwwwllwwwwlwX',
      'XlwlwlwlwlwlwlwX',
    ],
    over: [],
  },
  groom: {
    under: [
      '.nn..........nn.',
      '.nnnnnwwwwnnnnn.',
      'XnnnnnkkkknnnnnX',
      'XnwnnnNwwNnnnwnX',
      '...nnnNwwNnnn...',
      '...nnnnnnnnnn...',
      '...kkkkkkkkkk...',
      '...kkkk..kkkk...',
      '....kk....kk....',
    ],
    over: [],
  },
};
/** Veil, flower crown and bouquet of the bride, drawn over the hair (frame rows keyed by row number). */
const BRIDE_OVER: Record<number, string> = {
  10: '......w..w......',
  11: '....p.w..wp.....',
  19: 'Xv............vX',
  20: 'Xv............vX',
  21: 'Xvv..........vvX',
  22: 'Xvv..........vvX',
  23: 'Xvv..........vvX',
  25: '......pwpp......',
  26: '.....pwpwpw.....',
  27: '....s.gggg.s....',
  28: '.......gg.......',
};
const wedCache = new Map<string, HTMLCanvasElement>();
/** One wedding layer ('under' goes before the hair, 'over' after it) as a 16 x 32 canvas. */
export function weddingLayer(kind: 'bride' | 'groom', layer: 'under' | 'over'): HTMLCanvasElement {
  const key = `${kind}.${layer}`;
  let c = wedCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 16;
  c.height = 32;
  const g = c.getContext('2d')!;
  const rows: Record<number, string> = {};
  if (layer === 'under') for (const [i, r] of WED[kind].under.entries()) rows[23 + i] = r;
  else if (kind === 'bride') Object.assign(rows, BRIDE_OVER);
  for (const [y, r] of Object.entries(rows))
    [...r].forEach((ch, x) => {
      const col = WED_PAL[ch];
      if (!col) return;
      g.fillStyle = col;
      g.fillRect(x, Number(y), 1, 1);
    });
  wedCache.set(key, c);
  return c;
}

const cache = new Map<string, HTMLCanvasElement>();
/** The piece as a ready canvas (outline included, the canvas is 1 px larger than the inner box on every side). */
export function drawnCanvas(id: string): HTMLCanvasElement {
  let c = cache.get(id);
  if (!c) {
    const d = DRAWN[id];
    if (!d) throw new Error(`missing drawn piece ${id}`);
    const p = new Pix(d.w, d.h);
    d.draw(p);
    if (!d.flat) p.outline();
    c = p.canvas();
    cache.set(id, c);
  }
  return c;
}

/** Draws a piece with its inner bottom-left at (x, base). */
export function drawDrawn(g: CanvasRenderingContext2D, id: string, x: number, base: number, flip = false) {
  const c = drawnCanvas(id);
  const d = DRAWN[id]!;
  const dx = x - 1;
  const dy = base - d.h - 1;
  if (!flip) g.drawImage(c, dx, dy);
  else {
    g.save();
    g.translate(dx + c.width, dy);
    g.scale(-1, 1);
    g.drawImage(c, 0, 0);
    g.restore();
  }
}

export const DRAWN_IDS = Object.keys(DRAWN);
