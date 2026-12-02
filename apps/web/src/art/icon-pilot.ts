// Icon concepts, round 2: tiny scenes composed from real LimeZu pieces (decor atlas, room builder, character parts).
// Private repo only: the sprites are LimeZu's and must not be shipped as the public icon without checking the licence note.
import decor from './decor.json';
import rooms from './rooms.json';

interface Item {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
const ITEMS = new Map<string, Item>((decor.items as Item[]).map((i) => [i.id, i]));
const OL = '#3A3A50';
const CREAM = '#F3EFE3';

interface Imgs {
  decor: HTMLImageElement;
  rooms: HTMLImageElement;
  chars: Record<string, HTMLImageElement>;
}
let IMGS: Imgs | undefined;
const CHAR_PARTS = ['body/Body_02', 'eyes/Eyes_01', 'outfit/Outfit_01_02', 'hair/Hairstyle_01_01'];

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error(src));
    i.src = src;
  });
}

interface Look {
  tex: boolean;
}

/** drawing context at native LimeZu pixels; (ox, oy) shifts the scene inside a larger canvas (maskable padding) */
class Scene {
  constructor(
    readonly c: CanvasRenderingContext2D,
    readonly M: number,
    readonly ox: number,
    readonly oy: number,
    readonly look: Look,
  ) {}
  R(x: number, y: number, w: number, h: number, col: string): void {
    this.c.fillStyle = col;
    this.c.fillRect(this.ox + x, this.oy + y, w, h);
  }
  /** full-bleed background */
  fill(col: string): void {
    this.c.fillStyle = col;
    this.c.fillRect(0, 0, this.M, this.M);
  }
  floor(id = 'wood-gold', y0 = 0): void {
    const f = rooms.floors.find((r) => r.id === id);
    if (!f || !IMGS) return;
    for (let y = y0; y < this.M; y += 32)
      for (let x = 0; x < this.M; x += 48) this.c.drawImage(IMGS.rooms, f.x, f.y, 48, 32, x, y, 48, 32);
  }
  /** wall strip from the top of the canvas down to oy + h: cap, stretched body, baseboard (rows from the room-builder cream wall) */
  wall(h: number, id = 'cream', x0 = 0, x1 = this.M): void {
    const w = rooms.walls.find((r) => r.id === id);
    if (!w || !IMGS) return;
    const bottom = this.oy + h;
    for (let x = x0; x < x1; x += 46) {
      const tw = Math.min(46, x1 - x);
      this.c.drawImage(IMGS.rooms, w.x + 1, w.y, tw, 6, x, 0, tw, 6);
      this.c.drawImage(IMGS.rooms, w.x + 1, w.y + 8, tw, 1, x, 6, tw, bottom - 12);
      this.c.drawImage(IMGS.rooms, w.x + 1, w.y + 26, tw, 6, x, bottom - 6, tw, 6);
    }
  }
  sp(id: string, x: number, y: number, flip = false): void {
    const it = ITEMS.get(id);
    if (!it || !IMGS) return;
    if (flip) {
      this.c.save();
      this.c.translate(this.ox + x + it.w, this.oy + y);
      this.c.scale(-1, 1);
      this.c.drawImage(IMGS.decor, it.x, it.y, it.w, it.h, 0, 0, it.w, it.h);
      this.c.restore();
    } else this.c.drawImage(IMGS.decor, it.x, it.y, it.w, it.h, this.ox + x, this.oy + y, it.w, it.h);
  }
  /** 9-slice stretch of a sprite to w x h (edge e px kept), for tables that come as one big texture */
  stretch(id: string, x: number, y: number, w: number, h: number, e = 6): void {
    const it = ITEMS.get(id);
    if (!it || !IMGS) return;
    const xs = [0, e, it.w - e, it.w];
    const ys = [0, e, it.h - e, it.h];
    const xd = [0, e, w - e, w];
    const yd = [0, e, h - e, h];
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        this.c.drawImage(
          IMGS.decor,
          it.x + (xs[i] ?? 0),
          it.y + (ys[j] ?? 0),
          (xs[i + 1] ?? 0) - (xs[i] ?? 0),
          (ys[j + 1] ?? 0) - (ys[j] ?? 0),
          this.ox + x + (xd[i] ?? 0),
          this.oy + y + (yd[j] ?? 0),
          (xd[i + 1] ?? 0) - (xd[i] ?? 0),
          (yd[j + 1] ?? 0) - (yd[j] ?? 0),
        );
      }
  }
  /** a seated LimeZu character (sit pose row 4), cropped to sy..sy+sh of the 16x32 frame */
  char(x: number, y: number, frame = 0, sy = 0, sh = 32): void {
    if (!IMGS) return;
    for (const p of CHAR_PARTS) {
      const im = IMGS.chars[p];
      if (im) this.c.drawImage(im, frame * 16, 128 + sy, 16, sh, this.ox + x, this.oy + y + sy, 16, sh);
    }
  }
  /** little hanging name plate */
  plate(x: number, y: number, w: number): void {
    this.R(x, y, w, 6, OL);
    this.R(x + 1, y + 1, w - 2, 4, CREAM);
    this.R(x + 2, y + 2, w - 4, 1, '#8B6B4A');
    this.R(x + 3, y + 4, Math.max(2, w - 7), 1, '#B59A78');
    this.R(x + 2, y - 2, 1, 2, OL);
    this.R(x + w - 3, y - 2, 1, 2, OL);
  }
}

