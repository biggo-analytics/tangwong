// Mock-up page for decor-tools-pilot.html: delete many pieces at once, a nearer delete button, the hover ring on the
// board games, and separate boards for the 3 board games. Fake data, nothing is sent anywhere, no game file is touched.
// The room is the game's own LimeZu atlas (decor.json) drawn like the map does; buttons and cards use the game's CSS.

import type { ChessSq } from '@tangwong/games';
import { h, render } from 'preact';
import {
  blit,
  boardSquare,
  CREAM,
  glyph,
  O_COLOR,
  OUTLINE,
  type Put,
  paintFloor,
  piece,
  putter,
  RED,
  rngOf,
  setupArt,
  sprite,
  woodCell,
  X_COLOR,
} from '../games/board/pixel';
import { kindOf, loadChessSprites, spriteImg } from '../games/chess/art';
import { ChessBoard } from '../games/chess/ChessBoard';
import { HosBoard } from '../games/hos/HosBoard';
import { OxBoard } from '../games/xo/OxBoard';
import '../styles/board.css';
import { pickPiece } from '../world/pick';
import * as A from './art.js';
import {
  DECOR_BY_ID,
  DECOR_CATS,
  DECOR_CREDIT,
  type DecorCat,
  decorHasTurns,
  decorSize,
  decorStyle,
  decorTurns,
  drawDecor,
  loadDecor,
} from './decor';
import candUrl from './pilot/dt-candidates.png';
import gymUrl from './pilot/dt-gym-checker.png';

// ---------------------------------------------------------------- small helpers
function mk<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  html = '',
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  parent?.append(e);
  return e;
}
const svg = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  turn: svg('<path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v4.5h-4.5"/>'),
  flip: svg('<path d="M12 4v16M8 7l-5 5 5 5zM16 7l5 5-5 5z"/>'),
  lift: svg('<path d="M12 20V6M6 12l6-6 6 6"/>'),
  copy: svg(
    '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  ),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/>'),
};
function btn(label: string, cls: string, onClick: (e: MouseEvent) => void, title?: string): HTMLButtonElement {
  const b = mk('button', `btn ${cls}`.trim(), label);
  b.type = 'button';
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}
function pgToast(text: string) {
  const t = mk('div', 'toastpg', text, document.body);
  setTimeout(() => t.remove(), 1800);
}

// ---------------------------------------------------------------- the room scene (art px; drawn at 4x)
const RW = 192;
const RH = 112;
const S = 4;
const GOLD = '#F2B92E';
let ATLAS: HTMLImageElement | null = null;

interface P {
  id: number;
  item: string;
  x: number;
  /** The base (bottom edge), like the game's `y`. */
  y: number;
  turn?: number;
  flip?: boolean;
  /** Stands on a table: drawn over it (the game sorts these 16 px lower, TOP_BIAS). */
  top?: boolean;
  /** A piece drawn from the game's own board art instead of the atlas (section 4). */
  custom?: { cv: HTMLCanvasElement; floor: boolean; name: string };
}
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Scene {
  root: HTMLDivElement;
  cv: HTMLCanvasElement;
  ov: HTMLDivElement;
  pieces: P[];
  sel: Set<number>;
  box: Box | null;
  feet: boolean;
  /** Painted over the background, under the pieces (the rooms of the build-mode scene). */
  paint?: (g: CanvasRenderingContext2D) => void;
  draw(): void;
  pt(e: { clientX: number; clientY: number }): { x: number; y: number };
  at(x: number, y: number): P | null;
  bar: HTMLElement | null;
  setBar(el: HTMLElement | null, anchor: { x: number; y: number } | null): void;
  clearOv(): void;
  toast(text: string): void;
}

let nextId = 1;
const BASE: [string, number, number][] = [
  ['world-map', 20, 40],
  ['notice-board', 120, 36],
  ['string-lights', 70, 20],
  ['rug-blue', 52, 112],
  ['bookshelf', 6, 74],
  ['wardrobe', 168, 76],
  ['clock', 150, 74],
  ['palm', 4, 106],
  ['drawer-desk-dark', 70, 84],
  ['office-chair', 82, 96],
  ['floor-lamp-white', 116, 92],
  ['armchair', 130, 104],
  ['plant-big', 172, 108],
  ['globe', 104, 72],
];
const basePieces = (extra: [string, number, number][] = []): P[] =>
  [...BASE, ...extra].map(([item, x, y]) => ({ id: nextId++, item, x, y }));

const itemOf = (p: P) => DECOR_BY_ID.get(p.item);
const sizeOf = (p: P): { w: number; h: number } | null => {
  if (p.custom) return { w: p.custom.cv.width, h: p.custom.cv.height };
  const d = itemOf(p);
  return d ? decorSize(d, p.turn ?? 0) : null;
};
const isFloor = (p: P) => (p.custom ? p.custom.floor : itemOf(p)?.kind === 'floor');
const nameOf = (p: P) => p.custom?.name ?? itemOf(p)?.th ?? p.item;
const boxOf = (p: P) => {
  const s = sizeOf(p) ?? { w: 0, h: 0 };
  return { x: p.x, y: p.y - s.h, w: s.w, h: s.h };
};
/** Where a piece "stands": the middle of its feet, or the middle of a rug. */
const standAt = (p: P) => {
  const b = boxOf(p);
  return isFloor(p) ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: b.x + b.w / 2, y: p.y - 1 };
};

/** The wall and the floor, painted like decor-pilot.html's sample room. */
const bg = (() => {
  const c = document.createElement('canvas');
  c.width = RW;
  c.height = RH;
  const g = c.getContext('2d')!;
  g.fillStyle = '#E7DCC8';
  g.fillRect(0, 0, RW, 56);
  g.fillStyle = '#CBB89A';
  g.fillRect(0, 52, RW, 4);
  for (let y = 56; y < RH; y += 8) {
    g.fillStyle = (y / 8) % 2 ? '#B98A5A' : '#B3845A';
    g.fillRect(0, y, RW, 8);
    g.fillStyle = '#A27650';
    for (let x = (y / 8) % 2 ? 0 : 20; x < RW; x += 40) g.fillRect(x, y, 1, 8);
  }
  return c;
})();

const scenes = new Set<Scene>();

function makeScene(pieces: P[], width = RW, height = RH): Scene {
  const root = mk('div', 'scn');
  const cv = mk('canvas', '', '', root);
  cv.width = width * S;
  cv.height = height * S;
  const ov = mk('div', 'ov', '', root);
  const sc: Scene = {
    root,
    cv,
    ov,
    pieces,
    sel: new Set(),
    box: null,
    feet: false,
    bar: null,
    pt(e) {
      const r = cv.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height };
    },
    at(x, y) {
      return pickPiece(sc.pieces, sizeOf, isFloor, x, y);
    },
    setBar(el, anchor) {
      sc.bar?.remove();
      sc.bar = el;
      if (el && anchor) {
        el.style.left = `${anchor.x * S}px`;
        el.style.top = `${anchor.y * S}px`;
        ov.append(el);
        // a bar that would leave the room's left or right edge slides back in
        const w = el.offsetWidth;
        const left = anchor.x * S;
        const shift = Math.max(0, w / 2 + 6 - left) - Math.max(0, left + w / 2 + 6 - width * S);
        if (shift) el.style.left = `${left + shift}px`;
      }
    },
    clearOv() {
      sc.setBar(null, null);
      for (const k of [...ov.children]) k.remove();
    },
    toast(text) {
      for (const o of ov.querySelectorAll('.toast')) o.remove();
      const t = mk('div', 'toast', text, ov);
      setTimeout(() => t.remove(), 1800);
    },
    draw() {
      const g = cv.getContext('2d')!;
      g.setTransform(S, 0, 0, S, 0, 0);
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, width, height);
      if (width === RW && height === RH) g.drawImage(bg, 0, 0);
      else {
        g.fillStyle = '#7FB95A';
        g.fillRect(0, 0, width, height);
      }
      sc.paint?.(g);
      const order = [...sc.pieces].sort(
        (a, b) => Number(isFloor(b)) - Number(isFloor(a)) || a.y + (a.top ? 16 : 0) - (b.y + (b.top ? 16 : 0)),
      );
      for (const p of order) {
        if (p.custom) g.drawImage(p.custom.cv, p.x, p.y - p.custom.cv.height);
        else {
          const d = itemOf(p);
          if (d && ATLAS) drawDecor(g, ATLAS, d, p.x, p.y, p.turn ?? 0, !!p.flip);
        }
      }
      for (const id of sc.sel) {
        const p = sc.pieces.find((q) => q.id === id);
        const s = p && sizeOf(p);
        if (!p || !s) continue;
        g.strokeStyle = GOLD;
        g.lineWidth = 1;
        g.strokeRect(p.x - 0.5, p.y - s.h - 0.5, s.w + 1, s.h + 1);
      }
      const b = sc.box;
      if (sc.feet && b) {
        for (const p of sc.pieces) {
          const f = standAt(p);
          const inside = f.x >= b.x0 && f.x <= b.x1 && f.y >= b.y0 && f.y <= b.y1;
          g.beginPath();
          g.arc(f.x, f.y, 1.7, 0, Math.PI * 2);
          g.fillStyle = inside ? '#2db563' : 'rgba(255,255,255,.55)';
          g.fill();
          g.lineWidth = 0.6;
          g.strokeStyle = inside ? '#fff' : 'rgba(52,50,70,.6)';
          g.stroke();
        }
      }
      if (b) {
        const x = Math.min(b.x0, b.x1);
        const y = Math.min(b.y0, b.y1);
        const w = Math.abs(b.x1 - b.x0);
        const hh = Math.abs(b.y1 - b.y0);
        g.fillStyle = 'rgba(255,224,138,.16)';
        g.fillRect(x, y, w, hh);
        g.lineWidth = 0.9;
        g.setLineDash([]);
        g.strokeStyle = 'rgba(52,50,70,.9)';
        g.strokeRect(x, y, w, hh);
        g.setLineDash([2.2, 1.8]);
        g.strokeStyle = '#fff';
        g.strokeRect(x, y, w, hh);
        g.setLineDash([]);
      }
    },
  };
  scenes.add(sc);
  return sc;
}
/** The anchor for a bar over a piece (top middle). */
const topOf = (p: P) => {
  const b = boxOf(p);
  return { x: b.x + b.w / 2, y: b.y };
};

// ---------------------------------------------------------------- the decorate panel (the game's .decor card)
const PANEL_ITEMS = [
  'sofa-grey',
  'armchair',
  'bookshelf',
  'floor-lamp-white',
  'rug-blue',
  'palm',
  'plant-big',
  'clock',
  'globe',
  'wardrobe',
  'office-chair',
  'drawer-desk-dark',
];
const tileScale = (w: number, hh: number) => {
  const m = Math.max(w, hh);
  return m > 64 ? 64 / m : Math.max(1, Math.min(3, Math.floor(64 / m)));
};
function panel(hint: string, extra?: HTMLElement, height = RH * S): HTMLElement {
  const a = mk('aside', 'decor');
  a.style.height = `${height}px`;
  const head = mk('header', '', '', a);
  mk('h2', '', 'แต่งบ้าน', head);
  mk('button', 'btn sm primary', 'เสร็จ', head);
  mk('div', 'decor-hint', `<span>${hint}</span>`, a);
  if (extra) a.append(extra);
  const q = mk('input', 'decor-q', '', a);
  q.type = 'search';
  q.placeholder = 'ค้นหา เช่น โคมไฟ, lamp, พรม';
  const cats = mk('div', 'decor-cats', '', a);
  const all = mk('button', '', 'ทั้งหมด', cats);
  all.setAttribute('aria-pressed', 'true');
  for (const [, name] of (Object.entries(DECOR_CATS) as [DecorCat, string][]).slice(0, 4)) mk('button', '', name, cats);
  const grid = mk('div', 'decor-grid', '', a);
  for (const id of PANEL_ITEMS) {
    const d = DECOR_BY_ID.get(id);
    if (!d) continue;
    const t = mk('button', 'decor-tile', '', grid);
    const pic = mk('span', 'pic', '', t);
    const i = mk('i', '', '', pic);
    Object.assign(i.style, decorStyle(d, tileScale(d.w, d.h)));
    mk('b', '', d.th, t);
    mk('small', '', d.en, t);
  }
  mk('small', 'decor-credit', DECOR_CREDIT, a);
  return a;
}

// ---------------------------------------------------------------- page scaffolding
const app = document.getElementById('app')!;
function section(title: string, lead: string, facts: string[]) {
  mk('h2', 'sec', title, app);
  mk('p', 'lead', lead, app);
  const ul = mk('ul', 'facts', '', app);
  for (const f of facts) mk('li', '', f, ul);
  return mk('div', 'vgrid', '', app);
}
function variant(
  grid: HTMLElement,
  tag: string,
  title: string,
  note: string,
  cur = false,
  id?: string,
): { card: HTMLElement; body: HTMLElement; cap(html: string): void } {
  const card = mk('div', `vcard${cur ? ' cur' : ''}`, '', grid);
  if (id) card.id = id;
  mk('h3', 'var', `<span class="vtag">${tag}</span>${title}`, card);
  mk('p', 'vnote', note, card);
  const body = mk('div', '', '', card);
  return { card, body, cap: (html) => mk('p', 'vcap', html, card) };
}

// ================================================================ SECTION 1: delete many by dragging an area
/** Which pieces a box takes: feet inside; a rug only when nothing else is, or when "รวมพรม" is on. */
function inBox(sc: Scene, b: Box, rugs: boolean): P[] {
  const x0 = Math.min(b.x0, b.x1);
  const x1 = Math.max(b.x0, b.x1);
  const y0 = Math.min(b.y0, b.y1);
  const y1 = Math.max(b.y0, b.y1);
  const hit = sc.pieces.filter((p) => {
    const f = standAt(p);
    return f.x >= x0 && f.x <= x1 && f.y >= y0 && f.y <= y1;
  });
  const solid = hit.filter((p) => !isFloor(p));
  return solid.length === 0 || rugs ? hit : solid;
}
const rugCount = (sc: Scene, b: Box) => inBox(sc, b, true).filter(isFloor).length;

/** The bar the game has today over one piece: หมุน / กลับด้าน / ลบ then ยืนยันลบ. */
function currentBar(sc: Scene, p: P, onDel: (ps: P[]) => void, clicks?: () => void): HTMLElement {
  const bar = mk('div', 'decor-bar');
  bar.setAttribute('role', 'toolbar');
  const d = itemOf(p);
  if (d && decorHasTurns(d))
    bar.append(
      btn('หมุน', 'xs', () => {
        clicks?.();
        p.turn = ((p.turn ?? 0) + 1) % decorTurns(d);
        sc.draw();
      }),
    );
  bar.append(
    btn('กลับด้าน', 'xs', () => {
      clicks?.();
      p.flip = !p.flip;
      sc.draw();
    }),
  );
  const del = btn('ลบ', 'xs', () => {
    clicks?.();
    if (del.dataset.sure) return onDel([p]);
    del.dataset.sure = '1';
    del.className = 'btn xs stop';
    del.textContent = 'ยืนยันลบ';
  });
  bar.append(del);
  return bar;
}

function undoBar(sc: Scene, text: string, restore: () => void) {
  for (const o of sc.ov.querySelectorAll('.build-undo')) o.remove();
  const u = mk('div', 'build-undo', `<span>${text}</span>`, sc.ov);
  u.setAttribute('role', 'status');
  u.append(
    btn('เลิกทำ', '', () => {
      restore();
      u.remove();
    }),
  );
}

type MultiMode = 'cur' | 'a' | 'b';
function multiDemo(host: HTMLElement, mode: MultiMode, preset: boolean) {
  const sc = makeScene(basePieces());
  const startPieces = sc.pieces.map((p) => ({ ...p }));
  let clicks = 0;
  const counter = mk('p', 'vcap');
  const showCount = () => {
    counter.innerHTML = `<b>คลิกที่ใช้แล้ว: ${clicks}</b> · ลองลบของ 5 ชิ้นดู ${
      mode === 'cur' ? '(ตอนนี้ต้องคลิกเลือก ลบ ยืนยันลบ ทีละชิ้น)' : ''
    }`;
  };
  let armed = mode === 'a';
  let rugs = false;
  let drag: { x0: number; y0: number; sx: number; sy: number } | null = null;
  let hold = 0;
  let lastBox: Box | null = null;
  let modeBtn: HTMLButtonElement | null = null;

  const clearSel = () => {
    sc.sel.clear();
    sc.box = null;
    sc.feet = false;
    lastBox = null;
    sc.setBar(null, null);
    sc.draw();
  };
  const remove = (ps: P[]) => {
    const ids = new Set(ps.map((p) => p.id));
    const gone = sc.pieces.filter((p) => ids.has(p.id));
    sc.pieces = sc.pieces.filter((p) => !ids.has(p.id));
    clearSel();
    if (mode !== 'cur')
      undoBar(sc, `ลบ ${gone.length} ชิ้นแล้ว`, () => {
        sc.pieces.push(...gone);
        sc.draw();
      });
    sc.draw();
  };
  const multiBar = () => {
    const n = sc.sel.size;
    const bar = mk('div', 'decor-bar');
    bar.setAttribute('role', 'toolbar');
    mk('span', 'decor-size', `เลือก ${n} ชิ้น`, bar);
    if (lastBox && rugCount(sc, lastBox) > 0) {
      const lab = mk('label', 'btn xs', '<input type="checkbox"> รวมพรม', bar);
      const cb = lab.querySelector('input')!;
      cb.checked = rugs;
      cb.addEventListener('change', () => {
        rugs = cb.checked;
        pick(lastBox!);
      });
    }
    const ps = () => sc.pieces.filter((p) => sc.sel.has(p.id));
    bar.append(
      btn(`ลบ ${n} ชิ้น`, 'danger', () => remove(ps())),
      btn('ยกเลิก', '', clearSel),
    );
    return bar;
  };
  const pick = (b: Box) => {
    lastBox = b;
    sc.sel = new Set(inBox(sc, b, rugs).map((p) => p.id));
    sc.feet = false;
    sc.box = null;
    sc.draw();
    if (!sc.sel.size) {
      sc.setBar(null, null);
      sc.toast('ไม่มีของในกล่องนี้');
      return;
    }
    // the bar sits over the top of the chosen pieces, not the box, so it follows what is selected
    const tops = sc.pieces.filter((p) => sc.sel.has(p.id)).map((p) => topOf(p));
    const x = tops.reduce((s, t) => s + t.x, 0) / tops.length;
    const y = Math.min(...tops.map((t) => t.y));
    sc.setBar(multiBar(), { x, y });
  };
  const selectOne = (p: P) => {
    sc.sel = new Set([p.id]);
    sc.box = null;
    sc.draw();
    sc.setBar(
      currentBar(sc, p, remove, () => clicks++ && showCount()),
      topOf(p),
    );
  };
  const toggle = (p: P) => {
    if (sc.sel.has(p.id)) sc.sel.delete(p.id);
    else sc.sel.add(p.id);
    sc.draw();
    if (!sc.sel.size) return clearSel();
    const tops = sc.pieces.filter((q) => sc.sel.has(q.id)).map((q) => topOf(q));
    sc.setBar(multiBar(), {
      x: tops.reduce((s, t) => s + t.x, 0) / tops.length,
      y: Math.min(...tops.map((t) => t.y)),
    });
  };
  const begin = (x: number, y: number) => {
    drag = { x0: x, y0: y, sx: 0, sy: 0 };
    sc.sel.clear();
    sc.setBar(null, null);
    sc.box = { x0: x, y0: y, x1: x, y1: y };
    sc.feet = true;
    sc.draw();
  };

  sc.cv.addEventListener('pointerdown', (e) => {
    clicks++;
    showCount();
    const w = sc.pt(e);
    const start = { x0: w.x, y0: w.y, sx: e.clientX, sy: e.clientY };
    sc.cv.setPointerCapture(e.pointerId);
    if (mode === 'cur') {
      drag = { ...start };
      return;
    }
    if (mode === 'a' && armed) return begin(w.x, w.y);
    if (mode === 'b' && e.shiftKey) return begin(w.x, w.y);
    drag = { ...start };
    if (mode === 'b') {
      // a press that stays put for half a second starts the box (the phone's way, no Shift key)
      hold = window.setTimeout(() => {
        if (drag && !sc.box) {
          sc.toast('กดค้างแล้ว ลากเพื่อเลือกหลายชิ้น');
          begin(drag.x0, drag.y0);
        }
      }, 450);
    }
  });
  sc.cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const w = sc.pt(e);
    if (sc.box) {
      sc.box.x1 = w.x;
      sc.box.y1 = w.y;
      sc.draw();
    } else if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) clearTimeout(hold);
  });
  const up = (e: PointerEvent) => {
    clearTimeout(hold);
    const d = drag;
    drag = null;
    if (!d) return;
    const w = sc.pt(e);
    if (sc.box) {
      const b = sc.box;
      if (Math.hypot(b.x1 - b.x0, b.y1 - b.y0) < 3) return clearSel();
      return pick({ ...b });
    }
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) return; // a pan in the game
    const p = sc.at(w.x, w.y);
    if (mode !== 'cur' && sc.sel.size > 1 && p) return toggle(p);
    if (p) selectOne(p);
    else clearSel();
  };
  sc.cv.addEventListener('pointerup', up);
  sc.cv.addEventListener('pointercancel', () => {
    clearTimeout(hold);
    drag = null;
  });
  if (mode === 'b')
    addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if ((e.code === 'Delete' || e.code === 'Backspace') && sc.sel.size && sc.root.matches(':hover')) {
        e.preventDefault();
        remove(sc.pieces.filter((p) => sc.sel.has(p.id)));
      }
      if (e.code === 'Escape' && sc.sel.size && sc.root.matches(':hover')) clearSel();
    });

  const row = mk('div', 'pair', '', host);
  row.append(sc.root);
  if (mode !== 'cur') {
    const extra =
      mode === 'a'
        ? (() => {
            modeBtn = mk('button', 'decor-cats modebtn btn sm', `${'เลือกหลายชิ้น'}`);
            modeBtn.type = 'button';
            modeBtn.setAttribute('aria-pressed', String(armed));
            modeBtn.addEventListener('click', () => {
              armed = !armed;
              modeBtn!.setAttribute('aria-pressed', String(armed));
              sc.root.classList.toggle('arm', armed);
              clearSel();
              hint.innerHTML = hintFor();
            });
            return modeBtn;
          })()
        : undefined;
    const hintFor = () =>
      mode === 'a'
        ? armed
          ? 'ลากกล่องคลุมของที่จะลบ · คลิกชิ้นในกลุ่มเพื่อเอาออก/ใส่เพิ่ม · กดปุ่มอีกครั้งเพื่อกลับไปเลือกทีละชิ้น'
          : 'กดปุ่ม "เลือกหลายชิ้น" แล้วลากกล่องบนแผนที่ · ปิดอยู่: ลากพื้น = เลื่อนแผนที่ตามเดิม'
        : '<kbd>Shift</kbd> + ลาก = เลือกหลายชิ้นตรงไหนก็ได้ · มือถือ: กดค้างที่พื้นครึ่งวินาทีแล้วลาก · <kbd>Del</kbd> ลบที่เลือก';
    const pn = panel(hintFor(), extra);
    const hint = pn.querySelector('.decor-hint span') as HTMLElement;
    row.append(pn);
  } else
    row.append(panel('เลือกของจากรายการ · ลากของที่วางแล้วเพื่อย้าย · คลิกของที่วางแล้วเพื่อหมุน กลับด้าน หรือลบ · โต๊ะลากที่จุดมุมเพื่อยืดได้'));
  if (mode === 'cur') host.append(counter);
  else host.append(counter);
  showCount();
  const reset = btn('เริ่มใหม่', 'sm', () => {
    sc.pieces = startPieces.map((p) => ({ ...p }));
    clicks = 0;
    clearSel();
    sc.clearOv();
    showCount();
    setupPreset();
  });
  reset.style.marginTop = '6px';
  host.append(reset);

  const setupPreset = () => {
    if (!preset || mode === 'cur') {
      if (mode === 'cur' && preset) {
        const arm = sc.pieces.find((p) => p.item === 'armchair')!;
        selectOne(arm);
      }
      return;
    }
    sc.root.classList.toggle('arm', armed);
    lastBox = { x0: 62, y0: 66, x1: 146, y1: 111 };
    pick(lastBox);
    // a still of the moment after the drag: the box stays drawn, with the feet marks
    sc.box = { ...lastBox };
    sc.feet = true;
    sc.draw();
  };
  // draw once the atlas is in
  loaded.then(() => {
    sc.draw();
    setupPreset();
  });
}

