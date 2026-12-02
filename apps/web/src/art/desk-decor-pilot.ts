// Local mock-up of "decorate my own desk" (desk-decor-pilot.html). Nothing here is wired into the game.
// Real art from the decor atlas at x3. Rules shown: only the claimer edits, only on the desk top, no overlap, no count limit.
import { DECOR_BY_ID, decorPic, loadDecor } from './decor';

const S = 3;
const W = 170;
const H = 150;
// desk (art px): wide beige desk, its top surface is rows 1..17 and columns 1..40 of the picture
const DX = 10;
const DB = 84; // desk base line
const TOP = DB - 23;
const SURF = { x0: DX + 1, x1: DX + 40, y0: TOP + 1, y1: TOP + 17 };
const BASE_MIN = TOP + 6;
const BASE_MAX = TOP + 16;
const FOOT = 4; // depth of an item's feet on the desk: items may not share feet area

interface Item {
  uid: number;
  id: string;
  x: number;
  base: number;
}
interface Ghost {
  id: string;
  cx: number;
  cy: number;
}
type Panel = 'none' | 'card' | 'edit' | 'release' | 'give' | 'visitor';
interface State {
  items: Item[];
  panel: Panel;
  pick: string | null;
  tab?: string;
  sel: number | null;
  ghost: Ghost | null;
  wipe: boolean;
  tag?: string;
  toast?: string;
  forceBad?: boolean;
  hint?: string;
}

// the desk-top catalog: PC sets and monitors first (they can be swapped too), then small things
const GROUPS: [string, string, string[]][] = [
  ['all', 'ทั้งหมด', []],
  [
    'office',
    'ออฟฟิศ',
    [
      'pc-setup-1',
      'pc-setup-3',
      'pc-printer-setup',
      'laptop-open',
      'monitor-white',
      'monitor-dual-blue',
      'keyboard',
      'desk-lamp-blue',
      'lamp-cream',
      'pencil-cup',
      'paper-pile',
      'clock-frog',
      'globe-grey',
      'trophy-gold',
    ],
  ],
  ['plant', 'ต้นไม้', ['cactus-flower', 'bonsai', 'flower-pot', 'flowers-vase-white', 'money-plant']],
  [
    'food',
    'ของกิน',
    ['donut-plate', 'tray-muffin', 'tray-cake', 'tray-croissant', 'bread-loaf', 'fruit-orange', 'burger', 'dish-pizza'],
  ],
  [
    'toy',
    'ตุ๊กตา',
    [
      'teddy-sand',
      'teddy-white',
      'plush-grey',
      'plush-elephant',
      'animal-bag-panda',
      'animal-bag-frog',
      'robot-statue',
      'toy-pumpkin',
    ],
  ],
];
GROUPS[0]![2] = GROUPS.slice(1).flatMap((g) => g[2]);

let atlas: HTMLImageElement;
let uidN = 100;
const mk = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
};
const pic = (id: string) => decorPic(DECOR_BY_ID.get(id)!, 0);
const th = (id: string) => DECOR_BY_ID.get(id)!.th;

/** Where an item would land if the cursor (its foot centre) is at (cx, cy): snapped inside the surface, or off the desk. */
function place(id: string, cx: number, cy: number, ignore: number | null, items: Item[]) {
  const d = pic(id);
  const inside = cx >= SURF.x0 && cx <= SURF.x1 && cy >= SURF.y0 && cy <= SURF.y1;
  const x = Math.max(SURF.x0, Math.min(SURF.x1 - d.w, Math.round(cx - d.w / 2)));
  const base = Math.max(BASE_MIN, Math.min(BASE_MAX, Math.round(cy)));
  const foot = { x0: x, x1: x + d.w, y0: base - FOOT, y1: base };
  const clash = items.some((o) => {
    if (o.uid === ignore) return false;
    const e = pic(o.id);
    const f = { x0: o.x, x1: o.x + e.w, y0: o.base - FOOT, y1: o.base };
    return foot.x0 < f.x1 && f.x0 < foot.x1 && foot.y0 < f.y1 && f.y0 < foot.y1;
  });
  return { x, base, ok: inside && !clash, inside, clash };
}

