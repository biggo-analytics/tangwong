// Local mock-up of the "which seat is a work desk" hint (desk-hint-pilot.html). Nothing here is wired into the game.
// Real art from the decor atlas; three ways to hint at hover. The pieces are drawn at their native size and shown at x3.
import { DECOR_BY_ID, decorPic, loadDecor } from './decor';

const S = 3;
type Variant = 'a' | 'b' | 'c';
type Kind = 'desk' | 'plain';

interface Piece {
  id: string;
  turn: number;
  x: number;
  base: number;
}
interface Group {
  key: string;
  kind: Kind;
  owner?: string;
  pieces: Piece[];
}

const DY = 28; // room above the pieces for labels
const WORLD = { w: 176, h: 102 };
const GROUPS: Group[] = [
  {
    key: 'deskA',
    kind: 'desk',
    pieces: [
      { id: 'desk-wide-beige', turn: 0, x: 4, base: 54 + DY },
      { id: 'pc-setup-1', turn: 0, x: 7, base: 46 + DY },
      { id: 'office-chair-grey', turn: 2, x: 16, base: 72 + DY },
    ],
  },
  {
    key: 'deskB',
    kind: 'desk',
    owner: 'ปอ',
    pieces: [
      { id: 'desk-wide-beige', turn: 0, x: 58, base: 54 + DY },
      { id: 'pc-setup-1', turn: 0, x: 61, base: 46 + DY },
      { id: 'office-chair-grey', turn: 2, x: 70, base: 72 + DY },
    ],
  },
  { key: 'sofa', kind: 'plain', pieces: [{ id: 'sofa-grey', turn: 0, x: 110, base: 54 + DY }] },
  { key: 'wood', kind: 'plain', pieces: [{ id: 'chair-wood', turn: 0, x: 152, base: 54 + DY }] },
];

let atlas: HTMLImageElement;
const rectOf = (p: Piece) => {
  const d = decorPic(DECOR_BY_ID.get(p.id)!, p.turn);
  return { x: p.x, y: p.base - d.h, w: d.w, h: d.h };
};
const groupRect = (g: Group) => {
  const rs = g.pieces.map(rectOf);
  const x0 = Math.min(...rs.map((r) => r.x));
  const y0 = Math.min(...rs.map((r) => r.y));
  const x1 = Math.max(...rs.map((r) => r.x + r.w));
  const y1 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
const mk = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
};
function drawPiece(g: CanvasRenderingContext2D, p: Piece) {
  const d = decorPic(DECOR_BY_ID.get(p.id)!, p.turn);
  g.drawImage(atlas, d.x, d.y, d.w, d.h, p.x, p.base - d.h, d.w, d.h);
}

/** The whole room at native size: floor, the pieces and, around the hovered group, a soft outline (variant ข). */
function renderWorld(outline: Group | null): HTMLCanvasElement {
  const { c, g } = mk(WORLD.w, WORLD.h);
  g.fillStyle = '#efe4cc';
  g.fillRect(0, 0, WORLD.w, WORLD.h);
  g.fillStyle = 'rgba(120,96,60,.10)';
  for (let x = 0; x < WORLD.w; x += 16) g.fillRect(x, 0, 1, WORLD.h);
  const layer = mk(WORLD.w, WORLD.h);
  for (const grp of GROUPS) for (const p of grp.pieces) drawPiece(layer.g, p);
  if (outline) {
    const sil = mk(WORLD.w, WORLD.h);
    for (const p of outline.pieces) drawPiece(sil.g, p);
    sil.g.globalCompositeOperation = 'source-in';
    sil.g.fillStyle = '#ffe08a';
    sil.g.fillRect(0, 0, WORLD.w, WORLD.h);
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      g.drawImage(sil.c, dx, dy);
  }
  g.drawImage(layer.c, 0, 0);
  return c;
}