// ================================================================ SECTION 3: the piece toolbar (current look, a few changes)
/** The first free spot beside a piece (right, left, then a row lower or higher), or null when there is none. */
function freeSpot(
  sc: Scene,
  p: P,
  bounds?: { x0: number; x1: number; y0: number; y1: number },
): { x: number; y: number } | null {
  const s = sizeOf(p) ?? { w: 0, h: 0 };
  const others = sc.pieces.filter((q) => q.id !== p.id && !isFloor(q));
  const foot = (x: number, y: number, w: number, h: number) => ({ x0: x, x1: x + w, y0: y - Math.min(h, 6), y1: y });
  const ok = (x: number, y: number) => {
    if (x < 0 || x + s.w > RW || y - s.h < 0 || y > RH) return false;
    if (bounds && (x < bounds.x0 || x + s.w > bounds.x1 || y < bounds.y0 || y > bounds.y1)) return false;
    const a = foot(x, y, s.w, s.h);
    return !others.some((q) => {
      const qs = sizeOf(q) ?? { w: 0, h: 0 };
      const b = foot(q.x, q.y, qs.w, qs.h);
      return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    });
  };
  for (const k of [1, 2, 3, 4]) {
    for (const [dx, dy] of [
      [s.w + k, 0],
      [-(s.w + k), 0],
      [0, 6 * k],
      [0, -6 * k],
      [s.w + k, 6],
      [-(s.w + k), 6],
    ] as const)
      if (ok(p.x + dx, p.y + dy)) return { x: p.x + dx, y: p.y + dy };
  }
  return null;
}

function trashScene(kind: 'cur' | 'new' | 'c', host: HTMLElement) {
  const sc = makeScene(basePieces([['desk-lamp', 76, 77]]));
  const startPieces = sc.pieces.map((p) => ({ ...p }));
  const del = (p: P) => {
    const gone = { ...p };
    sc.pieces = sc.pieces.filter((q) => q.id !== p.id);
    sc.sel.clear();
    sc.setBar(null, null);
    for (const m of sc.ov.querySelectorAll('.ctx')) m.remove();
    sc.draw();
    if (kind !== 'cur')
      undoBar(sc, `ลบ ${nameOf(gone)} แล้ว`, () => {
        sc.pieces.push(gone);
        sc.draw();
      });
  };
  const copy = (p: P) => {
    const spot = freeSpot(sc, p);
    if (!spot) return sc.toast('ข้าง ๆ ไม่มีที่ว่างพอวางสำเนา');
    const q: P = { ...p, id: nextId++, x: spot.x, y: spot.y };
    sc.pieces.push(q);
    choose(q);
  };
  const barFor = (p: P): HTMLElement => {
    if (kind === 'cur') return currentBar(sc, p, () => del(p));
    return newBar(sc, p, del, copy);
  };
  const menuFor = (p: P, x: number, y: number) => {
    for (const m of sc.ov.querySelectorAll('.ctx')) m.remove();
    const m = mk('div', 'ctx', '', sc.ov);
    m.setAttribute('role', 'menu');
    mk('div', 'who', nameOf(p), m);
    const d = itemOf(p);
    const row = (icon: string, label: string, key: string, fn: () => void, cls = '', tip?: string) => {
      const b = mk('button', cls, `${icon}<span>${label}</span><kbd>${key}</kbd>`, m);
      b.type = 'button';
      if (tip) b.title = tip;
      b.addEventListener('click', () => {
        fn();
        m.remove();
      });
    };
    if (d && decorHasTurns(d))
      row(ICON.turn, 'หมุน', 'R', () => {
        p.turn = ((p.turn ?? 0) + 1) % decorTurns(d);
        sc.draw();
      });
    row(ICON.flip, 'กลับด้าน', 'F', () => {
      p.flip = !p.flip;
      sc.draw();
    });
    row(ICON.lift, 'ย้าย', 'E', () => sc.toast('หยิบชิ้นนี้ขึ้นมาถือ แล้วเดินไปวางที่ใหม่'), '', 'หยิบชิ้นนี้ไปวางที่ใหม่ (คีย์ E)');
    row(ICON.copy, 'ทำสำเนา', 'D', () => copy(p));
    mk('hr', '', '', m);
    row(ICON.trash, 'ลบ', 'Del', () => del(p), 'del');
    m.style.left = `${Math.min(x, RW * S - 200)}px`;
    m.style.top = `${Math.min(y, RH * S - m.offsetHeight - 6)}px`;
  };
  const choose = (p: P | null) => {
    for (const m of sc.ov.querySelectorAll('.ctx')) m.remove();
    sc.sel.clear();
    if (!p) {
      sc.setBar(null, null);
      return sc.draw();
    }
    sc.sel.add(p.id);
    sc.draw();
    if (kind !== 'c') sc.setBar(barFor(p), topOf(p));
    else sc.setBar(null, null);
  };
  let press = 0;
  sc.cv.addEventListener('pointerdown', (e) => {
    const w = sc.pt(e);
    if (e.button === 2) return;
    const p = sc.at(w.x, w.y);
    choose(p);
    if (kind === 'c' && p && e.pointerType !== 'mouse') {
      press = window.setTimeout(() => menuFor(p, w.x * S, w.y * S), 500);
    }
  });
  const stop = () => clearTimeout(press);
  sc.cv.addEventListener('pointerup', stop);
  sc.cv.addEventListener('pointermove', stop);
  sc.cv.addEventListener('contextmenu', (e) => {
    if (kind !== 'c') return;
    e.preventDefault();
    const w = sc.pt(e);
    const p = sc.at(w.x, w.y);
    if (!p) return;
    choose(p);
    menuFor(p, w.x * S, w.y * S);
  });
  if (kind === 'new')
    addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!sc.root.matches(':hover')) return;
      if (e.code === 'Delete' || e.code === 'Backspace') {
        const p = sc.pieces.find((q) => sc.sel.has(q.id));
        if (p) {
          e.preventDefault();
          del(p);
        }
      }
    });
  const row = mk('div', 'pair', '', host);
  row.append(sc.root);
  const hint =
    kind === 'cur'
      ? 'เลือกของจากรายการ · ลากของที่วางแล้วเพื่อย้าย · คลิกของที่วางแล้วเพื่อหมุน กลับด้าน หรือลบ'
      : kind === 'new'
        ? 'คลิกของที่วางแล้ว แถบเหนือชิ้น: หมุน กลับด้าน ทำสำเนา ลบ · <kbd>Del</kbd> ลบก็ได้'
        : 'คลิกขวาที่ของ (หรือกดค้างบนมือถือ) จะมีเมนู · ลบอยู่ล่างสุดสีแดง';
  row.append(panel(hint));
  const reset = btn('เริ่มใหม่', 'sm', () => {
    sc.pieces = startPieces.map((p) => ({ ...p }));
    sc.clearOv();
    choose(null);
  });
  reset.style.marginTop = '6px';
  host.append(reset);
  loaded.then(() => {
    sc.draw();
    const arm = sc.pieces.find((p) => p.item === 'armchair')!;
    choose(arm);
    if (kind === 'c') menuFor(arm, (arm.x + 18) * S, (arm.y - 14) * S);
  });
}

/** The toolbar the game has, with the three changes: ลบ is red and deletes at once (undo bar after), ทำสำเนา added. */
function newBar(sc: Scene, p: P, onDel: (p: P) => void, onCopy: (p: P) => void): HTMLElement {
  const bar = mk('div', 'decor-bar');
  bar.setAttribute('role', 'toolbar');
  const d = itemOf(p);
  if (d && decorHasTurns(d))
    bar.append(
      btn('หมุน', 'xs', () => {
        p.turn = ((p.turn ?? 0) + 1) % decorTurns(d);
        sc.draw();
      }),
    );
  bar.append(
    btn('กลับด้าน', 'xs', () => {
      p.flip = !p.flip;
      sc.draw();
    }),
    btn('ทำสำเนา', 'xs', () => onCopy(p), 'วางสำเนาไว้ข้าง ๆ ที่ว่างที่แรก แล้วเลือกชิ้นใหม่'),
    btn('ลบ', 'xs danger', () => onDel(p)),
  );
  return bar;
}

/** The desk-top panel. Today "เอาออก" sits at the bottom of the card; the new look puts the bar over the piece instead. */
function deskScene(host: HTMLElement, kind: 'cur' | 'new') {
  const base = basePieces().filter(
    (p) => !['drawer-desk-dark', 'office-chair', 'globe', 'floor-lamp-white'].includes(p.item),
  );
  const sc = makeScene(base);
  const mkp = (item: string, x: number, y: number, top = false): P => ({ id: nextId++, item, x, y, top });
  sc.pieces.push(
    mkp('desk-wide-beige', 62, 88),
    mkp('desk-lamp', 66, 80, true),
    mkp('toy-car-red', 86, 80, true),
    mkp('office-chair', 76, 100),
  );
  const DESK = { x0: 63, x1: 101, y0: 77, y1: 83 };
  const startPieces = sc.pieces.map((p) => ({ ...p }));
  const del = (p: P) => {
    const gone = { ...p };
    sc.pieces = sc.pieces.filter((q) => q.id !== p.id);
    sc.sel.clear();
    sc.setBar(null, null);
    sc.draw();
    if (kind === 'new')
      undoBar(sc, `ลบ ${nameOf(gone)} แล้ว`, () => {
        sc.pieces.push(gone);
        sc.draw();
      });
  };
  const onDesk = (p: P) => ['desk-lamp', 'toy-car-red'].includes(p.item);
  const choose = (p: P | null) => {
    sc.sel.clear();
    sc.setBar(null, null);
    if (p) {
      sc.sel.add(p.id);
      if (kind === 'new')
        sc.setBar(
          newBar(sc, p, del, (src) => {
            const spot = freeSpot(sc, src, DESK);
            if (!spot) return sc.toast('บนโต๊ะไม่มีที่ว่างพอวางสำเนา');
            const q: P = { ...src, id: nextId++, x: spot.x, y: spot.y };
            sc.pieces.push(q);
            choose(q);
          }),
          topOf(p),
        );
    }
    sc.draw();
  };
  sc.cv.addEventListener('pointerdown', (e) => {
    const w = sc.pt(e);
    const p = sc.at(w.x, w.y);
    choose(p && onDesk(p) ? p : null);
  });
  const row = mk('div', 'pair', '', host);
  row.append(sc.root);
  const card = mk('div', 'rcard deskedit', '', sc.ov);
  mk('div', 'rc-line dc-h', '<b>แต่งโต๊ะ</b>', card);
  const tabs = mk('div', 'de-tabs', '', card);
  for (const [k, n] of [
    ['all', 'ทั้งหมด'],
    ['light', 'โคมไฟ'],
    ['toy', 'ของเล่น'],
    ['plant', 'ต้นไม้'],
  ])
    mk('button', `de-tab ${k === 'all' ? 'on' : ''}`, n, tabs).type = 'button';
  const grid = mk('div', 'de-grid', '', card);
  for (const id of [
    'desk-lamp',
    'lamp-red',
    'lamp-cream',
    'lamp-blue',
    'toy-car-red',
    'toy-car-blue',
    'toy-pumpkin',
    'globe',
  ]) {
    const d = DECOR_BY_ID.get(id);
    if (!d) continue;
    const t = mk('button', `de-tile ${id === 'desk-lamp' ? 'on' : ''}`, '', grid);
    t.type = 'button';
    const c = mk('canvas', '', '', t);
    c.width = d.w * 2;
    c.height = d.h * 2;
    loaded.then(() => {
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      g.scale(2, 2);
      drawDecor(g, ATLAS!, d, 0, d.h);
    });
  }
  mk(
    'small',
    'rc-note',
    kind === 'cur' ? 'เลือก โคมไฟตั้งโต๊ะ · ลากหรือคลิกบนโต๊ะเพื่อย้าย' : 'เลือก โคมไฟตั้งโต๊ะ · ลบ / ทำสำเนา ที่แถบเหนือชิ้นบนโต๊ะ',
    card,
  );
  const bt = mk('div', 'rc-btns', '', card);
  let rm: HTMLButtonElement | null = null;
  if (kind === 'cur') {
    rm = btn('เอาออก', 'sm danger', () => {
      const p = sc.pieces.find((q) => sc.sel.has(q.id));
      if (p) del(p);
    });
    bt.append(rm);
  }
  bt.append(btn('เสร็จ', 'sm primary', () => {}));
  const dimmed = panel('คลิกของบนโต๊ะเพื่อเลือก', undefined, RH * S);
  row.append(dimmed);
  dimmed.style.opacity = '0.35';
  dimmed.style.pointerEvents = 'none';
  dimmed.querySelector('header h2')!.textContent = 'แต่งบ้าน (ปิดอยู่ ตอนแต่งโต๊ะ)';
  const reset = btn('เริ่มใหม่', 'sm', () => {
    sc.pieces = startPieces.map((p) => ({ ...p }));
    sc.clearOv();
    sc.ov.append(card);
    choose(null);
  });
  reset.style.marginTop = '6px';
  host.append(reset);
  loaded.then(() => {
    sc.draw();
    const lamp = sc.pieces.find((p) => p.item === 'desk-lamp')!;
    choose(lamp);
    if (rm) {
      requestAnimationFrame(() => {
        const a = { x: (lamp.x + 7) * S, y: (lamp.y - 8) * S };
        const r = sc.root.getBoundingClientRect();
        const b = rm!.getBoundingClientRect();
        const bx = b.left - r.left + b.width / 2;
        const by = b.top - r.top + b.height / 2;
        const dd = Math.round(Math.hypot(bx - a.x, by - a.y));
        const ns = 'http://www.w3.org/2000/svg';
        const s = document.createElementNS(ns, 'svg');
        s.setAttribute('class', 'dist');
        s.setAttribute('width', String(RW * S));
        s.setAttribute('height', String(RH * S));
        s.innerHTML = `<defs><marker id="ah" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#c8372d"/></marker></defs>
        <line x1="${a.x}" y1="${a.y}" x2="${bx - 30}" y2="${by - 4}" stroke="#c8372d" stroke-width="2.5" stroke-dasharray="7 5" marker-end="url(#ah)"/>
        <text x="${a.x - 20}" y="${a.y - 44}" font-size="14" font-weight="700" fill="#c8372d" stroke="#fff" stroke-width="3" paint-order="stroke">เมาส์ต้องข้ามจอ ~${dd} px</text>`;
        sc.ov.append(s);
      });
    }
  });
}

const CH_START = ['r.bqkb.r', 'pppp.ppp', '..n..n..', '....p...', '..B.P...', '.....N..', 'PPPP.PPP', 'RNBQK..R'];
const chessBoard = (): ChessSq[] =>
  CH_START.join('')
    .split('')
    .map((c) => (c === '.' ? '' : c)) as ChessSq[];
const HOS_BOARD = (() => {
  const b = new Array<0 | 1 | 2 | 3 | 4>(64).fill(0);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 0) continue;
      if (r < 2) b[r * 8 + c] = 2;
      if (r > 5) b[r * 8 + c] = 1;
    }
  b[4 * 8 + 3] = 0;
  return b;
})();
const OX_BOARD: (0 | 1 | 2)[] = [1, 0, 2, 0, 1, 0, 0, 0, 2];

type Hov = 'cur' | 'a' | 's';
const pin = (root: HTMLElement, sel: string, on = true) => {
  for (const b of root.querySelectorAll(sel)) b.classList.toggle('fk', on);
};

/** A piece's own silhouette: a 1 art px light outline traced round its pixels (the sprite is drawn on top of it). */
function silCanvas(src: CanvasImageSource, w: number, h: number, alpha = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w + 2;
  c.height = h + 2;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const t = document.createElement('canvas');
  t.width = c.width;
  t.height = c.height;
  const tg = t.getContext('2d')!;
  for (const [dx, dy] of [
    [0, 1],
    [2, 1],
    [1, 0],
    [1, 2],
  ] as const)
    tg.drawImage(src, dx, dy);
  tg.globalCompositeOperation = 'source-in';
  tg.fillStyle = '#ffd25e';
  tg.fillRect(0, 0, t.width, t.height);
  g.globalAlpha = alpha;
  g.drawImage(t, 0, 0);
  g.drawImage(src, 1, 1);
  return c;
}
/** Put a silhouette canvas over a board (art coordinates of the sprite's own top-left inside the board canvas). */
function silPlace(mat: HTMLElement, sil: HTMLCanvasElement, ax: number, ay: number, K: number): HTMLCanvasElement {
  sil.className = 'sil';
  sil.style.left = `${(2 + ax - 1) * K}px`;
  sil.style.top = `${(2 + ay - 1) * K}px`;
  sil.style.width = `${sil.width * K}px`;
  sil.style.height = `${sil.height * K}px`;
  mat.append(sil);
  return sil;
}

