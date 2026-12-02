// Icon concepts for the "office จำลอง" app: original pixel art on a 32x32 grid (favicons get a hand-drawn 16x16).
type Key = string;
type Cell = string | null;
interface Look {
  bg: string;
  sh: string;
}
const LOOKS: Record<string, Look> = {
  indigo: { bg: '#4A4FE0', sh: '#3A3EB5' },
  warm: { bg: '#F2D3A8', sh: '#D6B085' },
};
const P: Record<Key, string> = {
  o: '#343246',
  w: '#F6E8D0',
  W: '#DCC9B0',
  r: '#D9806B',
  R: '#B35F5C',
  y: '#FFD98E',
  Y: '#F0B35E',
  t: '#5C9AA0',
  T: '#3E6F7C',
  g: '#A8E6D8',
  G: '#6CC1B6',
  b: '#C08A5E',
  B: '#8E6045',
  c: '#D9A878',
  h: '#FFFFFF',
  p: '#7A7694',
  P: '#58546F',
  s: '#F2C9A5',
  S: '#D9A484',
  n: '#6A4A3A',
  l: '#7DB88A',
  L: '#4F8A66',
};

class Grid {
  readonly cells: Cell[];
  constructor(
    readonly n: number,
    readonly look: Look,
  ) {
    this.cells = new Array<Cell>(n * n).fill(null);
  }
  private col(k: Key): string {
    return k === 'sh' ? this.look.sh : (P[k] ?? k);
  }
  px(x: number, y: number, k: Key): void {
    if (x >= 0 && y >= 0 && x < this.n && y < this.n) this.cells[y * this.n + x] = this.col(k);
  }
  R(x: number, y: number, w: number, h: number, k: Key): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, k);
  }
  /** outlined box: 1px #343246 border, fill inside */
  box(x: number, y: number, w: number, h: number, fill: Key): void {
    this.R(x, y, w, h, 'o');
    this.R(x + 1, y + 1, w - 2, h - 2, fill);
  }
  /** pitched roof: rows widen by dw from width w0, two-tone left/right, outlined silhouette */
  roof(cx: number, y0: number, rows: number, w0: number, dw: number, end: number): void {
    for (let i = 0; i < rows; i++) {
      const w = w0 + i * dw;
      const x0 = cx - w / 2;
      this.R(x0, y0 + i, w, 1, i === 0 ? 'o' : i === rows - 1 ? 'R' : 'r');
      this.R(cx, y0 + i, w / 2, 1, i === 0 ? 'o' : 'R');
      if (i > 0) {
        this.R(x0, y0 + i, end, 1, 'o');
        this.R(x0 + w - end, y0 + i, end, 1, 'o');
      }
    }
  }
}

