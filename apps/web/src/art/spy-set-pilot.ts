// Local mock-up: three placeable sets for the party game หาสายลับ (3-8 players, 8 seats), built only from whole LimeZu
// pieces: (ก) a round table with 8 chairs, (ข) a sofa corner round a coffee table, (ค) a round rug with 8 floor cushions.
// Nothing here is wired into the game. Seats use the game's own seatPose and LimeZu's sit frames (see sit-side-pilot).
import type { LayeredLook } from '@tangwong/protocol';
import { type SeatFace, type SeatPose, seatDepth, seatPose, showsLegs } from '../world/seat';
import * as A from './art.js';
import { lzUrls } from './chars';
import { DECOR_BY_ID, type DecorItem, decorPic, drawDecor, loadDecor, ownImage } from './decor';
import roomsCatalog from './rooms.json';
// the drawn parts of option ข (cards, pile, rear sofa) now live in the game's own module
import { drawCard, drawDeck, rearSofa } from './spy-set';

const SCALE = 3;
const PAD = 6;
const PAD_BOT = 6;

/** One whole picture placed on the floor: its bottom-left corner is (x, base). */
interface Piece {
  id: string;
  x: number;
  base: number;
  turn?: number;
  flip?: boolean;
  /** Flat things (rugs) lie under everyone. */
  flat?: boolean;
  /** Hand-drawn (not LimeZu): the rear view of sofa-dark, see REAR_ROWS. */
  drawn?: boolean;
  /** A stretch table's own size. */
  sw?: number;
  sh?: number;
}
interface Seat {
  pose: SeatPose;
  /** The piece it is on (the sitter sorts next to its bottom edge). */
  on: Piece;
}
/** A face-down card [x, y, lying]: 5 x 7 px, or 7 x 5 when lying. */
type CardAt = [number, number, boolean?];
interface Layout {
  /** One card in front of each player, on the table top (or the rug). */
  cards: CardAt[];
  /** The pile in the middle (lying, 7 x 5 + its edge). */
  deck: [number, number];
  /** What the cards sort next to: the table's bottom edge, just over it. */
  cardDepth: number;
  /** ข: the bigger 6 x 8 cards, a messy pile, and these cards skewed by a pixel (one per card: -1, 0 or 1). */
  skew?: number[];
  key: string;
  title: string;
  pieces: Piece[];
  seats: Seat[];
  foot: string;
  note: string;
}

const item = (id: string): DecorItem => {
  const d = DECOR_BY_ID.get(id);
  if (!d) throw new Error(`missing decor ${id}`);
  return d;
};
const sizeOf = (p: Piece) => {
  if (p.drawn) return { w: 31, h: 24 };
  if (p.sw && p.sh) return { w: p.sw, h: p.sh };
  const pic = decorPic(item(p.id), p.turn ?? 0);
  return { w: pic.w, h: pic.h };
};

/** A seat on part of a piece (a sofa has two): the pose is worked out for a pretend piece centred on `cx`. */
function seatOn(p: Piece, face: SeatFace, cx: number, low = false): Seat {
  const { w, h } = sizeOf(p);
  const pose = seatPose({ x: cx - w / 2, y: p.base }, { w, h }, face);
  // a flat cushion or mat: the sitter is always drawn over it (as on the pok deng mat)
  if (low) return { on: p, pose: { ...pose, order: 'over', y: face === 'up' ? p.base - 4 : pose.y } };
  return { on: p, pose };
}
const mid = (p: Piece) => p.x + sizeOf(p).w / 2;

