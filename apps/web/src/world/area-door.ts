// The door between the house and an area: where it stands on a map, and its picture (ADR 0053).
import type { AreaDoor, AreaIcon } from '@tangwong/protocol';
import { AREA_STROKES } from '../art/area-icons';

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
  icon: AreaIcon | 'home';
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

let strokes: Map<string, Path2D> | null = null;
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
  g.fillStyle = sign.icon === 'home' ? '#4a4fe0' : '#2a8a4e';
  g.beginPath();
  g.arc(x + 15 * k, y + 14 * k, 10 * k, 0, Math.PI * 2);
  g.fill();
  strokes ??= new Map(Object.entries(AREA_STROKES).map(([name, path]) => [name, new Path2D(path)]));
  g.save();
  g.translate(x + 8.4 * k, y + 7.4 * k);
  g.scale((13.2 * k) / 24, (13.2 * k) / 24);
  g.strokeStyle = '#fff';
  g.lineWidth = 2.5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke(strokes.get(sign.icon)!);
  g.restore();
  g.textBaseline = 'middle';
  g.fillStyle = '#252a47';
  g.fillText(sign.name, x + 31 * k, y + 14.5 * k);
  font(500, 11);
  g.fillStyle = '#5a6080';
  if (people) g.fillText(people, x + w - pw - 4 * k, y + 14.5 * k);
  if (sign.note) g.fillText(sign.note, x + 12 * k, y + 35 * k);
}
