// The map engine's part of the areas (ADR 0053): the door between the house and an area (where it stands on a map, its
// picture and its sign), the way through it, and what only an area's map has.
import {
  type AreaDoor,
  type AreaIcon,
  areaOfZone,
  areaZone,
  boxOnLand,
  type Layout,
  plotStep,
  TILE,
  type TileRect,
} from '@tangwong/protocol';
import { areaLayout } from '@tangwong/protocol/area-ground';
import * as A from '../art/art.js';
import { DAY_MS, DECOR_BY_ID, decorAs, decorLoaded, decorNow, ensurePacks, GROW_STAGES, ownImage } from '../art/decor';
import { toast } from '../lib/store';
import type { DrawItem, World } from './engine';
import '../styles/area-door.css';

export interface Door {
  /** The middle of the threshold (map px): walking here goes through. */
  x: number;
  y: number;
  side: AreaDoor | 'n';
  area: number;
}
export const OPPOSITE: Record<AreaDoor, AreaDoor | 'n'> = { s: 'n', w: 'e', e: 'w' };
/** Half the width of the opening, and how deep from the threshold counts as going through. */
export const DOOR_HALF = 14;
export const DOOR_DEPTH = 12;
/** How far inward one arrives, and how far away I must be before the door takes me again. */
export const DOOR_AGAIN = 32;
/** Inward step from the threshold to where someone arriving stands. */
const INWARD: Record<Door['side'], [number, number]> = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] };

export const arrivalAt = (d: Door) => {
  const [ux, uy] = INWARD[d.side];
  return { x: d.x + ux * DOOR_AGAIN, y: d.y + uy * DOOR_AGAIN };
};

/** Is (x, y) in the opening of this door? */
export const inDoorway = (d: Door, x: number, y: number) => {
  const across = d.side === 'n' || d.side === 's';
  return Math.abs(across ? x - d.x : y - d.y) <= DOOR_HALF && Math.abs(across ? y - d.y : x - d.x) <= DOOR_DEPTH;
};

type Box = { x0: number; y0: number; x1: number; y1: number };
const STEP = 8;

/** What the search for a door knows of a map. */
export interface Ground {
  bounds: Box;
  /** Is there land under the feet of somebody standing here? */
  land(x: number, y: number): boolean;
  /** What stands in the way: x, y, width and height, in map px. */
  solids: readonly (readonly [number, number, number, number])[];
  /** Is this point over a room or its walls? */
  walled(x: number, y: number): boolean;
}

/**
 * The threshold nearest the wanted side of a map. It can be walked to from `from`, its whole opening and the way in from
 * it are free to stand on, and no part of it is over a room or its walls.
 */