function chessHover(host: HTMLElement, kind: Hov, K = 3) {
  const cell = 20;
  const wrap = mk('div', `hv hv-${kind}`, '', host);
  wrap.style.setProperty('--k', String(K));
  wrap.style.setProperty('--cell', String(cell));
  const mat = mk('div', 'bk-mat', '', wrap);
  const mount = mk('div', '', '', mat);
  const board = chessBoard();
  render(
    h(ChessBoard, {
      board,
      fit: { K, maxArt: 162 },
      flip: false,
      pair: 'wb',
      last: [61, 34],
      check: -1,
      sel: null,
      targets: [],
      enabled: true,
      promo: null,
      onSquare: () => {},
      onPromo: () => {},
    }),
    mount,
  );
  const PIECE_SQ = 45; // the knight on f3
  const EMPTY_SQ = 35; // d4
  if (kind !== 's') {
    pin(mount, `.ch-sq[data-sq="${PIECE_SQ}"], .ch-sq[data-sq="${EMPTY_SQ}"]`);
    return wrap;
  }
  let cur: HTMLCanvasElement | null = null;
  const show = (i: number | null) => {
    cur?.remove();
    cur = null;
    const v = i === null ? '' : board[i]!;
    if (i === null || !v) return;
    const img = spriteImg(v === v.toUpperCase() ? 'white' : 'blue', kindOf(v));
    if (!img) return;
    const r = i >> 3;
    const c = i & 7;
    cur = silPlace(
      mat,
      silCanvas(img, img.width, img.height),
      1 + c * cell + Math.floor((cell - img.width) / 2),
      1 + r * cell + cell - img.height,
      K,
    );
  };
  mat.addEventListener('mouseover', (e) => {
    const b = (e.target as HTMLElement).closest('.ch-sq') as HTMLElement | null;
    show(b?.dataset.p ? Number(b.dataset.sq) : null);
  });
  mat.addEventListener('mouseleave', () => show(PIECE_SQ));
  loaded.then(() => show(PIECE_SQ));
  return wrap;
}

function hosHover(host: HTMLElement, kind: Hov, K = 2) {
  const cell = 14;
  const wrap = mk('div', `hv hv-${kind}`, '', host);
  wrap.style.setProperty('--k', String(K));
  wrap.style.setProperty('--cell', String(cell));
  const mat = mk('div', 'bk-mat', '', wrap);
  render(
    h(HosBoard, {
      board: HOS_BOARD,
      fit: { K, maxArt: 114 },
      flip: false,
      last: [],
      sel: [],
      targets: [],
      captured: [],
      enabled: true,
      onSquare: () => {},
    }),
    mat,
  );
  if (kind !== 's') {
    pin(mat, '.h-sq[data-sq="49"], .h-sq[data-sq="35"]');
    return;
  }
  let cur: HTMLCanvasElement | null = null;
  const show = (i: number | null) => {
    cur?.remove();
    cur = null;
    const v = i === null ? 0 : HOS_BOARD[i]!;
    if (i === null || !v) return;
    const s = piece(cell - 3, v === 1 || v === 3 ? CREAM : RED, v >= 3);
    cur = silPlace(
      mat,
      silCanvas(s, s.width, s.height),
      1 + (i & 7) * cell + Math.floor((cell - s.width) / 2),
      1 + (i >> 3) * cell + Math.floor((cell - s.height) / 2),
      K,
    );
  };
  mat.addEventListener('mouseover', (e) => {
    const b = (e.target as HTMLElement).closest('.h-sq') as HTMLElement | null;
    show(b ? Number(b.dataset.sq) : null);
  });
  mat.addEventListener('mouseleave', () => show(49));
  show(49);
}
function oxHover(host: HTMLElement, kind: Hov, K = 2) {
  const cell = 40;
  const wrap = mk('div', `hv hv-${kind}`, '', host);
  wrap.style.setProperty('--k', String(K));
  wrap.style.setProperty('--cell', String(cell));
  const mat = mk('div', 'bk-mat', '', wrap);
  render(
    h(OxBoard, {
      board: OX_BOARD,
      line: null,
      enabled: true,
      fit: { K, maxArt: 120 },
      onPick: () => {},
    }),
    mat,
  );
  if (kind !== 's') {
    pin(mat, '.x-cell:nth-child(4)');
    return;
  }
  // an empty cell has no mark to trace, so the cell previews the mark you would place: a ghost with the same outline
  let cur: HTMLCanvasElement | null = null;
  const gs = Math.round(cell * 0.56);
  const show = (i: number | null) => {
    cur?.remove();
    cur = null;
    if (i === null || OX_BOARD[i] !== 0) return;
    const g = glyph('X', X_COLOR, gs);
    const off = Math.floor((cell - g.width) / 2);
    cur = silPlace(
      mat,
      silCanvas(g, g.width, g.height, 0.6),
      (i % 3) * (cell - 1) + off,
      Math.floor(i / 3) * (cell - 1) + off,
      K,
    );
  };
  mat.addEventListener('mouseover', (e) => {
    const b = (e.target as HTMLElement).closest('.x-cell') as HTMLElement | null;
    show(b ? Array.prototype.indexOf.call(b.parentElement!.children, b) : null);
  });
  mat.addEventListener('mouseleave', () => show(3));
  show(3);
}

// ================================================================ SECTION 4: separate boards for the 3 games
// ================================================================ SECTION 4: board art, two ways
/** Colours sampled from LimeZu tables in the atlas (wood-table, dining-table-light/red, low-table, table-beige). */
const LZ = {
  ol: '#3a3a50',
  shadow: '#a79796',
  hi: '#dfa56a',
  woodL: '#ca8854',
  woodD: '#b5754d',
  woodDD: '#9c786b',
  cream: '#dbcaa9',
  cream2: '#d0be9c',
  red: '#b35e3f',
  slate: '#565972',
  slate2: '#6c6e85',
  chalk: '#d8d0e0',
} as const;
const MINI = { white: '#f4eef8', blue: '#48519c', cream: '#fff3d6', red: '#c8372d', x: '#e5484d', o: '#4f8cff' };

const gymImg = new Image();
const gymReady = new Promise<void>((ok) => {
  gymImg.onload = () => ok();
  gymImg.onerror = () => ok();
  gymImg.src = gymUrl;
});

/** Tiny pieces on an 8 x 8 board, only drawn while a game runs. rowY gives each row's top. */
function miniPieces(p: Put, kind: 'hos' | 'chess', x0: number, pitchX: number, rowY: (r: number) => number) {
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const top = r < 2;
      const bottom = r > 5;
      if (!top && !bottom) continue;
      if (kind === 'hos' && (r + c) % 2 === 0) continue;
      const x = x0 + c * pitchX;
      const y = rowY(r);
      if (kind === 'chess') {
        const col = top ? MINI.blue : MINI.white;
        for (const [dx, dy] of [
          [1, 0],
          [2, 0],
          [1, 1],
          [2, 1],
        ] as const)
          p(x + dx, y + dy, col);
        p(x, y + 2, LZ.ol);
        p(x + 1, y + 2, LZ.ol);
        p(x + 2, y + 2, LZ.ol);
        p(x + 3, y + 2, LZ.ol);
        p(x + 1, y, top ? '#7e86d6' : '#ffffff');
      } else {
        const col = top ? MINI.red : MINI.cream;
        for (let dx = 0; dx < 3; dx++) {
          p(x + dx, y, col);
          p(x + dx, y + 1, dx === 0 || dx === 2 ? LZ.ol : col);
        }
        p(x + 1, y + 2, LZ.ol);
      }
    }
}
function miniMarks(p: Put, cells: [number, number, number, number][], marks: [number, 'X' | 'O'][]) {
  for (const [i, k] of marks) {
    const [cx, cy] = cells[i]!.slice(0, 2) as [number, number];
    const rows =
      k === 'X' ? ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'] : ['.###.', '#...#', '#...#', '#...#', '.###.'];
    rows.forEach((row, y) => {
      for (let x = 0; x < 5; x++) if (row[x] === '#') p(cx + x, cy + y, k === 'X' ? MINI.x : MINI.o);
    });
  }
}

/** (2) hand-drawn in LimeZu's way: 3/4 view, #3a3a50 outline, two-tone wood, soft grey-pink ground shadow, 16 px grid scale. */
function hand(kind: 'xo' | 'hos' | 'chess', live: boolean): HTMLCanvasElement {
  if (kind === 'xo') {
    const W = 30;
    const H = 36;
    return sprite(W, H, (p) => {
      for (let x = 3; x < W - 3; x++) p(x, H - 1, LZ.shadow);
      for (let x = 5; x < W - 5; x++) p(x, H - 2, LZ.shadow);
      for (const x0 of [2, W - 5])
        for (let y = 30; y <= 33; y++) {
          p(x0, y, LZ.ol);
          p(x0 + 1, y, LZ.woodDD);
          p(x0 + 2, y, LZ.ol);
        }
      for (let y = 0; y <= 29; y++)
        for (let x = 0; x < W; x++) {
          const edge = x === 0 || x === W - 1 || y === 0 || y === 29;
          p(x, y, edge ? LZ.ol : y === 1 ? LZ.hi : y < 25 ? LZ.woodL : y === 25 ? LZ.woodDD : LZ.woodD);
        }
      for (let y = 2; y <= 23; y++)
        for (let x = 2; x <= W - 3; x++) {
          const edge = x === 2 || x === W - 3 || y === 2 || y === 23;
          p(x, y, edge ? LZ.ol : LZ.slate);
        }
      for (const x of [10, 18]) for (let y = 3; y <= 22; y++) p(x, y, LZ.chalk);
      for (const y of [9, 16]) for (let x = 3; x <= W - 4; x++) p(x, y, LZ.chalk);
      if (live) {
        const cells: [number, number, number, number][] = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push([3 + c * 8 + 1, [3, 10, 17][r]! + 1, 0, 0]);
        miniMarks(p, cells, [
          [0, 'X'],
          [2, 'O'],
          [4, 'X'],
          [6, 'O'],
          [8, 'X'],
        ]);
      }
    });
  }
  const W = 40;
  const H = 40;
  const light = kind === 'chess' ? LZ.cream : LZ.cream2;
  const dark = kind === 'chess' ? LZ.woodDD : LZ.red;
  return sprite(W, H, (p) => {
    for (let x = 3; x < W - 3; x++) p(x, H - 1, LZ.shadow);
    for (let x = 5; x < W - 5; x++) p(x, H - 2, LZ.shadow);
    for (const x0 of [2, W - 5])
      for (let y = 34; y <= 37; y++) {
        p(x0, y, LZ.ol);
        p(x0 + 1, y, LZ.woodDD);
        p(x0 + 2, y, LZ.ol);
      }
    for (let y = 0; y <= 33; y++)
      for (let x = 0; x < W; x++) {
        const edge = x === 0 || x === W - 1 || y === 0 || y === 33;
        p(x, y, edge ? LZ.ol : y === 1 ? LZ.hi : y < 29 ? LZ.woodL : y === 29 ? LZ.woodDD : LZ.woodD);
      }
    for (let y = 2; y <= 27; y++)
      for (let x = 3; x <= 36; x++) {
        const edge = x === 3 || x === 36 || y === 2 || y === 27;
        if (edge) {
          p(x, y, LZ.ol);
          continue;
        }
        const c = Math.floor((x - 4) / 4);
        const r = Math.floor((y - 3) / 3);
        p(x, y, (r + c) % 2 === 0 ? light : dark);
      }
    if (live) miniPieces(p, kind, 4, 4, (r) => 3 + r * 3);
  });
}

/** (1) closest LimeZu-only: the atlas low-table for XO, the Gym checker mat for checkers and chess. Overlays only while live. */
function limezuOnly(kind: 'xo' | 'hos' | 'chess', live: boolean): HTMLCanvasElement {
  if (kind === 'xo') {
    const d = DECOR_BY_ID.get('low-table')!;
    const c = document.createElement('canvas');
    c.width = d.w;
    c.height = d.h;
    const g = c.getContext('2d')!;
    if (ATLAS) drawDecor(g, ATLAS, d, 0, d.h);
    if (live) {
      const p = putter(g);
      for (const x of [9, 15]) for (let y = 3; y <= 13; y++) p(x, y, LZ.chalk);
      for (const y of [6, 10]) for (let x = 3; x <= 20; x++) p(x, y, LZ.chalk);
      const cells: [number, number, number, number][] = [];
      for (let r = 0; r < 3; r++) for (let cc = 0; cc < 3; cc++) cells.push([3 + cc * 6 + 1, [3, 7, 11][r]!, 0, 0]);
      const mark = (i: number, k: 'X' | 'O') => {
        const [cx, cy] = cells[i]!;
        const rows = k === 'X' ? ['#.#', '.#.', '#.#'] : ['###', '#.#', '###'];
        rows.forEach((row, y) => {
          for (let x = 0; x < 3; x++) if (row[x] === '#') p(cx + x, cy + y - 1 + 0, k === 'X' ? MINI.x : MINI.o);
        });
      };
      mark(0, 'X');
      mark(2, 'O');
      mark(4, 'X');
      mark(8, 'O');
    }
    return c;
  }
  const c = document.createElement('canvas');
  c.width = gymImg.naturalWidth || 44;
  c.height = gymImg.naturalHeight || 36;
  const g = c.getContext('2d')!;
  g.drawImage(gymImg, 0, 0);
  if (live) miniPieces(putter(g), kind, 6, 4, (r) => 3 + Math.floor(r * 3.7));
  return c;
}

function mats() {
  return {
    xo: hand('xo', false),
    hos: hand('hos', false),
    chess: hand('chess', false),
    chessLive: hand('chess', true),
  };
}

/** One game: LimeZu-only next to hand-drawn, each with a free table and a table with a game running. */
function compareGame(
  grid: HTMLElement,
  key: 'xo' | 'hos' | 'chess',
  title: string,
  note: string,
  id: string,
  verdict: string,
) {
  const v = variant(grid, 'ก · ภาพ', title, note, false, id);
  const row = mk('div', '', '', v.body);
  row.style.cssText = 'display:flex;gap:14px;flex-wrap:wrap';
  const mkScene2 = (label: string, build: (live: boolean) => HTMLCanvasElement) => {
    const col = mk('div', '', '', row);
    mk('div', 'sm', label, col).style.cssText = 'font-size:12.5px;font-weight:700;color:var(--ink-2);margin:0 0 4px';
    const sc = makeScene([], 100, 56);
    sc.paint = (g) => g.drawImage(bg, 0, 56, 100, 56, 0, 0, 100, 56);
    col.append(sc.root);
    for (const [txt, x] of [
      ['ว่าง', 14],
      ['กำลังเล่น', 62],
    ] as const) {
      const l = mk('div', 'zl', txt, sc.ov);
      l.style.cssText = `left:${(x + 12) * S}px;top:${3 * S}px;background:${txt === 'ว่าง' ? 'rgba(100,106,133,.9)' : 'rgba(18,20,34,.84)'}`;
    }
    Promise.all([loaded, gymReady]).then(() => {
      for (const [live, x] of [
        [false, 14],
        [true, 62],
      ] as const) {
        const cv = build(live);
        sc.pieces.push({
          id: nextId++,
          item: '',
          x: x - Math.max(0, Math.floor((cv.width - 28) / 2)),
          y: 50,
          custom: { cv, floor: false, name: 'board' },
        });
      }
      sc.draw();
    });
    return sc;
  };
  mkScene2('(1) LimeZu เท่านั้น', (live) => limezuOnly(key, live));
  mkScene2('(2) วาดมือสไตล์ LimeZu', (live) => hand(key, live));
  v.cap(verdict);
}

function mapShot(
  host: HTMLElement,
  box: [number, number, number, number],
  k: number,
  extra?: (g: CanvasRenderingContext2D) => void,
) {
  const [sx, sy, sw, sh] = box;
  const wrap = mk('div', 'mapshot', '', host);
  const cv = mk('canvas', 'px4', '', wrap);
  cv.width = sw * k;
  cv.height = sh * k;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const full = document.createElement('canvas');
  full.width = A.WW;
  full.height = A.WH;
  const fg = full.getContext('2d')!;
  fg.drawImage(A.STATIC, 0, 0);
  for (const p of [...A.PROPS].sort((a, b) => a.y - b.y)) p.draw(fg, 0);
  g.drawImage(full, sx, sy, sw, sh, 0, 0, sw * k, sh * k);
  extra?.(g);
  return { wrap, cv, g, at: (x: number, y: number) => ({ x: (x - sx) * k, y: (y - sy) * k }) };
}

function mockTable(host: HTMLElement, K = 2) {
  const stage = mk('div', 'stagebox', '');
  stage.style.setProperty('--k', String(K));
  stage.style.width = `${(8 * 20 + 2 + 6) * K + 60}px`;
  const fl = mk('canvas', 'fl', '', stage);
  const seat = (name: string, meta: string) =>
    mk(
      'div',
      '',
      `<span class="plate" style="display:inline-flex;flex-direction:column;align-items:center;padding:3px 12px;border-radius:12px;background:rgba(18,20,34,.84);color:#fff"><b style="font-size:13px">${name}</b><span style="font-size:11px;color:#d7daea">${meta}</span></span>`,
      stage,
    );
  seat('บอท', 'ชนะ 0/2').style.cssText = 'position:relative;z-index:3;margin-bottom:8px';
  const wrap = mk('div', `hv hv-cur`, '', stage);
  wrap.style.setProperty('--k', String(K));
  wrap.style.setProperty('--cell', '20');
  const mat = mk('div', 'bk-mat', '', wrap);
  render(
    h(ChessBoard, {
      board: chessBoard(),
      fit: { K, maxArt: 162 },
      flip: false,
      pair: 'wb',
      last: [61, 34],
      check: -1,
      sel: null,
      targets: [],
      enabled: true,
      promo: null,
      onSquare: () => {},
      onPromo: () => {},
    }),
    mat,
  );
  seat('คุณ', 'ชนะ 1/2').style.cssText = 'position:relative;z-index:3;margin-top:14px;text-align:right';
  host.append(stage);
  requestAnimationFrame(() => paintFloor(fl, stage.offsetWidth, stage.offsetHeight, 3));
  return stage;
}

// ================================================================ build the page
const loaded = Promise.all([
  loadDecor().then((img) => {
    ATLAS = img;
  }),
  loadChessSprites(),
  gymReady,
]).then(() => {
  for (const sc of scenes) sc.draw();
});

