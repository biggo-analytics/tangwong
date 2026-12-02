// Local mock-up of a locked private room's doorway (room-lock-pilot.html). Nothing here is wired into the game.
// The room, wall and doorway are painted by the game's own code (world/layout.ts paintPlots) from a real layout; the door
// is the catalog's door-wood piece. Three ways to show "locked": a door with a padlock, a plain door, a rope barrier.
import { derive, type Layout, prefabById, prefabDoors, prefabPieces, TILE, toggleDoor } from '@tangwong/protocol';
import { floorStyle, loadRooms, paintPlots, wallStyle } from '../world/layout';
import * as A from './art.js';
import { DECOR_BY_ID, decorPic, loadDecor } from './decor';

const S = 3;
// the room (62,1) 10 x 8 tiles on a plot at x 60; a hand-made door in its north wall (the ประตู tool, 2 tiles)
const layout: Layout = {
  ver: 1,
  land: [{ id: 1, x: 60, y: 0, w: 14, h: 12 }],
  rooms: [
    {
      id: 1,
      x: 62,
      y: 2,
      w: 10,
      h: 8,
      name: 'ห้องส่วนตัว 1',
      floor: 1,
      wall: 2,
      priv: true,
      owner: 'u1',
      ownerName: 'Kitty',
      locked: true,
    },
  ],
  corridors: [],
};
const tog = toggleDoor(layout, 66, 2);
if (tog.ok && tog.action === 'add') layout.doors = [{ id: 1, ...tog.rect }];
const DOOR = layout.doors?.[0] ?? { x: 66, y: 2, w: 2, h: 2 };

const CROP = { x: 62 * TILE, y: 0, w: 160, h: 96 };
const mk = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
};

let base: HTMLCanvasElement; // the painted plot
let baseClosed: HTMLCanvasElement; // the same plot painted as if the doorway did not exist (one continuous wall)
let decorImg: HTMLImageElement;
let animDoor: HTMLImageElement; // LimeZu animated_door_1 (frames 16 x 32; frame 0 is the closed door)
let condoDoor: HTMLImageElement; // LimeZu animated_door_condominium_2 (14 frames of 48 x 32, door at x13-34; frame 0 = door-wood closed, 7 = open)
let roomsImg: HTMLImageElement | null = null;
let trapDoor: HTMLImageElement; // LimeZu animated_trapdoor_1 (frames 16 x 16, seen from above; frame 0 is closed)

type Variant = 'a' | 'b' | 'c' | 'f1' | 'f2' | 'f3';
const PADLOCK = ['..ggg..', '.g...g.', '.g...g.', 'ooooooo', 'oyyyyyo', 'oyyoyyo', 'oyyoyyo', 'oyyyyyo', 'ooooooo'];
const PAL: Record<string, string> = { o: '#3a3a50', y: '#e8b03a', g: '#8a8fa8' };
function padlock(g: CanvasRenderingContext2D, x: number, y: number) {
  PADLOCK.forEach((row, yy) => {
    for (let xx = 0; xx < row.length; xx++) {
      const ch = row[xx]!;
      if (ch === '.') continue;
      g.fillStyle = PAL[ch]!;
      g.fillRect(x + xx, y + yy, 1, 1);
    }
  });
}

/** The doorway as the game paints it, plus what each variant adds when locked. */
function drawDoorway(g: CanvasRenderingContext2D, v: Variant, locked: boolean, visitor: boolean) {
  g.drawImage(base, CROP.x - 60 * TILE, CROP.y, CROP.w, CROP.h, 0, 0, CROP.w, CROP.h);
  const dx = DOOR.x * TILE - CROP.x;
  const dy = DOOR.y * TILE;
  const dw = DOOR.w * TILE;
  const dh = DOOR.h * TILE;
  if (locked && (v === 'f1' || v === 'f2' || v === 'f3')) {
    // the wall run is painted again by the game's own painter as if there were no doorway: one continuous wall with its
    // white cap unbroken and no end caps or outlines at the old doorway edges; the door is set into it
    g.drawImage(baseClosed, CROP.x - 60 * TILE, CROP.y, CROP.w, CROP.h, 0, 0, CROP.w, CROP.h);
    if (v === 'f1') {
      // a double door: two leaves of animated_door_1 (16 x 32 with a clear pixel on each side, so 14 wide), the left one
      // from the doorway's left edge, the right one (mirrored) to its right edge; the 4 px between them are wall
      g.drawImage(animDoor, 0, 0, 16, 32, dx - 1, dy, 16, 32);
      g.save();
      g.translate(dx + 17 + 16, dy);
      g.scale(-1, 1);
      g.drawImage(animDoor, 0, 0, 16, 32, 0, 0, 16, 32);
      g.restore();
    } else if (v === 'f2') {
      const d = decorPic(DECOR_BY_ID.get('door-wood')!, 0);
      // the door's lintel rows (0-5) are left out so its top is where the wall's white cap ends (wall row 6), its bottom the wall's
      g.drawImage(decorImg, d.x, d.y + 6, d.w, d.h - 6, dx + Math.floor((dw - d.w) / 2), dy + 6, d.w, d.h - 6);
    } else g.drawImage(animDoor, 0, 0, 16, 32, dx + 8, dy, 16, 32);
  } else if (locked && v !== 'c') {
    const d = decorPic(DECOR_BY_ID.get('door-wood')!, 0);
    const x = dx + Math.floor((dw - d.w) / 2);
    g.drawImage(decorImg, d.x, d.y, d.w, d.h, x, dy + dh - d.h, d.w, d.h);
    if (v === 'a') padlock(g, x + Math.floor(d.w / 2) - 3, dy + 11);
  }
  if (locked && v === 'c') {
    // a rope across the doorway between two posts, the padlock hanging from the middle
    g.fillStyle = '#6b4a2a';
    g.fillRect(dx - 1, dy + 20, 2, 12);
    g.fillRect(dx + dw - 1, dy + 20, 2, 12);
    g.fillStyle = '#2b2418';
    g.fillRect(dx - 1, dy + 19, 2, 1);
    g.fillRect(dx + dw - 1, dy + 19, 2, 1);
    g.fillStyle = '#d64541';
    for (let x = dx + 1; x < dx + dw - 1; x++) {
      const t = (x - dx - 1) / (dw - 3);
      const sag = Math.round(4 * Math.sin(Math.PI * t));
      g.fillRect(x, dy + 21 + sag, 1, 2);
    }
    padlock(g, dx + Math.floor(dw / 2) - 3, dy + 25);
  }
  if (visitor) {
    const pid = Object.keys(A.PEOPLE)[0]!;
    const spr = A.sprite(pid, 'down', 0, false);
    g.drawImage(spr, dx + Math.floor(dw / 2) - 9, 28 - spr.height + 2);
  }
}

const LOCK_ICON =
  '<svg viewBox="0 0 24 24"><path d="M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const UNLOCK_ICON =
  '<svg viewBox="0 0 24 24"><path d="M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/></svg>';
const KNOCK_ICON =
  '<svg viewBox="0 0 24 24"><path d="M6 20V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15M3 20h18"/><circle cx="14.5" cy="12.5" r=".7"/></svg>';

function stage(v: Variant, locked: boolean, visitor = false): HTMLElement {
  const st = document.createElement('div');
  st.className = 'stage';
  st.style.width = `${CROP.w * S + 4}px`;
  st.style.height = `${CROP.h * S + 4}px`;
  const small = mk(CROP.w, CROP.h);
  drawDoorway(small.g, v, locked, visitor);
  const big = mk(CROP.w * S, CROP.h * S);
  big.g.drawImage(small.c, 0, 0, big.c.width, big.c.height);
  st.append(big.c);
  // the plate hangs on the wall just right of the opening, a red lock when locked and a green open one when not
  const plate = document.createElement('div');
  plate.className = `plate ${locked ? 'locked' : 'open'}`;
  plate.innerHTML = `${locked ? LOCK_ICON : UNLOCK_ICON}ห้องของKitty`;
  plate.style.left = `${((DOOR.x + DOOR.w) * TILE + 4 - CROP.x) * S}px`;
  plate.style.top = `${(DOOR.y * TILE + TILE / 2) * S}px`;
  st.append(plate);
  if (!visitor) return st;
  const wrap = document.createElement('div');
  wrap.append(st);
  {
    const card = document.createElement('div');
    card.className = 'rcard';
    card.innerHTML = `<div class="rc-line"><span class="rc-lock">${LOCK_ICON}</span><b>ห้องของKittyล็อกอยู่</b></div>
      <small class="rc-note">เคาะประตูให้Kittyรู้ ถ้าสะดวกจะเปิดให้</small>
      <div class="rc-btns"><span class="btn primary">${KNOCK_ICON}เคาะประตู</span><span class="btn">ไว้ทีหลัง</span></div>`;
    wrap.append(card);
  }
  return wrap;
}

