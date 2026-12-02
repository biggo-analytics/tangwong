// Local mock-up of the tall outside south wall (tall-wall-pilot.html). Nothing here is wired into the game.
// The plan is the game's own "ผังออฟฟิศทั้งชุด" (packages/protocol prefab.ts), painted by world/layout.ts paintPlots with its
// furniture; the tall face is the game's own wall pieces (n0 + n1, cream wall style of each room) drawn below each room's
// thin south wall; the door is LimeZu animated_door_condominium_2 (frame 0 = closed, 7 = open).
import { derive, type Layout, type PlanRoom, type PlanRoomPlaced, planById, planRoom, TILE } from '@tangwong/protocol';
import { loadRooms, paintPlots, wallStyle } from '../world/layout';
import * as A from './art.js';
import { DECOR_BY_ID, decorPic, loadDecor, TOP_BIAS } from './decor';

const BX = 58; // the picture's top-left tile and size in tiles
const BY = 6;
const BW = 102;
const BH = 34;
const END_X = { L: 0, M: 16, R: 32, S: 48 } as const;
const OPEN_LAST = 7;
const FRAME_MS = 60;
const TRIGGER = 16;
const CLOSE_DELAY = 500;
const OLD_SORT = new URLSearchParams(location.search).has('oldsort'); // pilot-only: shows the draw order before the fix
const FACE_H = 2; // tiles
const FEET_W = 10; // the game's feet box (engine.ts hits()): 10 x 4 px, centred on x, its bottom edge at y
const FEET_H = 4;
const WALK = 74; // the game's walking speed in px per second (engine.ts: 74, run 122)
const NUDGE = 14; // corner correction: only while blocked and pressing up or down beside an open doorway, within 14 px of its centre line (jamb + strip)
const GAP_HALF = 8; // the walkable gap between the jambs is 16 px wide (centre line +-8)

let decorImg: HTMLImageElement;
let roomsImg: HTMLImageElement | null = null;
let condoDoor: HTMLImageElement;

const mk = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
};

interface Door {
  x: number; // tiles
  y: number;
  w: number;
  h: number;
}
interface BDoor {
  door: Door;
  room: PlanRoomPlaced;
  side: 's' | 'n';
}
interface Built {
  corrH: number;
  layoutAll: Layout;
  rooms: PlanRoomPlaced[];
  southDoors: { door: Door; room: PlanRoomPlaced }[];
  allDoors: BDoor[]; // every automatic door: south ones in the tall face, north ones in the room's own north face
  cvClosed: HTMLCanvasElement; // plots + furniture, south doorways closed (continuous thin wall)
  cvOpen: HTMLCanvasElement; // same with the south doorways open
  faces: HTMLCanvasElement; // only the tall faces (transparent elsewhere)
  corridors: { x: number; y: number; w: number; h: number }[];
  isLand: (tx: number, ty: number) => boolean;
}

function build(corrH: 2 | 4): Built {
  const plan = planById('office-wing')!;
  const shift = corrH - 2;
  const land = plan.land.map((r) =>
    r.y === 24 ? { ...r, y: 24 + shift } : r.y + r.h === 24 ? { ...r, h: r.h + shift } : r,
  );
  const corridors = plan.corridors.map((c) => (c.y === 22 ? { ...c, h: corrH } : c));
  // pilot change: a lower room's doorway moves from tile x 5..6 to x 4..5 so it faces the upper room's door (x 4..5 of the
  // room above, whose rooms start at the same x); the windows on the corridor-facing north wall are left out
  const ALIGNED_DOOR = [{ x: 4, y: 0, w: 2, h: 2 }];
  const prs: PlanRoom[] = plan.rooms.map((r) => (r.y === 24 ? { ...r, y: 24 + shift, doors: ALIGNED_DOOR } : r));
  const rooms = prs.map((r) => {
    const q = planRoom(r)!;
    return r.y === 24 + shift && r.prefab === 'private-work'
      ? { ...q, pieces: q.pieces.filter((pc) => pc.item !== 'window-wood') }
      : q;
  });
  const southDoors: Built['southDoors'] = [];
  const allDoors: BDoor[] = [];
  const doorsAll: Layout['doors'] = [];
  let did = 0;
  for (const q of rooms)
    for (const d of q.doors) {
      doorsAll.push({ id: ++did, ...d });
      if (d.h === 1 && d.y === q.rect.y + q.rect.h - 1) {
        southDoors.push({ door: d, room: q });
        allDoors.push({ door: d, room: q, side: 's' });
      } else if (d.y === q.rect.y && d.h === 2) allDoors.push({ door: d, room: q, side: 'n' });
    }
  const mkLayout = (doors: NonNullable<Layout['doors']>): Layout => ({
    ver: 1,
    land: land.map((r, i) => ({ id: i + 1, ...r })),
    corridors: corridors.map((c, i) => ({ id: i + 1, floor: 0, ...c })),
    rooms: rooms.map((q, i) => ({
      id: i + 1,
      ...q.rect,
      name: q.name,
      floor: q.p.floor,
      wall: q.p.wall,
    })),
    doors,
  });
  const layoutAll = mkLayout(doorsAll);
  const isSouth = (d: Door) => southDoors.some((s) => s.door === d);
  const layoutClosed = mkLayout(doorsAll.filter((d) => !allDoors.some((s) => s.door.x === d.x && s.door.y === d.y)));
  void isSouth;
  const compose = (l: Layout) => {
    const { c, g } = mk(BW * TILE, BH * TILE);
    g.fillStyle = '#4b7a3f';
    g.fillRect(0, 0, c.width, c.height);
    for (const p of paintPlots(l, derive(l), roomsImg)) g.drawImage(p.cv, p.x - BX * TILE, p.y - BY * TILE);
    for (const q of rooms) {
      const list = [...q.pieces].sort((a, b) => {
        const fa = DECOR_BY_ID.get(a.item)?.kind === 'floor' ? 0 : 1;
        const fb = DECOR_BY_ID.get(b.item)?.kind === 'floor' ? 0 : 1;
        // the game's own draw order (engine.ts): a desk-top piece (a PC, a monitor) sorts by y + TOP_BIAS so it draws over its desk
        const key = (q: typeof a) => q.y + (OLD_SORT ? 0 : DECOR_BY_ID.get(q.item)?.top ? TOP_BIAS : 0);
        return fa - fb || key(a) - key(b);
      });
      for (const pc of list) {
        const d = DECOR_BY_ID.get(pc.item);
        if (!d) continue;
        const pic = decorPic(d, pc.turn);
        const x = pc.x - BX * TILE;
        const y = pc.y - BY * TILE - pic.h;
        if (pc.flip) {
          g.save();
          g.translate(x + pic.w, y);
          g.scale(-1, 1);
          g.drawImage(decorImg, pic.x, pic.y, pic.w, pic.h, 0, 0, pic.w, pic.h);
          g.restore();
        } else g.drawImage(decorImg, pic.x, pic.y, pic.w, pic.h, x, y, pic.w, pic.h);
      }
    }
    return c;
  };
  // the tall faces: the game's north-wall pieces (n0 = cap + upper face, n1 = lower face), cream style of each room
  const f = mk(BW * TILE, BH * TILE);
  if (roomsImg)
    for (const q of rooms) {
      const st = wallStyle(q.p.wall);
      for (let tx = q.rect.x; tx < q.rect.x + q.rect.w; tx++) {
        const end = tx === q.rect.x ? 'L' : tx === q.rect.x + q.rect.w - 1 ? 'R' : 'M';
        for (let r = 0; r < FACE_H; r++)
          f.g.drawImage(
            roomsImg,
            st.x + END_X[end],
            st.y + r * 16,
            TILE,
            TILE,
            (tx - BX) * TILE,
            (q.rect.y + q.rect.h + r - BY) * TILE,
            TILE,
            TILE,
          );
      }
    }
  const lay = layoutAll;
  const geo = derive(lay);
  return {
    corrH,
    layoutAll,
    rooms,
    southDoors,
    allDoors,
    cvClosed: compose(layoutClosed),
    cvOpen: compose(layoutAll),
    faces: f.c,
    corridors,
    isLand: geo.isLand,
  };
}