// ---------------------------------------------------------------- ROOM menu demo (build mode, right-click a whole room)
interface Rm {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  locked: boolean;
}
const RI = {
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  move: svg('<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  tag: svg('<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1"/>'),
  give: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
};
function roomScene(host: HTMLElement, live: boolean) {
  let rooms: Rm[] = [
    { id: 1, name: 'ห้องประชุมเล็ก', x: 6, y: 6, w: 84, h: 64, locked: false },
    { id: 2, name: 'ห้องของมะลิ', x: 98, y: 6, w: 88, h: 64, locked: true },
    { id: 3, name: 'มุมพักผ่อน', x: 6, y: 76, w: 60, h: 32, locked: false },
  ];
  const sc = makeScene(
    [
      ['sofa-grey', 14, 62],
      ['bookshelf', 62, 36],
      ['plant-big', 74, 66],
      ['drawer-desk-dark', 112, 44],
      ['office-chair', 124, 56],
      ['wardrobe', 148, 60],
      ['armchair', 14, 104],
      ['palm', 44, 106],
    ].map(([item, x, y]) => ({ id: nextId++, item: item as string, x: x as number, y: y as number })),
  );
  const startRooms = rooms.map((r) => ({ ...r }));
  const startPieces = sc.pieces.map((p) => ({ ...p }));
  sc.paint = (g) => {
    g.fillStyle = '#7FB95A';
    g.fillRect(0, 0, RW, RH);
    for (const r of rooms) {
      g.fillStyle = '#B98A5A';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = '#A27650';
      for (let y = r.y + 12; y < r.y + r.h; y += 8) g.fillRect(r.x + 2, y, r.w - 4, 1);
      g.fillStyle = '#E7DCC8';
      g.fillRect(r.x, r.y, r.w, 12);
      g.fillStyle = '#CBB89A';
      g.fillRect(r.x, r.y + 10, r.w, 2);
      g.strokeStyle = '#4a3f38';
      g.lineWidth = 1;
      g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      g.fillStyle = '#B98A5A';
      g.fillRect(r.x + r.w / 2 - 6, r.y + r.h - 1, 12, 2);
    }
  };
  const labels = mk('div', '', '', sc.ov);
  labels.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  const paintLabels = () => {
    labels.innerHTML = '';
    for (const r of rooms) {
      const l = mk('div', 'zl', `${r.name}${r.locked ? ' · ล็อก' : ''}`, labels);
      l.style.cssText = `left:${(r.x + 3) * S}px;top:${(r.y + 2) * S}px;transform:none;pointer-events:none`;
    }
  };
  let picked: Rm | null = null;
  const frame = mk('div', 'rsel', '', sc.ov);
  frame.style.cssText = 'position:absolute;border:3px solid #F2B92E;border-radius:4px;pointer-events:none;display:none';
  const choose = (r: Rm | null) => {
    picked = r;
    frame.style.display = r ? 'block' : 'none';
    if (r) {
      frame.style.left = `${r.x * S - 2}px`;
      frame.style.top = `${r.y * S - 2}px`;
      frame.style.width = `${r.w * S + 4}px`;
      frame.style.height = `${r.h * S + 4}px`;
    }
  };
  const roomAt = (x: number, y: number) =>
    rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) ?? null;
  const closeMenu = () => {
    for (const m of sc.ov.querySelectorAll('.ctx')) m.remove();
  };
  const redraw = () => {
    sc.draw();
    paintLabels();
  };
  const removeRoom = (r: Rm) => {
    const gone = sc.pieces.filter((p) => {
      const f = standAt(p);
      return f.x >= r.x && f.x < r.x + r.w && f.y >= r.y && f.y < r.y + r.h;
    });
    rooms = rooms.filter((q) => q.id !== r.id);
    sc.pieces = sc.pieces.filter((p) => !gone.includes(p));
    choose(null);
    closeMenu();
    redraw();
    undoBar(sc, `ลบ “${r.name}” แล้ว`, () => {
      rooms.push(r);
      sc.pieces.push(...gone);
      redraw();
    });
    const u = sc.ov.querySelector('.build-undo button');
    if (u) u.textContent = 'เลิกลบ';
  };
  const confirmBox = (r: Rm, x: number, y: number) => {
    closeMenu();
    const c = mk('div', 'ctx', '', sc.ov);
    c.setAttribute('role', 'alertdialog');
    c.style.width = '250px';
    c.style.left = `${Math.min(x, RW * S - 262)}px`;
    c.style.top = `${Math.min(y, RH * S - 150)}px`;
    c.innerHTML = `<div style="padding:6px 8px 4px;display:flex;flex-direction:column;gap:6px"><b>ลบห้อง “${r.name}” ? ของข้างในจะหายไปด้วย กู้คืนได้ภายใน 24 ชม. (ทางเดินยังอยู่)</b></div>`;
    const bt = mk('div', 'rc-btns', '', c);
    bt.style.cssText = 'padding:4px 8px 6px';
    bt.append(
      btn('ยืนยันลบ', 'sm stop', () => removeRoom(r)),
      btn('ยกเลิก', 'sm', closeMenu),
    );
  };
  const menu = (r: Rm, x: number, y: number) => {
    closeMenu();
    choose(r);
    const m = mk('div', 'ctx', '', sc.ov);
    m.setAttribute('role', 'menu');
    mk('div', 'who', r.name, m);
    const row = (icon: string, label: string, fn: () => void, cls = '') => {
      const b = mk('button', cls, `${icon}<span>${label}</span>`, m);
      b.type = 'button';
      b.addEventListener('click', fn);
    };
    row(RI.edit, 'ปรับห้อง', () => {
      sc.toast('เปิดเครื่องมือ "ปรับห้อง" ที่ห้องนี้ (ชื่อ พื้น ผนัง ลากขอบ)');
      closeMenu();
    });
    row(RI.move, 'ย้ายห้อง', () => {
      sc.toast('เปิดเครื่องมือ "ย้ายห้อง" แล้วลากห้องไปวาง');
      closeMenu();
    });
    row(RI.lock, r.locked ? 'ปลดล็อก' : 'ล็อก', () => {
      r.locked = !r.locked;
      closeMenu();
      redraw();
    });
    row(RI.tag, 'ตั้งชื่อป้าย', () => {
      sc.toast('ใส่ข้อความป้ายหน้าห้อง');
      closeMenu();
    });
    row(RI.give, 'ยกห้องให้…', () => {
      sc.toast('เลือกสมาชิก (เขาต้องกดรับก่อน ถ้าห้องเป็นของคุณ)');
      closeMenu();
    });
    mk('hr', '', '', m);
    row(ICON.trash, 'ลบห้อง', () => confirmBox(r, x, y), 'del');
    m.style.left = `${Math.min(x, RW * S - 200)}px`;
    m.style.top = `${Math.min(y, RH * S - m.offsetHeight - 6)}px`;
  };
  let press = 0;
  sc.cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const w = sc.pt(e);
    const r = roomAt(w.x, w.y);
    if (r) menu(r, w.x * S, w.y * S);
  });
  sc.cv.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    const w = sc.pt(e);
    const r = roomAt(w.x, w.y);
    closeMenu();
    choose(r);
    if (r && e.pointerType !== 'mouse') press = window.setTimeout(() => menu(r, w.x * S, w.y * S), 500);
  });
  sc.cv.addEventListener('pointerup', () => clearTimeout(press));
  sc.cv.addEventListener('pointermove', () => clearTimeout(press));

  const row = mk('div', 'pair', '', host);
  row.append(sc.root);
  const pn = mk('aside', 'decor');
  pn.style.height = `${RH * S}px`;
  mk('header', '', '<h2>สร้างห้อง</h2><button class="btn sm primary" type="button">เสร็จ</button>', pn);
  mk(
    'div',
    'decor-hint',
    '<span>ตอนนี้ต้องเลือกเครื่องมือก่อน (ปรับห้อง / ย้ายห้อง / ลบ) แล้วค่อยแตะห้อง · แบบ ค: <b>คลิกขวาที่ห้อง</b> (มือถือ: กดค้าง) เปิดเมนูของห้องได้ทันที</span>',
    pn,
  );
  const cats = mk('div', 'decor-cats', '', pn);
  for (const [n, on] of [
    ['เพิ่มที่ดิน', false],
    ['สร้างห้อง', false],
    ['ห้องพร้อมใช้', false],
    ['ปรับห้อง', false],
    ['ย้ายห้อง', false],
    ['ทางเดิน', false],
    ['ลบ', false],
  ] as const)
    mk('button', '', n, cats).setAttribute('aria-pressed', String(on));
  mk(
    'small',
    'decor-credit',
    'ปรับห้อง / ย้ายห้อง / ลบ = เครื่องมือสร้างห้องของเจ้าของและผู้ช่วย (BuildRooms.tsx) · ล็อก / ตั้งชื่อป้าย / ยกห้องให้ = เมนูของห้อง (Rooms.tsx) ของเจ้าของห้อง เมนูจริงควรโชว์เฉพาะที่ผู้กดมีสิทธิ์',
    pn,
  );
  row.append(pn);
  const reset = btn('เริ่มใหม่', 'sm', () => {
    rooms = startRooms.map((r) => ({ ...r }));
    sc.pieces = startPieces.map((p) => ({ ...p }));
    choose(null);
    closeMenu();
    for (const o of sc.ov.querySelectorAll('.build-undo')) o.remove();
    redraw();
  });
  reset.style.marginTop = '6px';
  host.append(reset);
  loaded.then(() => {
    redraw();
    if (live) {
      const r = rooms[1]!;
      menu(r, (r.x + 22) * S, (r.y + 20) * S);
    }
  });
  void picked;
}

// ---------------------------------------------------------------- the piece toolbar and the menus
function sec2() {
  const grid = section(
    'ส่วน 3 · ปุ่มลบอยู่ข้างล่าง ใช้ยาก (แถบเหนือชิ้น แต่งโต๊ะ และเมนูคลิกขวา)',
    'ตามที่เจ้าของเลือก: แถบเหนือชิ้นหน้าตาเหมือนเดิมทุกอย่าง (ปุ่มข้อความในแถบขาว) แก้แค่สามจุด: "ลบ" เป็นสีแดงและลบทันที (มีแถบ "เลิกทำ" ตามหลัง), เพิ่ม "ทำสำเนา", เรียงเป็น หมุน / กลับด้าน / ทำสำเนา / ลบ แล้วใช้แถบเดียวกันในโหมดแต่งโต๊ะแทนปุ่ม "เอาออก" ที่มุมล่าง',
    [
      'ตอนนี้ในโหมดแต่งบ้านปกติ: ปุ่ม "ลบ" ลอยเหนือชิ้นที่เลือกอยู่แล้ว (<code>DecorToolbar</code>, <code>Decorate.tsx:178-255</code>, ตำแหน่งจาก <code>placeToolbar</code> <code>engine.ts:3085</code>) แต่กด 2 ครั้ง ("ลบ" แล้ว "ยืนยันลบ") ไม่มีคีย์ลัด ไม่มี undo ไม่มีทำสำเนา',
      'โหมด <b>แต่งโต๊ะ</b>: "เอาออก" อยู่ก้นการ์ดมุมขวาล่างของจอ (<code>Desks.tsx:360-371</code>, <code>.rcard.deskedit</code> <code>extra.css:5645</code>) ไม่มีแถบเหนือชิ้น เมาส์ต้องข้ามจอ',
      '<b>"ทำสำเนา" ยังไม่มีในเกม</b>: ต้องส่ง <code>decor.add</code> ด้วยชนิด หมุน และกลับด้านของชิ้นเดิม ที่ตำแหน่งว่างแรก (ในโมกอัป: ขวา ซ้าย แล้วลดลงหรือขึ้นทีละแถว ที่ไม่ทับของอื่น) บนโต๊ะต้องอยู่ในพื้นที่หน้าโต๊ะ (<code>desk.ts</code> กฎโต๊ะใน <code>packages/protocol/src/desk.ts</code>) ถ้าไม่มีที่ว่างให้บอก "ข้าง ๆ ไม่มีที่ว่างพอ" และนับเพดาน <code>MAX_DECOR</code> (<code>space-do.ts:1316</code>)',
      '"ลบทันที + เลิกทำ" ต้องมี undo ของ decor ซึ่งยังไม่มี (ดูส่วน 1): ส่ง <code>decor.add</code> ซ้ำ หรือ soft-delete ฝั่งเซิร์ฟเวอร์เหมือน <code>room.undo</code>',
      'คีย์ตอนนี้: <code>engine.ts:1152-1170</code> รับแค่ E, R, F ไม่มี Delete/Backspace (ในโมกอัป Delete ลบได้ ถ้าทำจริงให้ข้ามช่องค้นหา <code>.decor-q</code>) คลิกขวาที่ชิ้นที่วางแล้ว = หมุนอยู่แล้ว (<code>engine.ts:1340</code>)',
      '<b>คำว่า "ย้าย"</b> (เดิม "ยก"): ในโค้ดการกระทำนี้คือคีย์ E (<code>carryKey</code>, <code>engine.ts:1155</code>) หยิบชิ้นที่อยู่ข้างตัวละครขึ้นมาถือ เดินพาไป แล้วกด E วางที่ใหม่ (ตอนถือ R หมุน F กลับด้านได้) ชื่อ "ย้าย" ตรงกับผลลัพธ์ มีทูลทิป "หยิบชิ้นนี้ไปวางที่ใหม่ (คีย์ E)" ข้อสังเกต: ลากชิ้นก็ย้ายได้อยู่แล้ว (<code>engine.ts:2740</code>) ปุ่ม "ย้าย" จึงมีประโยชน์ที่สุดบนมือถือที่ลากชนกับการเลื่อนแผนที่ และปุ่มในเมนูต้องพาตัวละครไปยืนข้างชิ้นก่อน ไม่ใช่แค่เลือกชิ้น ปุ่มนี้ไม่ได้อยู่ในแถบใหม่ตามที่เจ้าของสั่ง อยู่ในเมนูคลิกขวาเท่านั้น',
    ],
  );
  const cur = variant(
    grid,
    'ตอนนี้ (1)',
    'แถบลอยของโหมดแต่งบ้าน: หมุน / กลับด้าน / ลบ → ยืนยันลบ',
    'คลิกของที่วางแล้ว จะมีแถบเหนือชิ้นนั้น ลองคลิก "ลบ" จะเปลี่ยนเป็น "ยืนยันลบ" (แบบเดียวกับเกม)',
    true,
    'sec3-cur',
  );
  trashScene('cur', cur.body);
  const nw = variant(
    grid,
    'ใหม่ (1)',
    'แถบเดิม + ทำสำเนา + ลบสีแดงทันที',
    'หน้าตาแถบเหมือนเดิมเป๊ะ เรียง หมุน / กลับด้าน / ทำสำเนา / ลบ(แดง) ลบแล้วมีแถบ "ลบ … แล้ว · เลิกทำ" กด "ทำสำเนา" ได้ในกรอบ (สำเนาไปอยู่ที่ว่างแรกข้างชิ้นและถูกเลือกต่อ) <kbd>Del</kbd> ลบได้',
    false,
    'sec3-new',
  );
  trashScene('new', nw.body);
  const desk = variant(
    grid,
    'ตอนนี้ (2)',
    'โหมดแต่งโต๊ะ: "เอาออก" อยู่ก้นการ์ดที่มุมขวาล่าง',
    'ของที่เลือกบนโต๊ะ (โคมไฟ กรอบเหลือง) อยู่กลางห้อง ปุ่มลบอยู่ล่างขวา ลูกศรแดงคือระยะที่เมาส์ต้องไป (ในเกมจริงการ์ดสูงจากขอบล่าง 96px) ลองคลิกของบนโต๊ะแล้วกด "เอาออก"',
    true,
    'sec3-desk',
  );
  deskScene(desk.body, 'cur');
  const dn = variant(
    grid,
    'ใหม่ (2)',
    'โหมดแต่งโต๊ะ: แถบเดียวกันเหนือชิ้นบนโต๊ะ ไม่มีปุ่ม "เอาออก" แล้ว',
    'คลิกโคมไฟหรือรถของเล่นบนโต๊ะ จะมีแถบ กลับด้าน / ทำสำเนา / ลบ (แดง) เหนือชิ้น การ์ดล่างขวาเหลือแค่ "เสร็จ" ทำสำเนาจะวางบนโต๊ะเท่านั้น ถ้าเต็มจะบอกว่าไม่มีที่ว่าง',
    false,
    'sec3-desk-new',
  );
  deskScene(dn.body, 'new');
  const c1 = variant(
    grid,
    'ค · กรณี 1',
    'คลิกขวา / กดค้างที่ "ของ": หมุน / กลับด้าน / ย้าย / ทำสำเนา / ลบ',
    'เมนูข้างเคอร์เซอร์ ลบอยู่ล่างสุดสีแดง คีย์ลัดอยู่ขวา "ย้าย" มีทูลทิป (วางเมาส์ที่ปุ่ม) · ไม่ได้อยู่ในรายการที่เจ้าของเลือกเพิ่มเติม คงไว้เป็นตัวเลือกเสริม',
    false,
    'sec3-c1',
  );
  trashScene('c', c1.body);
  c1.cap('<b>ข้อแลก:</b> คลิกขวาตอนนี้ = หมุนทันที ต้องย้าย "หมุน" ไปไว้ในเมนู');
  const c2 = variant(
    grid,
    'ค · กรณี 2 (อนุมัติแล้ว)',
    'คลิกขวา / กดค้างที่ "ห้อง" ในโหมดสร้างห้อง: เมนูของห้อง + ยืนยันก่อนลบห้อง',
    'เมนู: ปรับห้อง / ย้ายห้อง / ล็อก / ตั้งชื่อป้าย / ยกห้องให้… / ลบห้อง (แดง) ลบห้องมีกล่องยืนยัน (กู้คืนได้ 24 ชม.) แล้วมี "เลิกลบ" · คลิกขวาที่ห้องอื่นในกรอบได้',
    false,
    'sec3-c2',
  );
  roomScene(c2.body, true);
  c2.cap(
    'ปรับห้อง/ย้ายห้อง/ลบห้อง เป็นสิทธิ์เจ้าของและผู้ช่วย ส่วนล็อก/ป้าย/ยกห้องให้เป็นสิทธิ์เจ้าของห้อง เมนูควรกรองตามสิทธิ์ · บนมือถือการกดค้างอาจชนกับเครื่องมือ "ย้ายห้อง"',
  );
}

// ---------------------------------------------------------------- hover: ก (square tint) and the new silhouette outline
function sec3() {
  const grid = section(
    'ส่วน 2 · วงประส้มตอนเอาเมาส์ชี้ตัวหมาก (แบบ ก: ช่องอมสีอุ่น  +  แบบใหม่ ข: เส้นรอบตัวหมาก)',
    'ใช้กระดานจริงของเกม (<code>ChessBoard</code>, <code>HosBoard</code>, <code>OxBoard</code>) ในรูปปักสถานะโฮเวอร์ไว้ให้เห็น ลองเอาเมาส์ชี้เองได้ทุกกระดาน',
    [
      'โค้ดปัจจุบัน: <code>styles/board.css:109-112</code> เส้นประ <code>#ffe08a</code> รอบปุ่มของช่อง ใช้กับทั้งสามเกม (<code>.ch-sq</code>, <code>.h-sq</code>, <code>.x-cell</code>) บนหมากรุกปุ่มของช่องที่มีตัวหมากยืดขึ้นไปทับแถวบน (<code>ChessBoard.tsx:287</code>) กรอบจึงเป็นกล่องสูงครอบตัวหมาก',
      '<b>แบบ ข (ใหม่): เส้นรอบตัวหมาก</b> เส้นสีครีมกว้าง 1 พิกเซลศิลป์ตามรูปทรงของตัวหมากเอง บวกแสงเรืองนุ่ม ๆ นอกเส้น (CSS glow) ไม่ใส่อะไรที่ช่อง ในรูปเป็นสำเนาสไปรต์ที่วางทับตัวเดิมพอดี (ทำจริงต้องวาดเส้นรอบใน canvas ของกระดานตอนโฮเวอร์ หรือวางสำเนาทับแบบนี้)',
      '<b>โอเอ็กซ์:</b> ช่องที่กดได้คือช่องว่าง (ช่องที่มีเครื่องหมายแล้วถูก disable) จึงไม่มีรูปทรงให้ตามเส้น แบบ ข สำหรับ OX ทำเป็น "เงาจาง" ของเครื่องหมายที่จะวาง (X หรือ O ของตาเรา) มีเส้นรอบแบบเดียวกัน',
      'หมากฮอส: ตามรูปทรงของเม็ดหมาก (ดิสก์) เหมือนหมากรุก',
    ],
  );
  const mkv = (tag: string, title: string, note: string, kind: Hov, cur = false, id?: string) => {
    const v = variant(grid, tag, title, note, cur, id);
    chessHover(v.body, kind, 3);
    return v;
  };
  mkv(
    'ตอนนี้',
    'หมากรุก: กรอบประส้มรอบช่อง (สูงรวมตัวหมาก)',
    'ดูที่ม้า f3: กรอบสูงครอบทั้งตัว ช่องว่าง d4 กรอบเป็นจัตุรัส',
    'cur',
    true,
    'sec2-cur',
  );
  mkv('ก', 'หมากรุก: ช่องอมสีอุ่นอ่อน ไม่มีเส้นขอบ', 'ช่องมีสีเหลืองส้มจาง ๆ ครอบเฉพาะส่วนช่อง ไม่รวมตัวหมาก', 'a', false, 'sec2-a');
  mkv(
    'ข ใหม่',
    'หมากรุก: เส้นรอบรูปทรงตัวหมาก + แสงเรือง',
    'เส้นครีม 1 พิกเซลศิลป์ตามรูปม้าเอง ช่องไม่มีอะไร ชี้ตัวอื่นเพื่อดูเส้นย้ายตาม ชี้ช่องว่างไม่มีอะไรเกิด',
    's',
    false,
    'sec2-s',
  );

  mk('h2', 'sec', 'ฮอสและโอเอ็กซ์ · ก่อน / แบบ ก / แบบ ข ใหม่', app);
  const b2 = mk('div', 'vcard', '', app);
  b2.id = 'sec2-others';
  b2.style.display = 'inline-block';
  const g2 = mk('div', 'boards', '', b2);
  g2.style.gridTemplateColumns = 'repeat(3, auto)';
  for (const [lab, kind] of [
    ['ฮอส · ตอนนี้', 'cur'],
    ['ฮอส · แบบ ก', 'a'],
    ['ฮอส · แบบ ข', 's'],
  ] as const) {
    const cellEl = mk('div', '', '', g2);
    mk('div', 'sm', lab, cellEl);
    hosHover(cellEl, kind);
  }
  for (const [lab, kind] of [
    ['โอเอ็กซ์ · ตอนนี้', 'cur'],
    ['โอเอ็กซ์ · แบบ ก', 'a'],
    ['โอเอ็กซ์ · แบบ ข (เงาเครื่องหมาย)', 's'],
  ] as const) {
    const cellEl = mk('div', '', '', g2);
    mk('div', 'sm', lab, cellEl);
    oxHover(cellEl, kind);
  }
  mk(
    'p',
    'vcap',
    'ข ตามรูปทรงตัวหมากจริง จึงดูเข้ากับตัวหมากมากกว่า แต่เห็นได้ชัดน้อยกว่าสีบนช่อง (โดยเฉพาะตัวหมากสีอ่อนบนช่องอ่อน) ก ทำง่ายที่สุด (CSS ล้วน)',
    b2,
  );
}

