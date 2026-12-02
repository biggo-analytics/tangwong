// Local mock-up of extra character poses (poses-pilot.html). Nothing here is wired into the game.
// Uses the game's layered-look loader (lzUrls) with the full LimeZu sheets (every pose) at CHARS.fullDir.
import type { LayeredLook } from '@tangwong/protocol';
import * as A from './art.js';
import { CHARS, lzUrls } from './chars';
import { DECOR_BY_ID, decorPic, decorTurns, loadDecor } from './decor';
import { type EditorPose, initEditor } from './poses-editor-pilot';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const DIRS = ['ขวา', 'บน', 'ซ้าย', 'ล่าง'];
const RIGHT = 0;
const UP = 1;
const LEFT = 2;
const DOWN = 3;

// ---------- loading ----------
const imgs = new Map<string, Promise<HTMLImageElement>>();
function load(url: string): Promise<HTMLImageElement> {
  let p = imgs.get(url);
  if (!p) {
    p = new Promise((ok) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => ok(im);
      im.src = url;
    });
    imgs.set(url, p);
  }
  return p;
}
const fullDir = (CHARS as unknown as { fullDir: string }).fullDir;
const fullUrls = (lz: LayeredLook): string[] => (lzUrls(lz) ?? []).map((u) => u.replace(CHARS.dir, fullDir));

interface Look {
  parts: HTMLImageElement[];
}
let look: Look = { parts: [] };
const START: LayeredLook = { body: 6, eyes: 1, outfit: 20, hair: 30, acc: -1 };
let phoneImg: HTMLImageElement;
let bookImg: HTMLImageElement;
let decorImg: HTMLImageElement;

async function setLook(lz: LayeredLook) {
  const urls = lzUrls(lz);
  if (urls) A.setPersonLz('pilot', urls);
  look = { parts: await Promise.all(fullUrls(lz).map(load)) };
}

// ---------- poses ----------
// Rows of the full sheet (see Spritesheet_animations_GUIDE.png). `per` = frames per direction;
// one-direction rows (phone, book, sleep) have `dirs` 1 and `per` frames in one strip.
interface Pose {
  key: string;
  th: string;
  row: number;
  dirs: 1 | 4;
  per: number;
  ms: number;
  intro: number[];
  loop: number[];
  outro: number[];
  overlay?: 'phone' | 'book';
  note: string;
}
const rng = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const POSES: Pose[] = [
  {
    key: 'phone',
    th: 'เล่นมือถือ',
    row: 6,
    dirs: 1,
    per: 12,
    ms: 150,
    intro: rng(0, 2),
    loop: rng(3, 8),
    outro: rng(9, 11),
    overlay: 'phone',
    note: 'แถว 6 · ภาพ 0-2 หยิบขึ้น · 3-8 วน (ตามคู่มือ 4-9) · 9-11 เก็บ · ซ้อนมือถือ Smartphone_1 แถว 4',
  },
  {
    key: 'read',
    th: 'อ่านหนังสือ',
    row: 7,
    dirs: 1,
    per: 12,
    ms: 260,
    intro: [],
    loop: rng(0, 5),
    outro: rng(6, 11),
    overlay: 'book',
    note: 'แถว 7 · ภาพ 0-5 วน (ตามคู่มือ 1-6) · 6-11 ปิดเล่ม · ซ้อนหนังสือ Book_01 แถว 7',
  },
  {
    key: 'carry',
    th: 'ยกของ',
    row: 11,
    dirs: 4,
    per: 14,
    ms: 110,
    intro: rng(0, 5),
    loop: rng(6, 9),
    outro: rng(10, 13),
    note: 'แถว 11 (lift) · 14 ภาพต่อทิศ · ภาพ 0-5 ย่อตัวหยิบ · 6-9 ถือชูวน · 10-13 วางลง',
  },
  {
    key: 'pickup',
    th: 'ก้มหยิบของ',
    row: 9,
    dirs: 4,
    per: 12,
    ms: 110,
    intro: [],
    loop: rng(0, 11),
    outro: [],
    note: 'แถว 9 (pick up) · 12 ภาพต่อทิศ เล่นครั้งเดียวแล้วพัก',
  },
  {
    key: 'gift',
    th: 'ยื่นของขวัญ',
    row: 10,
    dirs: 4,
    per: 10,
    ms: 110,
    intro: [],
    loop: rng(0, 9),
    outro: [],
    note: 'แถว 10 (gift) · 10 ภาพต่อทิศ · กล่องของขวัญอยู่ในภาพตัวละครแล้ว (ภาพ 44-45 เป็นกล่องเดี่ยว)',
  },
  {
    key: 'sleep',
    th: 'นอน',
    row: 3,
    dirs: 1,
    per: 6,
    ms: 420,
    intro: [],
    loop: rng(0, 5),
    outro: [],
    note: 'แถว 3 · ภาพ 0-5 วน · ทิศเดียว (นอนตะแคงหน้า) · ใช้อยู่แล้วกับเตียง',
  },
];
const POSE = Object.fromEntries(POSES.map((p) => [p.key, p])) as Record<string, Pose>;

/** Source column of frame `i` (index inside the direction's strip) of a pose. */
const colOf = (p: Pose, dir: number, i: number) => (p.dirs === 1 ? i : dir * p.per + i);

/** One layered frame drawn at (x, y) with `cut` rows (32 = whole), overlays on top. */
function drawFrame(g: CanvasRenderingContext2D, p: Pose, dir: number, i: number, x: number, y: number, cut = 32) {
  const col = colOf(p, dir, i);
  for (const im of look.parts) g.drawImage(im, col * 16, p.row * 32, 16, cut, x, y, 16, cut);
  if (p.overlay === 'phone') g.drawImage(phoneImg, col * 16, 4 * 32, 16, cut, x, y, 16, cut);
  if (p.overlay === 'book') g.drawImage(bookImg, col * 16, 7 * 32, 16, cut, x, y, 16, cut);
}
/** Plain sheet frame (idle/walk) of the cropped game rows. */
function drawPlain(g: CanvasRenderingContext2D, row: number, col: number, x: number, y: number, cut = 32) {
  for (const im of look.parts) g.drawImage(im, col * 16, row * 32, 16, cut, x, y, 16, cut);
}

// ---------- animation loop ----------
type Tick = (t: number) => void;
const ticks: Tick[] = [];
function frameAt(seq: number[], ms: number, t: number, pause = 0) {
  const total = seq.length * ms + pause;
  const k = t % total;
  return k >= seq.length * ms ? seq[seq.length - 1]! : seq[Math.floor(k / ms)]!;
}
const fullSeq = (p: Pose) => [...p.intro, ...p.loop, ...p.loop, ...p.loop, ...p.outro];
const holdSeq = (p: Pose) => p.loop;

function mkCanvas(w: number, h: number, scale = 4): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.style.width = `${w * scale}px`;
  c.style.height = `${h * scale}px`;
  return c;
}

// ---------- section 1: pose cards ----------
function buildCards() {
  const host = $('poses');
  for (const p of POSES) {
    const card = document.createElement('div');
    card.className = 'pose';
    const dirs = document.createElement('div');
    dirs.className = 'dirs';
    const list = p.dirs === 1 ? [DOWN] : [RIGHT, UP, LEFT, DOWN];
    const seq = fullSeq(p);
    for (const d of list) {
      const fig = document.createElement('figure');
      const c = p.key === 'sleep' ? mkCanvas(32, 36) : mkCanvas(16, 32);
      fig.append(
        c,
        Object.assign(document.createElement('figcaption'), { textContent: p.dirs === 1 ? 'หน้า' : DIRS[d] }),
      );
      dirs.append(fig);
      const g = c.getContext('2d')!;
      ticks.push((t) => {
        g.clearRect(0, 0, 32, 40);
        if (p.key === 'sleep') {
          futonSleep(g, t, 'futon-sky', 0, 34);
          return;
        }
        const i = frameAt(seq, p.ms, t, 500);
        drawFrame(g, p, d, i, 0, 0);
      });
    }
    card.append(dirs);
    const b = document.createElement('b');
    b.textContent = p.th;
    const s = document.createElement('small');
    s.textContent = p.note;
    card.append(b, s);
    host.append(card);
  }
}

// ---------- section 2: menu mock ----------
const OUTLINE = '#3A2E22';
const ICONS: Record<string, { rows: string[]; pal: Record<string, string> }> = {
  phone: {
    rows: [
      '..XXXXX..',
      '.XbbbbbX.',
      '.XbwwwbX.',
      '.XbwwwbX.',
      '.XbwwwbX.',
      '.XbwwwbX.',
      '.XbbdbbX.',
      '.XbbbbbX.',
      '..XXXXX..',
    ],
    pal: { X: OUTLINE, b: '#4B6FB8', w: '#BFE3F5', d: '#E6EEF8' },
  },
  read: {
    rows: [
      '.........',
      'XXXXXXXXX',
      'XwwwXwwwX',
      'XbbwXwbbX',
      'XwwwXwwwX',
      'XbbwXwbbX',
      'XwwwXwwwX',
      'XXXXXXXXX',
      '.........',
    ],
    pal: { X: OUTLINE, w: '#FFF8EC', b: '#E8A93A' },
  },
  carry: {
    rows: [
      '.........',
      'XXXXXXXXX',
      'XbbbtbbbX',
      'XbbbtbbbX',
      'XbhbbbbbX',
      'XbbbbbbbX',
      'XbbbbbbbX',
      'XXXXXXXXX',
      '.........',
    ],
    pal: { X: OUTLINE, b: '#C98E55', h: '#DDAA73', t: '#EBD7B5' },
  },
  pickup: {
    rows: [
      '...XXX...',
      '...XaX...',
      '...XaX...',
      'XXXXaXXXX',
      'XaaaaaaaX',
      '.XaaaaaX.',
      '..XaaaX..',
      '...XaX...',
      '....X....',
    ],
    pal: { X: OUTLINE, a: '#7C86E8' },
  },
  gift: {
    rows: [
      '..XX.XX..',
      '.XrrXrrX.',
      'XXXXrXXXX',
      'XppprpppX',
      'XppprpppX',
      'XrrrrrrrX',
      'XppprpppX',
      'XppprpppX',
      'XXXXXXXXX',
    ],
    pal: { X: OUTLINE, r: '#E5455A', p: '#F4A8C0' },
  },
  sleep: {
    rows: [
      'XXXXX....',
      '...X.....',
      '..X......',
      '.XXXXX.XX',
      '......X..',
      '.....X...',
      '....XXX..',
      '.........',
      '.........',
    ],
    pal: { X: '#5B60F0' },
  },
};
const EMOJI = ['👋', '😂', '👏', '❤️', '🔥', '😭', '😮', '🙏'];

