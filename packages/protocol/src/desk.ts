// What makes an office chair a desk seat: a desk or table right in front of it, in the way it faces. The house and the
// web client both use these functions (with the sizes below), so the card, the claim and the walk-in always agree.
// An armchair, sofa, dining chair or stool is never a desk, and neither is an office chair with nothing in front.

export type SeatFace = 'down' | 'up' | 'left' | 'right';
/** A piece of placed furniture as the house stores it: its item, its bottom-left corner (map px) and its view. */
export interface DeskPiece {
  id?: number;
  /** The chair id of the desk this piece was put on (left out = ordinary furniture). */
  desk?: number;
  item: string;
  x: number;
  y: number;
  turn?: number;
  flip?: boolean;
  /** Stretched size of a table (map px), when it was resized. */
  w?: number;
  h?: number;
}

export const isOfficeChair = (item: string) => item.startsWith('office-chair');

/** Which way an office chair faces, by its view (the pictures' order in the pack: front, left, back, right). */
export function officeChairFace(item: string, turn = 0, flip = false): SeatFace {
  const list: SeatFace[] = item === 'office-chair' ? ['down', 'up'] : ['down', 'left', 'up', 'right'];
  const f = list[((turn % list.length) + list.length) % list.length] ?? 'down';
  return flip ? (f === 'left' ? 'right' : f === 'right' ? 'left' : f) : f;
}

/** The picture size of an office chair seen from the front or back, or from the side. */
export const chairSize = (face: SeatFace) =>
  face === 'left' || face === 'right' ? { w: 12, h: 23 } : { w: 16, h: 21 };

const TABLE_WORDS = /(^|-)(desk|table|workbench|counter)(-|$)/;
const NOT_A_TABLE = /(lamp|phone|papers|book-chair|id-|side-table|low-table|dressing|console)/;
/** Sizes (w, h) of the desks and tables the pack has, by id prefix; others are taken as a typical 32 × 22. */
const SIZES: [RegExp, [number, number]][] = [
  [/^desk-wide-/, [41, 23]],
  [/^desk-straight-/, [32, 19]],
  [/^desk-l-/, [32, 32]],
  [/^(desk-plain|desk-dark)$/, [32, 21]],
  [/^desk-books$/, [25, 26]],
  [/^desk-mirror$/, [32, 30]],
  [/^(table-(beige|grey|wood|white|checker)|meeting-table)$/, [46, 39]],
];
/** Is this item a desk or table, and how big is it? */
export function tableSize(item: string): { w: number; h: number } | null {
  if (!TABLE_WORDS.test(item) || NOT_A_TABLE.test(item)) return null;
  for (const [re, [w, h]] of SIZES) if (re.test(item)) return { w, h };
  return { w: 32, h: 22 };
}

/** How far (px) the table's edge may be from the chair's front and still count as "right in front". */
export const DESK_REACH = 6;

/** The desk or table that stands directly in front of this office chair, the way it faces (the first one in the list). */
export function deskTable<T extends DeskPiece>(chair: DeskPiece, pieces: readonly T[]): T | undefined {
  if (!isOfficeChair(chair.item)) return undefined;
  const face = officeChairFace(chair.item, chair.turn, chair.flip);
  const c = chairSize(face);
  // the chair's box (x, y = bottom-left corner)
  const cl = chair.x;
  const cr = chair.x + c.w;
  const cb = chair.y;
  const ct = chair.y - c.h;
  for (const p of pieces) {
    if (p === chair) continue;
    const s = tableSize(p.item);
    if (!s) continue;
    const tl = p.x;
    const tr = p.x + s.w;
    const tb = p.y;
    const tt = p.y - s.h;
    const midX = (cl + cr) / 2;
    const midY = (cb + ct) / 2;
    switch (face) {
      // the table is above the chair: its bottom edge reaches down to (or into) the chair's top
      case 'up':
        if (midX >= tl && midX <= tr && tb <= ct + DESK_REACH + 4 && tb >= ct - DESK_REACH - 10) return p;
        break;
      case 'down':
        if (midX >= tl && midX <= tr && tt >= cb - DESK_REACH - 4 && tt <= cb + DESK_REACH) return p;
        break;
      case 'left':
        if (midY >= tt && midY <= tb && tr >= cl - DESK_REACH && tr <= cr + DESK_REACH) return p;
        break;
      case 'right':
        if (midY >= tt && midY <= tb && tl >= cr - DESK_REACH && tl <= cl + c.w + DESK_REACH) return p;
        break;
    }
  }
  return undefined;
}