function sec1() {
  const grid = section(
    'ส่วน 1 · ลบหลายชิ้นพร้อมกันด้วยการลากคลุมพื้นที่ (แบบ ข: Shift + ลาก / มือถือกดค้างแล้วลาก)',
    'เจ้าของเลือกแบบ ข ลองเองได้ในกรอบ: กด <kbd>Shift</kbd> ค้างแล้วลากบนพื้น (หรือกดเมาส์ค้าง 0.5 วินาทีโดยไม่ขยับ เหมือนการกดค้างบนมือถือ แล้วลาก) จุดเขียว = "เท้า" ของแต่ละชิ้น ชิ้นที่เท้าอยู่ในกล่องคือชิ้นที่ถูกนับ (พรมนับที่จุดกลางผืน)',
    [
      'ตอนนี้เลือกได้ <b>ทีละชิ้น</b>: <code>engine.ts:594</code> <code>selected = signal&lt;number | null&gt;</code>, ลบด้วย <code>decor.del</code> ทีละ id (<code>protocol/src/index.ts:371</code>) ผ่านแถบ <code>DecorToolbar</code> (<code>ui/Decorate.tsx:178</code>) ต้องกด "ลบ" แล้ว "ยืนยันลบ" (2 คลิกต่อชิ้น)',
      'ลากบนพื้นว่างในโหมดแต่งบ้าน = <b>เลื่อนแผนที่</b> (<code>engine.ts:2750</code>, gesture "pan") แบบ ข จึงต้องใช้ Shift หรือกดค้างเพื่อไม่ชนกับการเลื่อน และต้องรอ 0.45 วินาทีบนมือถือ ถ้านิ้วขยับก่อนนั้นยังเป็นการเลื่อนแผนที่',
      'ยังไม่มี undo ของ decor: เลิกทำมีแค่ตอนลบห้อง (<code>BuildRooms.tsx:484</code> แถบ "เลิกลบ" 30 วิ ใช้ <code>room.undo</code> กู้ห้องได้ 24 ชม.) ของแต่งบ้านที่ลบแล้วหายเลย "เลิกทำ" ของโมกอัปนี้จึงเป็นงานใหม่: ทำได้ด้วยการส่ง <code>decor.add</code> ซ้ำ (ได้ id ใหม่ ตำแหน่ง/หมุน/กลับด้านเท่าเดิม) ภายใต้เพดาน <code>MAX_DECOR</code> (<code>space-do.ts:1316</code>) หรือ soft-delete ฝั่งเซิร์ฟเวอร์เหมือน <code>room.undo</code>',
      'ควรเพิ่มข้อความ <code>decor.delMany</code> (รับ ids[] ทีเดียว) แทนการยิง <code>decor.del</code> 5 ครั้ง ให้เป็นก้อนเดียวและเลิกทำก้อนเดียว (ไม่ได้ตรวจเพดานข้อความต่อวินาทีของ WebSocket)',
      'กฎการนับเหมือน <code>pickPiece</code> (<code>world/pick.ts</code>) ที่พรมถูกเลือกเมื่อไม่มีชิ้นอื่นตรงนั้น: ในกล่องมีของอื่น → ไม่นับพรม (มีสวิตช์ "รวมพรม") ในกล่องมีแต่พรม → นับพรม',
    ],
  );
  const a = variant(
    grid,
    'ตอนนี้',
    'เลือกทีละชิ้น · ลบ = คลิกเลือก, ลบ, ยืนยันลบ',
    'แถบ "หมุน / กลับด้าน / ลบ" ลอยเหนือชิ้นที่เลือก (เหมือน <code>DecorToolbar</code> ในเกม) ลองลบของหลายชิ้นดู นับคลิกด้านล่าง ลากพื้นในเกมเลื่อนแผนที่ (ที่นี่ไม่ทำอะไร)',
    true,
    'sec1-cur',
  );
  multiDemo(a.body, 'cur', true);
  const c = variant(
    grid,
    'ข',
    'Shift + ลาก (มือถือ: กดค้างแล้วลาก) แล้วแถบขึ้น "ลบ 5 ชิ้น" → "เลิกทำ"',
    'ไม่มีโหมด: ลากพื้นเปล่าเลื่อนแผนที่เหมือนเดิม กด Shift ค้างแล้วลาก (หรือกดค้าง 0.45 วินาทีแล้วลาก) เป็นกล่องเลือก · คลิกชิ้นในกลุ่มเพื่อเอาออก/ใส่เพิ่ม · <kbd>Del</kbd> ลบที่เลือก · <kbd>Esc</kbd> ยกเลิก · ลบแล้วมีแถบ "เลิกทำ"',
    false,
    'sec1-b',
  );
  multiDemo(c.body, 'b', true);
  c.cap(
    '<b>ข้อดี:</b> เร็วสำหรับคนใช้เมาส์ ไม่มีโหมดค้าง · <b>ข้อควรทำตอนจริง:</b> ใส่คำใบ้ในแถบคำใบ้ของแผง (มีในรูปแล้ว) และบนมือถือโชว์ข้อความ "กดค้างแล้ว ลากเพื่อเลือกหลายชิ้น" ให้รู้ว่าเข้าโหมดแล้ว (ใส่ไว้ในเดโม) พร้อมสั่นเบา ๆ',
  );
}

// ================================================================ SECTION 4: boards that are pieces of furniture (ก only)
interface Bd {
  key: 'xo' | 'hos' | 'chess';
  name: string;
  game: string;
  x: number;
  y: number;
  cv: HTMLCanvasElement;
  live?: { who: string; round: number; seated: number };
}

function avatarCanvas(): HTMLCanvasElement {
  try {
    const pid = Object.keys(A.PEOPLE)[0];
    if (pid) return A.sprite(pid, 'up', 0, false);
  } catch {}
  const c = document.createElement('canvas');
  c.width = 14;
  c.height = 22;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3B5BB5';
  g.fillRect(3, 8, 8, 12);
  g.fillStyle = '#F1C9A5';
  g.fillRect(4, 1, 6, 7);
  return c;
}

function boardRoom(m: ReturnType<typeof mats>, play: boolean, host: HTMLElement) {
  const boards: Bd[] = [
    { key: 'xo', name: 'บอร์ดโอเอ็กซ์', game: 'โอเอ็กซ์', x: 18, y: 94, cv: m.xo },
    {
      key: 'hos',
      name: 'บอร์ดหมากฮอส',
      game: 'หมากฮอส',
      x: 74,
      y: 96,
      cv: m.hos,
      live: { who: 'ส้ม รอคู่ (1/2)', round: 0, seated: 1 },
    },
    {
      key: 'chess',
      name: 'บอร์ดหมากรุกสากล',
      game: 'หมากรุกสากล',
      x: 130,
      y: 96,
      cv: m.chessLive,
      live: { who: 'ฟ้า กับ บอท', round: 2, seated: 2 },
    },
  ];
  const items: [string, number, number][] = [
    ['world-map', 70, 40],
    ['clock', 130, 40],
    ['plant-big', 172, 108],
  ];
  const pieces: P[] = items.map(([item, x, y]) => ({ id: nextId++, item, x, y }));
  const bpiece = new Map<number, Bd>();
  for (const b of boards) {
    const pid = nextId++;
    pieces.push({ id: pid, item: '', x: b.x, y: b.y, custom: { cv: b.cv, floor: false, name: b.name } });
    bpiece.set(pid, b);
    pieces.push({ id: nextId++, item: 'stool-round-tan', x: b.x + 1, y: 112 });
    pieces.push({ id: nextId++, item: 'stool-round-brown', x: b.x + b.cv.width - 14, y: 112 });
  }
  const sc = makeScene(pieces);
  const me: P = { id: nextId++, item: '', x: 100, y: 110, custom: { cv: avatarCanvas(), floor: false, name: 'คุณ' } };
  if (play) sc.pieces.push(me);
  const tags = mk('div', '', '', sc.ov);
  tags.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  const paintTags = () => {
    tags.innerHTML = '';
    for (const [pid, b] of bpiece) {
      const p = sc.pieces.find((q) => q.id === pid);
      if (!p || !b.live) continue;
      const t = mk('div', 'zl', b.live.round ? `กำลังเล่น · ${b.live.who}` : b.live.who, tags);
      t.style.left = `${(p.x + b.cv.width / 2) * S}px`;
      t.style.top = `${(p.y - b.cv.height) * S - 24}px`;
      if (!b.live.round) t.style.background = 'rgba(100,106,133,.9)';
    }
  };
  const redraw = () => {
    sc.draw();
    paintTags();
  };
  const popover = (b: Bd, p: P) => {
    for (const o of sc.ov.querySelectorAll('.rcard')) o.remove();
    const full = b.live?.seated === 2;
    const c = mk('div', 'rcard', '', sc.ov);
    c.style.cssText = `position:absolute;width:236px;left:${Math.max(6, Math.min(p.x * S - 40, RW * S - 250))}px;top:${Math.max(6, (p.y - b.cv.height) * S - 150)}px;z-index:6`;
    mk('div', 'rc-line dc-h', `<b>${b.name}</b>`, c);
    mk(
      'small',
      'rc-note',
      full
        ? `กำลังเล่น · ${b.live!.who} · ตาที่ ${b.live!.round} · ผู้เล่นเต็ม ดูได้`
        : b.live
          ? `${b.live.who} · เข้าไปนั่งเป็นคู่ได้`
          : 'ว่าง · นั่งเล่นกับเพื่อนหรือกับบอท (เปิดโต๊ะให้เอง)',
      c,
    );
    mk('small', 'rc-note', `กติกา: ชนะ 2 ใน 3 กระดาน${b.key === 'chess' ? ' · 60 วิต่อตา' : ''} (แก้ได้ที่ไอคอนกติกา)`, c);
    const bt = mk('div', 'rc-btns', '', c);
    bt.append(
      btn(full ? 'ดูเกม' : 'นั่งเล่น', 'sm primary', () =>
        pgToast(full ? 'เปิดหน้าโต๊ะแบบผู้ชม (เต็มจอ)' : `เปิดหน้าโต๊ะ${b.game} (เต็มจอ) ตัวละครนั่งที่สตูลข้างบอร์ด`),
      ),
      btn('ปิด', 'sm', () => c.remove()),
    );
  };
  // decorate mode: select a board piece, bar with ย้าย / ลบ
  const iconBtn = (icon: string, label: string, fn: () => void, extra = '') => {
    const b = btn('', `ic ${extra}`, fn, label);
    b.innerHTML = `${icon}<span>${label}</span>`;
    return b;
  };
  let prompt: HTMLElement | null = null;
  const nearest = (): { b: Bd; p: P } | null => {
    const fx = me.x + me.custom!.cv.width / 2;
    for (const [pid, b] of bpiece) {
      const p = sc.pieces.find((q) => q.id === pid);
      if (!p) continue;
      const dx = Math.abs(fx - (p.x + b.cv.width / 2));
      const dy = me.y - p.y;
      if (dx < b.cv.width / 2 + 6 && dy >= 0 && dy < 20) return { b, p };
    }
    return null;
  };
  const showPrompt = () => {
    prompt?.remove();
    prompt = null;
    if (!play) return;
    const n = nearest();
    if (!n) return;
    prompt = mk(
      'div',
      'bprompt',
      `${n.b.live?.seated === 2 ? 'ดู' : 'เล่น'}${n.b.game} · กด <kbd>E</kbd> หรือคลิกที่นี่`,
      sc.ov,
    );
    prompt.style.left = `${(me.x + me.custom!.cv.width / 2) * S}px`;
    prompt.style.top = `${(me.y - me.custom!.cv.height) * S - 6}px`;
    prompt.style.cursor = 'pointer';
    prompt.addEventListener('click', () => popover(n.b, n.p));
  };
  let target: { x: number; y: number } | null = null;
  const step = () => {
    if (!target) return;
    const fx = me.x + me.custom!.cv.width / 2;
    const dx = target.x - fx;
    const dy = target.y - me.y;
    const d = Math.hypot(dx, dy);
    if (d < 1.5) {
      target = null;
      redraw();
      return showPrompt();
    }
    me.x += (dx / d) * 1.6;
    me.y += (dy / d) * 1.6;
    prompt?.remove();
    redraw();
    requestAnimationFrame(step);
  };
  sc.cv.addEventListener('pointerdown', (e) => {
    const w = sc.pt(e);
    const p = sc.at(w.x, w.y);
    for (const o of sc.ov.querySelectorAll('.rcard')) o.remove();
    const b = p ? bpiece.get(p.id) : undefined;
    if (play) {
      if (p && b) {
        target = { x: p.x + b.cv.width / 2, y: p.y + 6 };
        return step();
      }
      target = { x: w.x, y: Math.max(76, Math.min(111, w.y)) };
      return step();
    }
    if (!p || !b) {
      sc.sel.clear();
      sc.setBar(null, null);
      return sc.draw();
    }
    sc.sel = new Set([p.id]);
    sc.draw();
    const bar = mk('div', 'decor-bar');
    bar.append(
      iconBtn(ICON.lift, 'ย้าย', () => sc.toast('หยิบกระดานไปวางที่ใหม่')),
      iconBtn(
        ICON.trash,
        'ลบ',
        () => {
          sc.pieces = sc.pieces.filter((q) => q.id !== p.id);
          bpiece.delete(p.id);
          sc.sel.clear();
          sc.setBar(null, null);
          redraw();
          sc.toast('ลบบอร์ดแล้ว · โต๊ะเกมของบอร์ดนี้ถูกปิดด้วย (ทำได้เฉพาะตอนไม่มีตาที่กำลังเล่น)');
        },
        'trash',
      ),
    );
    sc.setBar(bar, topOf(p));
  });
  if (play)
    addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || !sc.root.matches(':hover')) return;
      const n = nearest();
      if (n) popover(n.b, n.p);
    });
  const row = mk('div', 'pair', '', host);
  row.append(sc.root);
  if (!play) {
    const side = mk('div', 'decor', '', row);
    side.style.height = `${RH * S}px`;
    mk('header', '', '<h2>แต่งบ้าน</h2><button class="btn sm primary" type="button">เสร็จ</button>', side);
    mk(
      'div',
      'decor-hint',
      '<span>แท็บใหม่ "เกมกระดาน" · คลิกแล้ววางบนพื้นได้เลย · วางแล้วย้ายหรือลบได้เหมือนของอื่น (คลิกบอร์ดในห้องดู)</span>',
      side,
    );
    const cats = mk('div', 'decor-cats', '', side);
    for (const [n, on] of [
      ['ทั้งหมด', false],
      ['เฟอร์นิเจอร์', false],
      ['เกมกระดาน', true],
    ] as const)
      mk('button', '', n, cats).setAttribute('aria-pressed', String(on));
    const gg = mk('div', 'decor-grid', '', side);
    for (const [name, cv, en, tag] of [
      ['บอร์ดโอเอ็กซ์', m.xo, 'XO board', 'เล่น 2 คน'],
      ['บอร์ดหมากฮอส', m.hos, 'Thai checkers board', 'เล่น 2 คน'],
      ['บอร์ดหมากรุกสากล', m.chess, 'chess board', 'เล่น 2 คน'],
    ] as const) {
      const t = mk('button', 'decor-tile', '', gg);
      const pic = mk('span', 'pic', '', t);
      const c2 = mk('canvas', '', '', pic);
      c2.width = cv.width;
      c2.height = cv.height;
      c2.style.cssText = 'image-rendering:pixelated;width:64px;height:64px;box-shadow:none;border-radius:0';
      c2.getContext('2d')!.drawImage(cv, 0, 0);
      mk('b', '', name, t);
      mk('small', '', en, t);
      mk('span', 'decor-tags', `<em>เปิดเกมได้</em><em class="turn">${tag}</em>`, t);
    }
    mk(
      'small',
      'decor-credit',
      'กระดานในรูปวาดมือสไตล์ LimeZu (LimeZu ไม่มีกระดานหมากรุก/XO/ฮอส) · สตูลข้างบอร์ดคือสตูล LimeZu',
      side,
    );
  } else {
    // what the others see: the house table list (real card markup) and the tag/pieces on the map
    const side = mk('div', 'gpanel', '', row);
    side.style.alignSelf = 'flex-start';
    mk('b', '', 'คนอื่นในบ้านเห็นอะไร', side);
    mk('small', 'rc-note', 'บนแผนที่: ป้าย "กำลังเล่น" เหนือบอร์ด + หมากบนกระดานเปลี่ยนตามเกม · ในแผงข้าง: การ์ดโต๊ะเดิม', side);
    side.insertAdjacentHTML(
      'beforeend',
      `<article class="wong px"><div class="wong-top"><b>วงหมากรุก (บอร์ดมุมนั่งเล่น)</b><span class="pill live">ตาที่ 2</span></div><p class="wong-rule"><span class="gtag-s">หมากรุกสากล</span>ชนะ 2 ใน 3 กระดาน</p><p>ฟ้า, บอท</p><div class="wong-foot"><span class="seats">2/2</span><button type="button" class="btn sm primary">ดูเกม</button></div></article>`,
    );
  }
  loaded.then(() => {
    redraw();
    if (play) {
      me.x = 138;
      me.y = 110;
      redraw();
      showPrompt();
    } else {
      const b = [...bpiece.keys()][2]!;
      const p = sc.pieces.find((q) => q.id === b)!;
      sc.sel = new Set([p.id]);
      sc.draw();
      const bar = mk('div', 'decor-bar');
      bar.append(
        iconBtn(ICON.lift, 'ย้าย', () => {}),
        iconBtn(ICON.trash, 'ลบ', () => {}, 'trash'),
      );
      sc.setBar(bar, topOf(p));
    }
  });
  return sc;
}

