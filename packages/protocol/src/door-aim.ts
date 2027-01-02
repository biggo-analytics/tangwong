// Where the ประตู tool's pointer lands: which wall tile to tap, and what the picture of the door covers. Only the page
// uses this; the house still gets a plain `door.toggle` with a tile, so old and new clients agree.
import { doorwayProbe, FACE_ROWS, type Layout, type TileRect, toggleDoor } from './layout';

const holds = (r: TileRect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/**
 * The tile to send for a pointer at (px, py), in tiles with fractions. The door is drawn in the tall face under a south
 * wall, so pointing there means that wall; the 2-tile pair is the one centred nearest the pointer; and a pointer up to
 * half a tile off a wall snaps onto it.
 */
export function doorAim(layout: Layout, px: number, py: number): { x: number; y: number } {
  const x = Math.floor(px);
  let y = Math.floor(py);
  let fy = py;
  if (!layout.rooms.some((r) => holds(r, x, y))) {
    const above = layout.rooms.find((r) => holds({ x: r.x, y: r.y + r.h, w: r.w, h: FACE_ROWS }, x, y));
    if (above) {
      y = above.y + above.h - 1;
      fy = y + 0.5;
    }
  }
  const probe = doorwayProbe(layout, x, y);
  const tap = (tx: number, ty: number) => toggleDoor(layout, tx, ty, () => probe);

  /** From a wall tile that opens a door to the tile whose pair sits best under the pointer. */
  const centred = (tx: number, ty: number) => {
    const first = tap(tx, ty);
    if (!first.ok || first.action === 'remove') return { x: tx, y: ty };
    const across = first.rect.w === 2;
    const near = across ? { x: px - tx < 0.5 ? tx - 1 : tx, y: ty } : { x: tx, y: fy - ty < 0.5 ? ty - 1 : ty };
    const t = tap(near.x, near.y);
    const fits =
      t.ok &&
      t.action === 'add' &&
      holds(t.rect, tx, ty) &&
      (across ? t.rect.w === 2 && t.rect.x === near.x : t.rect.h === 2 && t.rect.y === near.y);
    return fits ? near : { x: tx, y: ty };
  };

  const here = tap(x, y);
  if (here.ok || here.reason !== 'not_wall') return centred(x, y);
  const off = (t: { x: number; y: number }) =>
    Math.hypot(Math.max(t.x - px, 0, px - t.x - 1), Math.max(t.y - fy, 0, fy - t.y - 1));
  const beside = [-1, 0, 1]
    .flatMap((dx) => [-1, 0, 1].map((dy) => ({ x: x + dx, y: y + dy })))
    .filter((t) => off(t) <= 0.5)
    .sort((a, b) => off(a) - off(b));
  const hit = beside.find((t) => tap(t.x, t.y).ok);
  return hit ? centred(hit.x, hit.y) : { x, y };
}

/** The tiles a door's preview covers: a south door is drawn down the tall face under its wall, not only on the wall row. */
export function doorShown(layout: Layout, door: TileRect): TileRect {
  const south =
    door.h === 1 && layout.rooms.some((r) => door.y === r.y + r.h - 1 && door.x > r.x && door.x < r.x + r.w - 1);
  return south ? { ...door, h: 1 + FACE_ROWS } : door;
}