// ------------------------------------------------------------------ ก. table, 8 chairs
const CHAIR = 'chair-orange-2'; // views: 0 down, 1 left, 2 up, 3 right
function chairsAround(
  table: Piece,
  topX: number[],
  topB: number[],
  botB: number[],
  sideB: number,
  sideL: number,
  sideR: number,
) {
  const pieces: Piece[] = [table];
  const seats: Seat[] = [];
  topX.forEach((x, i) => {
    const p: Piece = { id: CHAIR, x, base: topB[i]!, turn: 0 };
    pieces.push(p);
    seats.push(seatOn(p, 'down', mid(p)));
  });
  topX.forEach((x, i) => {
    const p: Piece = { id: CHAIR, x, base: botB[i]!, turn: 2 };
    pieces.push(p);
    seats.push(seatOn(p, 'up', mid(p)));
  });
  const l: Piece = { id: CHAIR, x: sideL, base: sideB, turn: 3 };
  const r: Piece = { id: CHAIR, x: sideR, base: sideB, turn: 1 };
  pieces.push(l, r);
  seats.push(seatOn(l, 'right', mid(l)), seatOn(r, 'left', mid(r)));
  return { pieces, seats };
}
function optTable(): Layout {
  const table: Piece = { id: 'round-table-white', x: 0, base: 27 };
  const { pieces, seats } = chairsAround(table, [-17, 5.5, 28], [8, 5, 8], [49, 52, 49], 25, -15, 30);
  return {
    key: 'table',
    title: 'ก. โต๊ะกลม เก้าอี้ 8 ตัว',
    pieces,
    seats,
    foot: '',
    note: '',
    cardDepth: 27.1,
    deck: [10, 8],
    cards: [
      [5, 3],
      [11, 1],
      [17, 3],
      [5, 14],
      [11, 14],
      [17, 14],
      [0, 7],
      [22, 7],
    ],
  };
}
function optTableBig(): Layout {
  const table: Piece = { id: 'table-wood', x: 0, base: 48, sw: 72, sh: 48 };
  const { pieces, seats } = chairsAround(table, [3, 28, 53], [11, 11, 11], [58, 58, 58], 35, -13, 73);
  return {
    key: 'tablebig',
    title: 'ก2. โต๊ะใหญ่ (ยืดได้) เก้าอี้ 8 ตัว',
    pieces,
    seats,
    foot: '',
    note: '',
    cardDepth: 48.1,
    deck: [32, 11],
    cards: [
      [9, 2],
      [34, 2],
      [59, 2],
      [9, 19],
      [34, 19],
      [59, 19],
      [3, 15],
      [64, 15],
    ],
  };
}

// ------------------------------------------------------------------ ข. sofa corner
function optSofa(): Layout {
  // a bigger coffee table (stretch table-wood, 44 x 30) so 8 cards and a pile fit on it
  const table: Piece = { id: 'table-wood', x: 0, base: 30, sw: 44, sh: 30 };
  // the top sofa seen from the front (sofa-dark, two cushions); the near side is the hand-drawn rear view of the same sofa
  const top: Piece = { id: 'sofa-dark', x: 6, base: -2 };
  const bot: Piece = { id: 'sofa-dark-rear', x: 6, base: 56, drawn: true };
  // the side sofas as before (22 x 41, mirrored on the left); their two sitters overlap and the nearer one (lower on
  // screen) is drawn over the one behind
  const left: Piece = { id: 'sofa-light-grey', x: -25, base: 35, flip: true };
  const right: Piece = { id: 'sofa-light-grey', x: 47, base: 35 };
  const seats: Seat[] = [];
  for (const dx of [8, 23]) seats.push(seatOn(top, 'down', top.x + dx));
  for (const dx of [8, 23]) seats.push(seatOn(bot, 'up', bot.x + dx));
  for (const [p, face, dx] of [
    [left, 'right', 8],
    [right, 'left', 14],
  ] as const)
    for (const k of [0, 1]) {
      const s = seatOn(p, face, p.x + dx);
      // sprite baseline 12 and 26 rows over the sofa's bottom edge
      s.pose.y = p.base - 12 - k * 14;
      seats.push(s);
    }
  return {
    key: 'sofa',
    title: 'ข. มุมโซฟา รอบโต๊ะกาแฟ',
    pieces: [table, top, bot, left, right],
    seats,
    foot: '',
    note: '',
    cardDepth: 30.1,
    deck: [18, 9],
    // put down by hand: each card near the edge in front of its player, spacing not even, two of them skewed a pixel
    cards: [
      [11, 1],
      [26, 2],
      [10, 16],
      [27, 15],
      [1, 2],
      [2, 15],
      [37, 3],
      [36, 14],
    ],
    skew: [0, 0, 0, 0, 0, 0, 0, 0],
  };
}