const START = (): Item[] => [{ uid: 1, id: 'pc-setup-1', x: DX + 3, base: TOP + 15 }];
const three = (): Item[] => [
  ...START(),
  { uid: 2, id: 'cactus-flower', x: DX + 1, base: TOP + 8 },
  { uid: 3, id: 'pencil-cup', x: DX + 29, base: TOP + 8 },
  { uid: 4, id: 'clock-frog', x: DX + 28, base: TOP + 16 },
];

function drawScene(g: CanvasRenderingContext2D, st: State, overlay: boolean) {
  const { c, g: n } = mk(W, H);
  n.fillStyle = '#efe4cc';
  n.fillRect(0, 0, W, H);
  n.fillStyle = 'rgba(120,96,60,.10)';
  for (let x = 0; x < W; x += 16) n.fillRect(x, 0, 1, H);
  const dd = pic('office-chair-grey');
  const chair = decorPic(DECOR_BY_ID.get('office-chair-grey')!, 2);
  void dd;
  const desk = pic('desk-wide-beige');
  n.drawImage(atlas, desk.x, desk.y, desk.w, desk.h, DX, DB - desk.h, desk.w, desk.h);
  for (const o of [...st.items].sort((a, b) => a.base - b.base)) {
    const d = pic(o.id);
    n.drawImage(atlas, d.x, d.y, d.w, d.h, o.x, o.base - d.h, d.w, d.h);
  }
  n.drawImage(atlas, chair.x, chair.y, chair.w, chair.h, DX + 12, DB + 18 - chair.h, chair.w, chair.h);
  g.clearRect(0, 0, W * S, H * S);
  g.drawImage(c, 0, 0, W * S, H * S);
  if (!overlay) return;
  // the allowed area: a soft green wash on the desk top, the rest of the room dimmed a little
  g.fillStyle = 'rgba(30,33,54,.16)';
  g.fillRect(0, 0, W * S, H * S);
  g.save();
  g.beginPath();
  g.rect(SURF.x0 * S, SURF.y0 * S, (SURF.x1 - SURF.x0) * S, (SURF.y1 - SURF.y0) * S);
  g.clip();
  g.clearRect(0, 0, W * S, H * S);
  g.drawImage(c, 0, 0, W * S, H * S);
  g.fillStyle = 'rgba(45,181,99,.20)';
  g.fillRect(0, 0, W * S, H * S);
  g.restore();
  g.setLineDash([6, 4]);
  g.lineWidth = 2;
  g.strokeStyle = '#1d8a4a';
  g.strokeRect(SURF.x0 * S, SURF.y0 * S, (SURF.x1 - SURF.x0) * S, (SURF.y1 - SURF.y0) * S);
  g.setLineDash([]);
  // selection outline
  const sel = st.items.find((o) => o.uid === st.sel);
  if (sel) {
    const d = pic(sel.id);
    g.strokeStyle = '#f2b92e';
    g.lineWidth = 3;
    g.strokeRect((sel.x - 1) * S, (sel.base - d.h - 1) * S, (d.w + 2) * S, (d.h + 2) * S);
  }
  // ghost: green where it fits, red when off the desk or overlapping
  if (st.ghost) {
    const d = pic(st.ghost.id);
    const p = place(st.ghost.id, st.ghost.cx, st.ghost.cy, st.sel, st.items);
    if (st.forceBad) p.ok = false;
    const gx = p.inside ? p.x : Math.round(st.ghost.cx - d.w / 2);
    const gy = p.inside ? p.base : Math.round(st.ghost.cy);
    const t = mk(d.w, d.h);
    t.g.drawImage(atlas, d.x, d.y, d.w, d.h, 0, 0, d.w, d.h);
    if (!p.ok) {
      t.g.globalCompositeOperation = 'source-atop';
      t.g.fillStyle = 'rgba(229,72,77,.85)';
      t.g.fillRect(0, 0, d.w, d.h);
    }
    g.globalAlpha = 0.78;
    g.drawImage(t.c, gx * S, (gy - d.h) * S, d.w * S, d.h * S);
    g.globalAlpha = 1;
    if (!p.ok) {
      g.strokeStyle = '#e5484d';
      g.lineWidth = 2;
      g.strokeRect(gx * S, (gy - d.h) * S, d.w * S, d.h * S);
    }
  }
}