const hingeX = (d: Door) => d.x * TILE + Math.floor((d.w * TILE - 22) / 2); // map px
const faceTop = (q: PlanRoomPlaced) => (q.rect.y + q.rect.h) * TILE;
/** The door's top = the cap line of the face it sits in (south: the tall outside face; north: the room's own north face). */
const doorTop = (e: BDoor) => (e.side === 's' ? faceTop(e.room) : e.door.y * TILE);
/** The mat sits in front of the door on the corridor side: below a south door, above a north door. */
const matY = (side: 's' | 'n', top: number, matH: number) => (side === 's' ? top + 33 : top - matH - 1);
const matTop = (e: BDoor, matH: number) => matY(e.side, doorTop(e), matH);

/** Draw the doors (closed), mats and faces of a build over its closed composite. */
function drawStatic(b: Built, marks: boolean): HTMLCanvasElement {
  const { c, g } = mk(BW * TILE, BH * TILE);
  g.drawImage(b.cvClosed, 0, 0);
  g.drawImage(b.faces, 0, 0);
  const mat = decorPic(DECOR_BY_ID.get('doormat-beige')!, 0);
  for (const e of b.allDoors) {
    const { door } = e;
    const hx = hingeX(door) - BX * TILE;
    const ty = doorTop(e) - BY * TILE;
    g.drawImage(
      decorImg,
      mat.x,
      mat.y,
      mat.w,
      mat.h,
      door.x * TILE - BX * TILE + Math.floor((door.w * TILE - mat.w) / 2),
      matTop(e, mat.h) - BY * TILE,
      mat.w,
      mat.h,
    );
    g.drawImage(condoDoor, 13, 0, 22, 32, hx, ty, 22, 32);
  }
  if (marks) {
    const rep = analyze(b);
    g.fillStyle = 'rgba(214,69,65,.55)';
    for (const [tx, ty] of rep.badFace) g.fillRect((tx - BX) * TILE, (ty - BY) * TILE, TILE, TILE);
    g.fillStyle = 'rgba(200,0,200,.55)';
    for (const [tx, ty] of rep.badMat) g.fillRect((tx - BX) * TILE, (ty - BY) * TILE, TILE, TILE);
  }
  return c;
}