// ------------------------------------------------------------------ ค. round rug, 8 floor cushions
function optRug(): Layout {
  const rug: Piece = { id: 'rug-pink-round', x: 0, base: 28, flat: true };
  const pieces: Piece[] = [rug];
  const seats: Seat[] = [];
  const add = (x: number, base: number, face: SeatFace, id: string) => {
    const p: Piece = { id, x, base };
    pieces.push(p);
    seats.push(seatOn(p, face, mid(p), true));
  };
  const ids = ['cushion-gold', 'cushion-blue'];
  let n = 0;
  for (const x of [-8, 8.5, 25]) add(x, 3, 'down', ids[n++ % 2]!);
  add(-12, 21, 'right', ids[n++ % 2]!);
  add(29, 21, 'left', ids[n++ % 2]!);
  for (const x of [-8, 8.5, 25]) add(x, 47, 'up', ids[n++ % 2]!);
  return {
    key: 'rug',
    title: 'ค. พรมกลม เบาะนั่งพื้น 8 ใบ',
    pieces,
    seats,
    foot: '',
    note: '',
    cardDepth: -1e6 + 1,
    deck: [12, 11],
    cards: [
      [7, 3],
      [13, 1],
      [19, 3],
      [7, 18],
      [13, 20],
      [19, 18],
      [1, 9],
      [24, 9],
    ],
  };
}

// ------------------------------------------------------------------ drawing
const LOOKS: LayeredLook[] = [
  [1, 0, 74, 56],
  [6, 1, 20, 30],
  [2, 2, 5, 3],
  [3, 3, 40, 80],
  [4, 4, 60, 120],
  [5, 5, 90, 150],
  [7, 6, 110, 170],
  [0, 1, 12, 10],
].map(([body, eyes, outfit, hair]) => ({ body, eyes, outfit, hair, acc: -1 }) as LayeredLook);

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(im);
    im.src = src;
  });

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Bounding box of the pieces (not the people). */
function bounds(pieces: Piece[]): Box {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const p of pieces) {
    const { w, h } = sizeOf(p);
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x + w);
    y0 = Math.min(y0, p.base - h);
    y1 = Math.max(y1, p.base);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

interface Ctx {
  atlas: HTMLImageElement;
  rooms: HTMLImageElement;
}

function floor(g: CanvasRenderingContext2D, rooms: HTMLImageElement, w: number, h: number) {
  const fl = roomsCatalog.floors[0]!;
  for (let ty = 0; ty < h / 16 + 1; ty++)
    for (let tx = 0; tx < w / 16 + 1; tx++) g.drawImage(rooms, fl.x + 16, fl.y + 16, 16, 16, tx * 16, ty * 16, 16, 16);
}

/** Draw pieces and (optionally) sitters, depth sorted, shifted by (dx, dy). */
function drawLayout(g: CanvasRenderingContext2D, c: Ctx, lay: Layout, dx: number, dy: number, people: boolean) {
  type Drawable = { depth: number; draw: () => void };
  const list: Drawable[] = [];
  for (const p of lay.pieces) {
    if (p.drawn) {
      list.push({ depth: p.base, draw: () => g.drawImage(rearSofa(), p.x + dx, p.base + dy - 24) });
      continue;
    }
    const d = item(p.id);
    list.push({
      depth: p.flat ? -1e6 : p.base,
      draw: () => drawDecor(g, c.atlas, d, p.x + dx, p.base + dy, p.turn ?? 0, !!p.flip, p.sw, p.sh),
    });
  }
  const cards = people ? lay.cards : [];
  list.push({
    depth: lay.cardDepth,
    draw: () => {
      cards.forEach(([x, y, lying], i) => {
        drawCard(g, x + dx, y + dy, !!lying, !!lay.skew, lay.skew?.[i] ?? 0);
      });
      drawDeck(g, lay.deck[0] + dx, lay.deck[1] + dy, !!lay.skew);
    },
  });
  if (people)
    lay.seats.forEach((s, i) => {
      const base = s.on.base;
      list.push({
        // two sitters on one piece: the one lower on screen is drawn last
        depth: seatDepth(base, s.pose.order) + s.pose.y * 1e-3,
        draw: () => {
          const spr = A.spriteAnim(`sp${i}`, s.pose.dir, false, 0, true, 0, showsLegs(s.pose.dir));
          g.drawImage(spr, s.pose.x + dx - 9, s.pose.y + dy - (spr.height - 6));
        },
      });
    });
  list.sort((a, b) => a.depth - b.depth);
  for (const l of list) l.draw();
}