const VARIANTS: { v: Variant; title: string; note: string }[] = [
  {
    v: 'a',
    title: 'ก. ล็อกแล้วประตูปิดเอง พร้อมแม่กุญแจพิกเซลบนบานประตู',
    note: 'ตอนปลดล็อกบานประตูหายไป กลับเป็นช่องว่างเหมือนเดิม · ป้ายชื่อเป็นกุญแจแดงเหมือนเดิม',
  },
  {
    v: 'b',
    title: 'ข. ล็อกแล้วประตูปิดเอง ไม่มีแม่กุญแจบนบาน',
    note: 'กุญแจแสดงที่ป้ายชื่ออย่างเดียว เหมือนที่เป็นอยู่ · บานประตูปิดคือสัญญาณเดียวที่เพิ่มเข้ามา',
  },
  {
    v: 'c',
    title: 'ค. ไม่มีประตู แต่ขึงเชือกแดงบางๆ ขวางช่องประตู พร้อมแม่กุญแจ',
    note: 'ยังมองทะลุเข้าห้องได้เหมือนเดิม แต่เห็นชัดว่าห้ามเข้า · ตอนปลดล็อกเชือกหายไป',
  },
];

const FIT: { v: Variant; title: string; note: string }[] = [
  {
    v: 'f1',
    title: 'ข-1. ประตูคู่ สองบาน ฝังในผนังต่อเนื่อง',
    note: 'ตอนล็อก ผนังแถวนี้ถูกวาดใหม่ด้วยโค้ดวาดผนังของเกมเหมือนไม่มีช่องประตู: แถบหมวกสีขาวต่อเนื่อง ไม่มีขอบปลายผนังและเส้นตั้งที่ขอบช่องเดิม · ประตูคู่ animated_door_1 ของ LimeZu บานละ 16 x 32 (บานขวากลับด้าน) ขอบล่างตรงขอบล่างผนัง เหลือผนัง 4 พิกเซลคั่นกลาง · พิกเซลทั้งหมดเป็นของ LimeZu',
  },
  {
    v: 'f2',
    title: 'ข-2. door-wood ตรงกลาง ฝังในผนังต่อเนื่อง',
    note: 'ผนังต่อเนื่องเหมือนไม่มีช่องประตู (วาดใหม่ด้วยโค้ดผนังของเกม) · door-wood (22 x 32) ตัดแถวหัววงกบ 6 แถวบนออก ขอบบนเริ่มใต้แถบหมวกสีขาว ขอบล่างตรงขอบล่างผนัง · พิกเซลทั้งหมดเป็นของ LimeZu',
  },
  {
    v: 'f3',
    title: 'ข-3. ประตูบานเดียวแคบ (16 พิกเซล) ฝังในผนังต่อเนื่อง',
    note: 'ผนังต่อเนื่องเหมือนไม่มีช่องประตู · animated_door_1 บานเดียว 16 x 32 ตรงกลาง ขอบล่างตรงขอบล่างผนัง · พิกเซลทั้งหมดเป็นของ LimeZu',
  },
];

// ---------- live lock / unlock demos (ข-2: door-wood, lintel cropped, in a continuous wall) ----------
type Mode = 'a' | 'b' | 'c';
const DUR: Record<Mode, number> = { a: 0, b: 250, c: 260 };
/** c: the wall filler first (the first 60 ms), then the door's width in whole pixels, 4 steps of 50 ms, from the hinge. */
const DOOR_W = [4, 9, 15, 22];
const DOOR_LINTEL = 6;
/** One doorway scene: the plot painted with and without the doorway, the doorway (tiles) and the window shown (map px). */
interface Scene {
  base: HTMLCanvasElement;
  closed: HTMLCanvasElement;
  plotX: number;
  door: { x: number; y: number; w: number; h: number };
  crop: { x: number; y: number; w: number; h: number };
}
let SC0: Scene;
let SCK: Scene;
function drawDoorWood(g: CanvasRenderingContext2D, width: number | undefined, sc: Scene) {
  const d = decorPic(DECOR_BY_ID.get('door-wood')!, 0);
  const dx = sc.door.x * TILE - sc.crop.x;
  const bottom = (sc.door.y + sc.door.h) * TILE - sc.crop.y; // the wall's bottom edge
  const hinge = dx + Math.floor((sc.door.w * TILE - d.w) / 2);
  g.drawImage(
    decorImg,
    d.x,
    d.y + DOOR_LINTEL,
    d.w,
    d.h - DOOR_LINTEL,
    hinge,
    bottom - (d.h - DOOR_LINTEL),
    width ?? d.w,
    d.h - DOOR_LINTEL,
  );
}
/** The doorway at lock progress p (0 = open doorway, 1 = locked, door set in the continuous wall) for a style of change. */
function frameAt(mode: Mode, p: number, sc: Scene = SC0): HTMLCanvasElement {
  const { c, g } = mk(sc.crop.w, sc.crop.h);
  const put = (gg: CanvasRenderingContext2D, src: HTMLCanvasElement) =>
    gg.drawImage(src, sc.crop.x - sc.plotX, sc.crop.y, sc.crop.w, sc.crop.h, 0, 0, sc.crop.w, sc.crop.h);
  put(g, sc.base);
  if (p <= 0) return c;
  if (mode === 'a') {
    put(g, sc.closed);
    drawDoorWood(g, undefined, sc);
  } else if (mode === 'b') {
    const layer = mk(sc.crop.w, sc.crop.h);
    put(layer.g, sc.closed);
    drawDoorWood(layer.g, undefined, sc);
    g.globalAlpha = p;
    g.drawImage(layer.c, 0, 0);
    g.globalAlpha = 1;
  } else {
    put(g, sc.closed);
    const q = (p - 0.23) / 0.77;
    if (q > 0) drawDoorWood(g, DOOR_W[Math.min(3, Math.ceil(q * 4) - 1)], sc);
  }
  return c;
}
const LABELS: Record<Mode, { title: string; note: string }> = {
  a: { title: 'ก. ทันที', note: 'ผนังต่อเนื่องและประตูปรากฏทันทีตอนล็อก หายทันทีตอนปลดล็อก' },
  b: {
    title: 'ข. จางเข้า',
    note: 'ผนังและประตูจางเข้า 250 มิลลิวินาทีตอนล็อก จางออกตอนปลดล็อก (ใช้ค่าความโปร่งใสบนพิกเซลเดิม ไม่ขยายหรือเบลอ)',
  },
  c: {
    title: 'ค. บานปิด',
    note: 'ผนังต่อเนื่องขึ้นก่อน 60 มิลลิวินาที แล้วบานประตูกว้าง 4 → 9 → 15 → 22 พิกเซล ขั้นละ 50 มิลลิวินาที (รวม 260) ยึดด้านบานพับซ้าย ตอนปลดล็อกเล่นย้อนกลับ',
  },
};
interface Demo {
  sc: Scene;
  stage: HTMLElement;
  mode: Mode;
  locked: boolean;
  t0: number;
  pauseUntil: number;
  cv: HTMLCanvasElement;
  plate: HTMLElement;
  state: HTMLElement;
}
const demos: Demo[] = [];
function progress(d: Demo, now: number): number {
  const dur = DUR[d.mode];
  const f = dur === 0 ? 1 : Math.min(1, (now - d.t0) / dur);
  return d.locked ? f : 1 - f;
}
function setPlate(plate: HTMLElement, locked: boolean) {
  plate.className = `plate ${locked ? 'locked' : 'open'}`;
  plate.innerHTML = `${locked ? LOCK_ICON : UNLOCK_ICON}ห้องของKitty`;
}
function makeDemo(mode: Mode, sc: Scene = SC0): HTMLElement {
  const box = document.createElement('div');
  box.className = 'box';
  box.dataset.demo = mode;
  box.innerHTML = `<b>${LABELS[mode].title}</b>`;
  const st = document.createElement('div');
  st.className = 'stage';
  st.style.width = `${sc.crop.w * S + 4}px`;
  st.style.height = `${sc.crop.h * S + 4}px`;
  const cv = mk(sc.crop.w * S, sc.crop.h * S).c;
  st.append(cv);
  const plate = document.createElement('div');
  plate.style.left = `${((sc.door.x + sc.door.w) * TILE + 4 - sc.crop.x) * S}px`;
  plate.style.top = `${(sc.door.y * TILE + TILE / 2 - sc.crop.y) * S}px`;
  setPlate(plate, false);
  st.append(plate);
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;align-items:center;gap:10px;margin-top:8px';
  const btn = document.createElement('button');
  btn.className = 'btn primary';
  btn.style.flex = 'none';
  btn.style.cursor = 'pointer';
  btn.textContent = 'ล็อก / ปลดล็อก';
  const state = document.createElement('span');
  state.className = 'cap';
  state.style.margin = '0';
  bar.append(btn, state);
  const note = document.createElement('p');
  note.className = 'cap';
  note.textContent = LABELS[mode].note;
  box.append(st, bar, note);
  const demo: Demo = { sc, stage: st, mode, locked: false, t0: -1e9, pauseUntil: 0, cv, plate, state };
  const toggle = (auto: boolean) => {
    demo.locked = !demo.locked;
    demo.t0 = performance.now();
    if (!auto) demo.pauseUntil = demo.t0 + 6000;
    setPlate(plate, demo.locked);
  };
  btn.addEventListener('click', () => toggle(false));
  (demo as Demo & { toggle?: (a: boolean) => void }).toggle = toggle;
  demos.push(demo);
  return box;
}
function loop(now: number) {
  for (const d of demos) {
    const hold = d.locked ? 1800 : 1500;
    if (now >= d.pauseUntil && now - d.t0 > DUR[d.mode] + hold)
      (d as Demo & { toggle: (a: boolean) => void }).toggle(true);
    const p = progress(d, now);
    const g = d.cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, d.cv.width, d.cv.height);
    g.drawImage(frameAt(d.mode, p, d.sc), 0, 0, d.cv.width, d.cv.height);
    d.state.textContent = d.locked ? 'สถานะ: ล็อก' : 'สถานะ: ไม่ล็อก';
  }
  requestAnimationFrame(loop);
}
/** A strip of frames of one demo (lock then unlock), for the pictures: the doorway cropped at x3, with the time of each. */
function strip(mode: Mode): string {
  const times = [0, 40, 90, 140, 190, 260];
  const fw = 80;
  const fh = 56;
  const { c, g } = mk(fw * S * times.length, (fh * S + 22) * 2);
  g.font = '600 15px Anuphan, sans-serif';
  for (const [row, locking] of [true, false].entries()) {
    times.forEach((t, i) => {
      const dur = DUR[mode];
      const f = dur === 0 ? (t > 0 ? 1 : 0) : Math.min(1, t / dur);
      const p = locking ? f : 1 - f;
      const fr = frameAt(mode, p);
      const y0 = row * (fh * S + 22);
      g.drawImage(fr, 24, 20, fw, fh, i * fw * S, y0 + 22, fw * S, fh * S);
      g.fillStyle = '#2b2418';
      g.fillRect(i * fw * S, y0, fw * S, 22);
      g.fillStyle = '#fff';
      g.fillText(`${locking ? 'ล็อก' : 'ปลดล็อก'} ${t} ms`, i * fw * S + 8, y0 + 16);
    });
  }
  return c.toDataURL('image/png');
}
(window as unknown as { __strip: (m: Mode) => string }).__strip = strip;