interface Report {
  lines: { text: string; bad: boolean }[];
  badFace: [number, number][];
  badMat: [number, number][];
}
function analyze(b: Built): Report {
  const key = (x: number, y: number) => `${x},${y}`;
  const inRect = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
    x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  const corr = new Set<string>();
  for (const c of b.corridors)
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) corr.add(key(x, y));
  const face = new Set<string>();
  const badFace: [number, number][] = [];
  const badMat: [number, number][] = [];
  let overRoom = 0;
  let offLand = 0;
  let overCorr = 0;
  const touching = new Set<string>();
  for (const q of b.rooms)
    for (let tx = q.rect.x; tx < q.rect.x + q.rect.w; tx++)
      for (let r = 0; r < FACE_H; r++) {
        const ty = q.rect.y + q.rect.h + r;
        face.add(key(tx, ty));
        if (corr.has(key(tx, ty))) overCorr++;
        const other = b.rooms.find((o) => o !== q && inRect(o.rect, tx, ty));
        if (other) {
          overRoom++;
          badFace.push([tx, ty]);
        } else if (!b.isLand(tx, ty)) {
          offLand++;
          badFace.push([tx, ty]);
        }
        const below = b.rooms.find((o) => o !== q && inRect(o.rect, tx, ty + 1));
        if (r === FACE_H - 1 && below) touching.add(`${q.name}>${below.name}`);
      }
  let matOver = 0;
  for (const e of b.allDoors) {
    const { door, room } = e;
    const ty = e.side === 's' ? room.rect.y + room.rect.h + FACE_H : room.rect.y - 1; // the mat's row
    for (let tx = door.x; tx < door.x + door.w; tx++) {
      const hit = b.rooms.find((o) => inRect(o.rect, tx, ty)) || (e.side === 'n' && face.has(key(tx, ty)));
      if (hit) {
        matOver++;
        badMat.push([tx, ty]);
      }
    }
  }
  // corridor tiles still walkable (not under a face, not inside a room) and how many separate pieces they form
  const free = new Set<string>();
  for (const k of corr) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    if (!face.has(k) && !b.rooms.some((o) => inRect(o.rect, x, y))) free.add(k);
  }
  const seen = new Set<string>();
  const comps: number[] = [];
  for (const k of free) {
    if (seen.has(k)) continue;
    let n = 0;
    const st = [k];
    seen.add(k);
    while (st.length) {
      const cur = st.pop()!;
      n++;
      const [x, y] = cur.split(',').map(Number) as [number, number];
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nk = key(x + dx, y + dy);
        if (free.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          st.push(nk);
        }
      }
    }
    comps.push(n);
  }
  // corridor depth left under the faces: tiles of main corridor at the x of a room above that are still free
  const mainRows = b.corridors.filter((c) => c.y === 22);
  const depthLeft = mainRows.length ? Math.max(0, mainRows[0]!.h - FACE_H) : 0;
  const lines = [
    {
      text: `ผนังหน้าสูง ${FACE_H} แถวใต้ทุกห้อง (${b.rooms.length} ห้อง) · ทางเดินหลักลึก ${b.corrH} ช่อง เหลือเดินได้ใต้ผนังหน้า ${depthLeft} ช่อง`,
      bad: depthLeft === 0,
    },
    { text: `ผนังหน้ากินช่องทางเดิน ${overCorr} ช่อง`, bad: overCorr > 0 && depthLeft === 0 },
    {
      text: `ทางเดินที่เหลือแตกเป็น ${comps.length} ส่วนที่ไม่ต่อกัน${comps.length > 1 ? ` (ขนาด ${comps.sort((a, c) => c - a).join(', ')} ช่อง)` : ''}`,
      bad: comps.length > 1,
    },
    { text: `ผนังหน้าทับห้องอื่น ${overRoom} ช่อง · อยู่นอกที่ดิน ${offLand} ช่อง (แดง)`, bad: overRoom + offLand > 0 },
    { text: `พรมเช็ดเท้าทับกำแพงห้องหรือผนังหน้า ${matOver} ช่อง (ม่วง)`, bad: matOver > 0 },
    { text: `ห้องที่ผนังหน้าติดกำแพงเหนือของห้องล่างโดยตรง ${touching.size} คู่`, bad: touching.size > 0 },
  ];
  return { lines, badFace, badMat };
}

// ---------------------------------------------------------------------------------------------------------------
// the playable corridor stretch
// ---------------------------------------------------------------------------------------------------------------
const CX = 108; // crop tiles
const CY = 14;
const CW = 32;
const CH = 20;
const S2 = 2;
interface LiveDoor {
  room: PlanRoomPlaced;
  hinge: number; // map px
  top: number; // face cap line, map px
  locked: boolean;
  f: number;
  empty: number;
  plate: HTMLElement;
  side: 's' | 'n';
  label: string;
  x0: number; // left edge of the full 2-tile doorway, map px
}
const LOCK_ICON =
  '<svg viewBox="0 0 24 24"><path d="M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const UNLOCK_ICON =
  '<svg viewBox="0 0 24 24"><path d="M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/></svg>';
const KNOCK_ICON =
  '<svg viewBox="0 0 24 24"><path d="M6 20V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15M3 20h18"/><circle cx="14.5" cy="12.5" r=".7"/></svg>';
function setPlate(el: HTMLElement, locked: boolean, name: string) {
  el.className = `plate ${locked ? 'locked' : 'open'}`;
  el.innerHTML = `${locked ? LOCK_ICON : UNLOCK_ICON}${name}`;
}