interface Placed {
  lay: Layout;
  /** The pieces' box. */
  box: Box;
  /** Pieces and sitters together. */
  all: Box;
  w: number;
  h: number;
  padTop: number;
}
const HEAD = 27; // a sitter's head top lies this far above its baseline
function place(lay: Layout): Placed {
  const box = bounds(lay.pieces);
  let x0 = box.x;
  let x1 = box.x + box.w;
  let y0 = box.y;
  let y1 = box.y + box.h;
  for (const s of lay.seats) {
    x0 = Math.min(x0, s.pose.x - 8);
    x1 = Math.max(x1, s.pose.x + 8);
    y0 = Math.min(y0, s.pose.y - HEAD);
    y1 = Math.max(y1, s.pose.y);
  }
  const all = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  const padTop = 20;
  return { lay, box, all, w: Math.ceil(all.w + PAD * 2), h: Math.ceil(all.h + padTop + PAD_BOT), padTop };
}
const offs = (pl: Placed) => ({ dx: PAD - pl.all.x, dy: pl.padTop - pl.all.y });

function sceneCanvas(c: Ctx, pl: Placed, people: boolean, tag: string | null): HTMLElement {
  const cv = document.createElement('canvas');
  cv.width = pl.w;
  cv.height = pl.h;
  cv.style.width = `${pl.w * SCALE}px`;
  cv.style.height = `${pl.h * SCALE}px`;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  floor(g, c.rooms, pl.w, pl.h);
  const o = offs(pl);
  drawLayout(g, c, pl.lay, o.dx, o.dy, people);
  const stage = document.createElement('div');
  stage.className = 'stage';
  stage.append(cv);
  if (tag) {
    const t = document.createElement('div');
    t.className = 'tag';
    t.textContent = tag;
    // as the engine does: centred over the set, its bottom 22 (zoom-scaled) px above the set's top edge
    // (here over the sitters' heads: the engine anchors on the piece, which sits on the heads of a ring of people)
    t.style.left = `${(o.dx + pl.box.x + pl.box.w / 2) * SCALE + 2}px`;
    t.style.top = `${(pl.padTop - 3) * SCALE + 2}px`;
    stage.append(t);
  }
  return stage;
}

const tiles = (box: Box) => `${Math.ceil(box.w / 16)} x ${Math.ceil(box.h / 16)}`;