type StageState = { kind: 'idle' } | { kind: 'pose'; key: string; at: number } | { kind: 'walk'; at: number };
let stage: StageState = { kind: 'idle' };
let stageDir = DOWN;

function buildMenu() {
  const dock = $('dock');
  const dk = (icon: string, label: string, cls = '') =>
    `<button type="button" class="dk ${cls}">${A.icon(icon)}<small>${label}</small></button>`;
  dock.innerHTML = `${dk('head', 'โฟกัส')}${dk('screen', 'แชร์จอ')}<span class="dsep"></span>${dk('egg', 'ปาของ')}
    <button type="button" class="dk" id="emoBtn">${A.icon('smile')}<small>ความรู้สึก</small></button>
    ${dk('cards', 'ตั้งวง', 'accent')}`;
  const pop = $('pop');
  pop.innerHTML = `<div class="line">${EMOJI.map((e) => `<button type="button"><span class="em">${e}</span></button>`).join('')}</div>
    <h3>ท่าทาง</h3>
    <div class="line">${POSES.map(
      (p) =>
        `<button type="button" data-pose="${p.key}" aria-label="${p.th}">${A.svgRows(ICONS[p.key]!.rows, ICONS[p.key]!.pal)}${p.th.replace('เล่นมือถือ', 'มือถือ').replace('อ่านหนังสือ', 'อ่านหนังสือ').replace('ก้มหยิบของ', 'ก้มหยิบ').replace('ยื่นของขวัญ', 'ของขวัญ')}</button>`,
    ).join('')}</div>`;
  const emo = $('emoBtn');
  emo.onclick = () => {
    pop.hidden = !pop.hidden;
    emo.classList.toggle('open', !pop.hidden);
  };
  pop.querySelectorAll<HTMLButtonElement>('[data-pose]').forEach((b) => {
    b.onclick = () => {
      stage = { kind: 'pose', key: b.dataset.pose!, at: performance.now() };
      stageDir = DOWN;
      pop.hidden = true;
      emo.classList.remove('open');
      $('mocktag').textContent = `ท่า: ${POSE[b.dataset.pose!]!.th} (ค้างจนกว่าจะเดิน)`;
    };
  });
  const stop = () => {
    stage = { kind: 'walk', at: performance.now() };
    $('mocktag').textContent = 'เดินอยู่';
  };
  $('walk').onclick = stop;
  addEventListener('keydown', (e) => {
    const d = {
      ArrowRight: RIGHT,
      ArrowUp: UP,
      ArrowLeft: LEFT,
      ArrowDown: DOWN,
      KeyD: RIGHT,
      KeyW: UP,
      KeyA: LEFT,
      KeyS: DOWN,
    }[e.code];
    if (d === undefined) return;
    stageDir = d;
    stop();
  });
  const c = $<HTMLCanvasElement>('stage');
  const g = c.getContext('2d')!;
  ticks.push(() => {
    const now = performance.now();
    g.clearRect(0, 0, 32, 48);
    if (stage.kind === 'pose') {
      const p = POSE[stage.key]!;
      const t = now - stage.at;
      const seq = [...p.intro, ...holdSeq(p)];
      const i =
        t < p.intro.length * p.ms
          ? p.intro[Math.floor(t / p.ms)]!
          : p.loop[Math.floor((t - p.intro.length * p.ms) / p.ms) % p.loop.length]!;
      void seq;
      if (p.key === 'sleep') futonSleep(g, now, 'futon-sky', 0, 44);
      else drawFrame(g, p, p.dirs === 1 ? DOWN : stageDir, i, 8, 8);
    } else if (stage.kind === 'walk') {
      drawPlain(g, 2, stageDir * 6 + (Math.floor(now / 130) % 6), 8, 8);
      if (now - stage.at > 1600) {
        stage = { kind: 'idle' };
        $('mocktag').textContent = 'ยืนอยู่';
      }
    } else drawPlain(g, 1, stageDir * 6 + (Math.floor(now / 300) % 6), 8, 8);
  });
}

// ---------- section 3a: desk scene ----------
function decorDraw(g: CanvasRenderingContext2D, id: string, x: number, base: number, scale = 1, turn = 0, fromRow = 0) {
  const d = decorPic(DECOR_BY_ID.get(id)!, turn);
  g.imageSmoothingEnabled = false;
  if (fromRow > 0) {
    // only the lower rows of the picture (drawn again over a person who sits "inside" it)
    g.drawImage(decorImg, d.x, d.y + fromRow, d.w, d.h - fromRow, x, base - d.h + fromRow, d.w, d.h - fromRow);
    return;
  }
  g.drawImage(
    decorImg,
    d.x,
    d.y,
    d.w,
    d.h,
    x,
    base - Math.floor(d.h * scale),
    Math.floor(d.w * scale),
    Math.floor(d.h * scale),
  );
}
function buildDesk() {
  const W = 100;
  const H = 72;
  const c = mkCanvas(W, H);
  const g = c.getContext('2d')!;
  const wrap = document.createElement('div');
  wrap.className = 'scene';
  wrap.innerHTML = '<b>ก. นั่งโต๊ะทำงาน แล้วหยิบมือถือ</b>';
  wrap.append(c);
  const small = document.createElement('small');
  small.textContent = 'ทำงาน 5 วินาที, หยิบมือถือ (ภาพ 0-2), ก้มดู วน 2 รอบ, เก็บ (ภาพ 9-11), กลับมาทำงาน';
  wrap.append(small);
  $('scenes-a').append(wrap);
  const phone = POSE.phone!;
  ticks.push((t) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#e8dcc2';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#d9caa8';
    for (let x = 0; x < W; x += 16) g.fillRect(x, 0, 1, H);
    const deskX = 4;
    const deskBase = 66;
    // chair behind, person (seated crop: 29 rows, 2 up, like the game's sit), desk and PC in front
    decorDraw(g, 'office-chair-grey', 57, deskBase - 22);
    const cyc = 5000 + (phone.intro.length + phone.loop.length * 2 + phone.outro.length) * phone.ms;
    const k = t % cyc;
    const seat = 14;
    if (k < 5000) {
      drawPlain(g, 1, DOWN * 6 + (Math.floor(k / 300) % 6), 57, seat, 29);
    } else {
      const seq = [...phone.intro, ...phone.loop, ...phone.loop, ...phone.outro];
      const i = seq[Math.min(seq.length - 1, Math.floor((k - 5000) / phone.ms))]!;
      drawFrame(g, phone, DOWN, i, 57, seat, 29);
    }
    decorDraw(g, 'desk-wide-beige', deskX, deskBase);
    decorDraw(g, 'desk-wide-beige', deskX + 41, deskBase);
    decorDraw(g, 'pc-setup-1', deskX + 3, deskBase - 9);
    decorDraw(g, 'desk-lamp', deskX + 41 + 25, deskBase - 9);
  });
}