type Rect = [number, number, number, number];
interface Walker {
  x: number;
  y: number;
  dir: 'up' | 'down' | 'left' | 'right';
  step: number;
}
class Live {
  b: Built;
  doors: LiveDoor[] = [];
  walker = { x: 0, y: 0, dir: 'up' as 'up' | 'down' | 'left' | 'right', step: 0 };
  overlay = false;
  private stepT = 0;
  private baseSolids: Rect[];
  private faceSolids: Rect[] = [];
  constructor(b: Built) {
    this.b = b;
    this.baseSolids = derive(b.layoutAll).solids as Rect[];
    for (const q of b.rooms) {
      const x0 = q.rect.x * TILE;
      const x1 = (q.rect.x + q.rect.w) * TILE;
      const top = faceTop(q);
      const doors = b.southDoors.filter((s) => s.room === q);
      let cur = x0;
      for (const { door } of doors.sort((a, c) => a.door.x - c.door.x)) {
        const h = door.x * TILE; // the walkable opening is the whole doorway, not just the 22 px door
        if (h > cur) this.faceSolids.push([cur, top, h - cur, FACE_H * TILE]);
        cur = h + door.w * TILE;
      }
      if (x1 > cur) this.faceSolids.push([cur, top, x1 - cur, FACE_H * TILE]);
    }
    for (const e of b.allDoors) {
      if (!inCrop(e.door.x * TILE, doorTop(e))) continue;
      this.doors.push({
        room: e.room,
        hinge: hingeX(e.door),
        top: doorTop(e),
        locked: false,
        f: 0,
        empty: 1e9,
        plate: document.createElement('div'),
        side: e.side,
        label: e.room.name.replace('ห้องส่วนตัว ', 'ห้อง '),
        x0: e.door.x * TILE,
      });
    }
    this.doors.sort((a, c) => a.hinge - c.hinge);
    // the walker starts in the corridor under the first door
    this.walker.x = this.doors[0]!.hinge + 11 - 40;
    this.walker.y = (22 + b.corrH - 1) * TILE + 12;
  }
  find(name: string, side: 's' | 'n') {
    return this.doors.find((d) => d.room.name === name && d.side === side);
  }
  allSolids(): Rect[] {
    const out: Rect[] = [...this.baseSolids, ...this.faceSolids];
    for (const d of this.doors) {
      if (d.f < 6) out.push([d.x0, d.top, 32, FACE_H * TILE]);
      else {
        // open: only the gap between the jambs is walkable (16 px, centre line +-8: the 14 px inner gap widened 1 px into each
        // jamb for the walk box only); the jambs and the wall strips stay solid
        const gl = d.x0 + 16 - GAP_HALF;
        out.push(
          [d.x0, d.top, gl - d.x0, FACE_H * TILE],
          [d.x0 + 16 + GAP_HALF, d.top, d.x0 + 32 - (d.x0 + 16 + GAP_HALF), FACE_H * TILE],
        );
      }
    }
    return out;
  }
  private blocked(x: number, y: number) {
    const x0 = x - FEET_W / 2;
    const x1 = x + FEET_W / 2;
    const y0 = y - FEET_H;
    for (const [cx, cy] of [
      [x0, y0],
      [x1 - 0.01, y0],
      [x0, y - 0.01],
      [x1 - 0.01, y - 0.01],
    ] as const)
      if (!this.b.isLand(Math.floor(cx / TILE), Math.floor(cy / TILE))) return true;
    for (const [sx, sy, sw, sh] of this.allSolids()) if (x1 > sx && x0 < sx + sw && y > sy && y0 < sy + sh) return true;
    return false;
  }
  zone(d: LiveDoor, x = this.walker.x, y = this.walker.y) {
    return (
      x >= d.x0 - TRIGGER &&
      x <= d.x0 + 32 + TRIGGER &&
      y >= d.top - TRIGGER - 16 &&
      y <= d.top + FACE_H * TILE + TRIGGER + 16
    );
  }
  inDoorway(d: LiveDoor) {
    const { x, y } = this.walker;
    return x >= d.x0 && x <= d.x0 + 32 && y >= d.top - 18 && y <= d.top + FACE_H * TILE + 6;
  }
  nearLocked() {
    return this.doors.find((d) => d.locked && this.zone(d));
  }
  update(dt: number, ix: number, iy: number, spd = WALK) {
    const w = this.walker;
    let bumped = false;
    if (ix || iy) {
      const nx = w.x + (ix * spd * dt) / 1000;
      const ny = w.y + (iy * spd * dt) / 1000;
      if (!this.blocked(nx, w.y)) w.x = nx;
      else if (ix) bumped = true;
      if (!this.blocked(w.x, ny)) w.y = ny;
      else if (iy) {
        bumped = true;
        // corner correction: pressing up or down into a face within NUDGE px of an unlocked doorway's centre line slides
        // the walker sideways toward the centre so he slips in; a locked door is never nudged
        const d = this.doors.find((q) => {
          const c = q.x0 + 16;
          const cy = q.top + (FACE_H * TILE) / 2;
          return (
            !q.locked &&
            q.f >= 6 &&
            Math.abs(w.x - c) <= NUDGE &&
            Math.abs(w.y - cy) <= 40 &&
            (iy < 0 ? cy < w.y : cy > w.y)
          );
        });
        if (d && !ix) {
          const dxc = d.x0 + 16 - w.x;
          const step = Math.min(Math.abs(dxc), (spd * dt) / 1000);
          const sx = w.x + Math.sign(dxc) * step;
          if (step > 0 && !this.blocked(sx, w.y)) {
            w.x = sx;
            bumped = false;
          }
        }
      }
      w.dir = iy < 0 ? 'up' : iy > 0 ? 'down' : ix < 0 ? 'left' : 'right';
      this.stepT += dt;
      const ph = Math.floor(this.stepT / 160) % 4;
      w.step = bumped ? 0 : ph === 1 ? 1 : ph === 3 ? 2 : 0;
    } else w.step = 0;
    for (const d of this.doors) {
      const near = this.zone(d);
      d.empty = near ? 0 : d.empty + dt;
      let want = 0;
      if (!d.locked && (near || d.empty < CLOSE_DELAY)) want = OPEN_LAST;
      if (d.locked && d.f > 0 && this.inDoorway(d)) want = d.f;
      const rate = dt / FRAME_MS;
      d.f = d.f < want ? Math.min(want, d.f + rate) : Math.max(want, d.f - rate);
    }
  }
  private sceneCv: HTMLCanvasElement | null = null;
  /** The scene without any actor: faces, open openings, mats and door frames. */
  private drawScene(g: CanvasRenderingContext2D, frames?: number[]) {
    const b = this.b;
    const ox = CX * TILE;
    const oy = CY * TILE;
    const crop = (src: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, dx: number, dy: number) =>
      g.drawImage(src, sx - BX * TILE, sy - BY * TILE, w, h, dx - ox, dy - oy, w, h);
    crop(b.cvClosed, ox, oy, CW * TILE, CH * TILE, ox, oy);
    crop(b.faces, ox, oy, CW * TILE, CH * TILE, ox, oy);
    const mat = decorPic(DECOR_BY_ID.get('doormat-beige')!, 0);
    this.doors.forEach((d, i) => {
      const f = frames ? frames[i]! : Math.floor(d.f);
      // only the opening under the lintel (rows 6 to 31) shows through; the thin band and the cap above stay wall
      if (f > 0) crop(b.cvOpen, d.hinge, d.top + 6, 22, FACE_H * TILE - 6, d.hinge, d.top + 6);
      g.drawImage(
        decorImg,
        mat.x,
        mat.y,
        mat.w,
        mat.h,
        d.hinge + 11 - Math.floor(mat.w / 2) - ox,
        matY(d.side, d.top, mat.h) - oy,
        mat.w,
        mat.h,
      );
    });
    this.doors.forEach((d, i) => {
      const f = frames ? frames[i]! : Math.floor(d.f);
      g.drawImage(condoDoor, f * 48 + 13, 0, 22, 32, d.hinge - ox, d.top - oy, 22, 32);
    });
  }
  render(g: CanvasRenderingContext2D, walker: Walker | null = this.walker, frames?: number[]) {
    const ox = CX * TILE;
    const oy = CY * TILE;
    if (!this.sceneCv) this.sceneCv = mk(CW * TILE, CH * TILE).c;
    const sg = this.sceneCv.getContext('2d')!;
    sg.clearRect(0, 0, this.sceneCv.width, this.sceneCv.height);
    this.drawScene(sg, frames);
    g.drawImage(this.sceneCv, 0, 0);
    if (walker) {
      const spr = A.sprite(Object.keys(A.PEOPLE)[0]!, walker.dir, walker.step, false);
      g.drawImage(spr, Math.round(walker.x - spr.width / 2 - ox), Math.round(walker.y - spr.height + 1 - oy));
    }
    // the same rule the game build needs: after the actors, the wall above each doorway goes back on top
    drawDoorOverlay(g, this.sceneCv, this.doors, walker, ox, oy);
    if (this.overlay && walker) {
      g.fillStyle = 'rgba(214,69,65,.28)';
      g.strokeStyle = 'rgba(214,69,65,.8)';
      for (const [sx, sy, sw, sh] of this.allSolids()) {
        if (sx + sw < ox || sx > ox + CW * TILE || sy + sh < oy || sy > oy + CH * TILE) continue;
        g.fillRect(sx - ox, sy - oy, sw, sh);
        g.strokeRect(sx - ox + 0.5, sy - oy + 0.5, sw - 1, sh - 1);
      }
      g.fillStyle = 'rgba(40,90,220,.7)'; // the walker's feet box
      g.fillRect(walker.x - FEET_W / 2 - ox, walker.y - FEET_H - oy, FEET_W, FEET_H);
    }
  }
}