export function findDoor(
  { bounds: b, land, solids, walled }: Ground,
  side: Door['side'],
  from: { x: number; y: number },
): { x: number; y: number } | null {
  const cols = Math.floor((b.x1 - b.x0) / STEP) + 1;
  const rows = Math.floor((b.y1 - b.y0) / STEP) + 1;
  const at = (i: number) => ({ x: b.x0 + (i % cols) * STEP, y: b.y0 + Math.floor(i / cols) * STEP });
  // feet are 10 px wide and 4 deep, over (x, y): each solid takes the grid points where they would meet it
  const shut = new Uint8Array(cols * rows);
  for (const [x, y, w, h] of solids) {
    const c1 = Math.min(cols, Math.ceil((x + w + 5 - b.x0) / STEP));
    const r1 = Math.min(rows, Math.ceil((y + h + 4 - b.y0) / STEP));
    for (let r = Math.max(0, Math.floor((y - b.y0) / STEP) + 1); r < r1; r++)
      for (let c = Math.max(0, Math.floor((x - 5 - b.x0) / STEP) + 1); c < c1; c++) shut[r * cols + c] = 1;
  }
  // flood from where people stand when they come in; every point is looked at once
  const queue: number[] = [];
  const reach = (i: number) => {
    if (shut[i]) return;
    shut[i] = 1;
    const p = at(i);
    if (land(p.x, p.y)) queue.push(i);
  };
  const sc = Math.round((from.x - b.x0) / STEP);
  const sr = Math.round((from.y - b.y0) / STEP);
  for (let r = Math.max(0, sr - 2); r <= Math.min(rows - 1, sr + 2); r++)
    for (let c = Math.max(0, sc - 2); c <= Math.min(cols - 1, sc + 2); c++) reach(r * cols + c);
  for (const i of queue) {
    if (i >= cols) reach(i - cols);
    if (i < cols * (rows - 1)) reach(i + cols);
    if (i % cols) reach(i - 1);
    if (i % cols < cols - 1) reach(i + 1);
  }
  const free = (x: number, y: number) =>
    land(x, y) &&
    !walled(x, y) &&
    !solids.some(([sx, sy, w, h]) => x - 5 < sx + w && x + 5 > sx && y - 4 < sy + h && y > sy);
  const [ux, uy] = INWARD[side];
  const clear = ({ x, y }: { x: number; y: number }) => {
    for (let along = -4; along <= DOOR_AGAIN + 4; along += 4)
      // the middle half of the opening is enough: a path two tiles wide must be able to hold a door
      for (let across = -DOOR_HALF / 2; across <= DOOR_HALF / 2; across += 7)
        if (!free(x + ux * along + Math.abs(uy) * across, y + uy * along + Math.abs(ux) * across)) return false;
    return true;
  };
  const score = (i: number) => {
    const p = at(i);
    // nearest the wanted edge first, then its middle
    const depth = side === 'n' ? p.y - b.y0 : side === 's' ? b.y1 - p.y : side === 'w' ? p.x - b.x0 : b.x1 - p.x;
    const off = side === 'n' || side === 's' ? Math.abs(p.x - (b.x0 + b.x1) / 2) : Math.abs(p.y - (b.y0 + b.y1) / 2);
    return depth * 3 + off + (Math.hypot(p.x - from.x, p.y - from.y) < 48 ? 10_000 : 0);
  };
  // best first, so the ground around it is looked at for a few of them only. A score (in halves) and its point are one
  // number: thousands of plain numbers are put in order several times faster than with a function that compares
  const all = shut.length;
  const order = Float64Array.from(queue, (i) => Math.round(score(i) * 2) * all + i).sort();
  const found = order.find((v) => clear(at(v % all)));
  return found === undefined ? null : at(found % all);
}

/** The pack's fence post: a door is a gap in a short run of fence. */
export const DOOR_POST = 'ff-wooden-fence-type-3-brown-single';
/** How near a door the warning about voices shows. */
export const DOOR_NEAR = 56;
export interface DoorPost {
  img: CanvasImageSource;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What stands at a door: a gap in a short run of fence, and arrows on the ground that point the way out. */
export function drawGate(
  g: CanvasRenderingContext2D,
  d: Door,
  post: DoorPost | null,
  walled: (x: number, y: number) => boolean,
) {
  const x = Math.round(d.x);
  const y = Math.round(d.y);
  const across = d.side === 'n' || d.side === 's';
  g.fillStyle = 'rgba(58,44,40,.34)';
  g.fillRect(x - (across ? 16 : 8), y - (across ? 7 : 16), across ? 32 : 16, across ? 14 : 32);
  const [ix, iy] = INWARD[d.side];
  g.fillStyle = 'rgba(255,255,255,.72)';
  for (const from of [3, -3])
    for (let i = -4; i <= 4; i++) {
      // a chevron: the further from its middle, the further back
      const out = from + Math.abs(i) - 2;
      g.fillRect(x + ix * out + (across ? i : 0) - 1, y + iy * out + (across ? 0 : i) - 1, 2, 2);
    }
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const px = x + (across ? s * (20 + i * 12) : 0);
      const py = y + (across ? 4 : s * (20 + i * 12));
      if (walled(px, py)) continue;
      if (post) g.drawImage(post.img, post.x, post.y, post.w, post.h, px - post.w / 2, py - post.h, post.w, post.h);
      else {
        g.fillStyle = '#8a5a3c';
        g.fillRect(px - 2, py - 12, 4, 12);
      }
    }
}