// ---------- Kitty's own room: the private-work prefab (cream wall, gold-wood floor), doorway in the bottom wall ----------
const KX = 62;
const KY = 1;
const KPLOT = 60;
function buildKitty(rooms: HTMLImageElement | null): Scene {
  const pf = prefabById('private-work')!;
  const layoutK: Layout = {
    ver: 1,
    land: [{ id: 1, x: KPLOT, y: 0, w: 16, h: 16 }],
    rooms: [
      {
        id: 1,
        x: KX,
        y: KY,
        w: pf.w,
        h: pf.h,
        name: pf.name,
        floor: pf.floor,
        wall: pf.wall,
        priv: true,
        owner: 'u1',
        ownerName: 'Kitty',
        locked: true,
      },
    ],
    corridors: [],
    doors: prefabDoors(pf, KX, KY).map((d, i) => ({ id: i + 1, ...d })),
  };
  const door = prefabDoors(pf, KX, KY)[0]!;
  const closedLayout: Layout = { ...layoutK, doors: [] };
  const paint = (l: Layout) => {
    const cv = paintPlots(l, derive(l), rooms)[0]!.cv;
    const g = cv.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0); // paintPlots leaves the plot's own offset on the context
    g.imageSmoothingEnabled = false;
    // the floor outside the bottom doorway (the room's own floor style, 4 tiles wide, 3 deep)
    if (rooms) {
      const f = floorStyle(pf.floor);
      for (let ty = door.y + 1; ty <= door.y + 3; ty++)
        for (let tx = door.x - 1; tx < door.x + door.w + 1; tx++)
          g.drawImage(rooms, f.x + 16, f.y + 16, TILE, TILE, (tx - KPLOT) * TILE, ty * TILE, TILE, TILE);
    }
    // the prefab's furniture: rugs first, then the rest by their bottom edge
    const list = prefabPieces(pf, KX, KY).sort((a, b) => {
      const fa = DECOR_BY_ID.get(a.item)?.kind === 'floor' ? 0 : 1;
      const fb = DECOR_BY_ID.get(b.item)?.kind === 'floor' ? 0 : 1;
      return fa - fb || a.y - b.y;
    });
    for (const q of list) {
      const d = DECOR_BY_ID.get(q.item);
      if (!d) continue;
      const pic = decorPic(d, q.turn);
      g.drawImage(decorImg, pic.x, pic.y, pic.w, pic.h, q.x - KPLOT * TILE, q.y - pic.h, pic.w, pic.h);
    }
    return cv;
  };
  return {
    base: paint(layoutK),
    closed: paint(closedLayout),
    plotX: KPLOT * TILE,
    door,
    crop: { x: KX * TILE, y: 6 * TILE, w: pf.w * TILE, h: 7 * TILE },
  };
}
const KEY_ICON =
  '<svg viewBox="0 0 24 24"><path d="M12 15a4 4 0 1 1-8 0a4 4 0 1 1 8 0z"/><path d="M11 12l8-8M16 7l3 3"/></svg>';
/** A still of the Kitty scene: unlocked / locked (door set in the wall) / vacant (the plate the game shows now). */
function kittyStill(state: 'vacant' | 'open' | 'locked'): HTMLElement {
  const sc = SCK;
  const st = document.createElement('div');
  st.className = 'stage';
  st.style.width = `${sc.crop.w * S + 4}px`;
  st.style.height = `${sc.crop.h * S + 4}px`;
  const cv = mk(sc.crop.w * S, sc.crop.h * S).c;
  cv.getContext('2d')!.drawImage(frameAt('a', state === 'locked' ? 1 : 0, sc), 0, 0, cv.width, cv.height);
  st.append(cv);
  const plate = document.createElement('div');
  plate.style.left = `${((sc.door.x + sc.door.w) * TILE + 4 - sc.crop.x) * S}px`;
  plate.style.top = `${(sc.door.y * TILE + TILE / 2 - sc.crop.y) * S}px`;
  if (state === 'vacant') {
    plate.className = 'plate vacant';
    plate.innerHTML = `${KEY_ICON}ว่าง · ให้จอง`;
  } else setPlate(plate, state === 'locked');
  st.append(plate);
  return st;
}
function kittySection(): HTMLElement {
  const sec = document.createElement('section');
  sec.dataset.variant = 'kitty';
  sec.innerHTML =
    '<h2>ห้องของ Kitty (ห้องส่วนตัวแบบทำงาน ผนังครีม พื้นไม้ทอง) · ข-2 ตอนล็อก/ปลดล็อก</h2><p class="sub">ห้อง private-work จริงของเกม ประตูอยู่ผนังล่าง ป้ายอยู่ผนังด้านขวาของช่องประตู · ผนังล่างสูง 1 ช่อง (16 พิกเซล) บางกว่าผนังบน (32) ส่วน door-wood สูง 32 (26 หลังตัดวงกบ) จึงสูงกว่าผนัง 10 พิกเซล บานประตูโผล่เหนือผนังเข้ามาในห้อง ขอบล่างตรงขอบล่างผนัง</p>';
  const still = document.createElement('div');
  still.className = 'row';
  for (const [label, state] of [
    ['ตอนนี้ (ห้องว่าง ยังไม่มีเจ้าของ)', 'vacant'],
    ['ไม่ล็อก (ช่องประตูเปิด)', 'open'],
    ['ล็อก ข-2: door-wood ในผนังต่อเนื่อง', 'locked'],
  ] as const) {
    const box = document.createElement('div');
    box.className = 'box';
    box.innerHTML = `<b>${label}</b>`;
    box.append(kittyStill(state));
    still.append(box);
  }
  sec.append(still);
  const demoRow = document.createElement('div');
  demoRow.className = 'row';
  demoRow.style.marginTop = '14px';
  for (const m of ['a', 'b', 'c'] as const) demoRow.append(makeDemo(m, SCK));
  sec.append(demoRow);
  sec.append(southRow());
  return sec;
}