/** Does a desk or table stand directly in front of this office chair, the way it faces? */
export const deskTableInFront = (chair: DeskPiece, pieces: readonly DeskPiece[]): boolean =>
  deskTable(chair, pieces) !== undefined;

// ---------- decorating a desk: the small things on its top ----------

/** Most small pieces one desk holds. The house enforces it; clients show no counter, only a short notice. */
export const DESK_MAX_ITEMS = 40;
/** How deep (px) the feet of a piece on a desk are: pieces may not share feet area. */
export const DESK_FOOT = 4;

export type DeskTopGroup = 'office' | 'plant' | 'food' | 'toy';
/** The pieces that may stand on a desk top: [catalog id, group, picture width in px]. The catalog test checks them. */
export const DESK_TOP: readonly (readonly [string, DeskTopGroup, number])[] = [
  ['pc-setup-1', 'office', 36],
  ['pc-setup-3', 'office', 36],
  ['pc-printer-setup', 'office', 37],
  ['laptop-open', 'office', 13],
  ['monitor-white', 'office', 15],
  ['monitor-dual-blue', 'office', 15],
  ['keyboard', 'office', 25],
  ['desk-lamp-blue', 'office', 15],
  ['lamp-cream', 'office', 12],
  ['pencil-cup', 'office', 11],
  ['paper-pile', 'office', 16],
  ['clock-frog', 'office', 11],
  ['globe-grey', 'office', 13],
  ['trophy-gold', 'office', 11],
  ['cactus-flower', 'plant', 10],
  ['bonsai', 'plant', 15],
  ['flower-pot', 'plant', 12],
  ['flowers-vase-white', 'plant', 14],
  ['money-plant', 'plant', 16],
  ['donut-plate', 'food', 13],
  ['tray-muffin', 'food', 15],
  ['tray-cake', 'food', 15],
  ['tray-croissant', 'food', 15],
  ['bread-loaf', 'food', 13],
  ['fruit-orange', 'food', 12],
  ['burger', 'food', 12],
  ['dish-pizza', 'food', 12],
  ['teddy-sand', 'toy', 15],
  ['teddy-white', 'toy', 15],
  ['plush-grey', 'toy', 16],
  ['plush-elephant', 'toy', 16],
  ['animal-bag-panda', 'toy', 15],
  ['animal-bag-frog', 'toy', 14],
  ['robot-statue', 'toy', 15],
  ['toy-pumpkin', 'toy', 13],
];
/** Other pieces that lie on a desk top in the ready-made rooms (wider PC sets, monitors, printers): owners may move or remove them. */
const DESK_OTHER: readonly (readonly [string, number])[] = [
  ['pc-setup-2', 42],
  ['pc-setup-4', 46],
  ['pc-printer-setup-2', 37],
  ['monitor-black', 15],
  ['monitor-blue', 16],
  ['monitor-dual-black', 15],
  ['desk-lamp-grey', 15],
  ['desk-lamp-black', 15],
  ['desk-lamp-steel', 15],
  ['desk-phone', 10],
  ['printer-dark', 15],
  ['printer-white', 15],
];
const DESK_TOP_W = new Map<string, number>([...DESK_OTHER, ...DESK_TOP.map(([id, , w]) => [id, w] as const)]);
/** Width (px) of a piece that may lie on a desk top (picker or ready-made), or undefined when it may not. */
export const deskTopWidth = (id: string): number | undefined => DESK_TOP_W.get(id);

/** The part of a table that holds things: x0..x1 across, y0..y1 down, and the base lines a piece may have. */
export interface DeskSurface {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  baseMin: number;
  baseMax: number;
}
/** The top of a table piece (x, y = bottom-left, as the house stores it): its picture minus the edge and the front. */
export function deskSurface(table: DeskPiece): DeskSurface {
  const s = tableSize(table.item) ?? { w: 32, h: 22 };
  const w = table.w ?? s.w;
  const h = table.h ?? s.h;
  const top = table.y - h;
  const y1 = top + h - 6;
  const baseMax = y1 - 1;
  return { x0: table.x + 1, x1: table.x + w - 1, y0: top + 1, y1, baseMin: Math.min(top + 6, baseMax), baseMax };
}