const COPY: Record<string, string> = {
  table:
    'ข้อดี: เก้าอี้ LimeZu มีครบทั้งสี่ด้าน นั่งท่าปกติของเกม ข้อเสีย: โต๊ะกลมของ LimeZu ใหญ่สุดแค่ 27 px (ไม่มีโต๊ะกลมใหญ่) เลยแน่นมาก คนแถวหลังบังกัน',
  tablebig:
    'ข้อดี: โต๊ะไม้ยืดขนาดได้ (นี่ 72 x 48 px) คนไม่บังกัน เห็นหน้าทุกคน ข้อเสีย: เป็นโต๊ะสี่เหลี่ยม ไม่ใช่กลม และเก้าอี้ซ้อนกันแน่น 3 ตัวต่อด้าน',
  sofa: 'ข้อดี: บรรยากาศปาร์ตี้ในห้องนั่งเล่น ที่นั่งกว้างสบาย ข้อเสีย: ใหญ่สุด ต้องมีที่ว่าง โซฟาข้างสีอ่อนไม่ใช่สีเดียวกับโซฟาเข้ม (LimeZu ไม่มีโซฟาข้างสีเข้ม) คนข้างโซฟาซ้อนกัน คนหน้าทับคนหลัง ฝั่งใกล้กล้องเป็นโซฟาเข้มมองจากด้านหลัง วาดเอง (LimeZu ไม่มีภาพด้านหลัง) โต๊ะกาแฟยืดเป็น 44 x 30 px ให้พอวางไพ่ 8 ใบ ไพ่วางไม่เป็นระเบียบเหมือนคนวางลงเอง',
  rug: 'ข้อดี: เล็กกะทัดรัด เดินผ่านได้ รู้สึกเหมือนเสื่อป๊อกเด้ง ข้อเสีย: LimeZu ไม่มีพรมกลมใหญ่ (ใหญ่สุด 30 px) และไม่มีเบาะนั่งพื้นโดยตรง จึงใช้หมอนอิง cushion-gold/blue แทน (เป็นของแต่ง ยังไม่ใช่ที่นั่งในแคตตาล็อก)',
};