/**
 * Layering rule for a walker in a doorway (reusable in the game build): draw the scene, then the actors, then this.
 * The wall above a doorway is drawn OVER actors:
 *  - the lintel rows (door top to door top + 6) and, for a south door, the thin band above it (16 px),
 *    over the doorway column plus a sprite's half width each side;
 *  - while an actor's feet are inside the door's span (door top .. door bottom) the two side jambs (the 4 px
 *    columns at each side of the 22 px opening) are drawn over the actor's sides too.
 * `scene` is the picture without actors, in the same coordinates as `g` (offset ox, oy). Nothing is drawn below the
 * lintel line except the jambs, so an actor's legs and lower body always stay visible in the opening, and an actor
 * is never covered once its feet are past the band or outside the door's span.
 */
export function drawDoorOverlay(
  g: CanvasRenderingContext2D,
  scene: CanvasImageSource,
  doors: { hinge: number; top: number; side: 's' | 'n' }[],
  walker: { x: number; y: number } | null,
  ox: number,
  oy: number,
) {
  for (const d of doors) {
    const lintelBottom = d.top + 6;
    const y0 = d.side === 's' ? d.top - TILE : d.top;
    const x0 = d.hinge - 10;
    g.drawImage(scene, x0 - ox, y0 - oy, 42, lintelBottom - y0, x0 - ox, y0 - oy, 42, lintelBottom - y0);
    if (walker && walker.y > d.top && walker.y <= d.top + FACE_H * TILE && Math.abs(walker.x - (d.hinge + 11)) < 30) {
      // only the two 4 px jamb posts go over the sprite's sides; no automatic sideways movement
      for (const jx of [d.hinge, d.hinge + 18])
        g.drawImage(
          scene,
          jx - ox,
          lintelBottom - oy,
          4,
          FACE_H * TILE - 6,
          jx - ox,
          lintelBottom - oy,
          4,
          FACE_H * TILE - 6,
        );
    }
  }
}
function inCrop(px: number, py: number) {
  return px >= CX * TILE - 16 && px <= (CX + CW) * TILE && py >= CY * TILE && py <= (CY + CH) * TILE;
}

const stageOf = (w: number, h: number) => {
  const st = document.createElement('div');
  st.className = 'stage';
  st.style.width = `${w + 4}px`;
  st.style.height = `${h + 4}px`;
  return st;
};
const KNOCK_HTML = `<div class="rc-line"><span class="rc-lock">${LOCK_ICON}</span><b>ห้องส่วนตัวล็อกอยู่</b></div>
      <small class="rc-note">เคาะประตูให้เจ้าของรู้ ถ้าสะดวกจะเปิดให้</small>
      <div class="rc-btns"><span class="btn primary">${KNOCK_ICON}เคาะประตู</span><span class="btn">ไว้ทีหลัง</span></div>`;

/** A canvas view of the corridor stretch for a Live state (x2), plates on the faces. */
function liveView(live: Live) {
  const wrap = document.createElement('div');
  const st = stageOf(CW * TILE * S2, CH * TILE * S2);
  const cv = mk(CW * TILE * S2, CH * TILE * S2).c;
  st.append(cv);
  for (const d of live.doors) {
    d.plate.style.left = `${(d.hinge + 22 + 4 - CX * TILE) * S2}px`;
    d.plate.style.top = `${(d.top + TILE - CY * TILE) * S2}px`;
    setPlate(d.plate, d.locked, d.label);
    d.plate.style.height = '28px';
    d.plate.style.fontSize = '12px';
    st.append(d.plate);
  }
  const card = document.createElement('div');
  card.className = 'rcard';
  card.innerHTML = KNOCK_HTML;
  card.style.visibility = 'hidden';
  wrap.append(st, card);
  const small = mk(CW * TILE, CH * TILE);
  const draw = () => {
    small.g.clearRect(0, 0, small.c.width, small.c.height);
    live.render(small.g);
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(small.c, 0, 0, cv.width, cv.height);
    card.style.visibility = live.nearLocked() ? 'visible' : 'hidden';
    for (const d of live.doors) setPlate(d.plate, d.locked, d.label);
  };
  draw();
  return { wrap, st, draw, card, cv };
}

