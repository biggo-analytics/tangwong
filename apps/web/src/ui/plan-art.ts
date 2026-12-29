import {
  FUSED_RECT,
  HOUSE_RECT,
  type Plan,
  planPiecesOf,
  planRoom,
  type Starter,
  starterPlan,
  TILE,
} from '@tangwong/protocol';

/**
 * Top-down pictures of the ready-made plans for the new-house picker, drawn from the plan's own data (its land, corridors, rooms,
 * doors and furniture where they stand), so the picture is the house. Plain boxes in colours: no art files, so no load.
 */
const INK = '#39304f';
const GRASS = '#9cc77e';
const SAND = '#d9cdb4';

/** Floor and wall colour of a room, from its template (the picture only tells the kinds of room apart). */
const floorOf = (id: string) =>
  /bath/.test(id)
    ? '#dfe9ee'
    : /pantry/.test(id)
      ? '#e9dcc0'
      : /kitchen/.test(id)
        ? '#d8a184'
        : /^farm/.test(id)
          ? /meeting|living/.test(id)
            ? '#c99a6a'
            : '#e0b777'
          : /private/.test(id)
            ? '#dcc19a'
            : /meeting/.test(id)
              ? '#b9c4dc'
              : '#cfd3df';
const wallOf = (id: string) => (/farm-(living|meeting)/.test(id) ? '#b9855a' : '#efe3cb');

/** A piece's colour from its item: what kind of thing it is. */
export function pieceColor(item: string): string {
  if (/rug|mat/.test(item)) return '#c98f6b';
  if (/plant|ficus|flower|vase/.test(item)) return '#58a968';
  if (/chair|stool|sofa|loveseat|bench/.test(item)) return /sofa|loveseat|wing/.test(item) ? '#c8655d' : '#e08a4a';
  if (/desk|table|counter|dining/.test(item)) return '#a9744a';
  if (/pc-|laptop|monitor|printer|tv/.test(item)) return '#4d5678';
  if (/window|picture|board|chart|photo|sea-|clock|lights/.test(item)) return '#a8dcf2';
  if (/bed|pillow/.test(item)) return '#e3d3f2';
  if (/fridge|cooler|vending|sink|toilet|toaster|kettle|mixer/.test(item)) return '#f2f7fa';
  if (/bookshelf|drawer|wardrobe|sideboard|shelf|nightstand/.test(item)) return '#b9c3d4';
  return '#cbb58c';
}

const grassOf = (id: Starter) => (id === 'farmhouse' ? '#a9d18a' : id === 'office-wing' ? '#bcdba0' : SAND);
const lane = (id: Starter) => (id === 'farmhouse' ? '#e6cf9f' : SAND);