const tileCanvas = (id: string) => {
  const d = pic(id);
  const k = d.h > 24 || d.w > 24 ? 1 : 2;
  const { c, g } = mk(d.w * k, d.h * k);
  g.drawImage(atlas, d.x, d.y, d.w, d.h, 0, 0, d.w * k, d.h * k);
  return c;
};

function panelHtml(st: State): string {
  const cardHead = (chip: string) =>
    `<div class="hd"><b>โต๊ะที่ 2</b>${chip}<button class="x" data-a="close" aria-label="ปิด">✕</button></div>`;
  switch (st.panel) {
    case 'card':
      return `${cardHead('<span class="chip acc">โต๊ะประจำของฉัน</span>')}
        <div class="acts">
          <button class="btn primary" data-a="sit">นั่งทำงาน</button>
          <button class="btn" data-a="edit">แต่งโต๊ะ</button>
          <button class="btn" data-a="release">ปล่อยโต๊ะประจำ</button>
          <button class="btn" data-a="give">ยกโต๊ะให้…</button>
        </div>`;
    case 'visitor':
      return `${cardHead('<span class="chip">โต๊ะประจำของปอ</span><span class="chip">ผู้ดูแล</span>')}
        <small>ปออยู่ในบ้านตอนนี้ นั่งไม่ได้</small>
        <small>ของบนโต๊ะแต่งได้เฉพาะเจ้าของโต๊ะ ผู้ดูแลบ้านก็เอาออกไม่ได้</small>
        <div class="acts"><button class="btn" disabled>นั่งทำงาน</button><button class="btn danger" data-a="x">ปล่อยโต๊ะ</button></div>`;
    case 'release':
    case 'give': {
      const give = st.panel === 'give';
      return `<div class="hd"><b>${give ? 'ยกโต๊ะให้ ปอ' : 'ปล่อยโต๊ะประจำ'}</b><button class="x" data-a="close" aria-label="ปิด">✕</button></div>
        <small>${st.wipe ? 'ของทุกชิ้นบนโต๊ะจะถูกลบทิ้ง' : `ของที่วางบนโต๊ะจะอยู่ต่อ ${give ? 'ปอ' : 'คนที่จองโต๊ะนี้คนต่อไป'}แต่งต่อได้`}</small>
        <button class="btn ${st.wipe ? 'armed' : ''}" data-a="wipe" aria-pressed="${st.wipe}">${st.wipe ? '✓ ' : ''}ลบของบนโต๊ะ</button>
        <div class="row2"><button class="btn sm" data-a="close">ยกเลิก</button><button class="btn sm primary" data-a="${give ? 'send' : 'free'}">${give ? 'ส่งข้อเสนอ' : 'ปล่อยโต๊ะ'}</button></div>`;
    }
    case 'edit': {
      const sel = st.items.find((o) => o.uid === st.sel);
      const hint = sel
        ? `เลือก ${th(sel.id)} · ลากหรือคลิกบนโต๊ะเพื่อย้าย`
        : st.pick
          ? `${th(st.pick)} · คลิกบนโต๊ะเพื่อวาง`
          : 'เลือกของ แล้วคลิกบนโต๊ะ';
      return `<div class="hd"><b>แต่งโต๊ะ</b><span class="chip acc">โต๊ะที่ 2</span></div>
        <div class="tabs">${GROUPS.map(([k, n]) => `<button class="tab ${(st.tab ?? 'all') === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
        <div class="grid scroll">${(GROUPS.find((g) => g[0] === (st.tab ?? 'all')) ?? GROUPS[0]!)[2].map((id) => `<button class="tile ${st.pick === id ? 'on' : ''}" data-pick="${id}" title="${th(id)}"></button>`).join('')}</div>
        <small>${st.hint ?? hint}</small>
        <div class="row2">${sel ? '<button class="btn sm danger" data-a="del">เอาออก</button>' : ''}<button class="btn sm primary" data-a="done">เสร็จ</button></div>`;
    }
    default:
      return '';
  }
}

/** One desk scene. `live` makes it respond to the mouse; stills just show the state given. */
function stage(st: State, live: boolean): HTMLElement {
  const el = document.createElement('div');
  el.className = 'stage';
  el.style.width = `${W * S + 4}px`;
  el.style.height = `${H * S + 4}px`;
  const cv = document.createElement('canvas');
  cv.width = W * S;
  cv.height = H * S;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  el.append(cv);
  const card = document.createElement('div');
  card.className = 'card';
  const tag = document.createElement('div');
  tag.className = 'nt';
  tag.style.left = `${(DX + 20) * S}px`;
  tag.style.top = `${(TOP - 18) * S}px`;
  tag.innerHTML = `<i></i>${st.tag ?? 'ปอ'}`;
  const label = document.createElement('div');
  label.className = 'hl';
  const toast = document.createElement('div');
  toast.className = 'toast';
  el.append(card, tag, label, toast);
  const editing = () => st.panel === 'edit';
  const paint = () => {
    drawScene(g, st, editing());
    tag.style.display = st.panel === 'none' || st.panel === 'visitor' ? '' : 'none';
    card.style.display = st.panel === 'none' ? 'none' : '';
    card.innerHTML = panelHtml(st);
    card.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) => {
      b.append(tileCanvas(b.dataset.pick!));
    });
    toast.textContent = st.toast ?? '';
    toast.style.display = st.toast ? '' : 'none';
    label.style.display = 'none';
    if (editing() && st.ghost) {
      const p = place(st.ghost.id, st.ghost.cx, st.ghost.cy, st.sel, st.items);
      if (st.forceBad) p.ok = false;
      if (!p.ok && st.toast) {
        label.className = 'hl bad';
        label.textContent = 'วางไม่ได้';
        label.style.display = '';
        label.style.left = `${st.ghost.cx * S}px`;
        label.style.top = `${(st.ghost.cy - pic(st.ghost.id).h - 3) * S}px`;
      } else if (!p.ok) {
        label.className = 'hl bad';
        label.textContent = p.clash && p.inside ? 'ทับของอื่น' : 'วางนอกโต๊ะไม่ได้';
        label.style.display = '';
        label.style.left = `${st.ghost.cx * S}px`;
        label.style.top = `${(st.ghost.cy - pic(st.ghost.id).h - 3) * S}px`;
      }
    }
  };
  paint();
  if (!live) return el;
  const pt = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const hit = (x: number, y: number) =>
    [...st.items]
      .sort((a, b) => b.base - a.base)
      .find((o) => {
        const d = pic(o.id);
        return x >= o.x && x < o.x + d.w && y >= o.base - d.h && y < o.base;
      });
  let drag: { uid: number; moved: boolean } | null = null;
  cv.style.cursor = 'default';
  cv.addEventListener('pointerdown', (e) => {
    if (!editing()) return;
    const p = pt(e);
    if (st.pick) {
      const q = place(st.pick, p.x, p.y, null, st.items);
      if (q.ok) {
        const o = { uid: ++uidN, id: st.pick, x: q.x, base: q.base };
        st.items.push(o);
        st.sel = null;
        st.pick = null;
        st.ghost = null;
      }
      return paint();
    }
    const o = hit(p.x, p.y);
    if (o) {
      st.sel = o.uid;
      drag = { uid: o.uid, moved: false };
      cv.setPointerCapture(e.pointerId);
    } else if (st.sel !== null) {
      const cur = st.items.find((i) => i.uid === st.sel)!;
      const q = place(cur.id, p.x, p.y, cur.uid, st.items);
      if (q.ok) {
        cur.x = q.x;
        cur.base = q.base;
      }
    }
    paint();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!editing()) return;
    const p = pt(e);
    if (drag) {
      const cur = st.items.find((i) => i.uid === drag!.uid)!;
      const q = place(cur.id, p.x, p.y, cur.uid, st.items);
      if (q.ok) {
        cur.x = q.x;
        cur.base = q.base;
        drag.moved = true;
      }
      return paint();
    }
    const id = st.pick ?? (st.sel !== null ? st.items.find((i) => i.uid === st.sel)!.id : null);
    st.ghost = st.pick ? { id: st.pick, cx: p.x, cy: p.y } : null;
    void id;
    cv.style.cursor = st.pick ? 'crosshair' : hit(p.x, p.y) ? 'grab' : 'default';
    paint();
  });
  cv.addEventListener('pointerup', () => {
    drag = null;
  });
  cv.addEventListener('pointerleave', () => {
    if (st.ghost) {
      st.ghost = null;
      paint();
    }
  });
  card.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-pick],[data-tab]');
    if (!t) return;
    if (t.dataset.tab) {
      st.tab = t.dataset.tab;
      return paint();
    }
    if (t.dataset.pick) {
      st.pick = st.pick === t.dataset.pick ? null : t.dataset.pick;
      st.sel = null;
      return paint();
    }
    const a = t.dataset.a;
    if (a === 'edit') st.panel = 'edit';
    else if (a === 'done' || a === 'close' || a === 'free' || a === 'send') {
      st.pick = null;
      st.sel = null;
      st.ghost = null;
      st.panel = a === 'done' ? 'none' : a === 'close' ? 'card' : 'none';
      if ((a === 'free' || a === 'send') && st.wipe) st.items = [];
      st.wipe = false;
    } else if (a === 'del') {
      st.items = st.items.filter((i) => i.uid !== st.sel);
      st.sel = null;
    } else if (a === 'release' || a === 'give') st.panel = a;
    else if (a === 'wipe') st.wipe = !st.wipe;
    paint();
  });
  el.addEventListener('click', (e) => {
    if (st.panel === 'none' && (e.target as HTMLElement) === cv) {
      st.panel = 'card';
      paint();
    }
  });
  return el;
}

function section(title: string, cap: string, st: State, live = false): HTMLElement {
  const s = document.createElement('section');
  s.innerHTML = `<h2>${title}</h2><p class="cap">${cap}</p>`;
  s.append(stage(st, live));
  return s;
}
const base = (over: Partial<State>): State => ({
  items: START(),
  panel: 'none',
  pick: null,
  sel: null,
  ghost: null,
  wipe: false,
  ...over,
});

async function main() {
  atlas = await loadDecor();
  const app = document.getElementById('app')!;
  const add = (s: HTMLElement, id: string) => {
    s.id = id;
    app.append(s);
  };
  add(
    section(
      '1 · การ์ดโต๊ะของเจ้าของโต๊ะ',
      'เจ้าของโต๊ะประจำเห็นปุ่มใหม่ "แต่งโต๊ะ" ระหว่างนั่งทำงานกับปล่อยโต๊ะ คนอื่นไม่เห็นปุ่มนี้ (ดูภาพ 7)',
      base({ panel: 'card' }),
    ),
    's1',
  );
  add(
    section(
      '2 · โหมดแต่งโต๊ะ ยังไม่วางอะไรเพิ่ม',
      'พื้นโต๊ะเป็นพื้นที่ที่วางได้ (เขียวประ) ส่วนอื่นของห้องมืดลง · ชุดคอมเดิมก็เป็นของชิ้นหนึ่ง คลิกเพื่อย้ายหรือเอาออกได้ · ไม่มีตัวนับ ไม่จำกัดจำนวน · ช่องเลือกเลื่อนลงได้',
      base({ panel: 'edit' }),
    ),
    's2',
  );
  add(
    section(
      '3 · วางไปแล้ว 3 ชิ้น (เลือกแก้วดินสออยู่)',
      'คลิกของที่วางแล้วเพื่อเลือก (กรอบเหลือง) ลากเพื่อย้าย หรือกด "เอาออก"',
      base({ panel: 'edit', items: three(), sel: 3 }),
    ),
    's3',
  );
  add(
    section(
      '4 · ผีสีแดง: วางนอกโต๊ะ',
      'เมาส์อยู่นอกพื้นโต๊ะ ผีของที่ถือเป็นสีแดงและวางไม่ได้',
      base({ panel: 'edit', items: three(), pick: 'bonsai', ghost: { id: 'bonsai', cx: DX + 50, cy: TOP + 26 } }),
    ),
    's4',
  );
  add(
    section(
      '5 · ผีสีแดง: ทับของที่วางอยู่',
      'ของวางซ้อนกันไม่ได้ (นับเฉพาะพื้นที่ฐานของชิ้นนั้น ของสูงยื่นข้ามกันได้) ผีเป็นสีแดงและมีป้าย "ทับของอื่น"',
      base({ panel: 'edit', items: three(), pick: 'bonsai', ghost: { id: 'bonsai', cx: DX + 31, cy: TOP + 16 } }),
    ),
    's5',
  );
  add(section('6 · โต๊ะที่เสร็จแล้ว ตอนคนอื่นมอง', 'ไม่มีกรอบ ไม่มีเมนู มีแค่ป้ายชื่อเจ้าของ', base({ items: three() })), 's6');
  add(
    section(
      '7 · คนอื่น / เจ้าของบ้านกดโต๊ะนี้',
      'ไม่มีปุ่ม "แต่งโต๊ะ" เจ้าของบ้านและผู้ดูแลเอาของบนโต๊ะคนอื่นออกไม่ได้',
      base({ panel: 'visitor', items: three() }),
    ),
    's7',
  );
  add(
    section(
      '8 · ปล่อยโต๊ะ (ไม่กดลบ)',
      'ของบนโต๊ะอยู่ต่อ คนที่จองโต๊ะนี้ต่อไปเป็นเจ้าของของพวกนั้น',
      base({ panel: 'release', items: three() }),
    ),
    's8',
  );
  add(
    section(
      '9 · ยกโต๊ะให้คนอื่น และกด "ลบของบนโต๊ะ"',
      'กดปุ่มลบแล้วปุ่มเป็นสีแดงมีเครื่องหมายถูก ของบนโต๊ะหายไปพร้อมกับตอนเปลี่ยนเจ้าของ',
      base({ panel: 'give', items: three(), wipe: true }),
    ),
    's9',
  );
  add(
    section(
      '10 · วางชิ้นที่ 41 (เพดานกันของใช้ผิด ๆ ที่ฝั่งเซิร์ฟเวอร์)',
      'ไม่มีตัวนับให้เห็น เพดานซ่อนอยู่ที่ 40 ชิ้นต่อโต๊ะ เมื่อเต็มแล้วผีเป็นสีแดงและมีข้อความเล็ก ๆ ขึ้นมา (ในภาพมีของไม่กี่ชิ้นเพื่อให้เห็นง่าย ถือว่าครบ 40 แล้ว)',
      base({
        panel: 'edit',
        items: three(),
        pick: 'bonsai',
        ghost: { id: 'bonsai', cx: DX + 20, cy: TOP + 8 },
        forceBad: true,
        toast: 'โต๊ะนี้ของเยอะมากแล้ว',
      }),
    ),
    's10',
  );
  add(
    section(
      '11 · ช่องเลือก แท็บของกิน',
      'ของกินและตุ๊กตาที่วางบนโต๊ะได้อยู่ในช่องเลือกด้วย แบ่งแท็บให้หาง่าย',
      base({ panel: 'edit', items: three(), tab: 'food' }),
    ),
    's12',
  );
  add(
    section('12 · ช่องเลือก แท็บตุ๊กตา', 'ตุ๊กตาและของเล่นชิ้นเล็ก', base({ panel: 'edit', items: three(), tab: 'toy' })),
    's13',
  );
  add(
    section(
      '13 · ลองเล่นได้จริง',
      'กด "แต่งโต๊ะ" → เลือกของ → คลิกบนโต๊ะ · ลองเอาชุดคอมออกหรือเปลี่ยนเป็นแบบอื่น · ลองปล่อยโต๊ะทั้งสองแบบ',
      base({ panel: 'card', items: three() }),
      true,
    ),
    's11',
  );
}
main();