function sec4() {
  const grid = section(
    'ส่วน 4 · บอร์ดของ 3 เกมเป็นของแต่งบ้านที่วางได้ (แบบ ก)',
    'โอเอ็กซ์ หมากฮอส หมากรุกสากล แต่ละเกมมีชิ้นกระดานวางในโหมดแต่งบ้าน เดินไปหรือคลิกที่กระดานแล้วเปิดเกมตรงนั้น คนอื่นเห็นว่ากำลังเล่น',
    [
      '<b>ตอนนี้เกมกระดานทำงานอย่างไร:</b> สามเกมใช้ <b>จุดเดียว</b>บนแผนที่: โซน <code>checkers</code> "ลานโอเอ็กซ์" <code>art.js:578</code>; ฮอสกับหมากรุกมี <code>spot: null</code> (<code>games/hos/index.tsx:8</code>, <code>games/chess/index.tsx:8</code>) แชร์จุดผ่าน <code>SHARED_SPOTS</code> <code>games/index.ts:44</code> เดินไปกด "เล่น" จะเปิดเมนู "เล่นเกมอะไรดี" (<code>SpotPicker.tsx</code>, <code>House.tsx:851</code>)',
      '<b>การเปิดโต๊ะ:</b> โต๊ะคือแถวฝั่งเซิร์ฟเวอร์ (<code>TableDO</code> ต่อโต๊ะ, id แบบ <code>xo-2</code>) เจ้าของ/ผู้ช่วยสร้างด้วย <code>api.addTable(houseId, game, name, rules)</code> (<code>api.ts:143</code> → <code>POST /api/houses/:id/tables</code> <code>worker/index.ts:453</code>) เมื่อเดินไปที่ลานว่างระบบเปิดให้เอง (<code>House.tsx:760-780</code>) สมาชิกทั่วไปไม่เปิดเอง ต้องรอให้มีโต๊ะ (<code>House.tsx:775-790</code>) <code>enter(t)</code> (<code>House.tsx:751</code>) พาตัวละครไปนั่งที่ <code>spot</code> แล้วเปิดหน้าโต๊ะเต็มจอ (<code>GameScreen</code> <code>House.tsx:162,1961</code>) ลบโต๊ะได้เฉพาะตอนระหว่างกระดาน (<code>table-do.ts:163</code>)',
      "<b>ที่นั่งและเดิมพัน:</b> ทุกเกมกระดานมี 2 ที่ เติมบอทได้ <b>ไม่มีชิป/เดิมพัน</b> (<code>economy: 'points'</code>: <code>game-xo/module.ts:17</code>, <code>game-hos/module.ts:19</code>, <code>game-chess/module.ts:36</code> ต่างจากป๊อกเด้ง <code>economy: 'chips'</code>) กติกาปรับได้ต่อโต๊ะ: ชนะกี่กระดาน (<code>target</code>), เวลาต่อตา (<code>turnSeconds</code>), ชุดสีหมาก (<code>pieces</code>) ใน <code>games/chess/rules.tsx</code> แสดงสรุปที่การ์ดโต๊ะ (<code>tableLine</code> <code>Tables.tsx:20</code>)",
      '<b>คนอื่นเห็นอะไรตอนนี้:</b> การ์ดโต๊ะในแผงข้าง (<code>TableCard</code> <code>House.tsx:1250</code> ได้จาก <code>TableSummary</code>: ชื่อ, <code>live</code>, <code>round</code>, <code>players</code>) <b>ไม่เห็นหมากบนกระดาน</b> ตำแหน่งหมากมีเฉพาะคนที่เปิดหน้าโต๊ะ (ผ่าน WebSocket ของโต๊ะ <code>worker/index.ts:490</code>)',
      '<b>ของแต่งบ้านตอนนี้:</b> <code>DecorUse</code> มีแค่ sit/lamp/sleep/board/eat (<code>decor.ts:93</code>) ไม่มีชิ้นที่ผูกกับโต๊ะเกม LimeZu ไม่มีหมากรุก XO หรือหมากฮอส (ดูการ์ด "ค้นหา" ด้านล่าง) แต่ละเกมจึงโชว์ 2 ทาง: ใกล้ที่สุดจาก LimeZu และวาดมือสไตล์ LimeZu ภาพกระดานใน ก·1 และ ก·2 ใช้แบบวาดมือ ตัวหมากเป็นภาพจิ๋วทับเฉพาะตอนมีเกม',
    ],
  );
  const m = mats();
  void grid;
  // ---------- current
  {
    const v = variant(
      grid,
      'ตอนนี้',
      'จุดเดียว เมนูเลือกเกม แล้วหน้าโต๊ะเต็มจอ',
      'ลานโอเอ็กซ์ (กรอบประ = โซนของลาน) → ป๊อปอัป "เล่นเกมอะไรดี" → หน้าโต๊ะ ภาพทั้งหมดเป็นของเกมจริง',
      true,
      'sec4-cur',
    );
    const row = mk('div', '', '', v.body);
    row.style.cssText = 'display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap';
    const ms = mapShot(row, [262, 236, 150, 110], 4, (g) => {
      g.strokeStyle = '#fff';
      g.setLineDash([6, 4]);
      g.lineWidth = 2;
      g.strokeRect((300 - 262) * 4, (266 - 236) * 4, 84 * 4, 56 * 4);
    });
    const lab = mk('div', 'zl', 'ลานโอเอ็กซ์', ms.wrap);
    const z = ms.at(342, 266);
    lab.style.left = `${z.x}px`;
    lab.style.top = `${z.y - 26}px`;
    const pk = mk('div', 'bprompt', 'ลานโอเอ็กซ์ · เล่น 2 คน เติมบอทได้ <b>[เล่น]</b>', ms.wrap);
    pk.style.left = `${ms.at(342, 266).x}px`;
    pk.style.top = `${ms.at(342, 300).y}px`;
    const pickerWrap = mk('div', 'rcard', '', row);
    pickerWrap.style.width = '300px';
    mk('div', 'rc-line dc-h', '<b>เล่นเกมอะไรดี</b>', pickerWrap);
    mk('small', 'rc-note', 'ที่ลานนี้เล่นได้หลายอย่าง เลือกเกมที่จะนั่งเล่น', pickerWrap);
    const tp = mk('div', 'tpick spotpick', '', pickerWrap);
    for (const [n, s] of [
      ['โอเอ็กซ์', 'ลานโอเอ็กซ์ใต้ถุน · สองคน เติมบอทได้'],
      ['หมากฮอส', 'กระดานไม้ เดินเฉียง บังคับกิน · เปิดอยู่ 1 วง'],
      ['หมากรุกสากล', 'กระดานไม้ ตัวหมากพิกเซล · เปิดอยู่ 1 วง'],
    ]) {
      const b = mk('button', 'btn', `<b>${n}</b><small>${s}</small>`, tp);
      b.type = 'button';
      b.addEventListener('click', () => pgToast(`เปิดหน้าโต๊ะ${n} (เต็มจอ)`));
    }
    const tb = mk('div', 'tinfo', '', row);
    mockTable(tb, 2);
    mk('small', '', 'หน้าโต๊ะหมากรุก (ย่อ): ทับแผนที่เต็มจอ', tb).style.color = 'var(--ink-2)';
  }

  // ---------- art search result
  {
    const v = variant(
      grid,
      'ภาพ · ค้นหา',
      'LimeZu มีอะไรสำหรับกระดานเกมบ้าง (ค้นทุกชุดใต้ Tileset)',
      'ค้น 4 ที่: ชื่อไฟล์ทั้งหมด, ดูทุกแผ่น Theme_Sorter 16x16 ด้วยตา (26 หัวข้อ + Modern Office), ชื่อสไปรต์เคลื่อนไหว 317 ไฟล์, และสแกนด้วยโปรแกรมหาลวดลายสลับสี (checkerboard) ในทุกแผ่น',
      false,
      'sec4-cands',
    );
    const im = mk('img', '', '', v.body);
    im.src = candUrl;
    im.style.cssText = 'max-width:920px;width:920px;image-rendering:pixelated;border-radius:8px;display:block';
    v.cap(
      '<b>สรุป:</b> ไม่มีกระดานหมากรุก/หมากฮอส/XO หรือโต๊ะหมากรุกใน LimeZu เลย (ชื่อไฟล์ไม่มีคำว่า chess/checker/board game; โปรแกรมสแกนหาลวดลายสลับสี 8x8 ไม่เจอ) ที่ใกล้ที่สุด: <b>แผ่นรองพื้นยิมลายสลับสี</b> (<code>8_Gym_16x16.png</code> @ 2,166 ขนาด 44x36 ได้ราว 6x5 ช่อง ช่องละ 7 พิกเซล ไม่ใช่ 8x8) เป็นลวดลายหมากรุกจริงอย่างเดียวที่มี · <b>โต๊ะพูลสักหลาดเขียว/ฟ้า/เทา</b> และ <b>โต๊ะปิงปอง</b> (<code>14_Basement_16x16.png</code> พิกัดตามรูป คลาดได้ 2px) เป็นโต๊ะเกมที่มีพื้นสักหลาด แต่เป็นโต๊ะพูล · ชั้นวางลูกพูลและไม้คิว · ตู้เกมอาร์เคดและเครื่องเล่นเกม (basement) · ใน atlas ของเกม: <code>table-checker</code> (354,258) <b>ไม่ใช่ลายตาราง</b> เป็นผ้าทอ, <code>bathmat-checks</code> (ตารางสี 6x4 เล็กมาก), <code>play-mat</code> (2x2 สี่สี), <code>low-table</code>/<code>kotatsu</code> (โต๊ะญี่ปุ่นหน้าเรียบสีเข้ม) · แผ่นเวที Conference Hall ลายตารางจาง ๆ ไม่ใช่กระดาน · แผ่นยิมและ basement ยังไม่อยู่ใน atlas ปัจจุบัน ถ้าเอาไปใช้ต้องเพิ่มเข้า atlas และใส่เครดิต limezu.itch.io ใน <code>docs/ASSET_LICENSES.md</code>',
    );
  }
  compareGame(
    grid,
    'xo',
    'โอเอ็กซ์: (1) LimeZu เท่านั้น เทียบ (2) วาดมือสไตล์ LimeZu',
    '(1) โต๊ะญี่ปุ่นเตี้ย <code>low-table</code> ของ atlas พื้นเรียบสีเทาเข้ม ไม่มีเส้นกระดานเลย ตอนเล่นจึงใส่เส้นชอล์กกับ X/O จิ๋วทับเฉพาะตอนมีเกม · (2) โต๊ะไม้เตี้ยวาดมือ กรอบไม้สองโทน ขอบ #3a3a50 กระดานชอล์ก 3x3',
    'sec4-cmp-xo',
    '<b>ดูกลมกลืนกับห้องกว่า:</b> (1) เป็นของ LimeZu จริง กลมกลืนในระดับพิกเซล แต่ว่างเปล่าและอ่านไม่ออกว่าเป็นกระดานเกม (เห็นเส้นกับ X/O เฉพาะตอนเล่น) · (2) อ่านเป็นกระดาน XO ทันที ใช้สีและเส้นขอบ LimeZu เดียวกัน ดูกลมกลืนพอ ๆ กัน แต่พื้นเรียบกว่าพื้นผิวของ LimeZu ที่มีลายจุดไล่เฉด <b>แนะนำ (2)</b>',
  );
  compareGame(
    grid,
    'hos',
    'หมากฮอส: (1) LimeZu เท่านั้น เทียบ (2) วาดมือสไตล์ LimeZu',
    '(1) แผ่นรองยิมลายสลับสี (ของจริงจากแผ่น Gym) ไม่มีช่อง 8x8 ตามกติกา ตอนเล่นวางเม็ดจิ๋ว 4 พิกเซลทับ ซึ่งไม่ตรงกับช่องของแผ่น · (2) โต๊ะวาดมือ ช่อง 4x3 พิกเซล 8x8 พอดี สีครีมกับสีไม้แดงจากโต๊ะ LimeZu',
    'sec4-cmp-hos',
    '<b>ดูกลมกลืนกับห้องกว่า:</b> (1) เป็นแผ่นรองพื้นเทาม่วงเย็น ๆ ไม่มีกรอบไม้ ดูเหมือนเสื่อฟิตเนสมากกว่ากระดานหมากฮอส ช่องไม่ได้ 8x8 · (2) โทนไม้อุ่นตรงกับพื้นห้องและโต๊ะ LimeZu ช่อง 8x8 ถูกต้อง เม็ดหมากจิ๋วอ่านง่าย <b>(2) ใกล้ห้องกว่าในแง่สีและทรง</b> (1) ใกล้กว่าแค่ในแง่ที่เป็นพิกเซลของแท้ <b>แนะนำ (2)</b>',
  );
  compareGame(
    grid,
    'chess',
    'หมากรุกสากล: (1) LimeZu เท่านั้น เทียบ (2) วาดมือสไตล์ LimeZu',
    '(1) แผ่นรองยิมลายสลับสีเหมือนหมากฮอส (LimeZu ไม่มีอย่างอื่นที่ใกล้กว่า) หมากจิ๋วคือกลุ่มจุด · (2) โต๊ะวาดมือ ช่อง 8x8 ครีมกับน้ำตาลอมเทา (สีจากโต๊ะไม้อ่อน LimeZu)',
    'sec4-cmp-chess',
    '<b>ดูกลมกลืนกับห้องกว่า:</b> เหมือนหมากฮอส: (1) ช่องไม่ครบ 8x8 หมากจิ๋วลอยทับลายที่ไม่ตรงช่อง · (2) ครบ 8x8 สีครีมกับน้ำตาลอมเทาจากโต๊ะไม้อ่อนของ LimeZu ดูเป็นเฟอร์นิเจอร์ชุดเดียวกับห้อง ข้อสังเกต: ฮอสกับหมากรุกใช้กระดาน 8x8 เหมือนกัน แยกชิ้นได้ด้วยสี (ฮอสส้มอิฐ หมากรุกน้ำตาลเทา) <b>แนะนำ (2)</b>',
  );
  // ---------- ก: placeable boards, decorate mode
  {
    const v = variant(
      grid,
      'ก · 1',
      'ในโหมดแต่งบ้าน: แท็บ "เกมกระดาน" ในแค็ตตาล็อก และกระดานที่วางแล้วในห้อง',
      'แค็ตตาล็อกมี 3 ชิ้น (โอเอ็กซ์ ฮอส หมากรุก) วางบนพื้นเหมือนของอื่น ในห้องมีบอร์ดวาง 3 ชิ้นพร้อมสตูลสองตัว (คลิกบอร์ดจะมีแถบ ย้าย / ลบ)',
      false,
      'sec4-a1',
    );
    boardRoom(m, false, v.body);
  }
  {
    const v = variant(
      grid,
      'ก · 2',
      'ในโหมดเดิน: เดินเข้าใกล้ → ข้อความชวน → เปิดเกม · คนอื่นเห็น "กำลังเล่น"',
      'คลิกพื้นเพื่อเดินตัวละคร ถึงหน้าบอร์ดจะมีข้อความ "เล่น… กด E" (หรือคลิกที่บอร์ดเพื่อเดินไปเอง) กด E หรือคลิกข้อความจะเปิดการ์ดโต๊ะ: นั่งเล่น หรือ ดูเกม ถ้าผู้เล่นเต็ม บนกระดานหมากรุกเห็นหมากกำลังเล่น ป้ายสีเข้ม = กำลังเล่น ป้ายสีเทา = รอคู่',
      false,
      'sec4-a2',
    );
    boardRoom(m, true, v.body);
  }
  {
    const v = variant(
      grid,
      'ก · งานเกม',
      'บอร์ดชิ้นหนึ่งผูกกับโต๊ะหนึ่งโต๊ะอย่างไร และต้องทำอะไรทีหลัง',
      'ไม่มีภาพ มีแผนงานสั้นๆ ตามที่ตรวจโค้ดแล้ว',
      false,
      'sec4-plan',
    );
    v.body.insertAdjacentHTML(
      'beforeend',
      `<ol style="margin:0;padding-left:18px;max-width:640px;font-size:13px;color:var(--ink-2)">
        <li><b>ผูกชิ้นกับโต๊ะ:</b> เพิ่มฟิลด์ optional <code>table</code> (id โต๊ะ เช่น <code>chess-3</code>) และ <code>game</code> บน decor ใน protocol และสร้างตอนวาง: เจ้าของวางบอร์ด → เซิร์ฟเวอร์เรียก <code>addTable(game, name, rules.defaults)</code> ให้เอง ต่างจากตอนนี้ที่โต๊ะเปิดตอนเดินไปที่ลาน</li>
        <li><b>จุดนั่ง:</b> ตอนนี้ <code>spot: {x,y,dir}</code> ค่าคงที่ต่อเกม (<code>games/xo/index.tsx:9</code>) ต้องเปลี่ยนเป็นจุดที่คิดจากตำแหน่งและทิศของชิ้นที่วาง (สตูล 2 ตัวหน้าบอร์ด ใช้ตรรกะที่นั่งของ <code>seat.ts</code> ที่มีอยู่) และ <code>enter(t)</code> ใช้จุดนั้นแทน <code>installed(t.game).screen.spot</code></li>
        <li><b>ใครเปิดได้:</b> วางบอร์ด = เจ้าของ/ผู้ช่วย (ตรงกับสิทธิ์แต่งบ้านและ <code>isStaff</code> ที่เปิดโต๊ะอยู่แล้ว) ทุกคนนั่งเล่นได้ ไม่มีชิปจึงไม่มีเดิมพันให้จัดการ</li>
        <li><b>ลบบอร์ด:</b> ลบโต๊ะที่ผูกไว้ด้วย แต่ <code>table-do.ts:163</code> ลบได้เฉพาะระหว่างกระดาน ถ้ามีคนเล่นอยู่ต้องปฏิเสธการลบชิ้น (ข้อความ "มีคนกำลังเล่นอยู่")</li>
        <li><b>คนอื่นเห็น:</b> ป้าย "กำลังเล่น" ใช้ <code>TableSummary</code> ที่มีอยู่แล้วได้ทันที ส่วน "หมากบนกระดาน" ต้องเพิ่มสถานะย่อ (เช่น สตริงกระดาน 64 ตัวอักษร) ลงใน <code>TableSummary</code> หรือประกาศเป็นช่วงๆ ให้ทั้งบ้าน เพราะตอนนี้มีเฉพาะผู้ที่เปิดหน้าโต๊ะ</li>
        <li><b>กระดานหลายชิ้น:</b> วางกี่บอร์ดก็ได้ต่อเกม แต่ละชิ้นหนึ่งโต๊ะ เพดาน <code>MAX_DECOR</code> และจำนวนโต๊ะต่อบ้านต้องตรวจ (ไม่ได้ตรวจเพดานโต๊ะ) ลานโอเอ็กซ์เดิมกับเมนู SpotPicker ยังอยู่ได้</li>
        <li><b>ภาพ:</b> ไม่มีกระดานหมากรุก/XO/ฮอสใน LimeZu ต้องตัดสินใจว่าใช้ภาพพิกเซลของเกมเอง (ตามรูป) หรือวาดใหม่ (งานวาดต้องได้รับอนุญาต)</li>
      </ol>`,
    );
  }
}

// ================================================================ SECTION 5 (round 3): readable pieces on the boards
type Pal = Record<string, string>;
const PAL_W: Pal = { '#': LZ.ol, o: '#f4eef8', h: '#ffffff', s: '#b9b2cc' };
const PAL_B: Pal = { '#': LZ.ol, o: '#5a63b4', h: '#8d95e0', s: '#343a7a' };
/** A hand-made mini chess set, 5 x 7 px (a pawn 5 x 6), LimeZu-style: #3a3a50 outline, body, highlight, shade. */
const SET5: Record<'P' | 'R' | 'N' | 'B' | 'Q' | 'K', string[]> = {
  P: ['.....', '.....', '.###.', '.#h#.', '.#o#.', '#ooo#', '#####'],
  R: ['#.#.#', '#####', '.#o#.', '.#o#.', '.#o#.', '#ooo#', '#####'],
  N: ['..##.', '.#oo#', '#hoo#', '##oo#', '.#oo#', '#ooo#', '#####'],
  B: ['..#..', '.#h#.', '#ooo#', '.#o#.', '.#o#.', '#ooo#', '#####'],
  Q: ['#.#.#', '#h#o#', '.###.', '.#o#.', '.#o#.', '#ooo#', '#####'],
  K: ['..#..', '.###.', '.#o#.', '#ooo#', '.#o#.', '#ooo#', '#####'],
};
const DISC = ['.###.', '#ooo#', '#ooo#', '.###.'];
const DISC_K = ['.#g#.', '#ogo#', '#ooo#', '.###.'];
function blitRows(p: Put, rows: string[], x: number, y: number, pal: Pal) {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch !== '.') p(x + dx, y + dy, pal[ch] ?? pal['#']!);
    }
  });
}
const MARK_X = ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'];
const MARK_O = ['.#####.', '#.....#', '#.....#', '#.....#', '#.....#', '#.....#', '.#####.'];

/** Table: slab, two-tone wood, outline, apron, legs, soft shadow. field() paints the playing surface at (4,4). */
function bigTable(bw: number, bh: number, field: (p: Put) => void): HTMLCanvasElement {
  const F = 4;
  const W = bw + F * 2;
  const T = bh + F * 2;
  const H = T + 3 + 3 + 2;
  return sprite(W, H, (p) => {
    for (let x = 3; x < W - 3; x++) p(x, H - 1, LZ.shadow);
    for (let x = 5; x < W - 5; x++) p(x, H - 2, LZ.shadow);
    for (const x0 of [2, W - 5])
      for (let y = T + 3; y < T + 6; y++) {
        p(x0, y, LZ.ol);
        p(x0 + 1, y, LZ.woodDD);
        p(x0 + 2, y, LZ.ol);
      }
    for (let y = 0; y < T + 3; y++)
      for (let x = 0; x < W; x++) {
        const edge = x === 0 || x === W - 1 || y === 0 || y === T + 2;
        p(x, y, edge ? LZ.ol : y === 1 ? LZ.hi : y < T ? LZ.woodL : y === T ? LZ.woodDD : LZ.woodD);
      }
    for (let y = F - 1; y < F + bh + 1; y++)
      for (let x = F - 1; x < F + bw + 1; x++)
        if (x === F - 1 || y === F - 1 || x === F + bw || y === F + bh) p(x, y, LZ.ol);
    field(p);
  });
}
type G3 = 'xo' | 'hos' | 'chess';
const HOS_MID = (() => {
  const b = HOS_BOARD.slice();
  b[3 * 8 + 2] = 3;
  b[4 * 8 + 5] = 4;
  b[5 * 8 + 0] = 2;
  b[2 * 8 + 3] = 0;
  return b;
})();
const FEN_KIND: Record<string, 'P' | 'R' | 'N' | 'B' | 'Q' | 'K'> = { p: 'P', r: 'R', n: 'N', b: 'B', q: 'Q', k: 'K' };

/** Option ก: the big board. cell 6 px (chess, checkers) or 10 px (XO); pieces only when live. */
function bigBoard(kind: G3, live: boolean): HTMLCanvasElement {
  if (kind === 'xo') {
    const cell = 10;
    return bigTable(cell * 3, cell * 3, (p) => {
      for (let y = 0; y < cell * 3; y++) for (let x = 0; x < cell * 3; x++) p(4 + x, 4 + y, LZ.slate);
      for (const k of [cell, cell * 2])
        for (let i = 0; i < cell * 3; i++) {
          p(4 + k - 1, 4 + i, LZ.chalk);
          p(4 + i, 4 + k - 1, LZ.chalk);
        }
      if (live)
        OX_BOARD.forEach((v, i) => {
          if (!v) return;
          blitRows(p, v === 1 ? MARK_X : MARK_O, 4 + (i % 3) * cell + 1, 4 + Math.floor(i / 3) * cell + 1, {
            '#': v === 1 ? MINI.x : MINI.o,
          });
        });
    });
  }
  const cell = 7;
  const light = kind === 'chess' ? LZ.cream : LZ.cream2;
  const dark = kind === 'chess' ? LZ.woodDD : LZ.red;
  return bigTable(cell * 8, cell * 8, (p) => {
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++)
        for (let y = 0; y < cell; y++)
          for (let x = 0; x < cell; x++) p(4 + c * cell + x, 4 + r * cell + y, (r + c) % 2 === 0 ? light : dark);
    if (!live) return;
    const cb = chessBoard();
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const x0 = 4 + c * cell;
        const y0 = 4 + r * cell;
        if (kind === 'chess') {
          const v = cb[r * 8 + c]!;
          if (!v) continue;
          const white = v === v.toUpperCase();
          blitRows(p, SET5[FEN_KIND[v.toLowerCase()]!], x0 + 1, y0 + cell - 7, white ? PAL_W : PAL_B);
        } else {
          const v = HOS_MID[r * 8 + c]!;
          if (!v) continue;
          const white = v === 1 || v === 3;
          blitRows(p, v >= 3 ? DISC_K : DISC, x0 + 1, y0 + 2, {
            ...(white ? PAL_W : { '#': LZ.ol, o: '#c8372d', h: '#e86a5f' }),
            g: '#ffd447',
          });
        }
      }
  });
}
const tilesOf = (cv: HTMLCanvasElement) =>
  `${cv.width}x${cv.height} px = ${Math.ceil(cv.width / 16)} x ${Math.ceil(cv.height / 16)} ช่อง`;