type Draw = (s: Scene) => void;
interface Concept {
  id: string;
  label: string;
  title: string;
  idea: string;
  d48: Draw;
  d32: Draw;
  d16: Draw;
}

// colours sampled from the LimeZu sprites, for the hand-drawn 16px versions
const K = {
  wood: '#C98F55',
  woodD: '#8B5A33',
  floor: '#AF8E49',
  floorD: '#937D66',
  screen: '#5B8FD0',
  pc: '#E8E8F0',
  chair: '#5A5A70',
  leaf: '#4E9A5A',
  leafD: '#2F6E43',
  pot: '#9A9AAE',
  door: '#A9743F',
  doorD: '#7E5230',
  base: '#C4BEB6',
  cap: '#F8F8F8',
  sofa: '#7A7A92',
  sofaD: '#5A5A70',
  lamp: '#F0D890',
  skin: '#F2C9A5',
};
function wall16(s: Scene, h: number): void {
  s.R(0, 0, 16, 2, K.cap);
  s.R(0, 2, 16, h - 3, CREAM);
  s.R(0, h - 3, 16, 1, K.base);
  s.R(0, h - 2, 16, 2, OL);
}

const CONCEPTS: Concept[] = [
  {
    id: 'a',
    label: 'ก',
    title: 'มุมออฟฟิศเล็กๆ',
    idea: 'โต๊ะคอมของ LimeZu พร้อมเก้าอี้และต้นไม้ บนพื้นไม้กับผนังครีม เหมือนซูมเข้าไปในห้องทำงานของเกม',
    d48(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(16);
      }
      s.sp('plant-office', 0, 18);
      s.sp('computer-desk', 15, 13);
      s.sp('office-chair-grey', 31, 25);
    },
    d32(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(10);
      }
      s.sp('computer-desk', 1, 5);
      s.sp('office-chair', 18, 11);
      s.sp('flower-pot', 18, 19);
    },
    d16(s) {
      if (s.look.tex) {
        s.fill(K.floor);
        wall16(s, 6);
      }
      s.R(4, 2, 8, 6, OL);
      s.R(5, 3, 6, 4, K.screen);
      s.R(6, 3, 3, 1, '#9CC4F0');
      s.R(7, 8, 2, 1, OL);
      s.R(1, 9, 14, 1, OL);
      s.R(2, 9, 12, 3, K.wood);
      s.R(2, 12, 12, 2, K.woodD);
      s.R(1, 9, 1, 5, OL);
      s.R(14, 9, 1, 5, OL);
      s.R(1, 14, 14, 1, OL);
      s.R(5, 10, 6, 1, K.pc);
      s.R(6, 12, 4, 4, OL);
      s.R(7, 12, 2, 3, K.chair);
    },
  },
  {
    id: 'b',
    label: 'ข',
    title: 'ตัวละครนั่งทำงาน',
    idea: 'ตัวละคร LimeZu ท่านั่งจริงจากชุดสร้างตัวละคร นั่งหลังโต๊ะกว้างมีจอและโคมไฟ มุมมองเดียวกับในเกม',
    d48(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(17);
      }
      s.char(24, 4, 6);
      s.sp('desk-wide-beige', 3, 27);
      s.sp('monitor', 8, 18);
    },
    d32(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(10);
      }
      s.char(13, 0, 6);
      s.sp('wood-table', 3, 20);
      s.sp('monitor', 1, 11);
    },
    d16(s) {
      if (s.look.tex) {
        s.fill(K.floor);
        wall16(s, 6);
      }
      s.char(6, -6, 6);
      s.R(0, 10, 16, 6, OL);
      s.R(1, 11, 14, 2, K.wood);
      s.R(1, 13, 14, 2, K.woodD);
      s.R(0, 5, 6, 5, OL);
      s.R(1, 6, 4, 3, K.screen);
    },
  },
  {
    id: 'c',
    label: 'ค',
    title: 'ประตูห้องพร้อมป้ายชื่อ',
    idea: 'ประตูไม้ของ LimeZu บนผนังครีม มีป้ายชื่อห้องเล็กๆ แขวนไว้และพรมเช็ดเท้า เล่าเรื่องห้องส่วนตัวที่ต้องเคาะ',
    d48(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(38);
      }
      s.sp('plant-office-small', 0, 14);
      s.sp('door-wood', 13, 5);
      s.plate(18, 12, 12);
      s.sp('doormat-brown', 17, 38);
      s.sp('flower-pot', 36, 28);
    },
    d32(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(26);
      }
      s.sp('door-wood', 4, 0);
      s.plate(8, 7, 10);
      s.sp('flower-pot', 19, 17);
    },
    d16(s) {
      if (s.look.tex) {
        s.fill(K.floor);
        s.R(0, 0, 16, 14, CREAM);
        s.R(0, 0, 16, 1, K.cap);
        s.R(0, 13, 16, 1, K.base);
        s.R(0, 14, 16, 2, OL);
      }
      s.R(3, 0, 10, 14, OL);
      s.R(4, 1, 8, 13, K.door);
      s.R(10, 1, 2, 13, K.doorD);
      s.R(5, 3, 5, 3, OL);
      s.R(6, 4, 3, 1, CREAM);
      s.R(6, 5, 3, 0, CREAM);
      s.R(9, 9, 1, 1, '#F0D890');
      s.R(4, 14, 8, 2, '#8B5A33');
    },
  },
  {
    id: 'd',
    label: 'ง',
    title: 'มุมนั่งเล่นในกรอบหน้าต่าง',
    idea: 'โซฟา โคมไฟ และพรมของ LimeZu ในกรอบหน้าต่างไม้ เหมือนแอบมองเข้าไปในห้องพักผ่อนอบอุ่น',
    d48(s) {
      const frame = s.look.tex ? '#625245' : '#4A4FE0';
      s.fill(frame);
      s.R(2, 2, 44, 44, OL);
      s.c.save();
      s.c.beginPath();
      s.c.rect(s.ox + 3, s.oy + 3, 42, 42);
      s.c.clip();
      s.floor('cream');
      s.wall(18, 'cream', 3, 45);
      s.sp('doormat-beige', 9, 33);
      s.sp('floor-lamp-white', 29, 6);
      s.sp('sofa-grey', 6, 16);
      s.sp('bonsai-pot', 4, 24);
      s.c.restore();
    },
    d32(s) {
      const frame = s.look.tex ? '#625245' : '#4A4FE0';
      s.fill(frame);
      s.R(1, 1, 30, 30, OL);
      s.c.save();
      s.c.beginPath();
      s.c.rect(s.ox + 2, s.oy + 2, 28, 28);
      s.c.clip();
      s.floor('cream');
      s.wall(14, 'cream', 2, 30);
      s.sp('armchair-grey', 3, 7);
      s.sp('lamp-cream', 18, 17);
      s.sp('fern', 12, 14);
      s.c.restore();
    },
    d16(s) {
      s.fill(s.look.tex ? '#625245' : '#4A4FE0');
      s.R(1, 1, 14, 14, OL);
      s.R(2, 2, 12, 12, '#E4DCD0');
      s.R(2, 2, 12, 4, CREAM);
      s.R(2, 5, 12, 1, K.base);
      s.R(3, 7, 7, 5, K.sofaD);
      s.R(4, 8, 5, 3, K.sofa);
      s.R(11, 4, 2, 4, K.lamp);
      s.R(12, 8, 1, 4, OL);
    },
  },
  {
    id: 'e',
    label: 'จ',
    title: 'ห้องประชุม',
    idea: 'โต๊ะประชุมยาวกับเก้าอี้และกระดานไวท์บอร์ดของ LimeZu บนพื้นไม้ บอกว่าที่นี่มีห้องประชุมให้นัดคุยกัน',
    d48(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(16);
      }
      s.sp('rolling-board', 8, 2);
      s.sp('chair-wood', 9, 17);
      s.sp('chair-wood', 27, 17);
      s.stretch('table-wood', 3, 26, 42, 18);
    },
    d32(s) {
      if (s.look.tex) {
        s.floor();
        s.wall(10);
      }
      s.sp('rolling-board', 0, 1);
      s.sp('wood-table', 4, 14);
      s.sp('chair-wood', 3, 10);
      s.sp('chair-wood', 17, 10);
    },
    d16(s) {
      if (s.look.tex) {
        s.fill(K.floor);
        wall16(s, 6);
      }
      s.R(2, 1, 12, 5, OL);
      s.R(3, 2, 10, 3, K.cap);
      s.R(4, 3, 4, 1, K.screen);
      s.R(1, 8, 14, 7, OL);
      s.R(2, 9, 12, 3, K.cap);
      s.R(2, 12, 12, 2, K.base);
      s.R(1, 7, 3, 1, K.chair);
      s.R(12, 7, 3, 1, K.chair);
    },
  },
];