/** Comparison row (investigation): what a door in the 16 px south wall can be. Each box: x3 view, then the doorway at x6. */
function southRow(): HTMLElement {
  const sc = SCK;
  const wrap = document.createElement('div');
  wrap.dataset.south = '1';
  wrap.style.marginTop = '14px';
  wrap.innerHTML =
    '<h2>ประตูในผนังล่าง 16 พิกเซล เทียบกับของ LimeZu</h2><p class="sub">ผนังล่างหนา 16 (ขอบบน + แถบหมวก 4 + ผนัง + ขอบล่าง) · ซ้าย: x3 ทั้งช่องประตู · ขวา: x6 เฉพาะช่องประตู</p>';
  const row = document.createElement('div');
  row.className = 'row';
  const bottom = (sc.door.y + sc.door.h) * TILE; // wall bottom edge, map px
  const dx = sc.door.x * TILE;
  const dw = sc.door.w * TILE;
  const pad = 16;
  const top = bottom - 48;
  const view = { x: dx - pad, y: top, w: dw + pad * 2, h: 64 };
  const doorWood = decorPic(DECOR_BY_ID.get('door-wood')!, 0);
  const mat = decorPic(DECOR_BY_ID.get('doormat-beige')!, 0);
  type Draw = (g: CanvasRenderingContext2D) => void;
  const hinge = (w: number) => dx + Math.floor((dw - w) / 2) - view.x;
  const items: { title: string; open?: boolean; draw: Draw; note: string }[] = [
    {
      title: '(ก) ตอนนี้ door-wood ตัดวงกบ 6 แถว',
      draw: (g) => {
        g.drawImage(
          decorImg,
          doorWood.x,
          doorWood.y + 6,
          doorWood.w,
          doorWood.h - 6,
          hinge(doorWood.w),
          bottom - view.y - 26,
          doorWood.w,
          26,
        );
      },
      note: 'สูง 26 · ผนัง 16 · โผล่เหนือผนัง 10',
    },
    {
      title: '(ข) door-wood เต็มบาน 22 x 32',
      draw: (g) => {
        g.drawImage(
          decorImg,
          doorWood.x,
          doorWood.y,
          doorWood.w,
          doorWood.h,
          hinge(doorWood.w),
          bottom - view.y - 32,
          doorWood.w,
          32,
        );
      },
      note: 'สูง 32 · วงกบบน 6 แถวกว้างกว่าบาน (โผล่เหนือผนัง 16)',
    },
    {
      title: '(ค1) animated_door_1 เฟรม 0 (14 x 21)',
      draw: (g) => {
        g.drawImage(animDoor, 0, 0, 16, 32, hinge(16), bottom - view.y - 32, 16, 32);
      },
      note: 'Modern_Interiors/3_Animated_objects/16x16/spritesheets/animated_door_1.png · เฟรม (0,0,16,32) ส่วนที่มีสี x1-15 y11-32 · สูง 21',
    },
    {
      title: '(ค2) animated_trapdoor_1 เฟรม 0 สองช่อง (16 x 16 มองจากด้านบน)',
      draw: (g) => {
        for (let i = 0; i < 2; i++)
          g.drawImage(trapDoor, 0, 0, 16, 16, dx - view.x + i * 16, bottom - view.y - 16, 16, 16);
      },
      note: '.../animated_trapdoor_1.png · เฟรม (0,0,16,16) สองชิ้นเต็มช่อง · สูง 16 = ผนังพอดี แต่หน้าตาเป็นฝาช่องพื้น ไม่ใช่ประตู',
    },
    {
      title: '(ค3) ช่องเปิด + doormat-beige (แบบตัวอย่างของ LimeZu)',
      open: true,
      draw: (g) => {
        g.drawImage(decorImg, mat.x, mat.y, mat.w, mat.h, hinge(mat.w), bottom - view.y - mat.h + 4, mat.w, mat.h);
      },
      note: 'decor.json doormat-beige 29 x 15 · ในแผนผังตัวอย่าง (Condominium) ผนังล่างเป็นช่องเปิด+พรมเช็ดเท้า ไม่มีบานประตู',
    },
  ];
  for (const it of items) {
    const { c, g } = mk(view.w, view.h);
    const src = it.open ? sc.base : sc.closed;
    g.drawImage(src, view.x - sc.plotX, view.y, view.w, view.h, 0, 0, view.w, view.h);
    it.draw(g);
    const box = document.createElement('div');
    box.className = 'box';
    box.innerHTML = `<b>${it.title}</b>`;
    const pair = document.createElement('div');
    pair.style.cssText = 'display:flex;gap:8px;align-items:flex-start';
    for (const [k, crop] of [
      [3, { x: 0, y: 0, w: view.w, h: view.h }],
      [6, { x: 8, y: 0, w: view.w - 16, h: 52 }],
    ] as const) {
      const big = mk(crop.w * k, crop.h * k);
      big.g.drawImage(c, crop.x, crop.y, crop.w, crop.h, 0, 0, big.c.width, big.c.height);
      big.c.style.cssText = 'display:block;image-rendering:pixelated;border:2px solid var(--ink);border-radius:8px';
      pair.append(big.c);
    }
    const cap = document.createElement('p');
    cap.className = 'cap';
    cap.textContent = it.note;
    box.append(pair, cap);
    row.append(box);
  }
  wrap.append(row);
  return wrap;
}