/** The real board as the game draws it (real sprites), for the magnifier. */
function realBoard(host: HTMLElement, kind: G3, K: number) {
  const wrap = mk('div', 'hv hv-cur', '', host);
  wrap.style.setProperty('--k', String(K));
  const mat = mk('div', 'bk-mat', '', wrap);
  if (kind === 'chess')
    render(
      h(ChessBoard, {
        board: chessBoard(),
        fit: { K, maxArt: 162 },
        flip: false,
        pair: 'wb',
        last: [61, 34],
        check: -1,
        sel: null,
        targets: [],
        enabled: false,
        promo: null,
        onSquare: () => {},
        onPromo: () => {},
      }),
      mat,
    );
  else if (kind === 'hos')
    render(
      h(HosBoard, {
        board: HOS_MID,
        fit: { K, maxArt: 114 },
        flip: false,
        last: [],
        sel: [],
        targets: [],
        captured: [],
        enabled: false,
        onSquare: () => {},
      }),
      mat,
    );
  else
    render(h(OxBoard, { board: OX_BOARD, line: null, enabled: false, fit: { K, maxArt: 120 }, onPick: () => {} }), mat);
  return wrap;
}

const GNAME: Record<G3, string> = { xo: 'โอเอ็กซ์', hos: 'หมากฮอส', chess: 'หมากรุกสากล' };
function roomPaint(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#E7DCC8';
  g.fillRect(0, 0, w, 60);
  g.fillStyle = '#CBB89A';
  g.fillRect(0, 56, w, 4);
  for (let y = 60; y < h; y += 8) {
    g.fillStyle = (y / 8) % 2 ? '#B98A5A' : '#B3845A';
    g.fillRect(0, y, w, 8);
    g.fillStyle = '#A27650';
    for (let x = (y / 8) % 2 ? 0 : 20; x < w; x += 40) g.fillRect(x, y, 1, 8);
  }
}

/** A room at the game's scale: three boards with a chair behind and a stool in front of each. */
function boardRoom3(host: HTMLElement, canv: Record<G3, HTMLCanvasElement>, magnify: 'none' | 'hover', note: string) {
  const W = 224;
  const H = 132;
  const sc = makeScene([], W, H);
  sc.paint = (g) => roomPaint(g, W, H);
  const xs: Record<G3, number> = { chess: 4, hos: 76, xo: 150 };
  const base = 108;
  const bpieces = new Map<number, G3>();
  for (const k of ['chess', 'hos', 'xo'] as const) {
    const cv = canv[k];
    const x = xs[k];
    const top = base - cv.height;
    sc.pieces.push({ id: nextId++, item: 'chair-wood', x: x + Math.floor((cv.width - 12) / 2), y: top + 12 });
    const id = nextId++;
    sc.pieces.push({ id, item: '', x, y: base, custom: { cv, floor: false, name: GNAME[k] } });
    bpieces.set(id, k);
    sc.pieces.push({ id: nextId++, item: 'stool-round-tan', x: x + Math.floor((cv.width - 13) / 2), y: base + 14 });
  }
  sc.pieces.push({ id: nextId++, item: 'clock', x: 100, y: 46 }, { id: nextId++, item: 'plant-big', x: 200, y: 112 });
  let pop: HTMLElement | null = null;
  const show = (k: G3 | null) => {
    pop?.remove();
    pop = null;
    if (!k || magnify === 'none') return;
    const cv = canv[k];
    const p = mk('div', 'rcard', '', sc.ov);
    pop = p;
    p.style.cssText = `position:absolute;z-index:8;padding:8px 10px;left:${k === 'xo' ? 150 : xs[k] * S + cv.width * S + 12}px;top:8px`;
    if (k === 'xo') p.style.left = '330px';
    mk('div', 'rc-line dc-h', `<b>${GNAME[k]}</b> · กำลังเล่น · ตาที่ 2`, p);
    realBoard(p, k, k === 'chess' ? 2 : 3);
    mk('small', 'rc-note', 'ภาพขยายจากตัวหมากจริงของเกม (เดินเข้าใกล้หรือชี้)', p);
  };
  sc.cv.addEventListener('pointermove', (e) => {
    const w = sc.pt(e);
    const q = sc.at(w.x, w.y);
    show(q ? (bpieces.get(q.id) ?? null) : null);
  });
  const row = mk('div', '', '', host);
  row.append(sc.root);
  mk('p', 'vcap', note, host);
  loaded.then(() => {
    sc.draw();
    if (magnify === 'hover') show('chess');
  });
}

function stills(host: HTMLElement, make: (k: G3, live: boolean) => HTMLCanvasElement) {
  const row = mk('div', '', '', host);
  row.style.cssText = 'display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end;margin-bottom:10px';
  for (const k of ['chess', 'hos', 'xo'] as const)
    for (const live of [false, true]) {
      const cv = make(k, live);
      const col = mk('div', '', '', row);
      const c = mk('canvas', 'px4', '', col);
      c.width = cv.width;
      c.height = cv.height;
      c.getContext('2d')!.drawImage(cv, 0, 0);
      c.style.cssText = `width:${cv.width * 4}px;height:${cv.height * 4}px;background:#b98a5a;image-rendering:pixelated;border-radius:8px`;
      mk('small', '', `${GNAME[k]} · ${live ? 'กลางเกม' : 'ว่าง'}`, col).style.cssText =
        'display:block;font-size:12px;color:var(--ink-2);margin-top:2px';
      if (live) mk('small', '', tilesOf(cv), col).style.cssText = 'display:block;font-size:11.5px;color:var(--ink-3)';
    }
}

function sec5() {
  const grid = section(
    'ส่วน 4 (รอบ 3) · กระดานที่เห็นตัวหมากชัด: ก ใหญ่ขึ้นวาดมือ · ข เล็กแต่มีป๊อปอัปขยาย · ค รวมสองอย่าง',
    'เจ้าของอยากแยกม้า เรือ บิชอป ออกจากกันได้ชัด ๆ ทั้งหมดวาดมือสไตล์ LimeZu (ขอบ #3a3a50 สองโทนไม้) ตัวหมากจิ๋วเป็นชุดที่วาดเอง 5x7 px ต่อตัว มีแต่ตอนมีเกม ทุกภาพอยู่ในสเกลเกม (ช่อง 16 px) ข้างเก้าอี้และสตูล LimeZu',
    [
      'สเกลเทียบ: เก้าอี้ <code>chair-wood</code> 12x22 px, สตูล 13x13 px, โต๊ะไม้ <code>table-wood</code> 46x39 px (ใน atlas)',
      'ตัวหมากจริงของเกมสูง 28 px ในช่อง 20 px (<code>chess/art.ts</code> SPRITE_H) ใหญ่เกินกว่าจะวางบนโต๊ะในห้อง จึงต้องมีชุดจิ๋วหรือป๊อปอัป',
    ],
  );
  const a = variant(
    grid,
    'ก',
    'กระดานใหญ่ ช่อง 7 px วาดตัวหมากจิ๋ว 6 แบบ (เบี้ย เรือ ม้า บิชอป ราชินี ราชา) + เม็ดฮอสมีมงกุฎทอง + X/O',
    'หมากรุกและฮอสช่อง 7x7 px (กระดาน 56x56) โอเอ็กซ์ช่อง 10 px ตัวหมาก 5x7 px ขอบ #3a3a50 สองสีต่อฝ่าย ตัวหมากสูงกว่าช่อง 1 px ทับแถวบนนิด ๆ เหมือนในเกมจริง ตำแหน่งกลางเกมคือตำแหน่งจริง (เปิดเกมอิตาเลียน) เทียบกับห้องจริงด้านล่าง',
    false,
    'sec5-a',
  );
  stills(a.body, (k, live) => bigBoard(k, live));
  boardRoom3(
    a.body,
    { chess: bigBoard('chess', true), hos: bigBoard('hos', true), xo: bigBoard('xo', true) },
    'none',
    '<b>ขนาดบนแผนที่:</b> หมากรุกและฮอส 64x72 px ≈ 4 x 5 ช่อง (สูงเท่าตู้เสื้อผ้า) โอเอ็กซ์ 38x46 px ≈ 3 x 3 ช่อง กินที่ห้องมากกว่าโต๊ะ LimeZu ทั่วไป (โต๊ะไม้ 46x39) แต่เห็นว่าเป็นตัวอะไร',
  );
  const b = variant(
    grid,
    'ข',
    'กระดานเล็ก (ขนาดเดิม 40x40 px) + ป๊อปอัปขยายด้วยตัวหมากจริงของเกม เมื่อเดินใกล้หรือชี้',
    'บนแผนที่เป็นโต๊ะเล็กมีจุดหมากจิ๋ว (อ่านไม่ออกว่าตัวอะไร) พอชี้หรือเดินเข้าใกล้ จะมีการ์ดขยายเป็นกระดานจริงของเกม ตัวหมากจริง ตำแหน่งจริง · ลองเอาเมาส์ชี้โต๊ะในห้อง',
    false,
    'sec5-b',
  );
  stills(b.body, (k, live) => hand(k, live));
  boardRoom3(
    b.body,
    { chess: hand('chess', true), hos: hand('hos', true), xo: hand('xo', true) },
    'hover',
    '<b>ขนาดบนแผนที่:</b> หมากรุกและฮอส 40x40 px ≈ 3 x 3 ช่อง โอเอ็กซ์ 30x36 px ≈ 2 x 3 ช่อง ข้อเสีย: ต้องชี้หรือเดินเข้าใกล้ถึงเห็นตัวหมาก คนที่ผ่านไปมาเห็นแค่จุด ป๊อปอัปต้องดึงสถานะกระดานจากเซิร์ฟเวอร์ (ตอนนี้ <code>TableSummary</code> ไม่มี)',
  );
  const c = variant(
    grid,
    'ค · แนะนำ',
    'ก + ข รวมกัน: กระดานใหญ่พอเห็นตัวหมาก และป๊อปอัปขยายสำหรับดูละเอียด',
    'ตัวหมากจิ๋ว 6 แบบบนกระดานใหญ่พอให้คนที่ผ่านไปเห็นว่ากำลังเล่นอะไรและใครได้เปรียบคร่าว ๆ ป๊อปอัปขยายจากตัวหมากจริงสำหรับคนที่อยากดูตา (ใช้ตอนผู้ชม) ลองเอาเมาส์ชี้โต๊ะ',
    false,
    'sec5-c',
  );
  boardRoom3(
    c.body,
    { chess: bigBoard('chess', true), hos: bigBoard('hos', true), xo: bigBoard('xo', true) },
    'hover',
    '<b>เหตุผล:</b> ก อย่างเดียวกินที่ 4x4 ช่องแต่เห็นหมากตลอดเวลา ข อย่างเดียวประหยัดที่แต่ต้องชี้ทุกครั้งและต้องมีข้อมูลกระดานทางเซิร์ฟเวอร์เหมือนกัน ค ใช้ภาพจิ๋วแทนการโหลดสถานะเต็มได้ (วาดตามสตริงกระดานย่อ) และป๊อปอัปเสริมเฉพาะผู้ชม',
  );
}

// ================================================================ SECTION 6 (round 4): the game's real board art, shrunk onto a LimeZu table
const DARK_PX = '#343246';
/** Shrink a real sprite by block: a block is transparent when mostly empty, outline when a third of it is dark, else its commonest colour. */
function downSprite(img: HTMLImageElement, f: number): HTMLCanvasElement {
  const w = Math.max(1, Math.round(img.width / f));
  const h = Math.max(1, Math.round(img.height / f));
  const src = document.createElement('canvas');
  src.width = img.width;
  src.height = img.height;
  const sg = src.getContext('2d', { willReadFrequently: true })!;
  sg.drawImage(img, 0, 0);
  const d = sg.getImageData(0, 0, img.width, img.height).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const og = out.getContext('2d')!;
  for (let oy = 0; oy < h; oy++)
    for (let ox = 0; ox < w; ox++) {
      const x0 = Math.floor(ox * f);
      const x1 = Math.max(x0 + 1, Math.floor((ox + 1) * f));
      const y0 = Math.floor(oy * f);
      const y1 = Math.max(y0 + 1, Math.floor((oy + 1) * f));
      let n = 0;
      let op = 0;
      let dark = 0;
      const cnt = new Map<string, number>();
      for (let y = y0; y < y1 && y < img.height; y++)
        for (let x = x0; x < x1 && x < img.width; x++) {
          n++;
          const i = (y * img.width + x) * 4;
          if (d[i + 3]! < 128) continue;
          op++;
          const lum = d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11;
          if (lum < 66) dark++;
          else {
            const k = `${d[i]},${d[i + 1]},${d[i + 2]}`;
            cnt.set(k, (cnt.get(k) ?? 0) + 1);
          }
        }
      if (op / n < 0.4) continue;
      if (dark / op >= 0.6 || !cnt.size) og.fillStyle = DARK_PX;
      else og.fillStyle = `rgb(${[...cnt.entries()].sort((a, b) => b[1] - a[1])[0]![0]})`;
      og.fillRect(ox, oy, 1, 1);
    }
  return out;
}

const KIND_OF: Record<string, 'white' | 'blue'> = {};
void KIND_OF;
/** The chess board at a small cell size, same board art as the game (boardSquare), pieces shrunk from the real sprites. */
function smallChess(cell: number, live: boolean): HTMLCanvasElement {
  const f = 20 / cell;
  const B = 8 * cell + 2;
  const board = chessBoard();
  const sprites = new Map<string, HTMLCanvasElement>();
  const spr = (v: string) => {
    let s = sprites.get(v);
    if (!s) {
      const img = spriteImg(v === v.toUpperCase() ? 'white' : 'blue', kindOf(v as ChessSq));
      s = img ? downSprite(img, f) : document.createElement('canvas');
      sprites.set(v, s);
    }
    return s;
  };
  const lift = live ? Math.max(0, Math.round(28 / f) - cell) : 0;
  const cv = document.createElement('canvas');
  const put = setupArt(cv, B, B + lift, 1);
  const rnd = rngOf(9);
  const P2: Put = (x, y, c) => put(x, y + lift, c);
  for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) P2(x, y, OUTLINE);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) boardSquare(P2, 1 + c * cell, 1 + r * cell, cell, (r + c) % 2 === 1, rnd, {});
  if (live) {
    const g = cv.getContext('2d')!;
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const v = board[r * 8 + c]!;
        if (!v) continue;
        const s = spr(v);
        g.drawImage(s, 1 + c * cell + Math.floor((cell - s.width) / 2), lift + 1 + r * cell + cell - s.height);
      }
  }
  return cv;
}
function smallHos(cell: number, live: boolean): HTMLCanvasElement {
  const B = 8 * cell + 2;
  const cv = document.createElement('canvas');
  const put = setupArt(cv, B, B, 1);
  const rnd = rngOf(9);
  for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(x, y, OUTLINE);
  const n = Math.max(3, cell - 1);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const x0 = 1 + c * cell;
      const y0 = 1 + r * cell;
      boardSquare(put, x0, y0, cell, (r + c) % 2 === 1, rnd, {});
      const v = HOS_MID[r * 8 + c]!;
      if (live && v) {
        const s = piece(n, v === 1 || v === 3 ? CREAM : RED, false);
        blit(
          put,
          s,
          x0 + Math.floor((cell - s.width) / 2),
          y0 + Math.floor((cell - s.height) / 2),
          'rgba(52,50,70,0.4)',
        );
        // a king: a gold crown mark on the disc (the real tower sprite does not survive this size)
        if (v >= 3) {
          const cy = y0 + Math.floor((cell - s.height) / 2);
          put(x0 + Math.floor(cell / 2) - 1, cy, '#ffd447');
          put(x0 + Math.floor(cell / 2), cy, '#ffd447');
        }
      }
    }
  return cv;
}
function smallOx(cell: number, live: boolean): HTMLCanvasElement {
  const B = 3 * (cell - 1) + 1;
  const cv = document.createElement('canvas');
  const put = setupArt(cv, B, B, 1);
  const rnd = rngOf(5);
  for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(x, y, OUTLINE);
  const gs = Math.round(cell * 0.56);
  OX_BOARD.forEach((v, i) => {
    const x0 = (i % 3) * (cell - 1);
    const y0 = Math.floor(i / 3) * (cell - 1);
    woodCell(put, x0, y0, cell, rnd, false);
    if (live && v) {
      const g = glyph(v === 1 ? 'X' : 'O', v === 1 ? X_COLOR : O_COLOR, gs);
      const off = Math.floor((cell - g.width) / 2);
      blit(put, g, x0 + off, y0 + off, 'rgba(52,50,70,0.4)');
    }
  });
  return cv;
}

/** The board lying on a LimeZu `table-wood` stretched to fit it (3/4 table, board flat on the top). */
function onTable(board: HTMLCanvasElement, bw: number, bh: number, squash = 1): HTMLCanvasElement {
  const lift = board.height - bh;
  const dh = Math.round(bh * squash);
  const tw = bw + 14;
  const th = dh + 24;
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const d = DECOR_BY_ID.get('table-wood')!;
  if (ATLAS) drawDecor(g, ATLAS, d, 0, th, 0, false, tw, th);
  const x = Math.round((tw - bw) / 2);
  const y = 6;
  if (squash === 1) g.drawImage(board, x, y - lift);
  else {
    // the squares are squashed to the table's 3/4 view; pieces would stand up, so only the flat board is squashed
    g.drawImage(board, 0, lift, bw, bh, x, y, bw, dh);
    if (lift) g.drawImage(board, 0, 0, bw, lift, x, y - lift, bw, lift);
  }
  return c;
}
const tiles = (cv: HTMLCanvasElement) =>
  `${cv.width}x${cv.height} px = ${Math.ceil(cv.width / 16)} x ${Math.ceil(cv.height / 16)} ช่อง`;

function lazyShot(host: HTMLElement, label: string, build: () => HTMLCanvasElement, bg = '#b98a5a', zoom = 4) {
  const col = mk('div', '', '', host);
  const c = mk('canvas', 'px4', '', col);
  c.style.cssText = `background:${bg};image-rendering:pixelated;border-radius:8px`;
  const cap = mk('small', '', label, col);
  cap.style.cssText = 'display:block;font-size:12px;color:var(--ink-2);margin-top:2px;max-width:260px';
  loaded.then(() => {
    const cv = build();
    c.width = cv.width;
    c.height = cv.height;
    c.getContext('2d')!.drawImage(cv, 0, 0);
    c.style.width = `${cv.width * zoom}px`;
    c.style.height = `${cv.height * zoom}px`;
    mk('small', '', tiles(cv), col).style.cssText = 'display:block;font-size:11.5px;color:var(--ink-3)';
  });
}