export interface DoorSign {
  icon: AreaIcon | 'house';
  name: string;
  people: number;
  /** A word for whoever stands at the door ('' = nobody near). */
  note: string;
}

/**
 * Where a sign of this size (map px) goes: beside the gate, clear of the way through it, wholly in view and over no room when
 * there is such a place; else pushed into view. Its middle, or null when the door is out of view.
 */
export function signPlace(
  d: Door,
  w: number,
  h: number,
  view: Box,
  walled: (x: number, y: number) => boolean,
): { x: number; y: number } | null {
  if (d.x < view.x0 - 24 || d.x > view.x1 + 24 || d.y < view.y0 - 24 || d.y > view.y1 + 24) return null;
  const across = d.side === 'n' || d.side === 's';
  const [ix, iy] = INWARD[d.side];
  // past the last post on either side; outside the gate; on the way in, as the last choice
  const spots = across
    ? [
        { x: d.x + 54 + w / 2, y: d.y - 4 },
        { x: d.x - 54 - w / 2, y: d.y - 4 },
        { x: d.x, y: d.y - iy * (26 + h / 2) },
        { x: d.x, y: d.y + iy * (40 + h / 2) },
      ]
    : [
        { x: d.x, y: d.y - 64 - h / 2 },
        { x: d.x, y: d.y + 52 + h / 2 },
        { x: d.x + ix * (40 + w / 2), y: d.y },
      ];
  const into = (v: number, half: number, lo: number, hi: number) =>
    hi - lo < half * 2 ? (lo + hi) / 2 : Math.min(hi - half, Math.max(lo + half, v));
  const placed = spots.map((s) => {
    const at = { x: into(s.x, w / 2, view.x0, view.x1), y: into(s.y, h / 2, view.y0, view.y1) };
    // (a sign may slide along its edge of the map to stay in view, but not onto the way through)
    const slid =
      Math.abs(across ? at.y - s.y : at.x - s.x) > (across ? h : w) || Math.hypot(at.x - s.x, at.y - s.y) > w;
    const onWay = Math.abs(at.x - d.x) < w / 2 + 14 && Math.abs(at.y - d.y) < h / 2 + 14;
    let over = false;
    for (const i of [-1, -0.5, 0, 0.5, 1])
      for (const j of [-1, 1]) if (walled(at.x + (i * w) / 2, at.y + (j * h) / 2)) over = true;
    return { at, cost: (onWay ? 4 : 0) + (slid ? 2 : 0) + (over ? 1 : 0) };
  });
  return placed.reduce((a, b) => (b.cost < a.cost ? b : a)).at;
}

/** The sign itself, drawn in screen pixels so that its words are as sharp as every other name on the map. */
export function drawSign(
  g: CanvasRenderingContext2D,
  d: Door,
  sign: DoorSign,
  o: { S: number; ox: number; oy: number; k: number; view: Box; walled: (x: number, y: number) => boolean },
) {
  const { S, k } = o;
  const font = (weight: number, px: number) => {
    g.font = `${weight} ${Math.round(px * k)}px Anuphan, "Noto Sans Thai", sans-serif`;
  };
  const people = sign.people ? `${sign.people} คน` : '';
  font(500, 11);
  const pw = people ? g.measureText(people).width + 8 * k : 0;
  const nw = sign.note ? g.measureText(sign.note).width : 0;
  font(600, 13);
  const w = Math.max(34 * k + g.measureText(sign.name).width + pw, 12 * k + nw) + 12 * k;
  const h = (sign.note ? 46 : 28) * k;
  const at = signPlace(d, w / S, h / S, o.view, o.walled);
  if (!at) return;
  const x = Math.round(at.x * S - o.ox - w / 2);
  const y = Math.round(at.y * S - o.oy - h / 2);
  g.save();
  g.shadowColor = 'rgba(0,0,0,.34)';
  g.shadowBlur = 6 * k;
  g.shadowOffsetY = k;
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(x, y, w, h, 14 * k);
  g.fill();
  g.restore();
  // the picture of what is behind the door: green for an area, the house's own colour for home
  g.fillStyle = sign.icon === 'house' ? '#4a4fe0' : '#2a8a4e';
  g.beginPath();
  g.arc(x + 15 * k, y + 14 * k, 10 * k, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.translate(x + 8.4 * k, y + 7.4 * k);
  g.scale((13.2 * k) / 24, (13.2 * k) / 24);
  g.strokeStyle = '#fff';
  g.lineWidth = 2.5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke(new Path2D(/ d="([^"]+)/.exec(A.icon(sign.icon))?.[1]));
  g.restore();
  g.textBaseline = 'middle';
  g.fillStyle = '#252a47';
  g.fillText(sign.name, x + 31 * k, y + 14.5 * k);
  font(500, 11);
  g.fillStyle = '#5a6080';
  if (people) g.fillText(people, x + w - pw - 4 * k, y + 14.5 * k);
  if (sign.note) g.fillText(sign.note, x + 12 * k, y + 35 * k);
}