// ---------- section 3b: carrying furniture ----------
const BOX = [
  'XXXXXXXXXXXX',
  'XbbbbttbbbbX',
  'XbhbbttbbbbX',
  'XbbbbttbbbbX',
  'XbbbbbbbbbbX',
  'XbbbbbbbbbbX',
  'XXXXXXXXXXXX',
];
const BOXPAL: Record<string, string> = { X: '#3A2E22', b: '#C98E55', h: '#DDAA73', t: '#EBD7B5' };
function drawBox(g: CanvasRenderingContext2D, x: number, base: number) {
  BOX.forEach((row, yy) => {
    for (let xx = 0; xx < row.length; xx++) {
      const col = BOXPAL[row[xx]!];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x + xx, base - BOX.length + yy, 1, 1);
    }
  });
}
const CARRY_MAX_W = 24; // px = 1.5 tiles
const CARRY_MAX_H = 32; // px = 2 tiles
/** How the carried item is drawn: real sprite if it fits in 2 tiles (32 px), else a box. */
function carryMode(id: string): 'real' | 'box' {
  const d = DECOR_BY_ID.get(id)!;
  return d.w <= CARRY_MAX_W && d.h <= CARRY_MAX_H ? 'real' : 'box';
}
type Variant = 'real' | 'half' | 'box';
function buildCarry() {
  const examples: { id: string; title: string; note: string; variants: Variant[] }[] = [
    {
      id: 'plant-small',
      title: 'ชิ้นเล็ก: ต้นไม้ในกระถาง',
      note: `${DECOR_BY_ID.get('plant-small')!.w}x${DECOR_BY_ID.get('plant-small')!.h} px · ถือเป็นรูปจริง`,
      variants: ['real'],
    },
    {
      id: 'chair-black',
      title: 'ชิ้นกลาง: เก้าอี้สำนักงาน',
      note: `${DECOR_BY_ID.get('chair-black')!.w}x${DECOR_BY_ID.get('chair-black')!.h} px · ถือเป็นรูปจริง`,
      variants: ['real'],
    },
    {
      id: 'wardrobe-tall-grey',
      title: 'ชิ้นใหญ่: ตู้เสื้อผ้า',
      note: `${DECOR_BY_ID.get('wardrobe-tall-grey')!.w}x${DECOR_BY_ID.get('wardrobe-tall-grey')!.h} px · กว้างเกิน 24 หรือสูงเกิน 32: กล่องกระดาษ`,
      variants: ['box'],
    },
    {
      id: 'sofa-grey',
      title: 'ชิ้นใหญ่: โซฟา',
      note: `${DECOR_BY_ID.get('sofa-grey')!.w}x${DECOR_BY_ID.get('sofa-grey')!.h} px · กว้างเกิน 24: กล่องกระดาษ`,
      variants: ['box'],
    },
  ];
  const carry = POSE.carry!;
  const VL: Record<Variant, string> = { real: 'รูปจริง', half: 'ย่อครึ่ง', box: 'กล่องกระดาษ' };
  for (const ex of examples) {
    const wrap = document.createElement('div');
    wrap.className = 'scene';
    wrap.innerHTML = `<b>${ex.title}</b>`;
    const row = document.createElement('div');
    row.className = 'row';
    if (carryMode(ex.id) === 'box') ex.variants = ['box'];
    else ex.variants = ['real'];
    for (const v of ex.variants) {
      const d = DECOR_BY_ID.get(ex.id)!;
      const iw = v === 'half' ? Math.floor(d.w / 2) : v === 'box' ? 12 : d.w;
      const ih = v === 'half' ? Math.floor(d.h / 2) : v === 'box' ? BOX.length : d.h;
      const W = Math.max(16, iw) + 4;
      const H = ih + 28;
      const col = document.createElement('div');
      const dirsRow = document.createElement('div');
      dirsRow.className = 'row';
      dirsRow.style.gap = '4px';
      for (const dir of [DOWN, RIGHT, UP]) {
        const c = mkCanvas(W, H, 3);
        c.style.background = '#dfe9cf';
        c.style.borderRadius = '6px';
        const g = c.getContext('2d')!;
        dirsRow.append(c);
        ticks.push((t) => {
          g.clearRect(0, 0, W, H);
          g.imageSmoothingEnabled = false;
          const intro = carry.intro.length * carry.ms;
          const k = t % (intro + carry.loop.length * carry.ms * 4 + carry.outro.length * carry.ms + 600);
          let i: number;
          let item = true;
          if (k < intro) i = carry.intro[Math.floor(k / carry.ms)]!;
          else if (k < intro + carry.loop.length * carry.ms * 4)
            i = carry.loop[Math.floor((k - intro) / carry.ms) % carry.loop.length]!;
          else {
            const j = Math.floor((k - intro - carry.loop.length * carry.ms * 4) / carry.ms);
            i = carry.outro[Math.min(j, carry.outro.length - 1)]!;
            item = false;
          }
          const px = Math.floor((W - 16) / 2);
          const py = H - 32;
          if (dir === UP && item) drawItem(g, ex.id, v, iw, ih, W, py);
          drawFrame(g, carry, dir, i, px, py);
          if (dir !== UP && item) drawItem(g, ex.id, v, iw, ih, W, py);
        });
      }
      const cap = document.createElement('small');
      cap.textContent = VL[v];
      col.append(dirsRow, cap);
      row.append(col);
    }
    wrap.append(row);
    const s = document.createElement('small');
    s.textContent = ex.note;
    wrap.append(s);
    $('scenes-b').append(wrap);
  }
  const rule = $('rule');
  rule.textContent =
    'กฎที่เลือก: ของที่กว้างไม่เกิน 24 px (1.5 ช่อง) และสูงไม่เกิน 32 px (2 ช่อง) ถือเป็นรูปจริงเหนือหัว · ใหญ่กว่านั้นเป็นกล่องกระดาษใบเดียวกันทุกชิ้น';
}
function drawItem(g: CanvasRenderingContext2D, id: string, v: Variant, iw: number, ih: number, W: number, py: number) {
  const x = Math.floor((W - iw) / 2);
  // bottom edge of the item rests on the hair (row 10 of the 16x32 frame; the sheet's hands stay at chin height)
  const base = py + 10;
  if (v === 'box') drawBox(g, x, base + 2);
  else decorDraw(g, id, x, base, v === 'half' ? 0.5 : 1);
  void ih;
}

// ---------- section: sitting with the phone or a book ----------
type SeatKind = 'phone' | 'read';
interface Phase {
  stage: 'idle' | 'intro' | 'loop' | 'outro';
  /** phone: step inside the stage; read: the book-row frame (0-5 loop, 6-11 closing) */
  i: number;
}
const SIT_IDLE = 1600;
const SIT_MS = 150;
/** idle, then take out (3 steps), loop twice, put away (phone); or idle, loop twice (12 frames), closing (6 frames) (book). */
function sitPhase(kind: SeatKind, t: number): Phase {
  const total = SIT_IDLE + SIT_MS * 18;
  const k = t % total;
  if (k < SIT_IDLE) return { stage: 'idle', i: Math.floor(k / 300) % 6 };
  const n = Math.floor((k - SIT_IDLE) / SIT_MS);
  if (kind === 'read') return n < 12 ? { stage: 'loop', i: n % 6 } : { stage: 'outro', i: 6 + (n - 12) };
  if (n < 3) return { stage: 'intro', i: n };
  if (n < 15) return { stage: 'loop', i: (n - 3) % 6 };
  return { stage: 'outro', i: n - 15 };
}
interface SitScene {
  title: string;
  note: string;
  w: number;
  h: number;
  draw: (g: CanvasRenderingContext2D, t: number) => void;
}
const SEAT_PHONE = POSE.phone!;
/** Front seated frame: the phone or book frame down to row 28, LimeZu's pixels only (no legs drawn). */
function drawSeatFront(g: CanvasRenderingContext2D, kind: SeatKind, ph: Phase, x: number, y: number, cut = 29) {
  if (ph.stage === 'idle') drawPlain(g, 1, DOWN * 6 + ph.i, x, y, cut);
  else if (kind === 'read') drawFrame(g, POSE.read!, DOWN, ph.i, x, y, cut);
  else {
    const fi = ph.stage === 'intro' ? ph.i : ph.stage === 'loop' ? 3 + ph.i : 9 + ph.i;
    drawFrame(g, SEAT_PHONE, DOWN, fi, x, y, cut);
  }
}
/** The round-5 side frame (kept to compare): sit row 5 only, no legs out. */
function drawSeatSideOld(
  g: CanvasRenderingContext2D,
  kind: SeatKind,
  ph: Phase,
  mirror: boolean,
  col: number,
  x: number,
  y: number,
) {
  if (ph.stage === 'idle') {
    drawPlain(g, 5, col, x, y, 31);
    return;
  }
  for (const im of look.parts) {
    g.drawImage(im, col * 16, 5 * 32 + 20, 16, 11, x, y + 20, 16, 11);
    g.drawImage(im, col * 16, 5 * 32, 16, 20, x, y + 1, 16, 20);
  }
  sideProp(g, kind, ph, mirror, x, y, 22);
}
/**
 * Side seated, LimeZu's own frames only. Idle: sit row 4 as it is (legs out with the shoe). Holding a phone or book:
 * sit row 5 (hands in front) with the legs of row 4 under it, those rows (25-31) kept as they are in row 4, the head 1 px
 * lower; the phone or book is at the hands. 16 wide, 32 tall.
 */
function drawSeatSide(
  g: CanvasRenderingContext2D,
  kind: SeatKind,
  ph: Phase,
  mirror: boolean,
  col: number,
  x: number,
  y: number,
  dip = true,
) {
  if (ph.stage === 'idle') {
    drawPlain(g, 4, col, x, y, 31);
    return;
  }
  // the legs and shoe of row 4 first, the hands-in-front body of row 5 over them
  for (const im of look.parts) g.drawImage(im, col * 16, 4 * 32 + 25, 16, 6, x, y + 25, 16, 6);
  if (dip) {
    for (const im of look.parts) {
      g.drawImage(im, col * 16, 5 * 32 + 20, 16, 11, x, y + 20, 16, 11);
      g.drawImage(im, col * 16, 5 * 32, 16, 20, x, y + 1, 16, 20);
    }
  } else drawPlain(g, 5, col, x, y, 31);
  sideProp(g, kind, ph, mirror, x, y);
}
/**
 * The phone or book seen side-on in the hands of a side-seated person. A few pixels drawn by hand, in the colours
 * of the pack's own phone (3A3A50 outline, 3B7AA2 case, 6DBBC9 screen, D8F1F7 glint) and Book_01 (4280DD blue
 * cover, F2B22B yellow, F4EEDC pages), plus the character's own skin colour for the hands.
 * Phone: 3 x 7, the screen (with a glint) on the side facing the person. Book: 5 x 6 open book seen edge-on,
 * a hand at each lower side. Mirrored for the left-facing person.
 */