// ---------- cursors (variant ข) ----------
const HAND = [
  '....XX......',
  '...X..X.....',
  '...X..X.....',
  '...X..X.....',
  '...X..XXX...',
  '...X..X..XX.',
  'XX.X..X..X.X',
  'X.XX........',
  'X..X.......X',
  '.X........X.',
  '.X.......X..',
  '..X......X..',
  '...X....X...',
  '...XXXXXX...',
];
function handSprite(): HTMLCanvasElement {
  const { c, g } = mk(12, HAND.length);
  HAND.forEach((row, y) => {
    for (let x = 0; x < 12; x++) {
      const ch = row[x];
      if (ch === 'X') {
        g.fillStyle = '#2b2418';
        g.fillRect(x, y, 1, 1);
      }
    }
  });
  // white fill inside the outline (flood from the finger and palm area)
  const fill = (x: number, y: number) => {
    const d = g.getImageData(x, y, 1, 1).data;
    if (d[3] !== 0 || x < 0 || y < 0 || x >= 12 || y >= HAND.length) return;
    g.fillStyle = '#fffaf0';
    g.fillRect(x, y, 1, 1);
    fill(x + 1, y);
    fill(x - 1, y);
    fill(x, y + 1);
    fill(x, y - 1);
  };
  fill(4, 3);
  fill(4, 8);
  return c;
}
function chairSprite(): HTMLCanvasElement {
  const d = decorPic(DECOR_BY_ID.get('chair-wood')!, 0);
  const { c, g } = mk(d.w + 2, d.h + 2);
  const t = mk(d.w, d.h);
  t.g.drawImage(atlas, d.x, d.y, d.w, d.h, 0, 0, d.w, d.h);
  const s = mk(d.w, d.h);
  s.g.drawImage(t.c, 0, 0);
  s.g.globalCompositeOperation = 'source-in';
  s.g.fillStyle = '#fffaf0';
  s.g.fillRect(0, 0, d.w, d.h);
  for (const [dx, dy] of [
    [0, 1],
    [2, 1],
    [1, 0],
    [1, 2],
  ] as const)
    g.drawImage(s.c, dx, dy);
  g.drawImage(t.c, 1, 1);
  return c;
}
let handImg: HTMLCanvasElement;
let chairImg: HTMLCanvasElement;
const cursorFor = (kind: Kind) => {
  const src = kind === 'desk' ? handImg : chairImg;
  const u = src.toDataURL();
  return kind === 'desk' ? `url(${u}) 4 0, pointer` : `url(${u}) ${Math.floor(src.width / 2)} 2, pointer`;
};

// ---------- the scene component ----------
const LABEL = {
  desk: 'โต๊ะทำงาน · คลิกเพื่อจอง',
  plain: 'ดับเบิลคลิกเพื่อนั่ง',
};
const labelOf = (v: Variant, g: Group): string | null => {
  if (g.owner) return v === 'b' ? null : `โต๊ะของ ${g.owner}`;
  if (g.kind === 'desk') return v === 'b' ? null : LABEL.desk;
  return v === 'a' ? LABEL.plain : null;
};

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}
function scene(v: Variant, view: View, force: string | null | undefined, live: boolean): HTMLElement {
  const stage = document.createElement('div');
  stage.className = 'stage';
  stage.style.width = `${view.w * S + 4}px`;
  stage.style.height = `${view.h * S + 4}px`;
  const cv = document.createElement('canvas');
  cv.width = view.w * S;
  cv.height = view.h * S;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  stage.append(cv);
  // the owner's tag is always there
  for (const grp of GROUPS) {
    if (!grp.owner) continue;
    const r = groupRect(grp);
    const t = document.createElement('div');
    t.className = 'nt';
    t.innerHTML = `<i></i>${grp.owner}`;
    t.style.left = `${(r.x + r.w / 2 - view.x) * S}px`;
    t.style.top = `${(r.y - view.y + 2) * S}px`;
    stage.append(t);
  }
  const label = document.createElement('div');
  label.className = 'hl';
  label.style.display = 'none';
  stage.append(label);
  let cur: string | null = null;
  let mouse: [number, number] | null = null;
  const paint = (key: string | null) => {
    const grp = GROUPS.find((q) => q.key === key) ?? null;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(renderWorld(v === 'b' ? grp : null), view.x, view.y, view.w, view.h, 0, 0, cv.width, cv.height);
    // static pictures of variant ข show where the cursor would be
    if (!live && v === 'b' && grp) {
      const r = groupRect(grp);
      const spr = grp.kind === 'desk' ? handImg : chairImg;
      g.drawImage(spr, (r.x + r.w / 2 - view.x) * S, (r.y + r.h * 0.45 - view.y) * S, spr.width * S, spr.height * S);
    }
    const text = grp ? labelOf(v, grp) : null;
    if (grp && text) {
      const r = groupRect(grp);
      label.textContent = text;
      label.style.display = 'block';
      label.style.left = `${(r.x + r.w / 2 - view.x) * S}px`;
      // above the owner's name tag when there is one
      label.style.top = `${(r.y - view.y - (grp.owner ? 9 : 2)) * S}px`;
    } else label.style.display = 'none';
    cur = key;
    if (live) cv.style.cursor = grp && v === 'b' ? cursorFor(grp.kind) : 'default';
  };
  const hit = (mx: number, my: number): string | null => {
    const wx = mx / S + view.x;
    const wy = my / S + view.y;
    for (const grp of [...GROUPS].reverse())
      for (const p of grp.pieces) {
        const r = rectOf(p);
        if (wx >= r.x && wx < r.x + r.w && wy >= r.y && wy < r.y + r.h) return grp.key;
      }
    return null;
  };
  if (live) {
    cv.addEventListener('mousemove', (e) => {
      const b = cv.getBoundingClientRect();
      mouse = [e.clientX - b.left, e.clientY - b.top];
      const k = hit(...mouse);
      if (k !== cur) paint(k);
    });
    cv.addEventListener('mouseleave', () => {
      mouse = null;
      paint(null);
    });
  }
  void mouse;
  paint(force ?? null);
  return stage;
}