/** How long the screen takes to darken before a change of area (and to lighten after). */
const FADE_MS = 250;

/** What the house answers when something about an area cannot be done. */
const ERRORS: Record<string, string> = {
  no_area: 'ไม่พบพื้นที่นี้แล้ว',
  area_full: 'มีพื้นที่ครบแล้ว',
  area_gone_full: 'มีพื้นที่ที่ลบไว้มากเกินไป กู้คืนหรือรอให้ครบ 7 วันก่อน',
  area_name: 'มีพื้นที่ชื่อนี้แล้ว ลองชื่ออื่น',
  area_door: 'ประตูด้านนี้มีพื้นที่อื่นใช้อยู่',
  area_item: 'ของชิ้นนี้วางได้เฉพาะในบ้าน',
  area_gone: 'พื้นที่นั้นถูกลบแล้ว พากลับเข้าบ้าน',
};

/**
 * What the map engine does about areas, one for each World. Only a house that has an area fetches it; whoever is in an area
 * came through `go`, so it is always there in one.
 */
export class Gates {
  /** The doors on the map I am on, and what they were looked for with: another of these, and they are looked for again. */
  private doors: Door[] = [];
  private madeOf: unknown[] = [];
  readonly errors = ERRORS;
  /** False until I have stepped away from the door I stand at. */
  private armed = false;
  private crossing = false;
  private veil: HTMLElement | null = null;
  /** The area my own position belongs to. */
  private shown = 0;
  private zone: A.Zone | null = null;
  /** The fence piece the doors are made of; null until its pack has come (the door is then drawn in code). */
  private post: DoorPost | null = null;
  /** The pictures of the crops are on their way. */
  private cropsAsked = false;

  constructor(private readonly w: World) {
    ensurePacks([DOOR_POST]).then(
      () => {
        const d = DECOR_BY_ID.get(DOOR_POST);
        const img = d && ownImage(d);
        if (!img) return;
        const ready = () => {
          this.post = { img, x: d.x, y: d.y, w: d.w, h: d.h };
          w.resumeMap();
        };
        if (img.complete) ready();
        else img.addEventListener('load', ready, { once: true });
      },
      () => {},
    );
  }

  /** The map of the area I am in; none in the house, whose map is its own layout. */
  land(): Layout | undefined {
    const { areas, area } = this.w.c.house;
    const here = areas.value.find((a) => a.id === area.value);
    return here && areaLayout(here);
  }

  /** The area I am in as a place, the same object while nothing about it changes; null in the house. */
  place(): A.Zone | null {
    const { house } = this.w.c;
    const id = areaZone(house.area.value);
    if (!house.area.value) return null;
    const name = house.areaName(house.area.value);
    if (this.zone?.id !== id || this.zone.name !== name) this.zone = { id, name, r: [0, 0, 0, 0], act: null };
    return this.zone;
  }