function box(label: string, el: HTMLElement) {
  const b = document.createElement('div');
  b.className = 'box';
  b.innerHTML = `<b>${label}</b>`;
  b.append(el);
  return b;
}

function planBox(b: Built, title: string, notes: string) {
  const c = drawStatic(b, true);
  c.style.cssText = '';
  const wrap = document.createElement('div');
  wrap.append(c);
  const rep = analyze(b);
  const ul = document.createElement('ul');
  ul.className = 'stat';
  ul.innerHTML = rep.lines.map((l) => `<li class="${l.bad ? 'bad' : 'okk'}">${l.text}</li>`).join('');
  const p = document.createElement('p');
  p.className = 'cap';
  p.style.maxWidth = 'none';
  p.textContent = notes;
  wrap.append(ul, p);
  return box(title, wrap);
}

/** x2 crop of a static picture. */
function staticCrop(b: Built, tx0: number, ty0: number, tw: number, th: number, scale: number, marks = false) {
  const full = drawStatic(b, marks);
  const { c, g } = mk(tw * TILE * scale, th * TILE * scale);
  g.drawImage(full, (tx0 - BX) * TILE, (ty0 - BY) * TILE, tw * TILE, th * TILE, 0, 0, c.width, c.height);
  c.style.cssText = 'display:block;border:2px solid var(--ink);border-radius:8px;image-rendering:pixelated';
  return c;
}