async function main() {
  const [atlas, rooms] = await Promise.all([loadDecor(), loadImg(roomsCatalog.atlas)]);
  const c: Ctx = { atlas, rooms };
  LOOKS.forEach((l, i) => {
    A.setPersonLz(`sp${i}`, lzUrls(l));
  });
  const pokD = item('legacy-pok-set');
  const xoD = item('legacy-xo-set');
  await Promise.all([ownImage(pokD)!, ownImage(xoD)!].map((im) => (im.complete ? 0 : loadImg(im.src))));

  const placed = [optTable(), optTableBig(), optSofa(), optRug()].map(place);
  const TAG = 'กำลังเล่น · มะลิ กับ ต้น +6 คน';
  const paint = () => {
    const opts = document.getElementById('opts')!;
    opts.replaceChildren();
    for (const pl of placed) {
      const col = document.createElement('div');
      col.className = 'opt';
      col.dataset.opt = pl.lay.key;
      const b = document.createElement('b');
      b.textContent = pl.lay.title;
      col.append(b);
      const rows: [string, boolean, string | null][] = [
        ['1. ชุดว่าง', false, null],
        ['2. คนนั่งครบ 8 ที่ (หันตามที่นั่ง)', true, null],
        ['3. ป้ายเหนือชุดตอนกำลังเล่น', true, TAG],
      ];
      for (const [label, ppl, tag] of rows) {
        const s = document.createElement('div');
        s.className = 'sub';
        s.textContent = label;
        col.append(s, sceneCanvas(c, pl, ppl, tag));
      }
      const f = document.createElement('div');
      f.className = 'foot';
      f.innerHTML = `<b>พื้นที่ ${tiles(pl.box)} ช่อง</b> เฉพาะของ (${Math.round(pl.box.w)} x ${Math.round(pl.box.h)} px) · ${tiles(pl.all)} ช่องรวมคนนั่ง<i>${COPY[pl.lay.key]}</i>`;
      col.append(f);
      opts.append(col);
    }
    // scale strip: the pok mat, the XO easel and the three options on one floor, bottoms level
    const strip = document.getElementById('scale')!;
    strip.replaceChildren();
    const items: {
      name: string;
      w: number;
      h: number;
      draw: (g: CanvasRenderingContext2D, x: number, base: number) => void;
    }[] = [
      { name: 'วงป๊อกเด้ง (เดิม)', w: pokD.w, h: pokD.h, draw: (g, x, b) => drawDecor(g, atlas, pokD, x, b) },
      { name: 'ลานโอเอ็กซ์ (เดิม)', w: xoD.w, h: xoD.h, draw: (g, x, b) => drawDecor(g, atlas, xoD, x, b) },
      ...placed.map((pl) => ({
        name: pl.lay.title,
        w: pl.box.w,
        h: pl.box.h,
        draw: (g: CanvasRenderingContext2D, x: number, b: number) =>
          drawLayout(g, c, pl.lay, x - pl.box.x, b - pl.box.y - pl.box.h, true),
      })),
    ];
    const GAP = 14;
    const W = Math.ceil(items.reduce((s, i) => s + i.w + GAP, GAP));
    const H = Math.max(...items.map((i) => i.h)) + 40;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    cv.style.width = `${W * SCALE}px`;
    cv.style.height = `${H * SCALE}px`;
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    floor(g, rooms, W, H);
    const base = H - 8;
    const stage = document.createElement('div');
    stage.style.position = 'relative';
    stage.append(cv);
    let x = GAP;
    for (const it of items) {
      it.draw(g, x, base);
      const l = document.createElement('div');
      l.className = 'lbl';
      l.textContent = it.name;
      l.style.left = `${(x + it.w / 2) * SCALE}px`;
      l.style.top = `${(base + 2) * SCALE}px`;
      stage.append(l);
      x += it.w + GAP;
    }
    strip.append(stage);
    const sm = document.createElement('small');
    sm.textContent =
      'ทุกชิ้นวางบนพื้นเดียวกัน ขอบล่างเสมอกัน (ขนาดจริงในเกม x3) ป๊อกเด้งกับโอเอ็กซ์เป็นของเดิม ส่วนสามแบบใหม่ใส่คนนั่งครบ 8 ที่';
    strip.append(sm);

    // the hand-drawn rear view next to LimeZu's sofa-dark front, x6
    const rear = document.getElementById('rear')!;
    rear.replaceChildren();
    const K = 6;
    const rc = document.createElement('canvas');
    rc.width = 31 + 16 + 31 + 20;
    rc.height = 34;
    rc.style.width = `${rc.width * K}px`;
    rc.style.height = `${rc.height * K}px`;
    const rg = rc.getContext('2d')!;
    rg.imageSmoothingEnabled = false;
    floor(rg, rooms, rc.width, rc.height);
    const sd = item('sofa-dark');
    const chair = item('chair-big-black');
    drawDecor(rg, atlas, sd, 4, 27);
    drawDecor(rg, atlas, chair, 4 + 31 + 6, 27, 1);
    rg.drawImage(rearSofa(), 4 + 31 + 6 + 16 + 6, 27 - 24);
    const rs = document.createElement('div');
    rs.style.position = 'relative';
    rs.append(rc);
    for (const [txt, cx] of [
      ['หน้า LimeZu (sofa-dark)', 4 + 15.5],
      ['หลัง LimeZu (เก้าอี้ ใช้อ้างอิง)', 4 + 31 + 6 + 8],
      ['หลังโซฟา (วาดเอง)', 4 + 31 + 6 + 16 + 6 + 15.5],
    ] as const) {
      const l = document.createElement('div');
      l.className = 'lbl';
      l.textContent = txt;
      l.style.left = `${cx * K}px`;
      l.style.top = `${28 * K}px`;
      rs.append(l);
    }
    rear.append(rs);
    const rn = document.createElement('small');
    rn.textContent =
      'ซ้าย: ของ LimeZu (Modern Office, sofa-dark) · กลาง: ภาพด้านหลังของเก้าอี้ LimeZu (chair-big-black) วิธีวาดที่ใช้เป็นแบบ · ขวา: วาดเอง (ไม่ใช่ของ LimeZu) เห็นแถบเบาะบางๆ ขอบบนของพนักสว่าง แผ่นหลังเรียบสูง ที่วางแขนสองข้าง ขาสั้น';
    rear.append(rn);
  };
  A.onLz(paint);
  const wait = () => {
    if (LOOKS.every((_, i) => A.lzReady(`sp${i}`))) {
      paint();
      document.body.dataset.ready = '1';
    } else setTimeout(wait, 100);
  };
  wait();
}
void main();