function paint(c: Concept, n: 16 | 32 | 48 | 64, look: Look, round: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d');
  if (!ctx) return cv;
  ctx.imageSmoothingEnabled = false;
  if (!look.tex) {
    ctx.fillStyle = '#4A4FE0';
    ctx.fillRect(0, 0, n, n);
  }
  if (n === 64) c.d48(new Scene(ctx, 64, 8, 8, look));
  else (n === 48 ? c.d48 : n === 32 ? c.d32 : c.d16)(new Scene(ctx, n, 0, 0, look));
  if (round) {
    const cut = n === 16 ? [1] : n === 32 ? [2, 1] : [3, 1, 1];
    for (let r = 0; r < cut.length; r++) {
      const w = cut[r] ?? 0;
      for (const y of [r, n - 1 - r]) {
        ctx.clearRect(0, y, w, 1);
        ctx.clearRect(n - w, y, w, 1);
      }
    }
  }
  return cv;
}

function scaled(src: HTMLCanvasElement, size: number): HTMLCanvasElement {
  if (src.width === size) return src;
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, size, size);
  }
  return out;
}
/** 16 and 32 use hand-composed grids, 48/192 use the 48 scene (192 = 4x), 64 grid x8 = maskable 512 */
function icon(c: Concept, size: number, tex: boolean): HTMLCanvasElement {
  const look = { tex };
  if (size === 16) return paint(c, 16, look, true);
  if (size === 32) return paint(c, 32, look, true);
  return scaled(paint(c, 48, look, true), size);
}
function maskable(c: Concept, tex: boolean): HTMLCanvasElement {
  return scaled(paint(c, 64, { tex }, false), 512);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function show(cv: HTMLCanvasElement, cssSize: number): HTMLCanvasElement {
  cv.style.width = `${cssSize}px`;
  cv.style.height = `${cssSize}px`;
  cv.className = 'px';
  return cv;
}
function figure(cv: HTMLCanvasElement, cssSize: number, cap: string): HTMLElement {
  const f = el('figure', 'fig');
  f.append(show(cv, cssSize), el('figcaption', undefined, cap));
  return f;
}
function sizesRow(c: Concept, tex: boolean): HTMLElement {
  const row = el('div', 'row');
  row.append(
    figure(icon(c, 16, tex), 16, '16 วาดมือที่ 16 จริง'),
    figure(icon(c, 16, tex), 64, '16 ขยาย 4 เท่า'),
    figure(icon(c, 32, tex), 32, '32 จัดวางที่ 32 จริง'),
    figure(icon(c, 32, tex), 96, '32 ขยาย 3 เท่า'),
    figure(icon(c, 48, tex), 48, '48 (พิกเซลจริงของ LimeZu)'),
    figure(icon(c, 192, tex), 192, '192 (ขยาย 4 เท่า)'),
  );
  const m = el('figure', 'fig mask');
  const wrap = el('div', 'maskwrap');
  wrap.append(show(maskable(c, tex), 256), el('div', 'safe'));
  m.append(wrap, el('figcaption', undefined, 'maskable 512 (วงกลมคือ safe zone 80%)'));
  row.append(m);
  return row;
}
function tabStrip(c: Concept, tex: boolean, dark: boolean): HTMLElement {
  const s = el('div', dark ? 'tabs dark' : 'tabs');
  const t = el('div', 'tab on');
  t.append(show(icon(c, 16, tex), 16), el('span', undefined, 'ตั้งวง'));
  const t2 = el('div', 'tab');
  t2.append(el('i', 'dot'), el('span', undefined, 'แท็บอื่น'));
  s.append(t, t2);
  return s;
}
const FAKE: Array<[string, string, string]> = [
  ['โน้ต', '#F2D16B', '#fff'],
  ['ปฏิทิน', '#EDEDED', '#D5483A'],
  ['รูปภาพ', '#E9E4F5', '#7B6FD0'],
  ['แผนที่', '#8CCB9B', '#fff'],
  ['เพลง', '#E86A8A', '#fff'],
  ['กล้อง', '#9AA0AA', '#222'],
  ['อีเมล', '#5AA2EA', '#fff'],
  ['ตั้งค่า', '#B8BCC6', '#444'],
];
function phone(c: Concept, tex: boolean): HTMLElement {
  const p = el('div', 'phone');
  const grid = el('div', 'apps');
  FAKE.forEach(([name, bg, fg], i) => {
    if (i === 3) {
      const a = el('div', 'app');
      const wrap = el('div', 'sq');
      wrap.append(show(scaled(paint(c, 48, { tex }, false), 48), 56));
      a.append(wrap, el('span', undefined, 'ตั้งวง'));
      grid.append(a);
    }
    const a = el('div', 'app');
    const sq = el('div', 'sq');
    sq.style.background = bg;
    sq.style.color = fg;
    sq.textContent = name.slice(0, 1);
    a.append(sq, el('span', undefined, name));
    grid.append(a);
  });
  p.append(grid);
  return p;
}
function appHeader(c: Concept, tex: boolean): HTMLElement {
  const h = el('div', 'apphead');
  h.append(show(icon(c, 32, tex), 32), el('b', undefined, 'ตั้งวง'), el('span', undefined, 'ออฟฟิศของทีม'));
  return h;
}
function card(c: Concept, tex: boolean): HTMLElement {
  const s = el('section', 'card');
  s.append(el('h3', undefined, `${c.label}. ${c.title}`), el('p', 'idea', c.idea), sizesRow(c, tex));
  const mock = el('div', 'mock');
  const left = el('div', 'col');
  left.append(el('h4', undefined, 'แท็บเบราว์เซอร์ (สว่าง / มืด)'), tabStrip(c, tex, false), tabStrip(c, tex, true));
  left.append(el('h4', undefined, 'มุมซ้ายบนของแอป'), appHeader(c, tex));
  const right = el('div', 'col');
  right.append(el('h4', undefined, 'หน้าจอโฮมมือถือ'), phone(c, tex));
  mock.append(left, right);
  s.append(mock);
  return s;
}
function render(tex: boolean): void {
  const root = document.getElementById('concepts');
  if (root) root.replaceChildren(...CONCEPTS.map((c) => card(c, tex)));
  const best = document.getElementById('best');
  const pick = CONCEPTS[2];
  if (best && pick) {
    const both = el('div', 'row');
    for (const t of [true, false]) {
      both.append(
        figure(icon(pick, 16, t), 32, t ? 'พื้น LimeZu 16' : 'indigo 16'),
        figure(icon(pick, 32, t), 64, '32'),
        figure(icon(pick, 192, t), 192, '192'),
        figure(maskable(pick, t), 192, 'maskable'),
      );
    }
    const tabs = el('div', 'col');
    for (const t of [true, false]) tabs.append(tabStrip(pick, t, false), tabStrip(pick, t, true));
    best.replaceChildren(both, tabs);
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-tex]'))
    b.setAttribute('aria-pressed', String((b.dataset.tex === '1') === tex));
}

async function main(): Promise<void> {
  const [d, r, ...ch] = await Promise.all([
    load('/decor/limezu-16.png'),
    load('/rooms/limezu-rooms-16.png'),
    ...CHAR_PARTS.map((p) => load(`/chars/full/${p}.png`)),
  ]);
  const chars: Record<string, HTMLImageElement> = {};
  CHAR_PARTS.forEach((p, i) => {
    const im = ch[i];
    if (im) chars[p] = im;
  });
  if (!d || !r) return;
  IMGS = { decor: d, rooms: r, chars };
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-tex]'))
    b.addEventListener('click', () => render(b.dataset.tex === '1'));
  render(true);
}
main();