  /** The doors on the map I am on. */
  list(): readonly Door[] {
    const { w } = this;
    const areas = w.c.house.areas.value;
    const here = w.c.house.area.value;
    // furniture moved, or newly arrived, may stand in the way
    const now = [areas, here, w.geo, w.decor];
    if (now.some((v, i) => v !== this.madeOf[i])) {
      this.madeOf = now;
      this.doors = [];
      // what never moves by itself: a passing car or a locked room must not put the door elsewhere for some of us
      const solids = [...A.SOLIDS, ...w.geo.solids];
      for (const q of w.index().pieces) solids.push(...q.solids);
      const land = (x: number, y: number) => boxOnLand(w.geo, x - 5, y - 4, 10, 4);
      const ground = { bounds: w.geo.bounds, land, solids, walled: this.walled };
      for (const a of areas) {
        if (here && a.id !== here) continue;
        const side = here ? OPPOSITE[a.door] : a.door;
        const at = findDoor(ground, side, w.entrance());
        if (at) this.doors.push({ ...at, side, area: here ? 0 : a.id });
      }
    }
    return this.doors;
  }

  /** Is this point over a room or its walls (the outside face under it too)? Doors and their names keep off. */
  private walled = (x: number, y: number) => {
    const { rooms, faces } = this.w.geo;
    const inside = (r: TileRect) =>
      x >= r.x * TILE && x < (r.x + r.w) * TILE && y >= r.y * TILE && y < (r.y + r.h) * TILE;
    return rooms.some((r) => inside(r.footprint)) || faces.some((f) => inside(f.rect));
  };

  draw(g: CanvasRenderingContext2D) {
    for (const d of this.list()) drawGate(g, d, this.post, this.walled);
  }

  /** The signs at the doors: what is behind each, and how voices go when I am about to walk through. */
  signs(g: CanvasRenderingContext2D, k: number) {
    const { S, ox, oy, hud, dpr, cv, self, c } = this.w;
    const { house } = c;
    const pad = 10 * k;
    // the part of the map that no bar covers
    const view = {
      x0: (ox + hud.left * dpr + pad) / S,
      y0: (oy + hud.top * dpr + pad) / S,
      x1: (ox + cv.width - hud.right * dpr - pad) / S,
      y1: (oy + cv.height - hud.bottom * dpr - pad) / S,
    };
    const grouped = house.groupBySid.value.has(house.sid.value);
    for (const d of this.doors) {
      const near = Math.hypot(d.x - self.x, d.y - self.y) < DOOR_NEAR;
      let people = 0;
      for (const e of house.ents.values()) if (areaOfZone(e.zone) === d.area) people++;
      drawSign(
        g,
        d,
        {
          icon: house.areas.value.find((a) => a.id === d.area)?.icon ?? 'house',
          name: house.areaName(d.area),
          people,
          note: !near ? '' : grouped ? 'กลุ่มที่คุยอยู่ยังได้ยินกัน' : 'ได้ยินเฉพาะคนที่อยู่ในนั้น',
        },
        { S, ox, oy, k, view, walled: this.walled },
      );
    }
  }

  /** The screen goes dark when I leave a map, and light again on the next one, with the name of where I am going or came. */
  private fade(area: number, going: boolean) {
    const { cv, c } = this.w;
    this.veil?.remove();
    this.veil = document.createElement('div');
    this.veil.className = `area-fade ${going ? 'out' : 'in'}`;
    this.veil.setAttribute('role', 'status');
    this.veil.textContent = c.house.areaName(area);
    cv.parentElement?.append(this.veil);
  }