// ---------- 32x32 ----------
function building32(g: Grid): void {
  g.R(5, 27, 22, 2, 'sh');
  g.roof(16, 5, 6, 6, 4, 2);
  g.box(6, 11, 20, 16, 'w');
  g.R(7, 12, 18, 1, 'W');
  const win = (x: number, y: number): void => {
    g.R(x, y, 4, 4, 'o');
    g.R(x + 1, y + 1, 2, 2, 'y');
    g.px(x + 1, y + 2, 'Y');
    g.px(x + 2, y + 2, 'Y');
    g.px(x + 1, y + 1, 'h');
  };
  for (const x of [8, 14, 20]) win(x, 13);
  win(8, 19);
  win(20, 19);
  g.R(13, 19, 6, 7, 'o');
  g.R(14, 20, 4, 6, 'b');
  g.R(17, 20, 1, 6, 'B');
  g.px(16, 23, 'y');
  g.R(12, 27, 8, 1, 'W');
  g.R(2, 24, 4, 3, 'L');
  g.R(3, 24, 2, 1, 'l');
  g.R(26, 24, 4, 3, 'L');
  g.R(27, 24, 2, 1, 'l');
}
function desk32(g: Grid): void {
  g.box(8, 5, 16, 11, 'p');
  g.R(10, 7, 12, 6, 'g');
  g.R(11, 8, 6, 1, 'h');
  g.R(11, 10, 8, 1, 'G');
  g.R(15, 16, 2, 2, 'P');
  g.box(3, 17, 26, 6, 'c');
  g.box(3, 22, 26, 6, 'B');
  g.R(4, 23, 24, 1, 'b');
  g.R(21, 24, 5, 2, 'b');
  g.px(23, 25, 'y');
  g.R(12, 18, 8, 1, 'P');
  g.R(10, 19, 11, 2, 'w');
  g.R(12, 20, 7, 1, 'W');
  g.box(5, 14, 4, 4, 'h');
  g.px(9, 15, 'o');
  g.px(9, 16, 'o');
  g.R(6, 15, 2, 1, 'Y');
  g.box(24, 14, 4, 3, 'r');
  g.R(25, 10, 2, 4, 'L');
  g.R(24, 11, 1, 2, 'l');
  g.R(27, 11, 1, 2, 'l');
  g.box(11, 23, 10, 5, 't');
  g.R(12, 24, 8, 1, 'g');
  g.R(15, 28, 2, 1, 'o');
  g.R(12, 29, 8, 1, 'o');
  g.px(12, 30, 'o');
  g.px(19, 30, 'o');
}
function chat32(g: Grid): void {
  g.R(2, 28, 16, 1, 'sh');
  g.roof(9, 13, 5, 2, 4, 2);
  g.box(2, 18, 15, 10, 'w');
  g.R(3, 19, 13, 1, 'W');
  g.R(4, 21, 4, 4, 'o');
  g.R(5, 22, 2, 2, 'y');
  g.px(5, 22, 'h');
  g.R(10, 22, 5, 6, 'o');
  g.R(11, 23, 3, 5, 'b');
  g.px(13, 25, 'y');
  g.box(12, 2, 18, 11, 'h');
  g.R(15, 12, 3, 1, 'h');
  g.R(14, 13, 1, 2, 'o');
  g.R(15, 13, 2, 1, 'h');
  g.px(17, 13, 'o');
  g.R(15, 14, 2, 1, 'o');
  for (const x of [17, 21, 25]) g.R(x, 6, 2, 2, x === 21 ? 'Y' : 'r');
}
function door32(g: Grid): void {
  g.R(4, 28, 24, 1, 'sh');
  g.box(7, 3, 18, 25, 'w');
  g.box(9, 5, 14, 22, 'b');
  g.R(10, 6, 12, 1, 'c');
  g.R(11, 15, 10, 10, 'B');
  g.R(12, 16, 8, 8, 'b');
  g.R(12, 16, 8, 1, 'c');
  g.px(13, 7, 'o');
  g.px(18, 7, 'o');
  g.box(12, 8, 8, 5, 'w');
  g.R(13, 9, 6, 1, 'P');
  g.R(14, 11, 4, 1, 'p');
  g.R(19, 19, 2, 2, 'y');
  g.px(20, 20, 'Y');
  g.R(8, 27, 16, 1, 'r');
  g.R(27, 9, 2, 1, 'y');
  g.R(27, 12, 3, 1, 'y');
  g.R(27, 15, 2, 1, 'y');
}
function person32(g: Grid): void {
  g.box(2, 22, 28, 7, 'c');
  g.R(3, 26, 26, 2, 'B');
  g.box(3, 10, 10, 9, 'p');
  g.R(4, 11, 8, 6, 'g');
  g.R(5, 12, 5, 1, 'h');
  g.R(5, 14, 6, 1, 'G');
  g.R(7, 19, 2, 2, 'P');
  g.R(5, 21, 6, 1, 'P');
  g.box(15, 16, 12, 7, 'r');
  g.R(16, 17, 1, 5, 'g');
  g.box(17, 7, 8, 9, 's');
  g.R(18, 12, 1, 3, 'g');
  g.R(17, 7, 8, 3, 'n');
  g.R(17, 10, 1, 3, 'n');
  g.R(24, 10, 1, 4, 'n');
  g.R(19, 11, 1, 2, 'o');
  g.R(22, 11, 1, 2, 'o');
  g.R(23, 13, 1, 1, 'r');
  g.R(14, 21, 5, 2, 's');
  g.box(25, 18, 4, 4, 'h');
  g.R(26, 19, 2, 1, 'Y');
  g.px(29, 19, 'o');
  g.px(29, 20, 'o');
}
// ---------- 16x16 (hand drawn, not downscaled) ----------
function building16(g: Grid): void {
  g.roof(8, 2, 4, 4, 4, 1);
  g.box(2, 6, 12, 9, 'w');
  for (const x of [4, 7, 10]) g.R(x, 8, 2, 2, 'y');
  g.R(4, 11, 2, 2, 'y');
  g.R(10, 11, 2, 2, 'y');
  g.R(7, 11, 2, 3, 'b');
  g.R(3, 7, 10, 1, 'W');
}
function desk16(g: Grid): void {
  g.box(3, 1, 10, 7, 'p');
  g.R(4, 2, 8, 4, 'g');
  g.R(5, 3, 4, 1, 'h');
  g.R(7, 8, 2, 1, 'P');
  g.box(1, 9, 14, 3, 'c');
  g.box(1, 11, 14, 3, 'B');
  g.box(5, 12, 6, 3, 't');
  g.R(6, 15, 4, 1, 'o');
  g.px(2, 8, 'h');
}
function chat16(g: Grid): void {
  g.roof(4, 4, 4, 2, 2, 1);
  g.box(1, 8, 7, 7, 'w');
  g.R(4, 11, 2, 4, 'b');
  g.px(2, 10, 'y');
  g.box(7, 1, 8, 6, 'h');
  g.px(8, 6, 'h');
  g.px(8, 7, 'o');
  g.px(7, 7, 'o');
  for (const x of [9, 11, 13]) g.px(x, 3, 'Y');
}
function door16(g: Grid): void {
  g.box(3, 1, 10, 14, 'w');
  g.box(4, 2, 8, 12, 'b');
  g.R(6, 4, 4, 2, 'w');
  g.px(7, 5, 'P');
  g.px(8, 5, 'P');
  g.px(10, 8, 'y');
  g.R(14, 4, 2, 1, 'y');
  g.R(14, 7, 2, 1, 'y');
  g.R(14, 10, 2, 1, 'y');
  g.R(3, 15, 10, 1, 'r');
}
function person16(g: Grid): void {
  g.box(1, 5, 6, 5, 'p');
  g.R(2, 6, 4, 3, 'g');
  g.box(8, 7, 7, 4, 'r');
  g.box(9, 2, 5, 5, 's');
  g.R(9, 2, 5, 2, 'n');
  g.px(10, 4, 'o');
  g.px(12, 4, 'o');
  g.box(0, 10, 16, 5, 'c');
  g.R(1, 13, 14, 1, 'B');
}