const SIDE_PHONE = ['OOO', 'GCO', 'SCO', 'SCO', 'SCO', 'SCO', 'OOO'];
const SIDE_BOOK = ['.OOO.', 'OCPPO', 'OCPPO', 'OCPPO', 'OYYYO', '.OOO.'];
const PROP_PAL: Record<string, string> = {
  O: '#3A3A50',
  C: '#3B7AA2',
  S: '#6DBBC9',
  G: '#D8F1F7',
  P: '#F4EEDC',
  Y: '#F2B22B',
};
function skinColor(): string {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 32;
  const g = c.getContext('2d')!;
  drawPlain(g, 1, DOWN * 6, 0, 0);
  const d = g.getImageData(2, 26, 1, 1).data;
  return `rgb(${d[0]},${d[1]},${d[2]})`;
}
function drawMap(g: CanvasRenderingContext2D, map: string[], x: number, y: number, mirror: boolean, skin: string) {
  const w = map[0]!.length;
  map.forEach((row, yy) => {
    for (let xx = 0; xx < w; xx++) {
      const ch = row[xx]!;
      if (ch === '.') continue;
      g.fillStyle = ch === 'H' ? skin : PROP_PAL[ch]!;
      g.fillRect(mirror ? x + w - 1 - xx : x + xx, y + yy, 1, 1);
    }
  });
}
function sideProp(
  g: CanvasRenderingContext2D,
  kind: SeatKind,
  ph: Phase,
  mirror: boolean,
  x: number,
  y: number,
  top = 19,
) {
  const skin = skinColor();
  // the sit frame's own hands are at x 9-10, rows 26-27 (mirrored: x 5-6); the prop is held right in front of them
  if (kind === 'read') {
    const px = x + (mirror ? 0 : 11);
    drawMap(g, SIDE_BOOK, px, y + top, mirror, skin);
    g.fillStyle = skin;
    g.fillRect(mirror ? px : px + 4, y + top + 5, 1, 2); // the far hand under the book
    return;
  }
  // phone: comes up out of the lap while being taken out and goes back down when put away
  const lift = ph.stage === 'intro' ? 6 - ph.i * 2 : ph.stage === 'outro' ? ph.i * 2 : 0;
  const px = x + (mirror ? 2 : 11);
  drawMap(g, SIDE_PHONE, px, y + top + lift, mirror, skin);
}
/**
 * Two straight legs lying on the seat cushion and pointing at the camera, built from LimeZu's own row-4 leg (the whole
 * straight leg of the side sit, thigh to shoe in one line): the leg band (x 5-14, rows 28-30) plus the shoe end above it
 * (x 11-14, rows 25-27) of sit row 4, put together as in that frame (the hand pixels next to them are left out) and
 * turned 90 degrees clockwise (exact, no smoothing), so the leg points down and the shoe is at the bottom; the second leg
 * is the same mirrored. 6 wide and 10 tall. Nothing is drawn by hand. variant: together (side by side) or apart
 * (a gap between the legs); both parallel.
 */