function sec6() {
  const grid = section(
    'ส่วน 4 (รอบ 4) · กระดานจริงของเกมย่อลงบนโต๊ะ LimeZu',
    'เจ้าของชอบกระดานจริง (ไม้ลายเสี้ยน ตัวหมากขอบกรมท่า) จึงย่อสไตล์เดียวกันมาวางบนโต๊ะ <code>table-wood</code> ของ LimeZu ที่ยืดตามขนาดกระดาน (โต๊ะยืดได้ถึง 240x160 ตาม <code>STRETCH_MAX</code>) กระดานกว้าง 34 / 42 / 50 px (ช่อง 4 / 5 / 6 px)',
    [
      '<b>หมากรุก:</b> เรียกฟังก์ชันกระดานจริง <code>boardSquare</code> (<code>games/board/pixel.ts</code>) ที่ช่องเล็กลง ส่วนตัวหมากย่อจากสไปรต์จริง (<code>games/chess/art.ts</code>, 16x28 px) แบบบล็อก: บล็อกโปร่งเป็นว่าง บล็อกที่มีสีเข้มเกินสามส่วนเป็นเส้นขอบ นอกนั้นใช้สีที่พบมากสุด ได้สีชุดเดียวกับของจริง เทียบกับ "ย่อตรง ๆ" (nearest) ของภาพกระดานจริง',
      '<b>ฮอสและโอเอ็กซ์:</b> เรียกฟังก์ชันวาดจริง (<code>boardSquare</code> + <code>piece()</code>, <code>woodCell</code> + <code>glyph()</code>) ที่ขนาดเล็ก ไม่ต้องย่อภาพ',
      'ตัวอักษรพิกัด a-h / 1-8 ของกระดานจริงสูง 5 px ใหญ่เกินช่อง 4-6 px จึงตัดออกในฉบับย่อ',
      'โต๊ะเอียง 3/4: ตัวเลือก "บีบแนวตั้ง" บีบเฉพาะช่องกระดานเป็น 75% ให้เหมือนวางราบบนโต๊ะ ตัวหมากยังตั้งขึ้นเหมือนเดิม',
    ],
  );
  const sizes = [
    [4, '34 px (ช่อง 4)'],
    [5, '42 px (ช่อง 5)'],
    [6, '50 px (ช่อง 6)'],
  ] as const;
  for (const [cell, label] of sizes) {
    const v = variant(
      grid,
      `หมากรุก ${label}`,
      `กระดานกว้าง ${8 * cell + 2} px: ย่อตรง ๆ เทียบกับย่อแบบบล็อก (pixel-clean)`,
      'ซ้าย: ย่อภาพกระดานจริงตรง ๆ (nearest) กลาง: pixel-clean ว่าง ขวา: pixel-clean กลางเกม (ตำแหน่งจริง) · แถบล่าง: ตัวหมากทั้ง 6 ของสองฝ่าย ขยาย 8 เท่า',
      false,
      `sec6-chess-${cell}`,
    );
    const row = mk('div', '', '', v.body);
    row.style.cssText = 'display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end';
    const bw = 8 * cell + 2;
    lazyShot(row, 'ย่อตรง ๆ (nearest) · กลางเกม', () => {
      const host = document.createElement('div');
      const real = mk('div', '', '', host);
      real.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.append(real);
      const wrapR = mk('div', 'hv hv-cur', '', real);
      wrapR.style.setProperty('--k', '1');
      const mat = mk('div', '', '', wrapR);
      render(
        h(ChessBoard, {
          board: chessBoard(),
          fit: { K: 1, maxArt: 162 },
          flip: false,
          pair: 'wb',
          last: null,
          check: -1,
          sel: null,
          targets: [],
          enabled: false,
          promo: null,
          onSquare: () => {},
          onPromo: () => {},
        }),
        mat,
      );
      const big = mat.querySelector('canvas') as HTMLCanvasElement;
      const lift = 8;
      const k = bw / 162;
      const lh = Math.round(lift * k);
      const out = document.createElement('canvas');
      out.width = bw;
      out.height = bw + lh;
      const g = out.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      g.drawImage(big, 0, 0, big.width, big.height, 0, 0, out.width, out.height);
      real.remove();
      return onTable(out, bw, bw);
    });
    lazyShot(row, 'pixel-clean · ว่าง', () => onTable(smallChess(cell, false), bw, bw));
    lazyShot(row, 'pixel-clean · กลางเกม', () => onTable(smallChess(cell, true), bw, bw));
    lazyShot(row, 'pixel-clean · กลางเกม · บีบแนวตั้ง 75% (วางราบตามมุมโต๊ะ)', () =>
      onTable(smallChess(cell, true), bw, bw, 0.75),
    );
    const strip = mk('div', '', '', v.body);
    strip.style.marginTop = '8px';
    lazyShot(
      strip,
      'ตัวหมากย่อ: เบี้ย ม้า บิชอป เรือ ราชินี ราชา (ฝ่ายน้ำเงินแถวบน ฝ่ายขาวแถวล่าง)',
      () => {
        const f = 20 / cell;
        const c = document.createElement('canvas');
        const kinds = ['p', 'n', 'b', 'r', 'q', 'k'] as const;
        const pw = Math.round(18 / f) + 2;
        const ph = Math.round(28 / f) + 2;
        c.width = pw * 6;
        c.height = ph * 2;
        const g = c.getContext('2d')!;
        const rows: [string, string][] = [
          ['blue', '#c9935f'],
          ['white', '#8c5632'],
        ];
        rows.forEach(([set, bgc], r) => {
          g.fillStyle = bgc;
          g.fillRect(0, r * ph, c.width, ph);
          kinds.forEach((k, i) => {
            const img = spriteImg(set as 'white' | 'blue', kindOf((set === 'white' ? k.toUpperCase() : k) as ChessSq));
            if (img) g.drawImage(downSprite(img, f), i * pw + 1, r * ph + 1);
          });
        });
        return c;
      },
      'transparent',
      8,
    );
  }
  for (const [game, build, nm] of [
    ['hos', smallHos, 'หมากฮอส'],
    ['xo', smallOx, 'โอเอ็กซ์'],
  ] as const) {
    const v = variant(
      grid,
      `${nm} · 3 ขนาด`,
      `${nm}: ฟังก์ชันวาดจริงของเกมที่ขนาดเล็ก ว่าง / กลางเกม`,
      'ขนาดกระดานกว้าง 34 / 42 / 50 px (ฮอส) และ 31 / 40 / 49 px (โอเอ็กซ์) ตัวหมากคือ <code>piece()</code> / <code>glyph()</code> ของจริง',
      false,
      `sec6-${game}`,
    );
    const row = mk('div', '', '', v.body);
    row.style.cssText = 'display:flex;gap:16px;flex-wrap:wrap;align-items:flex-end';
    const cells = game === 'hos' ? [4, 5, 6] : [11, 14, 17];
    for (const cell of cells)
      for (const live of [false, true])
        lazyShot(row, `${game === 'hos' ? 8 * cell + 2 : 3 * (cell - 1) + 1} px · ${live ? 'กลางเกม' : 'ว่าง'}`, () => {
          const b = build(cell, live);
          return onTable(b, b.width, b.width);
        });
  }
  // the room
  const r = variant(
    grid,
    'ห้อง · สเกลเกม',
    'สามกระดานบนโต๊ะ LimeZu ในห้องสเกลจริง พร้อมเก้าอี้ไม้ด้านหลังและสตูลด้านหน้า (ขนาด 50 px)',
    'ซ้าย: ไม่มีป๊อปอัป ดูว่าตัวหมากอ่านออกไหมที่สเกลนี้ · ขวา: ชี้โต๊ะหมากรุกจะมีป๊อปอัปขยายจากกระดานจริง (ทางเลือก)',
    false,
    'sec6-room',
  );
  const host2 = mk('div', '', '', r.body);
  loaded.then(() => {
    const mkAll = () => ({
      chess: onTable(smallChess(6, true), 50, 50),
      hos: onTable(smallHos(6, true), 50, 50),
      xo: onTable(smallOx(17, true), 49, 49),
    });
    boardRoom3(
      host2,
      mkAll(),
      'none',
      '<b>ขนาดบนแผนที่ (50 px):</b> โต๊ะ 64 x 72 px ≈ 4 x 5 ช่อง เท่าโต๊ะประชุม LimeZu (46x39) บวกนิดหน่อย',
    );
    boardRoom3(host2, mkAll(), 'hover', 'ป๊อปอัปไม่จำเป็นสำหรับการเห็นว่ากำลังเล่น แต่ยังช่วยอ่านตำแหน่งตัวหมากเล็ก ๆ ได้');
  });
}

// ================================================================ SECTION 7 (round 5): native-size table-wood, side chairs
/** table-wood at its own size: 46 x 39, top surface rows 1..32 (32 high), columns 1..44 (44 wide). */
const TBL = { w: 46, h: 39, top: 1, surfH: 32, left: 1, surfW: 44 };
/** chair-side-*: 13 x 21 facing right; cushion rows 8..16 (centre row 12). */
const CH = { w: 13, h: 21, seatCentre: 12 };
const SET_HEAD = 8;
const GAP = 1;
const SET_W = CH.w + GAP + TBL.w + GAP + CH.w;
const OFFS = {
  chairLeftX: 0,
  tableX: CH.w + GAP,
  chairRightX: CH.w + GAP + TBL.w + GAP,
  chairTop: 4,
  boardX: CH.w + GAP + 7,
};

/** A chess board 32 px wide (cell 4), no frame; pieces shrunk from the real sprites by factor f (lower f = bigger pieces). */
function chess32(f: number, live: boolean): HTMLCanvasElement {
  const cell = 4;
  const board = chessBoard();
  const spr = new Map<string, HTMLCanvasElement>();
  const get = (v: string) => {
    let s = spr.get(v);
    if (!s) {
      const img = spriteImg(v === v.toUpperCase() ? 'white' : 'blue', kindOf(v as ChessSq));
      s = img ? downSprite(img, f) : document.createElement('canvas');
      spr.set(v, s);
    }
    return s;
  };
  const maxH = live
    ? Math.max(...Object.values(Object.fromEntries(['p', 'n', 'b', 'r', 'q', 'k'].map((k) => [k, get(k).height]))))
    : 0;
  const lift = Math.max(0, maxH - cell);
  const cv = document.createElement('canvas');
  const put = setupArt(cv, 32, 32 + lift, 1);
  const rnd = rngOf(9);
  const P2: Put = (x, y, c) => put(x, y + lift, c);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) boardSquare(P2, c * cell, r * cell, cell, (r + c) % 2 === 1, rnd, {});
  if (live) {
    const g = cv.getContext('2d')!;
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const v = board[r * 8 + c]!;
        if (!v) continue;
        const s = get(v);
        g.drawImage(s, c * cell + Math.floor((cell - s.width) / 2), lift + r * cell + cell - s.height);
      }
  }
  return cv;
}
function hos32(live: boolean): HTMLCanvasElement {
  const cell = 4;
  const cv = document.createElement('canvas');
  const put = setupArt(cv, 32, 32, 1);
  const rnd = rngOf(9);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      boardSquare(put, c * cell, r * cell, cell, (r + c) % 2 === 1, rnd, {});
      const v = HOS_MID[r * 8 + c]!;
      if (live && v) {
        const s = piece(3, v === 1 || v === 3 ? CREAM : RED, false);
        const x = c * cell + Math.floor((cell - s.width) / 2);
        const y = r * cell + Math.floor((cell - s.height) / 2);
        blit(put, s, x, y, 'rgba(52,50,70,0.4)');
        if (v >= 3) put(c * cell + 1, y, '#ffd447');
      }
    }
  return cv;
}
function ox32(live: boolean): HTMLCanvasElement {
  const src = smallOx(11, live);
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 32;
  const g = cv.getContext('2d')!;
  g.fillStyle = OUTLINE;
  g.fillRect(0, 0, 32, 32);
  g.drawImage(src, 0, 0);
  return cv;
}

/** A sitter on a side chair, from the game's own character sprite (best effort). */
function sitterCanvas(): HTMLCanvasElement | null {
  try {
    const pid = Object.keys(A.PEOPLE)[0];
    return pid ? A.sprite(pid, 'right', 0, true) : null;
  } catch {
    return null;
  }
}

/** table-wood (native) + a side chair on each side + the board on the top. Returns the canvas and where things are. */
function chairSet(board: HTMLCanvasElement, sitter = false): HTMLCanvasElement {
  const lift = board.height - 32;
  const H = SET_HEAD + TBL.h;
  const c = document.createElement('canvas');
  c.width = SET_W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const table = DECOR_BY_ID.get('table-wood')!;
  const chair = DECOR_BY_ID.get('chair-side-dark')!;
  const cy = SET_HEAD + OFFS.chairTop + CH.h;
  // chairs first (they tuck behind the table edge), mirror-symmetric about the table's vertical axis
  if (ATLAS) {
    drawDecor(g, ATLAS, chair, OFFS.chairLeftX, cy, 0, false);
    drawDecor(g, ATLAS, chair, OFFS.chairRightX, cy, 0, true);
    drawDecor(g, ATLAS, table, OFFS.tableX, SET_HEAD + TBL.h, 0, false);
  }
  g.drawImage(board, OFFS.boardX, SET_HEAD + TBL.top - lift);
  if (sitter) {
    const s = sitterCanvas();
    if (s) g.drawImage(s, OFFS.chairLeftX + Math.floor((CH.w - s.width) / 2) + 1, cy - s.height + 3);
  }
  return c;
}

function sec7() {
  const grid = section(
    'ส่วน 4 (รอบ 5) · โต๊ะ LimeZu ขนาดจริง ไม่ยืด + เก้าอี้ข้างซ้ายขวา',
    'ใช้ <code>table-wood</code> 46x39 px ตามขนาดเดิมของ LimeZu หน้าโต๊ะ (พื้นที่วางของ) กว้าง 44 สูง 32 px จึงวางกระดานได้ 32x32 px (ช่อง 4 px) เก้าอี้ <code>chair-side-dark</code> 13x21 px วางซ้ายขวาหันเข้าโต๊ะ',
    [
      '<b>ตำแหน่งเป็นพิกเซล</b> (ในภาพรวมที่กว้าง 74 px): เก้าอี้ซ้ายที่ x=0 (หันขวา) · โต๊ะที่ x=14 (ช่องว่าง 1 px จากเก้าอี้) · เก้าอี้ขวาที่ x=14+46+1=61 กลับด้านจากตัวเดียวกัน (สมมาตรซ้ายขวาเป๊ะ) · กระดานที่ x=14+7=21 ห่างขอบหน้าโต๊ะ 6 px ทั้งสองข้าง (หน้าโต๊ะ x=1..44 กลาง 22.5 กระดาน 32 px x=7..38)',
      '<b>แนวตั้ง:</b> หน้าโต๊ะแถว 1..32 (สูง 32 px กลาง = แถว 16.5) เบาะเก้าอี้แถว 8..16 ของภาพเก้าอี้ (สูง 9 px กลาง = แถว 12) วางยอดเก้าอี้ที่แถว 4 ของโต๊ะ ทำให้กลางเบาะอยู่แถว 16 คลาดจากกลางหน้าโต๊ะ 0.5 px (หน้าโต๊ะสูงเลขคู่ เบาะสูงเลขคี่ จึงไม่มีตำแหน่งที่เท่ากันเป๊ะ) ทั้งสองเก้าอี้ใช้ระดับเดียวกันพอดี',
      '<b>ฟุตพรินต์:</b> 74 x 39 px = 5 x 3 ช่อง (โต๊ะ 46x39 + เก้าอี้ 13+1 ทั้งสองข้าง) ตัวหมากสูงเกินช่องยื่นขึ้นเหนือขอบหลังโต๊ะได้ไม่เกิน 3 px',
      '<b>หมากรุกที่ช่อง 4 px:</b> สไปรต์จริงสูง 28 px ย่อ 5 เท่าเหลือ 3x6 px จึงแยกได้แค่ "ตัวเตี้ย (เบี้ย)" กับ "ตัวสูง" ส่วนม้า เรือ บิชอป ราชินี ราชา แยกจากกันไม่ได้ชัดเจน ลองย่อ 4 เท่า (ตัว 4x7 px) ก็ดีขึ้นแต่ตัวแน่นทับกัน ตัวเลือกที่ดีที่สุดที่ทำได้ดูในรูป ถ้าต้องแยกชนิดชัดต้องใช้ป๊อปอัป',
    ],
  );
  const v = variant(
    grid,
    'หมากรุก 32 px',
    'หมากรุก: ย่อ 5 เท่า / ย่อ 4 เท่า (ตัวหมากใหญ่ขึ้นแต่ทับกัน)',
    'แถวบน ว่าง / กลางเกม ย่อ 5 เท่า · แถวล่าง ย่อ 4 เท่า และมีคนนั่งเก้าอี้ซ้าย (สไปรต์ตัวละครของเกม)',
    false,
    'sec7-chess',
  );
  const r1 = mk('div', '', '', v.body);
  r1.style.cssText = 'display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end';
  lazyShot(r1, 'ว่าง', () => chairSet(chess32(5, false)), '#b98a5a', 4);
  lazyShot(r1, 'กลางเกม · ย่อ 5 เท่า (ตัว 3x6)', () => chairSet(chess32(5, true)), '#b98a5a', 4);
  lazyShot(r1, 'กลางเกม · ย่อ 4 เท่า (ตัว 4x7) · มีคนนั่ง', () => chairSet(chess32(4, true), true), '#b98a5a', 4);
  lazyShot(r1, 'ซูม 10 เท่า: กลางเกม ย่อ 5 เท่า (เฉพาะกระดาน)', () => chess32(5, true), '#b98a5a', 10);
  lazyShot(r1, 'ซูม 10 เท่า: ย่อ 4 เท่า', () => chess32(4, true), '#b98a5a', 10);
  const v2 = variant(
    grid,
    'ฮอส + โอเอ็กซ์ 32 px',
    'หมากฮอส (ช่อง 4 px, เม็ด 3 px) และ โอเอ็กซ์ (ช่อง 11 px) ว่าง / กลางเกม',
    'วาดด้วยฟังก์ชันจริงของเกม (<code>boardSquare</code>, <code>piece()</code>, <code>woodCell</code>, <code>glyph()</code>) โอเอ็กซ์กว้าง 31 px เติมขอบ 1 px ให้เป็น 32 px กลางโต๊ะพอดี',
    false,
    'sec7-hosxo',
  );
  const r2 = mk('div', '', '', v2.body);
  r2.style.cssText = 'display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end';
  lazyShot(r2, 'หมากฮอส · ว่าง', () => chairSet(hos32(false)), '#b98a5a', 4);
  lazyShot(r2, 'หมากฮอส · กลางเกม', () => chairSet(hos32(true)), '#b98a5a', 4);
  lazyShot(r2, 'โอเอ็กซ์ · ว่าง', () => chairSet(ox32(false)), '#b98a5a', 4);
  lazyShot(r2, 'โอเอ็กซ์ · กลางเกม', () => chairSet(ox32(true), true), '#b98a5a', 4);
  // centring check at 6x, with guides
  const v3 = variant(
    grid,
    'ตรวจกึ่งกลาง ×6',
    'เส้นแนวนอนสีแดง = กลางหน้าโต๊ะ (แถว 16.5) · เส้นฟ้า = กลางเบาะเก้าอี้ (แถว 16) · เส้นแนวตั้งเขียว = แกนกลางโต๊ะ',
    'ซ้ายและขวามีช่องว่าง 1 px เท่ากัน ระดับเบาะเท่ากัน',
    false,
    'sec7-centre',
  );
  const r3 = mk('div', '', '', v3.body);
  loaded.then(() => {
    const set = chairSet(chess32(5, false));
    const Z = 6;
    const c = mk('canvas', 'px4', '', r3);
    c.width = SET_W * Z;
    c.height = set.height * Z;
    const g = c.getContext('2d')!;
    g.fillStyle = '#b98a5a';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = false;
    g.drawImage(set, 0, 0, c.width, c.height);
    const line = (x0: number, y0: number, x1: number, y1: number, col: string) => {
      g.strokeStyle = col;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
    line(0, (SET_HEAD + 16.5) * Z, c.width, (SET_HEAD + 16.5) * Z, '#ff3b30');
    line(
      0,
      (SET_HEAD + OFFS.chairTop + CH.seatCentre) * Z,
      c.width,
      (SET_HEAD + OFFS.chairTop + CH.seatCentre) * Z,
      '#3b82ff',
    );
    line((OFFS.tableX + TBL.w / 2) * Z, 0, (OFFS.tableX + TBL.w / 2) * Z, c.height, '#22c55e');
  });
  // the room
  const r = variant(
    grid,
    'ห้อง · สเกลเกม',
    'สามโต๊ะเคียงกันในห้อง มีคนนั่งเก้าอี้ซ้ายของโต๊ะหมากรุก',
    'ภาพจริงที่สเกลเกม ลองเอาเมาส์ชี้โต๊ะหมากรุกจะมีป๊อปอัปของจริง (ทางเลือก)',
    false,
    'sec7-room',
  );
  const host = mk('div', '', '', r.body);
  loaded.then(() => {
    const W = 250;
    const H = 116;
    const sc = makeScene([], W, H);
    sc.paint = (g) => roomPaint(g, W, H);
    const sets: [G3, HTMLCanvasElement][] = [
      ['chess', chairSet(chess32(5, true), true)],
      ['hos', chairSet(hos32(true))],
      ['xo', chairSet(ox32(true))],
    ];
    sets.forEach(([k, cv], i) => {
      sc.pieces.push({ id: nextId++, item: '', x: 2 + i * 82, y: 100, custom: { cv, floor: false, name: GNAME[k] } });
    });
    sc.pieces.push({ id: nextId++, item: 'clock', x: 118, y: 44 });
    host.append(sc.root);
    sc.draw();
  });
}

sec1();
sec3();
sec2();
sec4();
sec5();
sec6();
sec7();
document.title = 'Decor tools pilot';
void DECOR_CREDIT;