export interface Concept {
  id: string;
  label: string;
  title: string;
  idea: string;
  d32: (g: Grid) => void;
  d16: (g: Grid) => void;
}
export const CONCEPTS: Concept[] = [
  {
    id: 'a',
    label: 'ก',
    title: 'ตึกออฟฟิศหลังเล็ก',
    idea: 'ตึกพิกเซลมีหน้าต่างสว่างอุ่น ประตูไม้ และพุ่มไม้ บอกทันทีว่าเป็นที่ทำงานที่มีคนอยู่',
    d32: building32,
    d16: building16,
  },
  {
    id: 'b',
    label: 'ข',
    title: 'โต๊ะทำงาน จอ และเก้าอี้',
    idea: 'โต๊ะไม้ จอเรืองแสงเขียวมิ้นต์ เก้าอี้ฟ้าอมเขียว มองเฉียงจากด้านบนเหมือนในเกม',
    d32: desk32,
    d16: desk16,
  },
  {
    id: 'c',
    label: 'ค',
    title: 'บ้านหลังเล็กกับฟองแชท',
    idea: 'บ้านเล็กมีประตูและหน้าต่าง ฟองแชทลอยทับมุมขวา เน้นการคุยกันในห้อง',
    d32: chat32,
    d16: chat16,
  },
  {
    id: 'd',
    label: 'ง',
    title: 'ประตูห้อง ป้ายชื่อ และเสียงเคาะ',
    idea: 'ประตูไม้พร้อมป้ายชื่อห้องแขวนไว้ มีขีดเคาะข้างประตู เล่าเรื่องห้องส่วนตัวและการเคาะขอเข้า',
    d32: door32,
    d16: door16,
  },
  {
    id: 'e',
    label: 'จ',
    title: 'คนนั่งทำงานหน้าจอ',
    idea: 'ตัวละครนั่งที่โต๊ะ หน้าจอเรืองแสงตกบนแก้ม สื่อสถานะ "กำลังทำงาน"',
    d32: person32,
    d16: person16,
  },
];

const CORNER32 = [3, 1, 1];
const CORNER16 = [1];

function cornerMask(n: number, round: boolean): (x: number, y: number) => boolean {
  const cut = n === 32 ? CORNER32 : CORNER16;
  return (x, y) => {
    if (!round) return true;
    for (let r = 0; r < cut.length; r++) {
      const c = cut[r] ?? 0;
      for (const yy of [r, n - 1 - r]) if (y === yy && (x < c || x >= n - c)) return false;
    }
    return true;
  };
}

function gridCanvas(c: Concept, n: 16 | 32, lookKey: string, fill: boolean, round: boolean): HTMLCanvasElement {
  const look = LOOKS[lookKey] ?? (LOOKS.indigo as Look);
  const g = new Grid(n, look);
  if (fill) g.R(0, 0, n, n, look.bg);
  (n === 32 ? c.d32 : c.d16)(g);
  const keep = cornerMask(n, round);
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d');
  if (!ctx) return cv;
  for (let i = 0; i < g.cells.length; i++) {
    const col = g.cells[i];
    const x = i % n;
    const y = Math.floor(i / n);
    if (!col || !keep(x, y)) continue;
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  }
  return cv;
}

/** "any" icon at a size: 16 uses the hand-drawn 16 grid, others scale the 32 grid with nearest neighbour. */
export function iconCanvas(c: Concept, size: number, lookKey: string): HTMLCanvasElement {
  const src = gridCanvas(c, size === 16 ? 16 : 32, lookKey, true, true);
  if (size === src.width) return src;
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0, size, size);
  return out;
}

