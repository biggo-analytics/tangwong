// The door between the house and an area: where it stands on a map, and its picture (ADR 0053).
import type { AreaDoor } from '@tangwong/protocol';

export interface Door {
  /** The middle of the threshold (map px): walking here goes through. */
  x: number;
  y: number;
  side: AreaDoor | 'n';
  area: number;
  name: string;
  people: number;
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

/**
 * The threshold nearest the wanted side of a map. It can be walked to from `from`, its whole opening and the way in from
 * it are free to stand on, and no part of it is over a room or its walls (`walled`).
 */
export function findDoor(
  b: Box,
  side: Door['side'],
  from: { x: number; y: number },
  free: (x: number, y: number) => boolean,
  walled: (x: number, y: number) => boolean,
): { x: number; y: number } | null {
  const cols = Math.floor((b.x1 - b.x0) / STEP) + 1;
  const at = (i: number) => ({ x: b.x0 + (i % cols) * STEP, y: b.y0 + Math.floor(i / cols) * STEP });
  const rows = Math.floor((b.y1 - b.y0) / STEP) + 1;
  const open = new Uint8Array(cols * rows);
  for (let i = 0; i < open.length; i++) {
    const p = at(i);
    open[i] = free(p.x, p.y) ? 1 : 0;
  }
  // flood from where people stand when they come in
  const reached = new Uint8Array(open.length);
  const sc = Math.round((from.x - b.x0) / STEP);
  const sr = Math.round((from.y - b.y0) / STEP);
  const queue: number[] = [];
  for (let dr = -2; dr <= 2; dr++)
    for (let dc = -2; dc <= 2; dc++) {
      const i = (sr + dr) * cols + sc + dc;
      if (sc + dc >= 0 && sc + dc < cols && open[i] && !reached[i]) {
        reached[i] = 1;
        queue.push(i);
      }
    }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h]!;
    for (const j of [i - cols, i + cols, i % cols ? i - 1 : -1, i % cols < cols - 1 ? i + 1 : -1])
      if (j >= 0 && open[j] && !reached[j]) {
        reached[j] = 1;
        queue.push(j);
      }
  }
  const [ux, uy] = INWARD[side];
  const clear = (x: number, y: number) => {
    for (let along = -4; along <= DOOR_AGAIN + 4; along += 4)
      // the middle half of the opening is enough: a path two tiles wide must be able to hold a door
      for (let across = -DOOR_HALF / 2; across <= DOOR_HALF / 2; across += 7) {
        const px = x + ux * along + Math.abs(uy) * across;
        const py = y + uy * along + Math.abs(ux) * across;
        if (!free(px, py) || walled(px, py)) return false;
      }
    return true;
  };
  let best: { x: number; y: number } | null = null;
  let score = Number.POSITIVE_INFINITY;
  for (const i of queue) {
    const p = at(i);
    // nearest the wanted edge first, then its middle
    const depth = side === 'n' ? p.y - b.y0 : side === 's' ? b.y1 - p.y : side === 'w' ? p.x - b.x0 : b.x1 - p.x;
    const off = side === 'n' || side === 's' ? Math.abs(p.x - (b.x0 + b.x1) / 2) : Math.abs(p.y - (b.y0 + b.y1) / 2);
    const away = Math.hypot(p.x - from.x, p.y - from.y) < 48 ? 10_000 : 0;
    const s = depth * 3 + off + away;
    if (s < score && clear(p.x, p.y)) {
      score = s;
      best = p;
    }
  }
  return best;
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

/** A name plate at the first of these places where it covers no room; none free: it is left out. */
function label(
  g: CanvasRenderingContext2D,
  text: string,
  places: [number, number][],
  walled: (x: number, y: number) => boolean,
) {
  const w = Math.round(g.measureText(text).width + 8);
  const spot = places.find(([x, y]) => {
    for (let dx = -w / 2; ; dx = Math.min(dx + 8, w / 2)) {
      if (walled(x + dx, y - 6) || walled(x + dx, y + 6)) return false;
      if (dx >= w / 2) return true;
    }
  });
  if (!spot) return undefined;
  const [x, y] = spot;
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.fillRect(Math.round(x - w / 2), y - 6, w, 12);
  g.fillStyle = '#3A3F5C';
  g.fillText(text, x, y + 0.5);
  return spot;
}

export function drawDoor(
  g: CanvasRenderingContext2D,
  d: Door,
  font: string,
  post: DoorPost | null,
  warn: string,
  walled: (x: number, y: number) => boolean,
) {
  const x = Math.round(d.x);
  const y = Math.round(d.y);
  // the threshold, and a run of fence on each side of it
  const across = d.side === 'n' || d.side === 's';
  g.fillStyle = 'rgba(58,44,40,.28)';
  g.fillRect(x - (across ? 16 : 8), y - (across ? 6 : 16), across ? 32 : 16, across ? 12 : 32);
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
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = d.people ? `${d.name} · ${d.people} คน` : d.name;
  // above the gate, or below it, or to one side: wherever no wall is under it
  const places: [number, number][] = [
    [x, y - 28],
    [x, y + 18],
    [x + 56, y],
    [x - 56, y],
    // a narrow path between rooms: further out, where the ground opens
    [x, y + 52],
    [x, y - 52],
  ];
  const named = label(g, text, d.side === 'n' ? [[x + 56, y + 14], ...places] : places, walled);
  if (warn)
    label(
      g,
      warn,
      // (never on top of the name)
      (
        [
          [x, y - 42],
          [x, y + 52],
          [x, y + 68],
          [x + 84, y - 14],
          [x - 84, y - 14],
        ] as [number, number][]
      ).filter(([px, py]) => !named || Math.abs(py - named[1]) >= 14 || Math.abs(px - named[0]) >= 120),
      walled,
    );
  g.textAlign = 'left';
}