// ---------- doors that hang OUTWARD: the room's thin south wall stays, the door/face goes down into the corridor ----------
const OUT_CROP = { x: KX * TILE, y: 7 * TILE, w: 11 * TILE, h: 9 * TILE }; // tiles 62..72 across, 7..15 down
/** One panel of ง1 / ง2: state 'open' | 'locked', visitor adds the person and the knock card. */
function outPanel(kind: 'd1' | 'd2', state: 'open' | 'locked', visitor: boolean): HTMLElement {
  const sc = SCK;
  const { c, g } = mk(OUT_CROP.w, OUT_CROP.h);
  const put = (src: HTMLCanvasElement) =>
    g.drawImage(src, OUT_CROP.x - sc.plotX, OUT_CROP.y, OUT_CROP.w, OUT_CROP.h, 0, 0, OUT_CROP.w, OUT_CROP.h);
  const wallTop = sc.door.y * TILE - OUT_CROP.y; // top cap line of the south wall band
  const wallBottom = wallTop + TILE;
  const dx = sc.door.x * TILE - OUT_CROP.x;
  const dw = sc.door.w * TILE;
  const d = decorPic(DECOR_BY_ID.get('door-wood')!, 0);
  const mat = decorPic(DECOR_BY_ID.get('doormat-beige')!, 0);
  const locked = state === 'locked';
  put(locked ? sc.closed : sc.base);
  let doorTop = wallTop;
  if (kind === 'd2' && roomsImg) {
    // the outside face: two rows (cap + face, like the game's north wall n0/n1) right under the band, the whole south run
    const st = wallStyle(0);
    const x0 = KX;
    const x1 = KX + 10; // the room is 11 tiles wide
    const door0 = sc.door.x;
    const door1 = sc.door.x + sc.door.w - 1;
    const END = { L: 0, M: 16, R: 32, S: 48 } as const;
    for (let tx = x0; tx <= x1; tx++) {
      const inGap = !locked && tx >= door0 && tx <= door1;
      if (inGap) continue;
      const left = tx > x0 && (locked || tx - 1 < door0 || tx - 1 > door1);
      const right = tx < x1 && (locked || tx + 1 < door0 || tx + 1 > door1);
      const end = left && right ? 'M' : left ? 'R' : right ? 'L' : 'S';
      for (const [row, off] of [
        [0, 0],
        [1, 16],
      ] as const)
        g.drawImage(
          roomsImg,
          st.x + END[end],
          st.y + off,
          TILE,
          TILE,
          tx * TILE - OUT_CROP.x,
          wallBottom + row * TILE,
          TILE,
          TILE,
        );
    }
    doorTop = wallBottom; // the face's cap line
  }
  if (locked) {
    g.drawImage(decorImg, d.x, d.y, d.w, d.h, dx + Math.floor((dw - d.w) / 2), doorTop, d.w, d.h);
    const my = doorTop + d.h + 1;
    g.drawImage(decorImg, mat.x, mat.y, mat.w, mat.h, dx + Math.floor((dw - mat.w) / 2), my, mat.w, mat.h);
  }
  const bigW = OUT_CROP.w * S;
  const st = document.createElement('div');
  st.className = 'stage';
  st.style.width = `${bigW + 4}px`;
  st.style.height = `${OUT_CROP.h * S + 4}px`;
  const big = mk(bigW, OUT_CROP.h * S);
  big.g.drawImage(c, 0, 0, big.c.width, big.c.height);
  if (visitor) {
    const spr = A.sprite(Object.keys(A.PEOPLE)[0]!, 'up', 0, false);
    const vy = doorTop + (locked ? d.h + 1 + mat.h : 0) + 2;
    big.g.drawImage(
      spr,
      0,
      0,
      spr.width,
      spr.height,
      (dx + Math.floor(dw / 2) - Math.floor(spr.width / 2)) * S,
      (vy - 4) * S,
      spr.width * S,
      spr.height * S,
    );
  }
  st.append(big.c);
  const plate = document.createElement('div');
  plate.className = `plate ${locked ? 'locked' : 'open'}`;
  plate.innerHTML = `${locked ? LOCK_ICON : UNLOCK_ICON}ห้องของKitty`;
  plate.style.left = `${(dx + dw + 4) * S}px`;
  plate.style.top = `${(kind === 'd2' ? wallBottom + TILE : wallTop + TILE / 2) * S}px`;
  st.append(plate);
  if (!visitor) return st;
  const wrap = document.createElement('div');
  wrap.append(st);
  const card = document.createElement('div');
  card.className = 'rcard';
  card.innerHTML = `<div class="rc-line"><span class="rc-lock">${LOCK_ICON}</span><b>ห้องของKittyล็อกอยู่</b></div>
      <small class="rc-note">เคาะประตูให้Kittyรู้ ถ้าสะดวกจะเปิดให้</small>
      <div class="rc-btns"><span class="btn primary">${KNOCK_ICON}เคาะประตู</span><span class="btn">ไว้ทีหลัง</span></div>`;
  wrap.append(card);
  return wrap;
}
function outSection(): HTMLElement {
  const sec = document.createElement('section');
  sec.dataset.variant = 'out';
  sec.innerHTML =
    '<h2>ประตูห้อยออกด้านนอก (ไม่ดันขึ้นไปในห้อง)</h2><p class="sub">ผนังล่างของห้องยังบาง 16 พิกเซล มองเห็นในห้องครบทุกอย่าง · ประตู door-wood เต็มบานพร้อมวงกบ พรมเช็ดเท้า beige วางหน้าประตู</p>';
  const defs = [
    {
      k: 'd1' as const,
      t: 'ง1 ประตูห้อยออก: ผนังยังบาง ประตูเริ่มที่เส้นหมวกผนังแล้วยื่นลงไปข้างนอก',
      n: 'ใช้พื้นที่ข้างนอก: ประตู 32 พิกเซลจากเส้นบนของผนัง = ยื่นพ้นผนัง 16 พิกเซล (1 ช่อง) + พรม 15 พิกเซล ≈ 2 ช่อง ในแผนผังออฟฟิศที่ทางเดินหลักกว้าง 2 ช่อง (32 พิกเซล) ประตูกับพรมกินทางเดินเกือบหมดตรงช่องประตู · ไม่บังอะไรในห้อง',
    },
    {
      k: 'd2' as const,
      t: 'ง2 ผนังหน้าสูงอยู่ข้างนอก: ใต้ผนังล่างต่อลงมาอีก 2 แถว (32 พิกเซล) แบบผนังเหนือของเกม',
      n: 'ใช้พื้นที่ข้างนอก: 2 ช่อง (32 พิกเซล) ตลอดความกว้างห้อง 11 ช่อง + พรม 15 พิกเซล ≈ 3 ช่อง เท่ากับทางเดินหลักทั้งเส้น (2 ช่อง) จึงชนทางเดิน/ห้องที่วางถัดลงไป (ห้องล่างเริ่มที่ y 24 ติดกับทางเดิน y 22-24) · ไม่บังอะไรในห้อง · ตอนไม่ล็อกช่องประตูเป็นช่องว่างที่ผนังหน้า ใช้ปลายผนัง L/R ของเกมเอง',
    },
  ];
  for (const df of defs) {
    const h = document.createElement('h2');
    h.textContent = df.t;
    h.style.marginTop = '12px';
    const p = document.createElement('p');
    p.className = 'cap';
    p.style.maxWidth = '900px';
    p.textContent = df.n;
    const row = document.createElement('div');
    row.className = 'row';
    row.dataset.out = df.k;
    for (const [label, state, vis] of [
      ['ไม่ล็อก', 'open', false],
      ['ล็อก', 'locked', false],
      ['คนมาเยี่ยมยืนหน้าประตู (การ์ดเคาะ)', 'locked', true],
    ] as const) {
      const box = document.createElement('div');
      box.className = 'box';
      box.innerHTML = `<b>${label}</b>`;
      box.append(outPanel(df.k, state, vis));
      row.append(box);
    }
    sec.append(h, p, row);
  }
  return sec;
}