  /**
   * Go to an area (0 = the house): the screen darkens, the house lets me in, and I arrive at the door between the two.
   * `then` runs on the new map while it is still dark. Not let in (it is gone, or the line is down), I stay where I am.
   */
  go(id: number, then?: () => void) {
    const { w } = this;
    const { house } = w.c;
    if (id === house.area.peek()) return then?.();
    if (this.crossing) return;
    this.crossing = true;
    w.target = null;
    this.fade(id, true);
    void new Promise((dark) => setTimeout(dark, FADE_MS))
      .then(() => house.goArea(id))
      .then((there) => {
        this.crossing = false;
        if (there) return then?.();
        this.fade(house.area.peek(), false);
        // (a deleted area has its own words: see the page's answers to errors)
        if (house.areas.peek().some((a) => a.id === id) || !id) toast('ข้ามไปไม่ได้ตอนนี้ ลองอีกครั้ง');
      });
  }

  /** The house put me on another map: its ground and furniture at once, and me at the door between the two. */
  arrive() {
    const { w } = this;
    const { house } = w.c;
    const here = house.area.peek();
    const from = this.shown;
    if (here === from) return;
    this.shown = here;
    w.leaveSpot();
    w.level = null;
    w.idx = null;
    w.setLayout(house.layout.peek());
    w.setDecor(house.decor.peek());
    const doors = this.list();
    const door = doors.find((d) => d.area === from) ?? doors[0];
    Object.assign(w.self, door ? arrivalAt(door) : w.entrance());
    if (door) w.self.dir = ({ n: 'down', s: 'up', w: 'right', e: 'left' } as const)[door.side];
    this.armed = false;
    w.endLook();
    w.updateZone();
    w.sync(performance.now(), true);
    this.fade(here, false);
    w.wake();
  }

  /** Stand next to a person at once, facing them; false when they are not here or there is no room beside them. */
  standBeside(sid: number): boolean {
    const { w } = this;
    const e = w.c.house.ents.get(sid);
    if (!e || !w.onMyFloor(e)) return false;
    const spot = [-20, 20].map((dx) => ({ x: e.tx + dx, y: e.ty })).find((q) => !w.hits(q.x, q.y));
    if (!spot) return false;
    Object.assign(w.self, spot, { dir: spot.x < e.tx ? 'right' : 'left', sit: false, moving: false });
    w.target = null;
    w.first = true;
    w.updateZone();
    return true;
  }

  /** Once a frame: walk through a door I stand in. */
  step() {
    const { w } = this;
    // nobody drives through a door: the car is parked first, and one walks in
    if (w.level || w.decorMode || w.buildMode || w.deskEdit.value !== null || w.myCar()) return;
    const { x, y } = w.self;
    const doors = this.list();
    const near = doors.find((d) => inDoorway(d, x, y));
    if (!doors.some((d) => Math.hypot(d.x - x, d.y - y) < DOOR_AGAIN - 4)) this.armed = true;
    else if (near && this.armed) {
      this.armed = false;
      this.go(near.area);
    }
  }

  /**
   * What grows in an area's plots, drawn on their soil: a shoot when planted, bigger after each watering, full when it can
   * be picked. The house's own garden is shown as before.
   */
  crops(list: DrawItem[]) {
    const { w } = this;
    const { house } = w.c;
    if (!house.area.value) return;
    const now = house.serverNow();
    w.plotSoil().forEach((p, i) => {
      const plot = house.life.value.plots[i];
      if (!plot) return;
      const id = `tree-crop-${plot.crop}`;
      const item = DECOR_BY_ID.get(id);
      if (!item) {
        if (this.cropsAsked) return;
        this.cropsAsked = true;
        const again = () => {
          this.cropsAsked = false;
        };
        // (the line is down: look again a little later, not at every frame)
        ensurePacks([id]).then(
          () => w.wake(),
          () => setTimeout(again, 5000),
        );
        return;
      }
      const stage = plotStep(plot, now) === 'harvest' ? GROW_STAGES : 1 + plot.drops;
      const grown = (days: number) => decorAs(item, decorNow() - days * DAY_MS);
      const d = grown(stage - 1);
      // the next picture is fetched while this one shows: the crop must not blink away when it grows
      decorLoaded(grown(stage));
      list.push({ y: p.y, o: p.y + 0.1, dec: { d, x: p.x + Math.round((TILE - d.w) / 2), turn: 0 } });
    });
  }
}