type LegVariant = 'together' | 'apart';
const LEG_LEN = 10;
function frontLegs(g: CanvasRenderingContext2D, x: number, y: number, variant: LegVariant) {
  const seg = document.createElement('canvas');
  seg.width = 10;
  seg.height = 6;
  const sg = seg.getContext('2d')!;
  for (const im of look.parts) {
    sg.drawImage(im, 5, 4 * 32 + 28, 10, 3, 0, 3, 10, 3); // the leg
    sg.drawImage(im, 11, 4 * 32 + 25, 4, 3, 6, 0, 4, 3); // the shoe end above it
  }
  const leg = document.createElement('canvas');
  leg.width = 6;
  leg.height = LEG_LEN;
  const lg = leg.getContext('2d')!;
  lg.transform(0, 1, -1, 0, 6, 0);
  lg.drawImage(seg, 0, 0);
  const mirrored = document.createElement('canvas');
  mirrored.width = 6;
  mirrored.height = LEG_LEN;
  const mg = mirrored.getContext('2d')!;
  mg.transform(-1, 0, 0, 1, 6, 0);
  mg.drawImage(leg, 0, 0);
  const lx = variant === 'apart' ? 0 : 2;
  const rx = variant === 'apart' ? 10 : 8;
  g.drawImage(leg, x + lx, y + 28);
  g.drawImage(mirrored, x + rx, y + 28);
}
const CHAIR_STYLE_DY = 0;
const FRONT_BASE = 44;
const SIDE_BASE = 46;
function sitScenes(kind: SeatKind): SitScene[] {
  const out: SitScene[] = [];
  const th = kind === 'phone' ? 'เล่นมือถือ' : 'อ่านหนังสือ';
  const what = kind === 'phone' ? 'มือถือ' : 'หนังสือ';
  const floor = (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = '#e8dcc2';
    g.fillRect(0, 0, w, h);
  };
  // front: torso above the seat, thighs on the cushion, shins and feet hanging in front of the seat
  const front = (item: string, title: string, note: string): SitScene => {
    const w = 48;
    const h = 50;
    const d = DECOR_BY_ID.get(item)!;
    const ix = Math.floor((w - d.w) / 2);
    const cx = Math.floor((w - 16) / 2);
    const cy = FRONT_BASE - d.h + 13 - 27; // hips (frame row 27) just above the cushion top (row 14)
    return {
      title,
      note,
      w,
      h,
      draw: (g, t) => {
        floor(g, w, h);
        decorDraw(g, item, ix, FRONT_BASE);
        drawSeatFront(g, kind, sitPhase(kind, t), cx, cy);
      },
    };
  };
  out.push(
    front(
      'sofa-grey',
      `หน้า: นั่งโซฟา ${th}`,
      kind === 'phone'
        ? 'ภาพหน้าของ LimeZu ตัดที่สะโพก ไม่มีขาที่วาดเพิ่ม (เหมือนที่เกมนั่งหน้าอยู่)'
        : 'หนังสือถือสองมือ (ท่าแถว 7 + ภาพซ้อนหนังสือ) ที่เหลือเหมือนท่ามือถือ',
    ),
  );
  out.push(front('armchair-grey', `หน้า: นั่งเก้าอี้นวม ${th}`, 'วิธีเดียวกัน กับเก้าอี้นวมสีเทา'));
  // the same, with two straight legs lying on the cushion toward the camera (LimeZu's row-4 leg turned 90 degrees); the
  // person sits 4 px higher so the shoes end at the cushion's front edge (not over it)
  const frontLegsScene = (item: string, title: string): SitScene => {
    const w = 144;
    const h = 56;
    const base = 50;
    const d = DECOR_BY_ID.get(item)!;
    return {
      title,
      note: 'ซ้าย: ตอนนี้ (ตัดที่สะโพก) · กลาง: ขาตรงชิดกัน · ขวา: ขาตรงแยกกันนิดหน่อย · ขาตรงเต็มความยาว (ต้นขาถึงรองเท้า เส้นเดียว) ของท่านั่งแถว 4 หมุน 90 องศา พาดบนเบาะ รองเท้าอยู่ขอบหน้าเบาะ ไม่ห้อยลง · พิกเซลของ LimeZu ไม่ได้วาดเพิ่ม · ตัวนั่งสูงขึ้น 4 พิกเซล',
      w,
      h,
      draw: (g, t) => {
        const ph = sitPhase(kind, t);
        for (const [i, v] of ['none', 'together', 'apart'].entries()) {
          const x0 = i * 48;
          g.fillStyle = '#e8dcc2';
          g.fillRect(x0, 0, 48, h);
          decorDraw(g, item, x0 + Math.floor((48 - d.w) / 2), base);
          const cx = x0 + 16;
          const cy = base - d.h + 13 - 27 - (v === 'none' ? 0 : 4);
          drawSeatFront(g, kind, ph, cx, cy);
          if (v !== 'none') frontLegs(g, cx, cy, v as LegVariant);
        }
      },
    };
  };
  out.push(frontLegsScene('sofa-grey', `หน้า: โซฟา ขายื่นมาข้างหน้า ${th}`));
  out.push(frontLegsScene('armchair-grey', `หน้า: เก้าอี้นวม ขายื่นมาข้างหน้า ${th}`));
  // poses12: the same front frame as a normal chair, legs and shoes going straight down (whole 32 rows); the person is over the
  // cushion, nothing of the sofa is drawn over them. Left: poses11 legs together, middle: new, right: a normal chair.
  const chairStyleScene = (item: string, title: string): SitScene => {
    const w = 144;
    const h = 56;
    const base = 50;
    const d = DECOR_BY_ID.get(item)!;
    const ref = DECOR_BY_ID.get('office-chair-grey')!;
    return {
      title,
      note: `ซ้าย: poses11 ขาชิด · กลาง: ใหม่ ท่านั่งหน้าเหมือนเก้าอี้ปกติ ขากับรองเท้าลงตรง (ครบ 32 แถว) คนทับเบาะ ไม่มีชิ้นไหนของ${item === 'sofa-grey' ? 'โซฟา' : 'เก้าอี้นวม'}ทับขา · ขวา: เก้าอี้ปกติ ตัวเดียวกัน (อ้างอิง) · ออฟเซ็ต Y ตัวนั่ง = ${CHAIR_STYLE_DY} จากสูตรเดิม`,
      w,
      h,
      draw: (g, t) => {
        const ph = sitPhase(kind, t);
        for (let i = 0; i < 3; i++) {
          const x0 = i * 48;
          g.fillStyle = '#e8dcc2';
          g.fillRect(x0, 0, 48, h);
          const dd = i === 2 ? ref : d;
          decorDraw(g, i === 2 ? 'office-chair-grey' : item, x0 + Math.floor((48 - dd.w) / 2), base);
          const cx = x0 + 16;
          if (i === 0) {
            const cy = base - d.h + 13 - 27 - 4;
            drawSeatFront(g, kind, ph, cx, cy);
            frontLegs(g, cx, cy, 'together');
          } else if (i === 1) {
            drawSeatFront(g, kind, ph, cx, base - d.h + 13 - 27 + CHAIR_STYLE_DY, 32);
          } else {
            drawSeatFront(g, kind, ph, cx, base - ref.h + 13 - 27 + CHAIR_STYLE_DY, 32);
          }
        }
      },
    };
  };
  out.push(chairStyleScene('sofa-grey', `หน้า: โซฟา แบบเก้าอี้ปกติ ${th}`));
  out.push(chairStyleScene('armchair-grey', `หน้า: เก้าอี้นวม แบบเก้าอี้ปกติ ${th}`));
  // side: chair behind and under, the sitter on top of the seat (no chair part drawn over the body)
  // side view, on a side chair (chair-black, 12 x 23) at the approved round-5 height (cy = chairTop + 14 - 27):
  //  ก่อน: the round-5 frame, sit row 5 only (the lap sinks into the seat, no legs out)
  //  ใหม่: LimeZu's own row 4 (legs out with the shoe) when idle; with a phone or book, row 5 (hands in front) with
  //        the legs of row 4 (rows 25-31) under it. Nothing is drawn by hand except the side-on phone and book.
  const side = (turn: 1 | 3, mirror: boolean, title: string): SitScene => {
    const w = 80;
    const h = 52;
    const chairTop = SIDE_BASE - 23;
    return {
      title,
      note: `ซ้าย: ก่อน (ท่านั่งแถว 5 อย่างเดียว ตักจมเบาะ) · ขวา: ใหม่ (ท่านั่งแถว 4 ขายื่นออกมา; ตอนถือ${what}ใช้แถว 5 ท่อนบนกับขาของแถว 4) ความสูงก เท่าเดิม · ภาพ ${mirror ? '6-11' : '0-5'}`,
      w,
      h,
      draw: (g, t) => {
        const ph = sitPhase(kind, t);
        const col = (mirror ? 6 : 0) + (Math.floor(t / 300) % 6);
        for (const [i, cand] of ['old', 'new'].entries()) {
          const x0 = i * 40;
          g.fillStyle = '#e8dcc2';
          g.fillRect(x0, 0, 40, h);
          const cx = x0 + 12;
          decorDraw(g, 'chair-black', cx + (mirror ? 3 : 1), SIDE_BASE, 1, turn);
          const cy = chairTop + 14 - 27;
          if (cand === 'old') drawSeatSideOld(g, kind, ph, mirror, col, cx, cy);
          else drawSeatSide(g, kind, ph, mirror, col, cx, cy);
        }
      },
    };
  };
  out.push(side(3, false, `ข้างขวา: นั่งเก้าอี้ ${th}`));
  out.push(side(1, true, `ข้างซ้าย: นั่งเก้าอี้ ${th}`));
  // back view. Left: the game today (engine.sitAtChair puts the person at chair base + 1, so the person is
  // drawn OVER the backrest; sprite is lzSprite 'sit' from art.js). Right: the owner's rule, the backrest is
  // between the camera and the person, so the person is drawn first (a little higher, behind the chair) and
  // the whole chair after (engine.useDecorSeat already does that for decor seats: y = base - 1).
  // Phone: one arm hidden (the other is holding the phone in front); book: both arms hidden. Head dipped 1 px.
  // the person sits in the chair: frame row 22 (the bottom of the head) lies 4 px under the top edge of the backrest,
  // so the head overlaps the backrest top by 4 px and the body is hidden behind it. row0 = backrest top - 18.
  const personBehind = (g: CanvasRenderingContext2D, t: number, cx: number, row0: number, cut = 29) => {
    const col = 1 * 6 + (Math.floor(t / 300) % 6);
    const phoning = sitPhase(kind, t).stage !== 'idle';
    const tmp = document.createElement('canvas');
    tmp.width = 16;
    tmp.height = 32;
    const tg = tmp.getContext('2d')!;
    if (phoning) {
      for (const im of look.parts) {
        tg.drawImage(im, col * 16, 32 + 18, 16, 11, 0, 18, 16, 11);
        tg.drawImage(im, col * 16, 32, 16, 18, 0, 1, 16, 18);
      }
      tg.clearRect(14, 24, 2, 5); // the right arm: hand and outline, x 14-15, rows 24-28
      if (kind === 'read') tg.clearRect(0, 24, 2, 5); // and the left arm too: both hands hold the book in front
    } else for (const im of look.parts) tg.drawImage(im, col * 16, 32, 16, 29, 0, 0, 16, 29);
    g.drawImage(tmp, 0, 2, 16, cut - 2, cx, row0 + 2, 16, cut - 2);
  };
  out.push({
    title: `หลัง: เก้าอี้ทำงาน ${th} คนอยู่หลังเบาะ`,
    note: `ซ้าย: เกมตอนนี้ (คนทับพนัก) · ขวา: ตามกฎ ใช้ด้านหลังจริงของเก้าอี้ (office-chair ภาพที่ 2 แผ่นพนักเรียบ ไม่เห็นเบาะนั่ง) วาดคนก่อนแล้วเก้าอี้ทับ · ตอน${kind === 'phone' ? 'ถือมือถือ ลบแขนขวา (x 14-15 แถว 24-28)' : 'ถือหนังสือ ลบแขนทั้งสอง (x 14-15 และ x 0-1 แถว 24-28)'} และก้มหัว 1 พิกเซล`,
    w: 96,
    h: 72,
    draw: (g, t) => {
      const B = 68;
      for (const [x0, rule] of [
        [0, false],
        [48, true],
      ] as const) {
        g.fillStyle = '#e8dcc2';
        g.fillRect(x0, 0, 48, 72);
        decorDraw(g, 'desk-wide-beige', x0 + 3, B - 34);
        decorDraw(g, 'pc-setup-1', x0 + 5, B - 43);
        const cx = x0 + 15;
        if (!rule) {
          decorDraw(g, 'chair-black', cx, B, 1, 2);
          if (A.lzReady('pilot')) g.drawImage(A.spriteAnim('pilot', 'up', false, 0, true, t), cx - 1, B - 26);
        } else {
          // the real back view of an office chair: office-chair turn 1, a plain backrest panel (12 x 14), no seat
          // cushion. The person stops at the panel's last row, so nothing of them shows under the panel.
          personBehind(g, t, cx, B - 14 - 18, 27);
          decorDraw(g, 'office-chair', cx + 2, B, 1, 1);
        }
      }
    },
  });
  // a sofa seen from behind. The atlas has only sofa-dark-back (31 x 24) as a back view: a dark backrest with the two
  // armrests, but its lighter seat-cushion band (rows 13-18) still shows. Left: the same sprite without that band
  // (rows 0-12 then the base rows 19-23, copied pixel for pixel, nothing drawn), right: the sprite as it is.
  out.push({
    title: `หลัง: โซฟา ${th}`,
    note: 'ซ้าย: sofa-dark-back ตัดแถบเบาะนั่ง (แถว 13-18) ออก เหลือพนักเรียบกับฐาน (ใช้พิกเซลเดิม) · ขวา: ภาพเดิม · คนอยู่หลังพนัก หัวทับขอบบน 4 พิกเซล',
    w: 96,
    h: 60,
    draw: (g, t) => {
      g.fillStyle = '#e8dcc2';
      g.fillRect(0, 0, 96, 60);
      const base = 52;
      const d = DECOR_BY_ID.get('sofa-dark-back')!;
      const top = base - 19;
      // left: shorter sofa, so the person sits 5 px lower with the head still 4 px over the top edge
      personBehind(g, t, 16, top - 18);
      g.drawImage(decorImg, d.x, d.y, d.w, 13, 8, top, d.w, 13);
      g.drawImage(decorImg, d.x, d.y + 19, d.w, 5, 8, top + 13, d.w, 5);
      personBehind(g, t, 64, base - 24 - 18);
      decorDraw(g, 'sofa-dark-back', 56, base);
    },
  });
  // sofas: the person sits on the cushion with LimeZu's own sit frames (row 4 legs out, row 5 with a phone or book)
  if (kind === 'phone') {
    // a sofa facing the camera (31 x 24): ก่อน = the front frame cut at the hips (the game today), then sit row 4 turned
    // right and left, hips on the cushion top (sofa row 14), the legs sticking out over the sofa's side
    out.push({
      title: 'โซฟาหันหน้า: ก่อนกับท่านั่งของ LimeZu',
      note: 'ซ้าย: ก่อน (ภาพหน้าตัดที่สะโพก ตัวจมในพนัก) · กลาง/ขวา: ท่านั่งแถว 4 หันขวา/ซ้าย สะโพกบนเบาะ ขายื่นออกข้างโซฟา (ถือมือถือ: แถว 5 กับขาแถว 4) · ไม่มีพิกเซลวาดเอง',
      w: 144,
      h: 50,
      draw: (g, t) => {
        const ph = sitPhase('phone', t);
        const base = 44;
        const d = DECOR_BY_ID.get('sofa-grey')!;
        for (const [i, mode] of ['before', 'right', 'left'].entries()) {
          const x0 = i * 48;
          g.fillStyle = '#e8dcc2';
          g.fillRect(x0, 0, 48, 50);
          decorDraw(g, 'sofa-grey', x0 + 8, base);
          const top = base - d.h;
          if (mode === 'before') drawSeatFront(g, 'phone', ph, x0 + 16, top + 14 - 27);
          else
            drawSeatSide(
              g,
              'phone',
              ph,
              mode === 'left',
              (mode === 'left' ? 6 : 0) + (Math.floor(t / 300) % 6),
              x0 + 16,
              top + 14 - 29,
            );
        }
      },
    });
    // a sofa seen from the side (22 x 41): the person faces left (turned to the right when mirrored) on the seat
    out.push({
      title: 'โซฟาด้านข้าง: นั่งแบบ LimeZu',
      note: 'โซฟาสองที่นั่งภาพข้าง (22x41) · ท่านั่งแถว 4 หันซ้าย และโซฟากลับด้านหันขวา · ถือมือถือ: แถว 5 กับขาแถว 4',
      w: 96,
      h: 56,
      draw: (g, t) => {
        const ph = sitPhase('phone', t);
        const base = 52;
        const d = DECOR_BY_ID.get('sofa-light-grey')!;
        for (const [i, mirror] of [false, true].entries()) {
          const x0 = i * 48;
          g.fillStyle = '#e8dcc2';
          g.fillRect(x0, 0, 48, 56);
          const sx = x0 + 13;
          // mirrored: draw the picture flipped
          if (!mirror) decorDraw(g, 'sofa-light-grey', sx, base);
          else {
            g.save();
            g.translate(sx + d.w, 0);
            g.scale(-1, 1);
            decorDraw(g, 'sofa-light-grey', 0, base);
            g.restore();
          }
          const top = base - d.h;
          // facing left on the mirrored-off sofa means the back is on its right: the person sits on the seat part
          drawSeatSide(
            g,
            'phone',
            ph,
            !mirror,
            (!mirror ? 6 : 0) + (Math.floor(t / 300) % 6),
            sx + (mirror ? 6 : 0),
            top + 27 - 29 + 2,
          );
        }
      },
    });
  }
  return out;
}
function buildSitPhone() {
  for (const [kind, hostId] of [
    ['phone', 'scenes-c'],
    ['read', 'scenes-c2'],
  ] as const) {
    const host = $(hostId);
    for (const sc of sitScenes(kind)) {
      const wrap = document.createElement('div');
      wrap.className = 'scene';
      const b = document.createElement('b');
      b.textContent = sc.title;
      const c = mkCanvas(sc.w, sc.h);
      const g = c.getContext('2d')!;
      const small = document.createElement('small');
      small.textContent = sc.note;
      wrap.append(b, c, small);
      host.append(wrap);
      ticks.push((t) => {
        g.clearRect(0, 0, sc.w, sc.h);
        sc.draw(g, t);
      });
    }
  }
}