// ---------- ง1 with a real open door: animated_door_condominium_2 (frame 0 closed ... frame 7 open) ----------
const OPEN_LAST = 7;
const FRAME_MS = 60;
/** The ง1 doorway with the door at frame f (0 closed .. 7 open); mat in front; optional person (feet y in map px, from the crop top). */
function openFrame(f: number, person?: { feetY: number }): HTMLCanvasElement {
  const sc = SCK;
  const { c, g } = mk(OUT_CROP.w, OUT_CROP.h);
  const put = (src: HTMLCanvasElement) =>
    g.drawImage(src, OUT_CROP.x - sc.plotX, OUT_CROP.y, OUT_CROP.w, OUT_CROP.h, 0, 0, OUT_CROP.w, OUT_CROP.h);
  const wallTop = sc.door.y * TILE - OUT_CROP.y;
  const dx = sc.door.x * TILE - OUT_CROP.x;
  const hinge = dx + Math.floor((sc.door.w * TILE - 22) / 2);
  put(sc.closed);
  if (f > 0) {
    // the 22 px the door fills show the open doorway (floor through the wall); the 5 px each side stay wall
    g.drawImage(sc.base, OUT_CROP.x - sc.plotX + (hinge - 0), OUT_CROP.y + wallTop, 22, TILE, hinge, wallTop, 22, TILE);
  }
  const mat = decorPic(DECOR_BY_ID.get('doormat-beige')!, 0);
  g.drawImage(
    decorImg,
    mat.x,
    mat.y,
    mat.w,
    mat.h,
    dx + Math.floor((sc.door.w * TILE - mat.w) / 2),
    wallTop + 33,
    mat.w,
    mat.h,
  );
  if (person) {
    const spr = A.sprite(Object.keys(A.PEOPLE)[0]!, 'up', 0, false);
    g.drawImage(spr, dx + Math.floor((sc.door.w * TILE - spr.width) / 2), person.feetY - spr.height);
  }
  g.drawImage(condoDoor, f * 48 + 13, 0, 22, 32, hinge, wallTop, 22, 32);
  return c;
}
function openStage(cv: HTMLCanvasElement, locked: boolean): HTMLElement {
  const sc = SCK;
  const st = document.createElement('div');
  st.className = 'stage';
  st.style.width = `${OUT_CROP.w * S + 4}px`;
  st.style.height = `${OUT_CROP.h * S + 4}px`;
  st.append(cv);
  const plate = document.createElement('div');
  setPlate(plate, locked);
  plate.style.left = `${((sc.door.x + sc.door.w) * TILE + 4 - OUT_CROP.x) * S}px`;
  plate.style.top = `${(sc.door.y * TILE + TILE / 2 - OUT_CROP.y) * S}px`;
  st.append(plate);
  return st;
}
const scaled = (small: HTMLCanvasElement) => {
  const big = mk(small.width * S, small.height * S);
  big.g.drawImage(small, 0, 0, big.c.width, big.c.height);
  return big.c;
};
function openSection(): HTMLElement {
  const sec = document.createElement('section');
  sec.dataset.variant = 'open';
  sec.innerHTML =
    '<h2>ง1 มีประตูเสมอ: ล็อกคือปิด ไม่ล็อกคือเปิด (เฟรมจริงของ LimeZu)</h2><p class="sub">animated_door_condominium_2.png: 14 เฟรม กว้าง 48 x สูง 32 ประตูอยู่ที่ x13 ถึง 34 (22 x 32 เท่า door-wood) · เฟรม 0 = ประตูปิด (ตรงกับ door-wood ต่างกัน 3 พิกเซล) เฟรม 1 ถึง 6 = บานเปิดออก เฟรม 7 = เปิดสุด (เหลือแต่วงกบ) · ใช้เฟรม 0 ถึง 7 เปิด และ 7 ถึง 0 ปิด · ประตูเริ่มที่เส้นหมวกผนัง ยื่นลงข้างนอก มีพรมเช็ดเท้า</p>';
  const row = document.createElement('div');
  row.className = 'row';
  const mkBox = (label: string, el: HTMLElement) => {
    const box = document.createElement('div');
    box.className = 'box';
    box.innerHTML = `<b>${label}</b>`;
    box.append(el);
    return box;
  };
  const sc = SCK;
  const wallTop = sc.door.y * TILE - OUT_CROP.y;
  row.append(
    mkBox('ไม่ล็อก ประตูเปิด (เฟรม 7)', openStage(scaled(openFrame(OPEN_LAST)), false)),
    mkBox('ล็อก ประตูปิด (เฟรม 0)', openStage(scaled(openFrame(0)), true)),
    mkBox('คนเดินผ่านประตูที่เปิด', openStage(scaled(openFrame(OPEN_LAST, { feetY: wallTop + 26 })), false)),
  );
  const wrapV = document.createElement('div');
  wrapV.append(openStage(scaled(openFrame(0, { feetY: wallTop + 32 + 15 + 22 })), true));
  const card = document.createElement('div');
  card.className = 'rcard';
  card.innerHTML = `<div class="rc-line"><span class="rc-lock">${LOCK_ICON}</span><b>ห้องของKittyล็อกอยู่</b></div>
      <small class="rc-note">เคาะประตูให้Kittyรู้ ถ้าสะดวกจะเปิดให้</small>
      <div class="rc-btns"><span class="btn primary">${KNOCK_ICON}เคาะประตู</span><span class="btn">ไว้ทีหลัง</span></div>`;
  wrapV.append(card);
  row.append(mkBox('คนมาเยี่ยมที่ประตูปิด (การ์ดเคาะ)', wrapV));
  sec.append(row);
  // live demo: plays the sheet's frames on lock / unlock
  const demo = document.createElement('div');
  demo.className = 'row';
  demo.style.marginTop = '14px';
  const box = document.createElement('div');
  box.className = 'box';
  box.dataset.openDemo = '1';
  box.innerHTML = '<b>สาธิตสด: เล่นเฟรมจริงของแผ่นประตูตอนล็อก / ปลดล็อก</b>';
  const cv = mk(OUT_CROP.w * S, OUT_CROP.h * S).c;
  const stg = openStage(cv, false);
  const plate = stg.querySelector('.plate') as HTMLElement;
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;align-items:center;gap:10px;margin-top:8px';
  const btn = document.createElement('button');
  btn.className = 'btn primary';
  btn.style.cssText = 'flex:none;cursor:pointer';
  btn.textContent = 'ล็อก / ปลดล็อก';
  const info = document.createElement('span');
  info.className = 'cap';
  info.style.margin = '0';
  bar.append(btn, info);
  box.append(stg, bar);
  demo.append(box);
  const note = document.createElement('p');
  note.className = 'cap';
  note.style.maxWidth = '720px';
  note.innerHTML =
    'ปลดล็อก: เฟรม 0 > 7 (8 เฟรม เฟรมละ 60 มิลลิวินาที = 480) · ล็อก: เฟรม 7 > 0 เล่นย้อน · บานประตูอยู่ในกรอบ 22 x 32 ของประตูเสมอ (ขอบเขตสีของทุกเฟรมเท่ากัน) จึงไม่ทับพรมหรือพื้นข้างนอก และไม่ขวางทางเดิน ในห้องไม่มีอะไรถูกบัง เพราะประตูอยู่ในแถบผนังและด้านนอก';
  demo.append(note);
  sec.append(demo);
  let locked = false;
  let t0 = -1e9;
  let pause = 0;
  const flip = (manual: boolean) => {
    locked = !locked;
    t0 = performance.now();
    if (manual) pause = t0 + 6000;
    setPlate(plate, locked);
  };
  btn.addEventListener('click', () => flip(true));
  const tick = (now: number) => {
    const n = Math.min(OPEN_LAST, Math.floor((now - t0) / FRAME_MS));
    if (now >= pause && now - t0 > OPEN_LAST * FRAME_MS + 1700) flip(false);
    const f = locked ? OPEN_LAST - n : n;
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(openFrame(f), 0, 0, cv.width, cv.height);
    info.textContent = `${locked ? 'ล็อก' : 'ไม่ล็อก'} · เฟรม ${f}`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return sec;
}

// ---------- automatic door: closed normally, opens when someone is near, never opens when locked ----------
/** Timing: trigger = the door's footprint plus 16 px (1 tile) on every side; 8 frames x 60 ms to open or close; closes 500 ms after the zone is empty. */
const AUTO_TRIGGER = 16;
const AUTO_CLOSE_DELAY = 500;
const AUTO_SPEED = 44; // px per second (the game's walk is about 2.5 tiles per second)
interface Walker {
  x: number; // feet centre, crop px
  y: number;
  dir: 'up' | 'down' | 'left' | 'right';
  step: number;
}
class AutoSim {
  locked = false;
  f = 0; // door frame, 0 closed .. 7 open (fractional while moving)
  w: Walker = { x: 80, y: 130, dir: 'up', step: 0 };
  emptyMs = 1e9;
  private stepT = 0;
  readonly wallTop = SCK.door.y * TILE - OUT_CROP.y;
  readonly dx = SCK.door.x * TILE - OUT_CROP.x;
  get doorRect() {
    return { x0: this.dx, x1: this.dx + SCK.door.w * TILE, y0: this.wallTop, y1: this.wallTop + 34 };
  }
  inZone(w = this.w) {
    const r = this.doorRect;
    return (
      w.x >= r.x0 - AUTO_TRIGGER &&
      w.x <= r.x1 + AUTO_TRIGGER &&
      w.y >= r.y0 - AUTO_TRIGGER &&
      w.y <= r.y1 + AUTO_TRIGGER
    );
  }
  /** the doorway itself (the leaf and its frame): the door must not close while someone is in it */
  inDoorway(w = this.w) {
    const r = this.doorRect;
    return w.x >= r.x0 + 2 && w.x <= r.x1 - 2 && w.y >= r.y0 - 2 && w.y <= r.y1 + 4;
  }
  allowed(x: number, y: number) {
    const open = this.f >= 6;
    const inRoom = x >= 18 && x <= 158 && y >= 22 && y <= this.wallTop - 2;
    const passage = open && x >= 73 && x <= 87 && y >= this.wallTop - 2 && y <= this.wallTop + 36;
    const doorBody = x > this.dx + 4 && x < this.dx + SCK.door.w * TILE - 4 && y < this.wallTop + 36;
    const outside = x >= 6 && x <= 170 && y >= this.wallTop + 18 && y <= 136 && !doorBody;
    return inRoom || passage || outside;
  }
  update(dtMs: number, ix: number, iy: number) {
    const dt = dtMs / 1000;
    if (ix || iy) {
      const nx = this.w.x + ix * AUTO_SPEED * dt;
      const ny = this.w.y + iy * AUTO_SPEED * dt;
      if (this.allowed(nx, this.w.y)) this.w.x = nx;
      if (this.allowed(this.w.x, ny)) this.w.y = ny;
      this.w.dir = iy < 0 ? 'up' : iy > 0 ? 'down' : ix < 0 ? 'left' : 'right';
      this.stepT += dtMs;
      this.w.step = Math.floor(this.stepT / 160) % 4 === 1 ? 1 : Math.floor(this.stepT / 160) % 4 === 3 ? 2 : 0;
    } else this.w.step = 0;
    // the door
    const near = this.inZone();
    this.emptyMs = near ? 0 : this.emptyMs + dtMs;
    let want = 0;
    if (!this.locked && (near || this.emptyMs < AUTO_CLOSE_DELAY)) want = OPEN_LAST;
    // a locked door still waits for anyone standing in the doorway before it shuts
    if (this.locked && this.f > 0 && this.inDoorway()) want = this.f;
    const rate = dtMs / FRAME_MS;
    if (this.f < want) this.f = Math.min(want, this.f + rate);
    else if (this.f > want) this.f = Math.max(want, this.f - rate);
  }
  /** the knock card shows when the door is locked and someone is within the trigger distance */
  get knock() {
    return this.locked && this.inZone();
  }
  render(g: CanvasRenderingContext2D, walker: Walker | null = this.w, fr = Math.floor(this.f)) {
    const sc = SCK;
    const hinge = this.dx + Math.floor((sc.door.w * TILE - 22) / 2);
    const put = (src: HTMLCanvasElement) =>
      g.drawImage(src, OUT_CROP.x - sc.plotX, OUT_CROP.y, OUT_CROP.w, OUT_CROP.h, 0, 0, OUT_CROP.w, OUT_CROP.h);
    put(sc.closed);
    if (fr > 0)
      g.drawImage(
        sc.base,
        OUT_CROP.x - sc.plotX + hinge,
        OUT_CROP.y + this.wallTop,
        22,
        TILE,
        hinge,
        this.wallTop,
        22,
        TILE,
      );
    const mat = decorPic(DECOR_BY_ID.get('doormat-beige')!, 0);
    g.drawImage(
      decorImg,
      mat.x,
      mat.y,
      mat.w,
      mat.h,
      this.dx + Math.floor((sc.door.w * TILE - mat.w) / 2),
      this.wallTop + 33,
      mat.w,
      mat.h,
    );
    const person = () => {
      if (!walker) return;
      const spr = A.sprite(Object.keys(A.PEOPLE)[0]!, walker.dir, walker.step, false);
      g.drawImage(spr, Math.round(walker.x - spr.width / 2), Math.round(walker.y - spr.height + 1));
    };
    const behind = walker && walker.y > this.wallTop - 2 && walker.y <= this.wallTop + 36;
    if (behind) person();
    g.drawImage(condoDoor, fr * 48 + 13, 0, 22, 32, hinge, this.wallTop, 22, 32);
    if (!behind) person();
  }
}
const KNOCK_HTML = `<div class="rc-line"><span class="rc-lock">${LOCK_ICON}</span><b>ห้องของKittyล็อกอยู่</b></div>
      <small class="rc-note">เคาะประตูให้Kittyรู้ ถ้าสะดวกจะเปิดให้</small>
      <div class="rc-btns"><span class="btn primary">${KNOCK_ICON}เคาะประตู</span><span class="btn">ไว้ทีหลัง</span></div>`;
/** A stage with canvas, plate and a knock-card slot (hidden until needed, so the layout does not jump). */
function autoStage(sim: AutoSim) {
  const wrap = document.createElement('div');
  const st = document.createElement('div');
  st.className = 'stage';
  st.style.width = `${OUT_CROP.w * S + 4}px`;
  st.style.height = `${OUT_CROP.h * S + 4}px`;
  const cv = mk(OUT_CROP.w * S, OUT_CROP.h * S).c;
  st.append(cv);
  const plate = document.createElement('div');
  plate.style.left = `${((SCK.door.x + SCK.door.w) * TILE + 4 - OUT_CROP.x) * S}px`;
  plate.style.top = `${(SCK.door.y * TILE + TILE / 2 - OUT_CROP.y) * S}px`;
  setPlate(plate, sim.locked);
  st.append(plate);
  const card = document.createElement('div');
  card.className = 'rcard';
  card.innerHTML = KNOCK_HTML;
  wrap.append(st, card);
  const small = mk(OUT_CROP.w, OUT_CROP.h);
  let lastLock: boolean | null = null;
  const draw = () => {
    small.g.clearRect(0, 0, OUT_CROP.w, OUT_CROP.h);
    sim.render(small.g);
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(small.c, 0, 0, cv.width, cv.height);
    card.style.visibility = sim.knock ? 'visible' : 'hidden';
    if (lastLock !== sim.locked) {
      setPlate(plate, sim.locked);
      lastLock = sim.locked;
    }
  };
  draw();
  return { wrap, st, draw, card };
}
type ScriptStep =
  | { go: [number, number]; max: number }
  | { wait: number }
  | { lock: boolean }
  | { tp: [number, number] };
const LOOP_SCRIPT: ScriptStep[] = [
  { lock: false },
  { tp: [80, 132] },
  { wait: 700 },
  { go: [80, 90], max: 3000 },
  { go: [80, 40], max: 5000 },
  { go: [40, 34], max: 3000 },
  { wait: 1600 },
  { tp: [80, 132] },
  { lock: true },
  { wait: 500 },
  { go: [80, 86], max: 2600 },
  { wait: 2200 },
  { go: [80, 132], max: 3000 },
  { wait: 400 },
];
function autoSection(): HTMLElement {
  const sec = document.createElement('section');
  sec.dataset.variant = 'auto';
  sec.innerHTML = `<h2>ประตูอัตโนมัติ: ปกติปิด คนเดินเข้าใกล้แล้วเปิดเอง ล็อกแล้วไม่เปิด</h2>
    <p class="sub">ใช้ animated_door_condominium_2 เฟรม 0 ถึง 7 (ปิด ถึง เปิด) · เกณฑ์: เปิดเมื่อมีคนอยู่ในระยะ ${AUTO_TRIGGER} พิกเซล (1 ช่อง) รอบตัวประตู ทั้งด้านนอกและด้านใน · เปิดและปิดเฟรมละ ${FRAME_MS} มิลลิวินาที (8 เฟรม = ${8 * FRAME_MS}) · ปิดหลังไม่มีใครอยู่ในระยะ ${AUTO_CLOSE_DELAY} มิลลิวินาที จึงไม่ปิดใส่คนที่ยังอยู่ในช่องประตูหรือยังไม่พ้นระยะ · ตอนล็อกประตูไม่เปิด เดินชนถูกกั้น และขึ้นการ์ดเคาะ (ถ้าล็อกตอนประตูเปิดอยู่และมีคนอยู่ในช่องประตู จะรอให้พ้นก่อนค่อยปิด)</p>`;
  const mkBox = (label: string, el: HTMLElement) => {
    const box = document.createElement('div');
    box.className = 'box';
    box.innerHTML = `<b>${label}</b>`;
    box.append(el);
    return box;
  };
  // stills
  const stills = document.createElement('div');
  stills.className = 'row';
  stills.dataset.autoStills = '1';
  const still = (label: string, locked: boolean, w: Walker | null, f: number) => {
    const sim = new AutoSim();
    sim.locked = locked;
    if (w) sim.w = w;
    const view = autoStage(sim);
    const small = mk(OUT_CROP.w, OUT_CROP.h);
    sim.render(small.g, w, f);
    const g = (view.st.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
    g.clearRect(0, 0, OUT_CROP.w * S, OUT_CROP.h * S);
    g.drawImage(small.c, 0, 0, OUT_CROP.w * S, OUT_CROP.h * S);
    view.card.style.visibility = locked && w ? 'visible' : 'hidden';
    stills.append(mkBox(label, view.wrap));
  };
  still('ไม่ล็อก ไม่มีใครอยู่ใกล้ ประตูปิด', false, null, 0);
  still('ไม่ล็อก มีคนอยู่ที่ประตู ประตูเปิด', false, { x: 80, y: 72, dir: 'up', step: 1 }, OPEN_LAST);
  still('ล็อก มีคนอยู่ที่ประตู ประตูปิด + การ์ดเคาะ', true, { x: 80, y: 90, dir: 'up', step: 0 }, 0);
  sec.append(stills);
  // live + loop
  const live = document.createElement('div');
  live.className = 'row';
  live.style.marginTop = '14px';
  const sim1 = new AutoSim();
  sim1.w = { x: 80, y: 130, dir: 'up', step: 0 };
  const v1 = autoStage(sim1);
  v1.st.tabIndex = 0;
  v1.st.style.outline = 'none';
  v1.st.dataset.autoLive = '1';
  const keys = new Set<string>();
  const MOVE: Record<string, [number, number]> = {
    ArrowUp: [0, -1],
    KeyW: [0, -1],
    ArrowDown: [0, 1],
    KeyS: [0, 1],
    ArrowLeft: [-1, 0],
    KeyA: [-1, 0],
    ArrowRight: [1, 0],
    KeyD: [1, 0],
  };
  v1.st.addEventListener('keydown', (e) => {
    if (e.code in MOVE) {
      keys.add(e.code);
      e.preventDefault();
    }
  });
  v1.st.addEventListener('keyup', (e) => keys.delete(e.code));
  v1.st.addEventListener('blur', () => keys.clear());
  v1.st.addEventListener('click', () => v1.st.focus());
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;align-items:center;gap:10px;margin-top:8px;flex-wrap:wrap';
  const btn = document.createElement('button');
  btn.className = 'btn primary';
  btn.style.cssText = 'flex:none;cursor:pointer';
  btn.textContent = 'ล็อก / ปลดล็อก';
  btn.addEventListener('click', () => {
    sim1.locked = !sim1.locked;
    v1.st.focus(); // keep the arrow keys on the scene after the button click
  });
  const info = document.createElement('span');
  info.className = 'cap';
  info.style.margin = '0';
  bar.append(btn, info);
  v1.wrap.insertBefore(bar, v1.card);
  const hint = document.createElement('p');
  hint.className = 'cap';
  hint.textContent = 'คลิกที่ฉากก่อน แล้วเดินด้วยลูกศรหรือ WASD (เดินได้ทั้งในและนอกห้อง ผ่านประตูตรงกลาง)';
  v1.wrap.insertBefore(hint, bar);
  live.append(mkBox('เล่นเอง', v1.wrap));
  const sim2 = new AutoSim();
  const v2 = autoStage(sim2);
  v2.st.dataset.autoLoop = '1';
  const stateEl = document.createElement('p');
  stateEl.className = 'cap';
  v2.wrap.insertBefore(stateEl, v2.card);
  live.append(mkBox('เล่นวนอัตโนมัติ: ผ่านประตูตอนไม่ล็อก แล้วเดินมาที่ประตูตอนล็อก', v2.wrap));
  sec.append(live);
  let si = 0;
  let stepT = 0;
  let started = false;
  const runStep = (dt: number) => {
    const stp = LOOP_SCRIPT[si]!;
    let ix = 0;
    let iy = 0;
    let done = false;
    if ('lock' in stp) {
      sim2.locked = stp.lock;
      done = true;
    } else if ('tp' in stp) {
      sim2.w = { x: stp.tp[0], y: stp.tp[1], dir: 'up', step: 0 };
      sim2.f = 0;
      sim2.emptyMs = 1e9;
      done = true;
    } else if ('wait' in stp) done = stepT >= stp.wait;
    else {
      const ex = stp.go[0] - sim2.w.x;
      const ey = stp.go[1] - sim2.w.y;
      // through the doorway first line up on x, then go along y; elsewhere do y before x when going away
      const needX = Math.abs(ex) > 1;
      const needY = Math.abs(ey) > 1;
      if (needX && (!needY || Math.abs(sim2.w.y - sim2.wallTop) > 40 || sim2.w.y < sim2.wallTop)) ix = Math.sign(ex);
      else if (needY) iy = Math.sign(ey);
      else if (needX) ix = Math.sign(ex);
      done = (!needX && !needY) || stepT >= stp.max;
    }
    sim2.update(dt, ix, iy);
    stateEl.textContent = `${sim2.locked ? 'ล็อก' : 'ไม่ล็อก'} · เฟรมประตู ${Math.floor(sim2.f)}`;
    stepT += dt;
    if (done) {
      si = (si + 1) % LOOP_SCRIPT.length;
      stepT = 0;
    }
  };
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(50, now - last);
    last = now;
    let ix = 0;
    let iy = 0;
    for (const k of keys) {
      ix += MOVE[k]![0];
      iy += MOVE[k]![1];
    }
    sim1.update(dt, Math.sign(ix), ix ? 0 : Math.sign(iy));
    info.textContent = `${sim1.locked ? 'ล็อก' : 'ไม่ล็อก'} · เฟรมประตู ${Math.floor(sim1.f)}`;
    v1.draw();
    if (!started) started = true;
    runStep(dt);
    v2.draw();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return sec;
}

async function main() {
  const [rooms, decor, anim, trap, condo] = await Promise.all([
    loadRooms().catch(() => null),
    loadDecor(),
    new Promise<HTMLImageElement>((ok) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.src = '/_pilot/doors/animated_door_1.png';
    }),
    new Promise<HTMLImageElement>((ok) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.src = '/_pilot/doors/animated_trapdoor_1.png';
    }),
    new Promise<HTMLImageElement>((ok) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.src = '/_pilot/doors/animated_door_condominium_2.png';
    }),
  ]);
  decorImg = decor;
  animDoor = anim;
  trapDoor = trap;
  roomsImg = rooms;
  condoDoor = condo;
  const geo = derive(layout);
  const art = paintPlots(layout, geo, rooms);
  base = art[0]!.cv;
  SCK = buildKitty(rooms);
  const closed: Layout = { ...layout, doors: [] };
  baseClosed = paintPlots(closed, derive(closed), rooms)[0]!.cv;
  SC0 = { base, closed: baseClosed, plotX: 60 * TILE, door: DOOR, crop: CROP };
  const app = document.getElementById('app')!;
  app.append(autoSection());
  app.append(openSection());
  app.append(outSection());
  app.append(kittySection());
  const heading = document.createElement('h1');
  heading.textContent = 'ข ปรับให้พอดี';
  heading.style.margin = '28px 0 8px';
  const all = [...VARIANTS, ...FIT];
  for (const [i, { v, title, note }] of all.entries()) {
    if (i === VARIANTS.length) app.append(heading);
    const sec = document.createElement('section');
    sec.dataset.variant = v;
    sec.innerHTML = `<h2>${title}</h2><p class="sub">${note}</p>`;
    const row = document.createElement('div');
    row.className = 'row';
    for (const [label, locked, visitor] of [
      ['ไม่ล็อก', false, false],
      ['ล็อก', true, false],
      ['คนมาเยี่ยมเดินมาถึงประตูที่ล็อก (การ์ดเคาะประตูของเกม)', true, true],
    ] as const) {
      const box = document.createElement('div');
      box.className = 'box';
      box.innerHTML = `<b>${label}</b>`;
      box.append(stage(v, locked, visitor));
      row.append(box);
    }
    sec.append(row);
    app.append(sec);
  }
  const h2 = document.createElement('h1');
  h2.textContent = 'ข-2 ตอนล็อก/ปลดล็อก';
  h2.style.margin = '28px 0 8px';
  app.append(h2);
  const sec = document.createElement('section');
  sec.dataset.variant = 'anim';
  sec.innerHTML =
    '<h2>ประตู door-wood ปรากฏตอนล็อกและหายตอนปลดล็อก</h2><p class="sub">กดปุ่มเพื่อสลับ หรือรอให้วนเอง (ล็อก 1.8 วินาที ปลดล็อก 1.5 วินาที) · เกมไม่มีเสียงตอนล็อก (มีแต่เสียงเคาะประตู ใช้ตอนคนมาเคาะ) จึงไม่ได้ใส่เสียง · ชุด animated_door ของ LimeZu มีภาพเปิด-ปิดแบบบานพับ (5 ภาพ) แต่เป็นหน้าตาประตูอีกแบบ ไม่ใช่ door-wood จึงยังไม่ใช้</p>';
  const row = document.createElement('div');
  row.className = 'row';
  for (const m of ['a', 'b', 'c'] as const) row.append(makeDemo(m));
  sec.append(row);
  app.append(sec);
  requestAnimationFrame(loop);
}
main();