const VARIANTS: { v: Variant; title: string; note: string }[] = [
  {
    v: 'a',
    title: 'ก. ข้อความเหนือที่นั่ง ทั้งโต๊ะทำงานและที่นั่งธรรมดา',
    note: 'ชี้โต๊ะหรือเก้าอี้ออฟฟิศ: "โต๊ะทำงาน · คลิกเพื่อจอง" · ชี้โซฟาหรือเก้าอี้ไม้: "ดับเบิลคลิกเพื่อนั่ง" · โต๊ะที่มีเจ้าของ: "โต๊ะของ <ชื่อ>"',
  },
  {
    v: 'b',
    title: 'ข. ไม่มีข้อความ เปลี่ยนเคอร์เซอร์ + ขอบเรืองบางๆ รอบชิ้น',
    note: 'โต๊ะทำงาน: เคอร์เซอร์รูปมือ · ที่นั่งธรรมดา: เคอร์เซอร์รูปเก้าอี้ · ทั้งคู่มีขอบสีเหลืองอ่อนรอบชิ้นที่ชี้ (รูปด้านขวาวาดเคอร์เซอร์ไว้ให้เห็น)',
  },
  {
    v: 'c',
    title: 'ค. ข้อความเฉพาะโต๊ะทำงาน ที่นั่งธรรมดาไม่มีอะไร',
    note: 'โต๊ะทำงาน: "โต๊ะทำงาน · คลิกเพื่อจอง" · โต๊ะที่มีเจ้าของ: "โต๊ะของ <ชื่อ>" · โซฟาและเก้าอี้ไม้: ไม่แสดงอะไร',
  },
];

async function main() {
  atlas = await loadDecor();
  handImg = handSprite();
  chairImg = chairSprite();
  const app = document.getElementById('app')!;
  for (const { v, title, note } of VARIANTS) {
    const sec = document.createElement('section');
    sec.dataset.variant = v;
    sec.innerHTML = `<h2>${title}</h2><p class="sub">${note}</p>`;
    const row = document.createElement('div');
    row.className = 'row';
    const live = document.createElement('div');
    live.className = 'box';
    live.innerHTML = '<b>ลองเลื่อนเมาส์</b>';
    live.append(scene(v, { x: 0, y: 0, w: WORLD.w, h: WORLD.h }, null, true));
    row.append(live);
    const st = document.createElement('div');
    st.className = 'box';
    st.innerHTML = '<b>ตัวอย่างตอนชี้ (ค้างไว้)</b>';
    const sts = document.createElement('div');
    sts.className = 'statics';
    const defs: [string, string, View][] = [
      ['โต๊ะทำงาน', 'deskA', { x: 0, y: 0, w: 50, h: WORLD.h }],
      ['โต๊ะที่มีเจ้าของ', 'deskB', { x: 54, y: 0, w: 50, h: WORLD.h }],
      ['โซฟา', 'sofa', { x: 104, y: 0, w: 72, h: WORLD.h }],
    ];
    for (const [name, key, view] of defs) {
      const one = document.createElement('div');
      one.innerHTML = `<small>${name}</small>`;
      one.append(scene(v, view, key, false));
      sts.append(one);
    }
    st.append(sts);
    row.append(st);
    sec.append(row);
    if (v === 'b') {
      const lg = document.createElement('div');
      lg.className = 'legend';
      for (const [spr, name] of [
        [handImg, 'เคอร์เซอร์ตอนชี้โต๊ะทำงาน'],
        [chairImg, 'เคอร์เซอร์ตอนชี้ที่นั่งธรรมดา'],
      ] as const) {
        const cc = document.createElement('canvas');
        cc.width = spr.width * S;
        cc.height = spr.height * S;
        const cg = cc.getContext('2d')!;
        cg.imageSmoothingEnabled = false;
        cg.drawImage(spr, 0, 0, cc.width, cc.height);
        const s = document.createElement('span');
        s.append(cc, name);
        lg.append(s);
      }
      sec.append(lg);
    }
    app.append(sec);
  }
}
main();