/** The part of the map a picture shows, in tiles: the plan's land (a fused plan's under-house strip too). */
export function planBox(plan: Plan): { x: number; y: number; w: number; h: number } {
  const x0 = Math.min(...plan.land.map((r) => r.x));
  const y0 = Math.min(...plan.land.map((r) => r.y));
  const x1 = Math.max(...plan.land.map((r) => r.x + r.w));
  const y1 = Math.max(...plan.land.map((r) => r.y + r.h)) + (plan.fuse ? 3 : 0);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Is this noise: a fixed pseudo-random 0..1 for the n-th speck of grass (the picture is the same every time). */
const rn = (n: number) => {
  const x = Math.sin(n * 127.1 + 31.7) * 43758.5;
  return x - Math.floor(x);
};

/** The short name a room gets on the big picture. */
export const roomTag = (prefab: string, name: string, narrow: boolean): string => {
  let t = /bath/.test(prefab)
    ? 'ห้องน้ำ'
    : name
        .replace(/^ห้อง/, '')
        .replace(/ ?(บ้านไร่|\(.*\)|8 ที่นั่ง)/g, '')
        .trim();
  if (/^ส่วนตัว \d/.test(t) && narrow) t = t.replace('ส่วนตัว ', '');
  return t;
};

export interface DrawOptions {
  /** Write the rooms' names on them (the big picture). */
  names?: boolean;
}

/** Draw the plan on the canvas, filling its size (CSS px; the canvas bitmap follows the screen's pixel ratio). */
export function drawPlan(cv: HTMLCanvasElement, id: Starter, o: DrawOptions = {}): void {
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  const c = W && H ? cv.getContext('2d') : null;
  if (!c) return;
  const r = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * r);
  cv.height = Math.round(H * r);
  const plan = starterPlan(id);
  const box = planBox(plan);
  const s = Math.min((W - 14) / (box.w * TILE), (H - 14) / (box.h * TILE));
  const ox = (W - box.w * TILE * s) / 2 - box.x * TILE * s;
  const oy = (H - box.h * TILE * s) / 2 - box.y * TILE * s;
  c.setTransform(r, 0, 0, r, 0, 0);
  c.fillStyle = GRASS;
  c.fillRect(0, 0, W, H);
  for (let n = 0; n < (W * H) / 900; n++) {
    c.fillStyle = '#8cba70';
    c.fillRect(rn(n) * W, rn(n + 0.5) * H, 4, 1.5);
  }
  c.setTransform(r * s, 0, 0, r * s, r * ox, r * oy);
  const fill = (q: { x: number; y: number; w: number; h: number }, col: string) => {
    c.fillStyle = col;
    c.fillRect(q.x * TILE, q.y * TILE, q.w * TILE, q.h * TILE);
  };
  // the first house: a lawn round the under-house (a fused plan has no lawn: the under-house is part of the plan)
  if (!plan.fuse) fill(HOUSE_RECT.v2, '#a9d18a');
  fill(FUSED_RECT, '#efe3cb');
  fill({ x: FUSED_RECT.x + 0.25, y: FUSED_RECT.y + 1.6, w: FUSED_RECT.w - 0.5, h: FUSED_RECT.h - 1.85 }, '#cfd3df');
  for (const l of plan.land) fill(l, grassOf(id));
  for (const q of plan.corridors) fill(q, lane(id));
  for (const pr of plan.rooms) {
    const q = planRoom(pr)!;
    const X = q.rect.x * TILE;
    const Y = q.rect.y * TILE;
    const pw = q.rect.w * TILE;
    const ph = q.rect.h * TILE;
    c.fillStyle = INK;
    c.fillRect(X - 2, Y - 2, pw + 4, ph + 4);
    c.fillStyle = wallOf(q.p.id);
    c.fillRect(X + 1, Y + 1, pw - 2, ph - 2);
    c.fillStyle = floorOf(q.p.id);
    c.fillRect(X + 7, Y + 30, pw - 14, ph - 42);
    c.fillStyle = '#0000001a';
    c.fillRect(X + 7, Y + 30, pw - 14, 5);
    for (const d of q.doors) {
      c.fillStyle = floorOf(q.p.id);
      c.fillRect(X + d.x * TILE, Y + d.y * TILE - (d.y ? 1 : 3), d.w * TILE, d.h * TILE + 4);
      c.fillStyle = '#8a5c3c';
      if (d.w > 1 || d.h === 1) {
        c.fillRect(X + d.x * TILE - 3, Y + d.y * TILE, 3, d.h * TILE);
        c.fillRect(X + (d.x + d.w) * TILE, Y + d.y * TILE, 3, d.h * TILE);
      }
    }
    // the furniture: a piece stands with its bottom-left corner at (dx, dy)
    for (const p of [...planPiecesOf(q.p, q.doors)].sort((a, b) => a.dy - b.dy)) {
      const px = X + p.dx;
      const py = Y + p.dy - p.h;
      c.fillStyle = INK;
      c.fillRect(px, py, p.w, p.h);
      c.fillStyle = pieceColor(p.item);
      c.fillRect(px + 2, py + 2, Math.max(1, p.w - 4), Math.max(1, p.h - 4));
    }
  }
  if (o.names) {
    c.setTransform(r, 0, 0, r, 0, 0);
    c.font = '600 13px Anuphan, "Noto Sans Thai", Thonburi, sans-serif';
    c.textAlign = 'center';
    for (const pr of plan.rooms) {
      const q = planRoom(pr)!;
      const text = roomTag(q.p.id, q.name, q.rect.w * TILE * s < 74);
      const w = c.measureText(text).width + 12;
      const cx = ox + (q.rect.x + q.rect.w / 2) * TILE * s;
      const cy = oy + (q.rect.y + q.rect.h / 2) * TILE * s - 6;
      c.fillStyle = '#1e2136d9';
      c.beginPath();
      c.roundRect(cx - w / 2, cy, w, 20, 5);
      c.fill();
      c.fillStyle = '#fff';
      c.fillText(text, cx, cy + 14.5);
    }
  }
}