/** Where a small piece lands on a desk top: snapped inside the surface, and whether the pointer was on it at all. */
export function deskSpot(s: DeskSurface, w: number, cx: number, cy: number) {
  const inside = cx >= s.x0 && cx <= s.x1 && cy >= s.y0 && cy <= s.y1;
  const x = Math.max(s.x0, Math.min(s.x1 - w, Math.round(cx - w / 2)));
  const base = Math.max(s.baseMin, Math.min(s.baseMax, Math.round(cy)));
  return { x, base, inside };
}

/** A small piece on a desk: left edge, base line and width (map px). */
export interface DeskThing {
  x: number;
  base: number;
  w: number;
}
/** Do the feet of two pieces overlap? Only the feet count (width by DESK_FOOT deep): tall pieces may reach over each other. */
/** Pieces may overhang the edge of the surface by this much (the ready-made rooms' wide PC sets do). */
export const DESK_SLACK = 3;
export const feetOverlap = (a: DeskThing, b: DeskThing) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.base - DESK_FOOT < b.base && b.base - DESK_FOOT < a.base;

export type DeskPlace = 'ok' | 'off_desk' | 'desk_overlap';
/** May a piece with this width stand with its left edge at x and its base line at base, among the others? */
export function deskPlace(s: DeskSurface, t: DeskThing, others: readonly DeskThing[]): DeskPlace {
  if (t.x < s.x0 - DESK_SLACK || t.x + t.w > s.x1 + DESK_SLACK || t.base < s.baseMin || t.base > s.baseMax)
    return 'off_desk';
  return others.some((o) => feetOverlap(t, o)) ? 'desk_overlap' : 'ok';
}

/** Does this loose piece (one that may lie on a desk top) lie on the surface? */
export function onDeskSurface(p: DeskPiece, s: DeskSurface): boolean {
  const w = deskTopWidth(p.item);
  return (
    w !== undefined &&
    p.x >= s.x0 - DESK_SLACK &&
    p.x + w <= s.x1 + DESK_SLACK &&
    p.y >= s.baseMin - 2 &&
    p.y <= s.baseMax + 2
  );
}

/**
 * The pieces on this chair's desk top: those put there for it (`desk` = its id) and the loose pieces of the ready-made
 * rooms (a PC set, a monitor...) that lie on the surface. Empty when no table stands in front of the chair.
 */
export function onDeskTop<T extends DeskPiece>(chair: T, pieces: readonly T[]): T[] {
  const table = deskTable(chair, pieces);
  const s = table && deskSurface(table);
  return pieces.filter((p) => {
    if (p === chair || p === table) return false;
    if (p.desk !== undefined) return p.desk === chair.id;
    return !!s && onDeskSurface(p, s);
  });
}

/** The pieces that ride on a table: those on its surface that belong to a desk, or all of them when it is a desk's table. */
export function ridersOf<T extends DeskPiece>(table: T, pieces: readonly T[], isDeskTable: boolean): T[] {
  const s = deskSurface(table);
  return pieces.filter((p) => p !== table && (isDeskTable || p.desk !== undefined) && onDeskSurface(p, s));
}

const FACE_VECTOR: Record<SeatFace, [number, number]> = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };

/**
 * Turn an offset from a chair (map px) the way the chair turned, from facing `from` to facing `to`: a piece that lay to the
 * chair's right still lies to its right. Positions only (a piece's own picture is not turned).
 */
export function turnOffset(from: SeatFace, to: SeatFace, dx: number, dy: number): { dx: number; dy: number } {
  const [ax, ay] = FACE_VECTOR[from];
  const [bx, by] = FACE_VECTOR[to];
  const cos = ax * bx + ay * by;
  const sin = ax * by - ay * bx;
  // (a - 0 keeps a plain 0 where the product is -0)
  return { dx: dx * cos - dy * sin + 0, dy: dx * sin + dy * cos + 0 };
}