// ---------- sleep: bed -> pillow -> head -> blanket (the order of LimeZu's own guide) ----------
const SLEEP_MS = 420;
/** The sleep row is a head in a 16x32 cell. The guide draws it at the bed's (0, 0): same cell origin. */
function sleepHead(g: CanvasRenderingContext2D, t: number, x: number, y: number) {
  const i = Math.floor(t / SLEEP_MS) % 6;
  for (const im of look.parts) g.drawImage(im, i * 16, 3 * 32, 16, 32, x, y, 16, 32);
}
/** On a futon laid out on the floor: futon, head on its pillow, the futon's blanket part over the chin. */
function futonSleep(g: CanvasRenderingContext2D, t: number, id: string, x: number, base: number) {
  const top = base - 25;
  decorDraw(g, id, x, base);
  sleepHead(g, t, x + 8, top - 5);
  decorDraw(g, id, x, base, 1, 0, 12);
}
function buildSleep() {
  const host = $('scenes-d');
  const add = (
    title: string,
    note: string,
    w: number,
    h: number,
    draw: (g: CanvasRenderingContext2D, t: number) => void,
  ) => {
    const wrap = document.createElement('div');
    wrap.className = 'scene';
    const b = document.createElement('b');
    b.textContent = title;
    const c = mkCanvas(w, h);
    const g = c.getContext('2d')!;
    const small = document.createElement('small');
    small.textContent = note;
    wrap.append(b, c, small);
    host.append(wrap);
    ticks.push((t) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#e8dcc2';
      g.fillRect(0, 0, w, h);
      draw(g, t);
    });
  };
  // the guide: bed at (0, 0), head cell at (0, 0), blanket top edge on row 17 (the bed's own blanket part redrawn)
  for (const [id, th] of [
    ['bed-tall-grey', 'เตียงเดี่ยว'],
    ['bed-tall-gold', 'เตียงเดี่ยว ผ้าห่มเหลือง'],
  ] as const) {
    const x = 8;
    const base = 48;
    const top = base - 38;
    add(
      `บนเตียง: ${th}`,
      'ตามคู่มือ LimeZu: เตียง, หัว (ช่องเดียวกัน ตำแหน่ง 0,0), ผ้าห่มของเตียงวาดทับตั้งแต่แถว 17',
      32,
      52,
      (g, t) => {
        decorDraw(g, id, x, base);
        sleepHead(g, t, x, top);
        decorDraw(g, id, x, base, 1, 0, 17);
      },
    );
  }
  for (const [id, th] of [
    ['futon-sky', 'ฟูกญี่ปุ่นสีฟ้า'],
    ['futon-white', 'ฟูกญี่ปุ่นสีขาว'],
  ] as const) {
    add(`ปูฟูกนอนบนพื้น: ${th}`, 'ปูฟูกใต้ตัว หัวบนหมอน ผ้าห่มของฟูกทับจากคาง', 40, 38, (g, t) => futonSleep(g, t, id, 4, 34));
  }
  // beds seen from the side (pillow at the right end). LimeZu has no side-sleep art: only the one head row
  // (the legacy prisoner sheets are the same), so the head is turned 90 degrees clockwise with an exact matrix.
  const headSide = (g: CanvasRenderingContext2D, t: number, x: number, y: number) => {
    const i = Math.floor(t / SLEEP_MS) % 6;
    g.imageSmoothingEnabled = false;
    g.save();
    g.transform(0, 1, -1, 0, x + 8, y + 8);
    for (const im of look.parts) g.drawImage(im, i * 16, 3 * 32 + 4, 16, 16, -8, -8, 16, 16);
    g.restore();
  };
  const sideBed = (id: string, th: string, headX: number, headY: number, coverTo: number) => {
    const x = 4;
    const base = 32;
    const d = DECOR_BY_ID.get(id)!;
    add(th, 'หัวจากแถวนอนหมุนตามเข็ม 90 องศา (เมทริกซ์ตรง ไม่เบลอ) ผ้าห่มของเตียงทับจากคาง', 44, 36, (g, t) => {
      decorDraw(g, id, x, base);
      headSide(g, t, x + headX, base - d.h + headY);
      g.drawImage(decorImg, d.x, d.y, coverTo, d.h, x, base - d.h, coverTo, d.h);
    });
  };
  sideBed('bed-grey-blue', 'เตียงนอนขวาง', 17, 2, 20);
  sideBed('bed-hosp-side-white', 'เตียงโรงพยาบาลข้าง', 13, 1, 16);
}