async function main() {
  const [rooms, decor, condo] = await Promise.all([
    loadRooms().catch(() => null),
    loadDecor(),
    new Promise<HTMLImageElement>((ok) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.src = '/doors/animated_door_condominium_2.png';
    }),
  ]);
  roomsImg = rooms;
  decorImg = decor;
  condoDoor = condo;
  const app = document.getElementById('app')!;
  const b2 = build(2);
  const b4 = build(4);

  // (a) the whole plan at both corridor widths
  const secA = document.createElement('section');
  secA.dataset.sec = 'a';
  secA.innerHTML =
    '<h2>ก. ผังออฟฟิศทั้งชุด มีผนังหน้าสูงทุกห้อง ทางเดินกว้างเดิม 2 ช่อง เทียบกับกว้าง 4 ช่อง</h2><p class="sub">ซ้าย: ผังเดิมของเกม ทางเดินหลักลึก 2 ช่อง · ขวา: ทางเดินหลักลึก 4 ช่อง ห้องแถวล่าง (ห้องส่วนตัว 5 ถึง 8) เลื่อนลง 2 ช่อง ที่ดินขยายตาม ประตูห้องล่างย้ายไปตรงกับประตูห้องบน และตัดหน้าต่างผนังเหนือออก · ย่อ 50 เปอร์เซ็นต์ · แดง = ผนังหน้าทับห้องอื่นหรือออกนอกที่ดิน ม่วง = พรมทับกำแพงห้อง · ประตูเปิดของห้องแถวล่างอยู่ที่ผนังเหนือ ใส่ประตูอัตโนมัติในผนังเหนือ (ผนังหน้าสูง 2 แถวของห้องเอง) พรมวางในทางเดินหน้าประตู ผนังหน้าของห้องแถวล่างฝั่งใต้ยื่นลงไปบนที่ว่างนอกผัง</p>';
  const plans = document.createElement('div');
  plans.className = 'plans';
  plans.append(
    planBox(
      b2,
      'ทางเดิน 2 ช่อง (ผังปัจจุบัน)',
      'ผนังหน้า 2 แถวเต็มความลึกทางเดิน (y 22 ถึง 23) พรมหน้าประตูห้องบนตกไปบนกำแพงเหนือของห้องล่าง และพรมหน้าประตูห้องล่างตกไปบนผนังหน้าของห้องบน',
    ),
    planBox(
      b4,
      'ทางเดิน 4 ช่อง (แถวล่างเลื่อนลง 2 ช่อง)',
      'ใต้ผนังหน้าเหลือทางเดิน 2 ช่อง (y 24 ถึง 25) พรมของประตูทั้งบนและล่างวางอยู่ในแถวนั้น ไม่ทับอะไร',
    ),
  );
  secA.append(plans);
  app.append(secA);

  // door inventory: every doorway of the plan and the wall it is on
  const secD = document.createElement('section');
  secD.dataset.sec = 'd';
  const wallOf = (q: PlanRoomPlaced, d: Door) =>
    d.y === q.rect.y && d.h >= 2
      ? 'เหนือ'
      : d.y + d.h - 1 === q.rect.y + q.rect.h - 1 && d.h === 1
        ? 'ใต้'
        : d.x === q.rect.x
          ? 'ตะวันตก'
          : 'ตะวันออก';
  const rows = b4.rooms
    .map((q) =>
      q.doors
        .map((d) => {
          const w = wallOf(q, d);
          const made = w === 'เหนือ' || w === 'ใต้';
          return `<tr><td>${q.name}</td><td>ผนัง${w}</td><td>x ${d.x} ถึง ${d.x + d.w - 1}, y ${d.y}${d.h > 1 ? ` ถึง ${d.y + d.h - 1}` : ''}</td><td>${made ? 'ประตูอัตโนมัติในหน้านี้' : 'ผนังข้าง ยังไม่ใส่ประตู'}</td></tr>`;
        })
        .join(''),
    )
    .join('');
  secD.innerHTML = `<h2>ง. ประตูทุกบานของผัง และผนังที่ประตูอยู่ (มี ${b4.rooms.reduce((n, q) => n + q.doors.length, 0)} ช่อง)</h2>
    <table style="border-collapse:collapse;font-size:13px"><thead><tr><th align="left" style="padding:2px 14px 2px 0">ห้อง</th><th align="left" style="padding:2px 14px 2px 0">ผนัง</th><th align="left" style="padding:2px 14px 2px 0">ช่อง (เลขช่อง)</th><th align="left">สถานะในหน้านี้</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="cap" style="max-width:none">ไม่มีประตูผนังข้าง (ตะวันออก/ตะวันตก) ในผังนี้เลย · ออฟฟิศ แพนทรี ห้องน้ำ และห้องส่วนตัว 1 ถึง 4 อยู่ผนังใต้ · ห้องส่วนตัว 5 ถึง 8 อยู่ผนังเหนือ · ห้องประชุมเดิมของบ้านหลังแรก (วาดด้วยโค้ดเก่า ไม่ได้อยู่ในผังนี้) มีประตูที่ผนังซ้าย (ตะวันตก) ทางออกที่ x 722 y 248 หันเข้าบ้านเดิม ไม่ได้เปิดสู่ทางเดินเล็ก 2 ช่อง (x 59 ถึง 60) ของผัง · ทางเดินเล็กนั้นวิ่งชิดผนังตะวันตกของออฟฟิศแต่ไม่มีช่องเปิด เพราะเกมเจาะประตูเฉพาะเมื่อทางเดินพาดผ่านผนัง</p>`;
  app.append(secD);

  // (b) playable
  const secB = document.createElement('section');
  secB.dataset.sec = 'b';
  secB.innerHTML = `<h2>ข. เดินจริงในทางเดิน 4 ช่อง</h2><p class="sub">คลิกที่ฉากแล้วเดินด้วยลูกศรหรือ WASD · ผนังหน้าเป็นของตัน ชนแล้วเดินขึ้นไม่ได้ · ประตูอัตโนมัติ: เปิดเมื่อมีคนอยู่ในระยะ ${TRIGGER} พิกเซลรอบประตู เฟรมละ ${FRAME_MS} มิลลิวินาที (8 เฟรม) ปิดหลังไม่มีใครอยู่ในระยะ ${CLOSE_DELAY} มิลลิวินาที (ไม่ปิดใส่คนที่ยังอยู่ในช่องประตู) · ห้อง 2 (ประตูผนังหน้าฝั่งใต้ห้องบน) ล็อกอยู่ (ไม่เปิด ขึ้นการ์ดเคาะ) ส่วนประตูอื่นไม่ล็อก · ประตูห้องล่างอยู่ในผนังเหนือของห้องนั้น เดินลงจากทางเดินเข้าห้อง ประตูเปิดเอง พรมวางในทางเดินหน้าประตู · ภายในห้องด้านบนมองเห็นครบ เพราะผนังหน้าอยู่ด้านนอก · ชนเฟอร์นิเจอร์ในห้องยังไม่ได้ทำ (มีแค่กำแพงและผนังหน้า)</p>`;
  const live = new Live(b4);
  const S2 = live.find('ห้องส่วนตัว 2', 's');
  const N6 = live.find('ห้องส่วนตัว 6', 'n');
  if (S2) S2.locked = true;
  const lv = liveView(live);
  (window as unknown as { __live: Live }).__live = live; // pilot-only hook for the test script
  lv.st.tabIndex = 0;
  lv.st.dataset.live = '1';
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
  lv.st.addEventListener('keydown', (e) => {
    if (e.code in MOVE) {
      keys.add(e.code);
      e.preventDefault();
    }
  });
  lv.st.addEventListener('keyup', (e) => keys.delete(e.code));
  lv.st.addEventListener('blur', () => keys.clear());
  lv.st.addEventListener('click', () => lv.st.focus());
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;align-items:center;gap:14px;margin-top:8px;flex-wrap:wrap';
  const lockBtn = document.createElement('button');
  lockBtn.className = 'btn primary';
  lockBtn.style.cssText = 'flex:none;cursor:pointer';
  lockBtn.textContent = 'ล็อก / ปลดล็อก ห้อง 2';
  lockBtn.addEventListener('click', () => {
    if (S2) S2.locked = !S2.locked;
    lv.st.focus();
  });
  const lockBtn2 = document.createElement('button');
  lockBtn2.className = 'btn primary';
  lockBtn2.style.cssText = 'flex:none;cursor:pointer';
  lockBtn2.textContent = 'ล็อก / ปลดล็อก ห้อง 6 (ห้องล่าง)';
  lockBtn2.addEventListener('click', () => {
    if (N6) N6.locked = !N6.locked;
    lv.st.focus();
  });
  const tgl = document.createElement('label');
  tgl.className = 'tgl';
  tgl.innerHTML = '<input type="checkbox" data-overlay> แสดงกล่องตัน (แดงจาง) และกล่องเท้า (น้ำเงิน)';
  tgl.querySelector('input')!.addEventListener('change', (e) => {
    live.overlay = (e.target as HTMLInputElement).checked;
  });
  const info = document.createElement('span');
  info.className = 'cap';
  info.style.margin = '0';
  bar.append(lockBtn, lockBtn2, tgl, info);
  lv.wrap.insertBefore(bar, lv.card);
  secB.append(box('เล่นเอง', lv.wrap));
  app.append(secB);

  // (c) stills
  const secC = document.createElement('section');
  secC.dataset.sec = 'c';
  secC.innerHTML =
    '<h2>ค. ภาพนิ่ง</h2><p class="sub">ภาพรวมผังทั้งสองความกว้างอยู่ในข้อ ก · ด้านล่าง: ใกล้ทางเดิน 4 ช่อง, ทางเดิน 2 ช่องเทียบ, และตัวละครชนผนังหน้า</p>';
  const stills = document.createElement('div');
  stills.className = 'row';
  const close4 = staticCrop(b4, 108, 19, 24, 11, 3);
  stills.append(box('ใกล้: ทางเดิน 4 ช่อง ประตูบน (ผนังหน้าใต้ห้อง) และประตูล่าง (ผนังเหนือห้องล่าง) พรมเช็ดเท้าในทางเดิน', close4));
  const close2 = staticCrop(b2, 108, 19, 24, 11, 3, true);
  stills.append(box('ใกล้: ทางเดิน 2 ช่อง (ผนังหน้าเต็มทางเดิน พรมทับผนังสีม่วง)', close2));
  secC.append(stills);
  // desk close-up (x4): the lower room's desk with its dual monitors, after the draw-order fix
  const deskRow = document.createElement('div');
  deskRow.className = 'row';
  deskRow.dataset.deskRow = '1';
  deskRow.style.marginTop = '14px';
  deskRow.append(
    box(
      `x4 โต๊ะทำงานห้องล่าง (${OLD_SORT ? 'ก่อนแก้ ลำดับวาดเดิม' : 'หลังแก้ ลำดับวาดเหมือนเกม'})`,
      staticCrop(b4, 111, 29, 8, 5, 4),
    ),
  );
  secC.append(deskRow);
  // x6 crops of an OPEN door: the thin band / cap above the doorway stays, only the leaf's opening shows through
  const openRow = document.createElement('div');
  openRow.className = 'row';
  openRow.style.marginTop = '14px';
  openRow.dataset.openRow = '1';
  const ol = new Live(b4);
  const crop6 = (idx: number, side: 's' | 'n') => {
    const d = ol.doors[idx]!;
    const small = mk(CW * TILE, CH * TILE);
    ol.render(
      small.g,
      { x: -100, y: -100, dir: 'up', step: 0 },
      ol.doors.map((_, i) => (i === idx ? 7 : 0)),
    );
    const sx = d.hinge - CX * TILE - 22;
    const sy = d.top - CY * TILE - (side === 's' ? 30 : 24);
    const { c, g } = mk(66 * 6, 84 * 6);
    g.drawImage(small.c, sx, sy, 66, 84, 0, 0, c.width, c.height);
    c.style.cssText = 'display:block;border:2px solid var(--ink);border-radius:8px;image-rendering:pixelated';
    return c;
  };
  const sIdx = ol.doors.findIndex((d) => d.side === 's');
  const nIdx = ol.doors.findIndex((d) => d.side === 'n');
  openRow.append(
    box('x6: ประตูผนังหน้าฝั่งใต้ เปิด (แถบผนังบางและหมวกเหนือประตูยังอยู่)', crop6(sIdx, 's')),
    box('x6: ประตูผนังเหนือห้องล่าง เปิด (แถวหมวกเหนือประตูยังอยู่)', crop6(nIdx, 'n')),
  );
  secC.append(openRow);
  // x6 mid-doorway stills of a walker passing under the lintel and the wall above the doorway
  const walkRow = document.createElement('div');
  walkRow.className = 'row';
  walkRow.style.marginTop = '14px';
  walkRow.dataset.walkRow = '1';
  const crop6w = (idx: number, side: 's' | 'n', feetInDoor: number, dir: Walker['dir']) => {
    const d = ol.doors[idx]!;
    const small = mk(CW * TILE, CH * TILE);
    const w: Walker = { x: d.hinge + 11, y: d.top + feetInDoor, dir, step: 1 };
    ol.render(
      small.g,
      w,
      ol.doors.map((_, i) => (i === idx ? 7 : 0)),
    );
    const sx = d.hinge - CX * TILE - 22;
    const sy = d.top - CY * TILE - (side === 's' ? 36 : 30);
    const { c, g } = mk(66 * 6, 84 * 6);
    g.drawImage(small.c, sx, sy, 66, 84, 0, 0, c.width, c.height);
    c.style.cssText = 'display:block;border:2px solid var(--ink);border-radius:8px;image-rendering:pixelated';
    return c;
  };
  walkRow.append(
    box('x6 ประตูใต้ เดินขึ้นเข้าห้อง (เท้าลึก 18 พิกเซลในประตู)', crop6w(sIdx, 's', 18, 'up')),
    box('x6 ประตูใต้ เดินลงออกจากห้อง (เท้าลึก 18)', crop6w(sIdx, 's', 18, 'down')),
    box('x6 ประตูใต้ เท้าอยู่ที่เส้นบนประตู (หัวเข้าใต้แถบ)', crop6w(sIdx, 's', 2, 'up')),
  );
  const walkRow2 = document.createElement('div');
  walkRow2.className = 'row';
  walkRow2.style.marginTop = '14px';
  walkRow2.dataset.walkRow2 = '1';
  walkRow2.append(
    box('x6 ประตูเหนือห้องล่าง เดินลงเข้าห้อง (เท้าลึก 18)', crop6w(nIdx, 'n', 18, 'down')),
    box('x6 ประตูเหนือห้องล่าง เดินขึ้นออกไปทางเดิน (เท้าลึก 18)', crop6w(nIdx, 'n', 18, 'up')),
    box('x6 ประตูเหนือห้องล่าง เท้าเพิ่งเข้าประตู (เท้าลึก 8)', crop6w(nIdx, 'n', 8, 'down')),
  );
  secC.append(walkRow, walkRow2);
  // the bump still: a walker pressed against the face between two doors, boxes shown
  const bump = new Live(b4);
  bump.overlay = true;
  const bs = bump.find('ห้องส่วนตัว 2', 's');
  if (bs) bs.locked = true;
  bump.walker = { x: bump.doors[0]!.hinge + 130, y: (22 + 2) * TILE + 6, dir: 'up', step: 0 };
  const bv = liveView(bump);
  const bumpRow = document.createElement('div');
  bumpRow.className = 'row';
  bumpRow.style.marginTop = '14px';
  bumpRow.append(box('ตัวละครชนผนังหน้า (กล่องตันแดง เท้าน้ำเงิน) เดินขึ้นต่อไม่ได้', bv.wrap));
  secC.append(bumpRow);
  app.append(secC);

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
    live.update(dt, Math.sign(ix), ix ? 0 : Math.sign(iy));
    info.textContent = `เฟรมประตู: ${live.doors.map((d) => Math.floor(d.f)).join(' / ')}`;
    lv.draw();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
main();