/** maskable 512: full-bleed background, art at 11x (352px) centred inside the safe circle. */
export function maskableCanvas(c: Concept, lookKey: string): HTMLCanvasElement {
  const look = LOOKS[lookKey] ?? (LOOKS.indigo as Look);
  const art = gridCanvas(c, 32, lookKey, false, false);
  const out = document.createElement('canvas');
  out.width = 512;
  out.height = 512;
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, 512, 512);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(art, 80, 76, 352, 352);
  return out;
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

function sizesRow(c: Concept, look: string): HTMLElement {
  const row = el('div', 'row');
  row.append(
    figure(iconCanvas(c, 16, look), 16, '16 วาดที่ 16 จริง'),
    figure(iconCanvas(c, 16, look), 64, '16 ขยาย 4 เท่า'),
    figure(iconCanvas(c, 32, look), 32, '32 วาดที่ 32 จริง'),
    figure(iconCanvas(c, 32, look), 96, '32 ขยาย 3 เท่า'),
    figure(iconCanvas(c, 48, look), 48, '48'),
    figure(iconCanvas(c, 192, look), 192, '192'),
  );
  const m = el('figure', 'fig mask');
  const wrap = el('div', 'maskwrap');
  wrap.append(show(maskableCanvas(c, look), 256), el('div', 'safe'));
  m.append(wrap, el('figcaption', undefined, 'maskable 512 (วงกลมคือ safe zone 80%)'));
  row.append(m);
  return row;
}

function tabStrip(c: Concept, look: string, dark: boolean): HTMLElement {
  const s = el('div', dark ? 'tabs dark' : 'tabs');
  const t = el('div', 'tab on');
  t.append(show(iconCanvas(c, 16, look), 16), el('span', undefined, 'ตั้งวง'));
  const t2 = el('div', 'tab');
  const dot = el('i', 'dot');
  t2.append(dot, el('span', undefined, 'แท็บอื่น'));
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
function phone(c: Concept, look: string): HTMLElement {
  const p = el('div', 'phone');
  const grid = el('div', 'apps');
  const ours = (): HTMLElement => {
    const a = el('div', 'app');
    const cv = gridCanvas(c, 32, look, true, false);
    const wrap = el('div', 'sq');
    wrap.append(show(cv, 56));
    a.append(wrap, el('span', undefined, 'ตั้งวง'));
    return a;
  };
  FAKE.forEach(([name, bg, fg], i) => {
    if (i === 3) grid.append(ours());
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

function appHeader(c: Concept, look: string): HTMLElement {
  const h = el('div', 'apphead');
  h.append(show(iconCanvas(c, 32, look), 32), el('b', undefined, 'ตั้งวง'), el('span', undefined, 'ออฟฟิศของทีม'));
  return h;
}

function card(c: Concept, look: string, extra?: string): HTMLElement {
  const s = el('section', 'card');
  s.append(el('h3', undefined, `${c.label}. ${c.title}${extra ?? ''}`), el('p', 'idea', c.idea), sizesRow(c, look));
  const mock = el('div', 'mock');
  const left = el('div', 'col');
  left.append(el('h4', undefined, 'แท็บเบราว์เซอร์ (สว่าง / มืด)'), tabStrip(c, look, false), tabStrip(c, look, true));
  left.append(el('h4', undefined, 'มุมซ้ายบนของแอป'), appHeader(c, look));
  const right = el('div', 'col');
  right.append(el('h4', undefined, 'หน้าจอโฮมมือถือ'), phone(c, look));
  mock.append(left, right);
  s.append(mock);
  return s;
}

function render(look: string): void {
  const root = document.getElementById('concepts');
  if (!root) return;
  root.replaceChildren(...CONCEPTS.map((c) => card(c, look)));
  const best = document.getElementById('best');
  const pick = CONCEPTS[0];
  if (best && pick) {
    const both = el('div', 'row');
    for (const lk of ['indigo', 'warm']) {
      both.append(
        figure(iconCanvas(pick, 16, lk), 32, `${lk === 'indigo' ? 'indigo' : 'อุ่น'} 16`),
        figure(iconCanvas(pick, 32, lk), 64, '32'),
        figure(iconCanvas(pick, 192, lk), 192, '192'),
        figure(maskableCanvas(pick, lk), 192, 'maskable'),
      );
    }
    const tabs = el('div', 'col');
    for (const lk of ['indigo', 'warm']) {
      tabs.append(tabStrip(pick, lk, false), tabStrip(pick, lk, true));
    }
    best.replaceChildren(both, tabs);
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-look]'))
    b.setAttribute('aria-pressed', String(b.dataset.look === look));
}

for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-look]'))
  b.addEventListener('click', () => render(b.dataset.look ?? 'indigo'));
render('indigo');