// ---------- moving furniture: pick up, carry, ghost, put down ----------
const FLOW_W = 288;
const FLOW_H = 160;
const SPLIT = 28; // carrying while walking: rows 0-27 from the lift hold frame (arms stay up), rows 28-31 (legs) from the walk row
function drawCarryWalk(g: CanvasRenderingContext2D, dir: number, hold: number, walk: number, x: number, y: number) {
  const lift = POSE.carry!;
  for (const im of look.parts) {
    g.drawImage(im, (dir * lift.per + hold) * 16, lift.row * 32, 16, SPLIT, x, y, 16, SPLIT);
    g.drawImage(im, (dir * 6 + walk) * 16, 2 * 32 + SPLIT, 16, 32 - SPLIT, x, y + SPLIT, 16, 32 - SPLIT);
  }
}
type Rect = [number, number, number, number];
const hit = (a: Rect, b: Rect) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
interface Piece {
  id: string;
  x: number;
  base: number;
  turn: number;
  flip: boolean;
}
const START_PIECES = (): Piece[] => [
  { id: 'desk-wide-beige', x: 100, base: 70, turn: 0, flip: false },
  { id: 'plant-office', x: 20, base: 64, turn: 0, flip: false },
  { id: 'wardrobe-tall-grey', x: 228, base: 66, turn: 0, flip: false },
  { id: 'sofa-grey', x: 196, base: 116, turn: 0, flip: false },
  { id: 'chair-black', x: 36, base: 146, turn: 0, flip: false },
  { id: 'plant-small', x: 100, base: 146, turn: 0, flip: false },
];
function buildFlow() {
  const host = $('flow');
  const c = mkCanvas(FLOW_W, FLOW_H, 3);
  c.tabIndex = 0;
  c.style.borderRadius = '8px';
  c.style.border = '2px solid var(--ink)';
  c.style.outlineOffset = '2px';
  const g = c.getContext('2d')!;
  const status = document.createElement('div');
  status.style.cssText = 'font-size:13px;margin:6px 0;min-height:20px';
  const bar = document.createElement('div');
  bar.className = 'row';
  bar.style.margin = '8px 0';
  host.append(bar, c, status);
  let pieces = START_PIECES();
  let carried: Piece | null = null;
  const ch = { x: 140, y: 126, dir: DOWN, moving: false };
  let anim: { kind: 'pick' | 'put'; t0: number; piece?: Piece; spot?: Piece } | null = null;
  let lastWalk = 0;
  const keys = new Set<string>();
  const dimOf = (id: string, turn: number) => decorPic(DECOR_BY_ID.get(id)!, turn);
  const footOf = (p: Piece): Rect => {
    const d = dimOf(p.id, p.turn);
    const f = Math.min(6, d.h);
    return [p.x, p.base - f, d.w, f];
  };
  const reset = () => {
    pieces = START_PIECES();
    carried = null;
    anim = null;
    ch.x = 140;
    ch.y = 126;
    ch.dir = DOWN;
  };
  const ghost = () => {
    if (!carried) return null;
    const d = dimOf(carried.id, carried.turn);
    const f = Math.min(6, d.h);
    let x: number;
    let base: number;
    if (ch.dir === RIGHT) {
      x = ch.x + 8;
      base = ch.y + 2;
    } else if (ch.dir === LEFT) {
      x = ch.x - 8 - d.w;
      base = ch.y + 2;
    } else if (ch.dir === UP) {
      x = ch.x - Math.floor(d.w / 2);
      base = ch.y - 8;
    } else {
      x = ch.x - Math.floor(d.w / 2);
      base = ch.y + 8 + f;
    }
    x = Math.round(x / 2) * 2;
    base = Math.round(base / 2) * 2;
    const spot: Piece = { ...carried, x, base };
    const foot = footOf(spot);
    const chFoot: Rect = [ch.x - 4, ch.y - 3, 8, 3];
    let ok = x >= 0 && x + d.w <= FLOW_W && base - f >= 34 && base <= FLOW_H;
    for (const o of pieces) if (hit(foot, footOf(o))) ok = false;
    if (hit(foot, chFoot)) ok = false;
    return { spot, foot, ok };
  };
  const blocked = (nx: number, ny: number) => {
    const r: Rect = [nx - 4, ny - 3, 8, 3];
    if (nx < 8 || nx > FLOW_W - 8 || ny < 36 || ny > FLOW_H - 2) return true;
    for (const o of pieces) if (hit(r, footOf(o))) return true;
    return false;
  };
  /** The nearest placed piece within reach (every piece can be picked, big ones become the box). */
  const nearest = (): Piece | null => {
    let best: Piece | null = null;
    let bd = 1e9;
    for (const o of pieces) {
      const f = footOf(o);
      const dd = Math.hypot(ch.x - (f[0] + f[2] / 2), ch.y - (f[1] + f[3] / 2));
      if (dd < f[2] / 2 + 16 && dd < bd) {
        bd = dd;
        best = o;
      }
    }
    return best;
  };
  const act = () => {
    if (anim) return;
    if (!carried) {
      const n = nearest();
      if (n) anim = { kind: 'pick', t0: performance.now(), piece: n };
    } else {
      const gh = ghost();
      if (!gh?.ok) return;
      anim = { kind: 'put', t0: performance.now(), spot: gh.spot };
      carried = null;
    }
  };
  const rotate = () => {
    if (!carried) return;
    const d = DECOR_BY_ID.get(carried.id)!;
    if (decorTurns(d) > 1) carried.turn = (carried.turn + 1) % decorTurns(d);
    else carried.flip = !carried.flip;
  };
  const mkBtn = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = label;
    b.onclick = () => {
      fn();
      c.focus({ preventScroll: true });
    };
    bar.append(b);
    return b;
  };
  mkBtn('หมุน (R)', rotate);
  mkBtn('หยิบ / วาง (E)', act);
  mkBtn('เริ่มใหม่', reset);
  // keyboard by physical key (e.code) so it works on a Thai layout; window-wide, the stage also takes focus
  const KEYMAP: Record<string, string> = {
    ArrowRight: 'ArrowRight',
    ArrowLeft: 'ArrowLeft',
    ArrowUp: 'ArrowUp',
    ArrowDown: 'ArrowDown',
    KeyD: 'ArrowRight',
    KeyA: 'ArrowLeft',
    KeyW: 'ArrowUp',
    KeyS: 'ArrowDown',
  };
  let visible = true;
  new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting);
  }).observe(c);
  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  };
  addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = KEYMAP[e.code];
    if (dir) {
      // arrows only move the stage (no page scroll) while it is on screen or focused
      if (visible || document.activeElement === c) {
        keys.add(dir);
        if (e.code.startsWith('Arrow')) e.preventDefault();
      }
    } else if (visible && (e.code === 'KeyE' || e.code === 'Enter')) act();
    else if (visible && e.code === 'KeyR') rotate();
  });
  addEventListener('keyup', (e) => {
    const dir = KEYMAP[e.code];
    if (dir) keys.delete(dir);
  });
  addEventListener('blur', () => keys.clear());
  c.addEventListener('click', () => {
    c.focus({ preventScroll: true });
    act();
  });
  // on-screen arrows for mouse and touch: hold to walk
  const pad = document.createElement('div');
  pad.style.cssText = 'display:grid;grid-template-columns:repeat(3,44px);grid-auto-rows:44px;gap:4px;margin:8px 0';
  const padBtn = (label: string, key: string, col: number, row: number) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = label;
    b.style.cssText = `grid-column:${col};grid-row:${row};padding:0;touch-action:none`;
    const down = (e: Event) => {
      e.preventDefault();
      keys.add(key);
      c.focus({ preventScroll: true });
    };
    const up = () => keys.delete(key);
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointerleave', up);
    b.addEventListener('pointercancel', up);
    pad.append(b);
  };
  padBtn('↑', 'ArrowUp', 2, 1);
  padBtn('←', 'ArrowLeft', 1, 2);
  padBtn('↓', 'ArrowDown', 2, 2);
  padBtn('→', 'ArrowRight', 3, 2);
  host.append(pad);
  // every walk-while-carrying frame: arms stay up in all of them
  const chk = mkCanvas(6 * 16, 4 * 32, 2);
  const cg = chk.getContext('2d')!;
  const chkWrap = document.createElement('div');
  chkWrap.innerHTML =
    '<small style="font-size:12px;color:var(--ink2)">ตรวจทุกภาพของการเดินถือของ (ขวา บน ซ้าย ล่าง · 6 ภาพเดิน): ท่อนบนจากท่ายก ขาจากท่าเดิน</small>';
  chkWrap.append(chk);
  host.append(chkWrap);
  const DK: Record<string, [number, number, number]> = {
    ArrowRight: [1, 0, RIGHT],
    ArrowLeft: [-1, 0, LEFT],
    ArrowUp: [0, -1, UP],
    ArrowDown: [0, 1, DOWN],
  };
  c.focus({ preventScroll: true });
  ticks.push(() => {
    const now = performance.now();
    const lift = POSE.carry!;
    c.dataset.cx = String(ch.x);
    c.dataset.cy = String(ch.y);
    // check grid
    cg.clearRect(0, 0, 96, 128);
    cg.fillStyle = '#dfe9cf';
    cg.fillRect(0, 0, 96, 128);
    for (let d = 0; d < 4; d++) for (let w = 0; w < 6; w++) drawCarryWalk(cg, d, 7, w, w * 16, d * 32);
    // movement
    ch.moving = false;
    if (!anim) {
      for (const k of keys) {
        const m = DK[k];
        if (!m) continue;
        ch.dir = m[2];
        if (!blocked(ch.x + m[0], ch.y + m[1])) {
          ch.x += m[0];
          ch.y += m[1];
          ch.moving = true;
        }
      }
    }
    if (ch.moving) lastWalk += 1;
    // animation progress
    if (anim) {
      const dt = now - anim.t0;
      if (anim.kind === 'pick' && dt >= lift.intro.length * lift.ms) {
        carried = { ...anim.piece! };
        pieces = pieces.filter((q) => q !== anim!.piece);
        anim = null;
      } else if (anim.kind === 'put') {
        if (dt >= 2 * lift.ms && anim.spot && !pieces.includes(anim.spot)) pieces.push(anim.spot);
        if (dt >= lift.outro.length * lift.ms) anim = null;
      }
    }
    // draw
    g.clearRect(0, 0, FLOW_W, FLOW_H);
    g.fillStyle = '#e4d6b8';
    g.fillRect(0, 0, FLOW_W, FLOW_H);
    g.fillStyle = 'rgba(0,0,0,.05)';
    for (let x = 0; x < FLOW_W; x += 16)
      for (let y = 32; y < FLOW_H; y += 16) if ((x / 16 + y / 16) % 2 === 0) g.fillRect(x, y, 16, 16);
    g.fillStyle = '#b9a98a';
    g.fillRect(0, 0, FLOW_W, 30);
    g.fillStyle = '#7d6e55';
    g.fillRect(0, 30, FLOW_W, 2);
    const drawPiece = (p: { id: string; x: number; base: number; turn: number; flip: boolean }, alpha = 1) => {
      const d = dimOf(p.id, p.turn);
      g.save();
      g.globalAlpha = alpha;
      g.imageSmoothingEnabled = false;
      if (p.flip) {
        g.translate(p.x + d.w, 0);
        g.scale(-1, 1);
        g.drawImage(decorImg, d.x, d.y, d.w, d.h, 0, p.base - d.h, d.w, d.h);
      } else g.drawImage(decorImg, d.x, d.y, d.w, d.h, p.x, p.base - d.h, d.w, d.h);
      g.restore();
    };
    type Ent = { base: number; draw: () => void };
    const ents: Ent[] = [];
    for (const p of pieces) {
      const hidden = anim?.kind === 'pick' && anim.piece === p && now - anim.t0 >= 3 * lift.ms;
      if (!hidden) ents.push({ base: p.base, draw: () => drawPiece(p) });
    }
    const gh = carried && !anim ? ghost() : null;
    if (gh) {
      ents.push({
        base: gh.spot.base,
        draw: () => {
          drawPiece(gh.spot, 0.6);
          g.fillStyle = gh.ok ? 'rgba(46,190,100,.45)' : 'rgba(229,72,77,.5)';
          g.fillRect(gh.foot[0], gh.foot[1], gh.foot[2], gh.foot[3]);
          g.strokeStyle = gh.ok ? '#2db563' : '#e5484d';
          g.lineWidth = 1;
          g.strokeRect(gh.foot[0] + 0.5, gh.foot[1] + 0.5, gh.foot[2] - 1, gh.foot[3] - 1);
        },
      });
    }
    // the item shown above the head: while carrying, at the end of the pick-up, at the start of the put-down
    const aboveId =
      carried?.id ??
      (anim?.kind === 'pick' && now - anim.t0 >= 5 * lift.ms
        ? anim.piece?.id
        : anim?.kind === 'put' && now - anim.t0 < 2 * lift.ms
          ? anim.spot?.id
          : undefined);
    const aboveSrc = carried ?? (anim?.kind === 'pick' ? anim.piece : anim?.spot);
    ents.push({
      base: ch.y,
      draw: () => {
        const px = ch.x - 8;
        const py = ch.y - 31;
        g.fillStyle = 'rgba(0,0,0,.2)';
        g.fillRect(ch.x - 5, ch.y - 1, 10, 2);
        const above = () => {
          if (!aboveId || !aboveSrc) return;
          const ibase = py + 10;
          if (carryMode(aboveId) === 'box') drawBox(g, ch.x - 6, ibase + 2);
          else {
            const w = dimOf(aboveId, aboveSrc.turn).w;
            drawPiece({ ...aboveSrc, x: ch.x - Math.floor(w / 2), base: ibase });
          }
        };
        if (ch.dir === UP) above();
        if (anim) {
          const dt = now - anim.t0;
          const seq = anim.kind === 'pick' ? lift.intro : lift.outro;
          const i = seq[Math.min(seq.length - 1, Math.floor(dt / lift.ms))]!;
          drawFrame(g, lift, ch.dir, i, px, py);
        } else if (carried) {
          const hold = 7; // one fixed hold frame: the arms never move, only the legs walk
          if (ch.moving) drawCarryWalk(g, ch.dir, hold, Math.floor(lastWalk / 3) % 6, px, py);
          else drawFrame(g, lift, ch.dir, hold, px, py);
        } else if (ch.moving) drawPlain(g, 2, ch.dir * 6 + (Math.floor(lastWalk / 3) % 6), px, py);
        else drawPlain(g, 1, ch.dir * 6 + (Math.floor(now / 300) % 6), px, py);
        if (ch.dir !== UP) above();
      },
    });
    ents.sort((a, b) => a.base - b.base);
    for (const e of ents) e.draw();
    const near = !carried && !anim ? nearest() : null;
    status.textContent = anim
      ? anim.kind === 'pick'
        ? 'กำลังหยิบ (ท่ายก ภาพ 0-5)'
        : 'กำลังวางลง (ท่ายก ภาพ 10-13)'
      : carried
        ? gh?.ok
          ? 'ถืออยู่: เงาสีเขียว วางได้ · กด E หรือคลิกเพื่อวาง · R หมุน · ลูกศรหรือ WASD เดิน'
          : 'ถืออยู่: เงาสีแดง วางตรงนี้ไม่ได้ ขยับไปที่อื่น'
        : near
          ? `ยืนใกล้ ${DECOR_BY_ID.get(near.id)!.th} แล้ว: กด E หรือคลิกเพื่อหยิบ${carryMode(near.id) === 'box' ? ' (ชิ้นใหญ่ ถือเป็นกล่อง)' : ''}`
          : 'ใช้ลูกศร/WASD หรือปุ่มลูกศรด้านล่างเดินไปใกล้ของ แล้วกด E';
  });
}

// ---------- pixel editor for the seated poses ----------
function buildEditor() {
  const loopPhone: Phase = { stage: 'loop', i: 2 };
  const loopRead: Phase = { stage: 'loop', i: 2 };
  const poses: EditorPose[] = [
    {
      key: 'front-phone',
      th: 'นั่งหันหน้า เล่นมือถือ',
      sheet: 'sit-front-phone',
      side: false,
      ref: (g) => drawSeatFront(g, 'phone', loopPhone, 0, 0),
    },
    {
      key: 'side-phone',
      th: 'นั่งหันข้าง (ขวา) เล่นมือถือ',
      sheet: 'sit-side-phone',
      side: true,
      ref: (g) => drawSeatSide(g, 'phone', { stage: 'loop', i: 0 }, false, 0, 0, 0, false),
    },
    {
      key: 'front-read',
      th: 'นั่งหันหน้า อ่านหนังสือ',
      sheet: 'sit-front-read',
      side: false,
      ref: (g) => drawSeatFront(g, 'read', loopRead, 0, 0),
    },
    {
      key: 'side-read',
      th: 'นั่งหันข้าง (ขวา) อ่านหนังสือ',
      sheet: 'sit-side-read',
      side: true,
      ref: (g) => drawSeatSide(g, 'read', { stage: 'loop', i: 0 }, false, 0, 0, 0, false),
    },
  ];
  const sofa = DECOR_BY_ID.get('sofa-grey')!;
  const topColors = (img: HTMLImageElement, rowY: number, col: number): string[] => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 32;
    const g = c.getContext('2d')!;
    g.drawImage(img, col * 16, rowY, 16, 32, 0, 0, 16, 32);
    const d = g.getImageData(0, 0, 16, 32).data;
    const n = new Map<string, number>();
    for (let i = 0; i < 512; i++) {
      if (d[i * 4 + 3]! < 200) continue;
      const h = `#${[d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()}`;
      n.set(h, (n.get(h) ?? 0) + 1);
    }
    return [...n.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map((e) => e[0]);
  };
  initEditor($('editor'), {
    poses,
    extraColors: () => [...topColors(phoneImg, 4 * 32, 5), ...topColors(bookImg, 7 * 32, 2)],
    sceneSize: (p) => (p.side ? [40, 52] : [48, 50]),
    drawScene: (g, p, sprite, mirror) => {
      g.fillStyle = '#e8dcc2';
      g.fillRect(0, 0, 48, 52);
      if (!p.side) {
        const cx = 16;
        decorDraw(g, 'sofa-grey', Math.floor((48 - sofa.w) / 2), FRONT_BASE);
        g.drawImage(sprite, cx, FRONT_BASE - sofa.h + 13 - 27);
        return;
      }
      const cx = 12;
      const cy = SIDE_BASE - 23 + 14 - 27;
      decorDraw(g, 'chair-black', cx + (mirror ? 3 : 1), SIDE_BASE, 1, mirror ? 1 : 3);
      if (mirror) {
        g.save();
        g.translate(cx + 16, cy);
        g.scale(-1, 1);
        g.drawImage(sprite, 0, 0);
        g.restore();
      } else g.drawImage(sprite, cx, cy);
    },
  });
}

// ---------- boot ----------
async function boot() {
  [phoneImg, bookImg, decorImg] = await Promise.all([
    load('/chars/props/phone.png'),
    load('/chars/props/book.png'),
    loadDecor(),
  ]);
  await setLook(START);
  buildCards();
  buildMenu();
  buildDesk();
  buildCarry();
  buildSitPhone();
  buildEditor();
  buildSleep();
  buildFlow();
  $('sit-note').textContent =
    'ในไฟล์ไม่มีท่านั่งเล่นมือถือ (ท่านั่งมีแค่หันข้าง ซ้าย/ขวา ไม่มีมือถือ) · วิธีที่ใกล้ที่สุด: ใช้ท่ามือถือหันหน้า ตัดครึ่งตัวบนแบบเดียวกับท่านั่งของเกม แล้วให้โต๊ะบังขา';
  $('flowrule').textContent =
    'ในเกม: กดย้ายในโหมดแต่งบ้าน แล้วตัวละครเดินไปหยิบ (ท่ายก ภาพ 0-5) · ถือเดินได้ (ท่อนบนจากท่ายก แขนชูตลอด ขาจากท่าเดิน) · เงาของชิ้นจริงอยู่ข้างหน้า เขียววางได้ แดงติด (ถือกล่องอยู่เงาก็ยังเป็นชิ้นจริง) · R หมุน/พลิกเงาก่อนวาง · กดวางแล้วเล่นท่าวาง (ภาพ 10-13) ชิ้นจริงโผล่ที่เงา · ทุกชิ้นหยิบได้ ชิ้นใหญ่ถือเป็นกล่อง';
  $('flowrules').textContent =
    'กติกาที่เสนอ (รอเจ้าของยืนยัน): การถือแล้วเดินมีเฉพาะในโหมดแต่งบ้าน · การแต่งแบบเร็ว (คลิกของแล้ววางทันที ไม่ต้องเดิน) ยังเหมือนวันนี้ · การถือเดินเป็นทางเลือกเพิ่มที่สนุก ใช้ได้เมื่อยืนใกล้ของ';
  $('editor-note').textContent =
    'วาดในหน้านี้ หรือใช้ไฟล์ Excel แม่แบบ sit_phone_template.xlsx (โฟลเดอร์ Tileset/pixel) ระบายสีช่องในตารางขวา 16 กว้าง x 40 สูง · เมื่อนำเข้า ระบบอ่านสีพื้นของแต่ละช่อง (ช่องไม่ระบายสี = โปร่งใส) เหมือนไฟล์ต้นไม้ แล้วสร้างภาพ PNG ขนาดเดียวกันไปประกอบเป็นเฟรมนั่ง · ตัวแก้ในหน้านี้ส่งออก/นำเข้า .xlsx แบบเดียวกัน ใช้สลับกันได้ · ท่านั่งหันซ้ายใช้ภาพขวากลับด้านอัตโนมัติ';
  const t0 = performance.now();
  setInterval(() => {
    const t = performance.now() - t0;
    for (const f of ticks) f(t);
  }, 33);
  $('rnd').onclick = async () => {
    const r = (n: number) => Math.floor(Math.random() * n);
    await setLook({
      body: r(CHARS.body.length),
      eyes: r(CHARS.eyes.length),
      outfit: r(CHARS.outfit.length),
      hair: r(CHARS.hair.length),
      acc: -1,
    });
  };
}
void boot();
