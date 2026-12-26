// The under-house of a map v2 house shrank (floor x 80..528, y 64..320 became x 80..464, y 64..304; the whisper room moved to the
// left, the entrance and the stairs too). A house made before that holds its furniture for the old floor, so the house server runs
// one migration (space-do.ts) that moves it: this file decides where each piece goes. Pure functions, no storage: the server
// reads the rows, asks `planUnderHouse`, and applies what it answers; the same function is tested on its own.
//
// The house server does not know the catalog, but it has the items' sizes (item-sizes.ts, kept in sync with the catalog by a test),
// so a piece is judged by its whole footprint, not only its anchor (x, y = bottom-left corner, as the rows store it): the picture
// must lie on the new floor (or, for a hung picture, on the back wall beside the entrance), its lower part must keep clear of the
// whisper room (walls and inside), its knock spot, the stairs, the stairs' label and the way in from the entrance, what blocks
// walking of it must not be on a pillar or the TV cabinet, and where it is moved to it must not stand on another piece.
// Desks are one unit: the chair, the table and what lies on it move by the same step.
//
// The same machinery moves furniture when a fused plan (compact-c) is placed in a house: the lawn, yard, stairs and the strip
// between the block and the under-house are gone, so everything of the old v2 map that is not inside the building is moved onto
// its floor (`planFuse`, rules FUSE_RULES).
import { type DeskPiece, deskTable, isOfficeChair, onDeskTop, ridersOf, tableSize } from './desk';
import { itemPicture, itemSolids } from './item-sizes';
import { LEGACY_BY, LEGACY_MAP2_V1_WIDE, LEGACY_MAP2_V2_WIDE, type LegacyPiece, legacySet } from './legacy';

/** x0, y0, x1, y1 in map px. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** The floor of a map v2 house's under-house before the shrink, and after it. */
export const UNDER_OLD: Box = { x0: 80, y0: 64, x1: 528, y1: 320 };
export const UNDER_NEW: Box = { x0: 80, y0: 64, x1: 464, y1: 304 };
/** Pieces anchored up to here (the back wall strip is above the floor) hang on the wall. */
export const UNDER_WALL_Y = 64;
/** The old floor with a margin for the wall strip above it and the picture widths at its edge: what the migration looks at. */
const OLD_REACH: Box = { x0: 76, y0: 0, x1: 540, y1: 330 };
/** Where nothing may stand on the new floor: the whisper room and its knock spot, the stairs landing, the way from the entrance in. */
export const UNDER_KEEP_OUT: readonly (readonly [number, number, number, number])[] = [
  [396, 71, 68, 96],
  [376, 107, 22, 34],
  [452, 108, 12, 150],
  [330, 64, 60, 50],
  // the stairs' label ("บันไดขึ้นบ้าน"), which is drawn over the floor's right edge
  [436, 240, 28, 16],
];
/** What already blocks walking on the new floor (x, y, w, h): the TV cabinet and the four pillars' feet. Same as art.js MAPS.v2. */
export const UNDER_SOLIDS: readonly (readonly [number, number, number, number])[] = [
  [240, 66, 64, 20],
  [209, 122, 14, 6],
  [81, 138, 14, 6],
  [209, 202, 14, 6],
  [321, 202, 14, 6],
];
/** How much of a standing piece's picture, measured up from its base, has to keep clear of the keep-out places. */
const BAND = 24;
/** The entrance in the back wall (x): nothing hangs over it. */
export const UNDER_GAP: readonly [number, number] = [336, 384];
/** A hung picture's anchor must be left of this (the back wall ends at the new right edge). */
const WALL_X1 = 452;
/** Anchors of pieces that do not stand on the floor (hung pictures, flat rugs) closer than this, both ways, are one place taken. */
const TAKEN_X = 16;
const TAKEN_Y = 12;
/** How far, and how coarsely, the nearest free spot is looked for. */
const SEARCH_MAX = 360;
const SEARCH_STEP = 8;

/** What a house's under-house allows: where the floor is, what must stay clear, where the entrance is, and what the move looks at. */
interface Rules {
  floor: Box;
  keep: readonly Box[];
  gap: readonly [number, number];
  /** A hung picture's anchor must be left of this. */
  wallX1: number;
  /** A hung picture reaches no higher than this (the back wall's top edge); null: no rule. */
  wallTop: number | null;
}

/** A decor row as the migration reads it. */
export interface UnderRow extends DeskPiece {
  id: number;
  by: string;
  /** The game table a board-game set is bound to (such a piece is never hidden). */
  tbl?: string | null;
}

const inBox = (b: Box, x: number, y: number) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
const tbox = (t: readonly [number, number, number, number]): Box => ({
  x0: t[0],
  y0: t[1],
  x1: t[0] + t[2],
  y1: t[1] + t[3],
});
const KEEP = UNDER_KEEP_OUT.map(tbox);
const SOLID = UNDER_SOLIDS.map(tbox);
const NEW_RULES: Rules = { floor: UNDER_NEW, keep: KEEP, gap: UNDER_GAP, wallX1: WALL_X1, wallTop: null };

/** The entrance of a fused under-house: the 2 tiles of the block's south door above it (tiles 23 and 24). */
export const FUSE_GAP: readonly [number, number] = [368, 400];
/** The back wall's top edge of a fused building (rows 2 and 3 are the wall). */
export const FUSE_WALL_TOP = 32;
/** The old map v2 in px: what a fused plan takes away is everything of it that is not the building. */
export const FUSE_OLD: Box = { x0: 0, y0: 0, x1: 592, y1: 448 };
/** The fused building: the same floor as the shrunk under-house, no stairs (so only the whisper room, its knock spot and the way in are kept clear). */
const FUSE_RULES: Rules = {
  floor: UNDER_NEW,
  keep: UNDER_KEEP_OUT.slice(0, 3).map(tbox),
  gap: FUSE_GAP,
  wallX1: UNDER_NEW.x1,
  wallTop: FUSE_WALL_TOP,
};
/** Do two boxes share area? (touching edges do not count) */
const cross = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const hangs = (y: number) => y <= UNDER_WALL_Y;
const inKeepOut = (x: number, y: number) =>
  UNDER_KEEP_OUT.some(([kx, ky, kw, kh]) => x >= kx && x < kx + kw && y >= ky && y < ky + kh);

/** May a piece anchored here stand on the new floor (or hang on its back wall)? Anchor only: see `underFits` for the whole piece. */
export function underValid(x: number, y: number): boolean {
  if (hangs(y)) return x >= UNDER_NEW.x0 && x <= WALL_X1 && !(x > UNDER_GAP[0] - 16 && x < UNDER_GAP[1]);
  return inBox(UNDER_NEW, x, y) && !inKeepOut(x, y);
}

/**
 * May this piece (its picture and what blocks walking of it, from its item's size) stand where its row says on the new floor, or
 * hang on its back wall? The rule of the migration, not of the editor.
 */
export function underFits(r: DeskPiece, rules: Rules = NEW_RULES): boolean {
  return onBuilding(r, rules) && clearOfKeepOut(r, rules);
}
/** May this piece (its whole footprint) stand in the fused building, where a fused plan moves things to? */
export const fuseFits = (r: DeskPiece): boolean => underFits(r, FUSE_RULES);
/** Does the piece's picture lie on the floor (or, hung, on the back wall)? The place only, not the keep-out places. */
function onBuilding(r: DeskPiece, rules: Rules): boolean {
  const pic = itemPicture(r.item, r.x, r.y, r.turn ?? 0, r.w, r.h);
  const f = rules.floor;
  if (hangs(r.y))
    return (
      pic.x0 >= f.x0 &&
      pic.x1 <= f.x1 &&
      !(pic.x1 > rules.gap[0] && pic.x0 < rules.gap[1]) &&
      (rules.wallTop === null || pic.y0 >= rules.wallTop)
    );
  const band: Box = { ...pic, y0: Math.max(pic.y0, pic.y1 - BAND) };
  return !(pic.x0 < f.x0 || pic.x1 > f.x1 || pic.y1 > f.y1 || band.y0 < f.y0);
}
function clearOfKeepOut(r: DeskPiece, rules: Rules): boolean {
  if (hangs(r.y)) return true;
  const pic = itemPicture(r.item, r.x, r.y, r.turn ?? 0, r.w, r.h);
  const flat = itemSolids(r.item, r.x, r.y, r.turn ?? 0, r.w, r.h).length === 0;
  const band: Box = { ...pic, y0: Math.max(pic.y0, pic.y1 - BAND) };
  // a flat piece is walked over, so the whole of it keeps to the floor and away from the keep-out places; one that stands, its lower part
  if (rules.keep.some((k) => cross(flat ? pic : band, k))) return false;
  return !itemSolids(r.item, r.x, r.y, r.turn ?? 0, r.w, r.h).some((b) => SOLID.some((s) => cross(b, s)));
}

/** Does this anchor lie where the old under-house was (so the migration is the one that has to judge it)? */
export const inOldUnder = (x: number, y: number): boolean => inBox(OLD_REACH, x, y);

/** The same entry of the old and the new first-house lists, in order: where a house piece stood, and where it stands now. */
export function underSeedMoves(): { item: string; from: LegacyPiece; to: LegacyPiece }[] {
  const old = [...LEGACY_MAP2_V1_WIDE, ...LEGACY_MAP2_V2_WIDE];
  const now = legacySet('v2').all;
  return old.map((from, i) => ({ item: from.item, from, to: now[i]! }));
}

export interface UnderMove {
  id: number;
  x: number;
  y: number;
  /** 'seed': a house piece found at its old place; 'off': a piece someone placed that no longer fits. */
  why: 'seed' | 'off';
}
export interface UnderPlan {
  moves: UnderMove[];
  /** Pieces that find no free spot: hidden like a deleted piece (the house's undo bin), so nothing is lost at once. */
  hide: number[];
  /** Pieces that need to move but cannot be hidden (a board-game set is bound to its table) and have no spot: left in place. */
  kept: number[];
}

/**
 * Where everything goes. `live`: every visible piece; `hidden`: pieces in the undo bin (a house piece there is moved with the
 * rest, so undoing the delete does not put it back where the old floor was). `allowed` may refuse a spot (a room someone owns).
 */
export function planUnderHouse(
  live: readonly UnderRow[],
  hidden: readonly UnderRow[] = [],
  allowed: (x: number, y: number) => boolean = () => true,
): UnderPlan {
  return planMoves(live, hidden, allowed, NEW_RULES, true);
}

/**
 * The same for a fused plan (compact-c) placed in a map v2 house: every piece of the old map v2 that is not inside the building
 * (the yard, the stairs, the lawn, the strip above the back wall, a picture hung above the wall) goes to the nearest free valid spot
 * on the floor, whole desks together; with no spot it is hidden like a deleted piece (a game set bound to a table stays and is
 * reported). Pieces already inside the building are left where they are.
 */
export function planFuse(
  live: readonly UnderRow[],
  hidden: readonly UnderRow[] = [],
  allowed: (x: number, y: number) => boolean = () => true,
): UnderPlan {
  return planMoves(live, hidden, allowed, FUSE_RULES, false);
}

/** Is this anchor in the old map v2 (and so a fused plan's business)? Land above it (y 0 and less) is not. */
export const inFuseOld = (x: number, y: number): boolean => y > 0 && inBox(FUSE_OLD, x, y);

// Possible translations are multiples of SEARCH_STEP from the original anchor, even for off-grid pieces.
// Mark the offsets that collide rather than scanning every piece again at each probe.
const RADIUS = SEARCH_MAX / SEARCH_STEP;
const WIDTH = 2 * RADIUS + 1;
function blockOffsets(grid: Uint8Array, left: number, top: number, right: number, bottom: number) {
  // Open intervals: touching edges and exactly TAKEN_X / TAKEN_Y apart are allowed.
  const x0 = Math.max(0, RADIUS + Math.floor(left / SEARCH_STEP) + 1);
  const x1 = Math.min(WIDTH, RADIUS + Math.ceil(right / SEARCH_STEP));
  if (x0 >= x1) return;
  const y0 = Math.max(0, RADIUS + Math.floor(top / SEARCH_STEP) + 1);
  const y1 = Math.min(WIDTH, RADIUS + Math.ceil(bottom / SEARCH_STEP));
  for (let y = y0; y < y1; y++) grid.fill(1, y * WIDTH + x0, y * WIDTH + x1);
}

function planMoves(
  live: readonly UnderRow[],
  hidden: readonly UnderRow[],
  allowed: (x: number, y: number) => boolean,
  rules: Rules,
  seed: boolean,
): UnderPlan {
  const rows = live.map((r) => ({ ...r }));
  const moves = new Map<number, UnderMove>();
  const put = (r: UnderRow, x: number, y: number, why: UnderMove['why']) => {
    r.x = x;
    r.y = y;
    moves.set(r.id, { id: r.id, x, y, why });
  };

  // 1. the house's own pieces at their old places go to the new places of the same entries
  const seeds = seed ? underSeedMoves() : [];
  const settled = new Set<number>();
  for (const r of rows) {
    if (r.by !== LEGACY_BY) continue;
    const old = seeds.find((q) => q.item === r.item && q.from.x === r.x && q.from.y === r.y);
    // (a piece already at a new place, as in a house made after the shrink, is settled too, and is not moved)
    if (old || seeds.some((q) => q.item === r.item && q.to.x === r.x && q.to.y === r.y)) settled.add(r.id);
    if (old && (old.to.x !== r.x || old.to.y !== r.y)) put(r, old.to.x, old.to.y, 'seed');
  }
  for (const r of hidden) {
    const old = r.by === LEGACY_BY && seeds.find((q) => q.item === r.item && q.from.x === r.x && q.from.y === r.y);
    if (old && (old.to.x !== r.x || old.to.y !== r.y))
      moves.set(r.id, { id: r.id, x: old.to.x, y: old.to.y, why: 'seed' });
  }

  // 2. pieces people placed or moved that no longer fit: the nearest free valid spot, desks and what lies on them as one
  const bodies = (q: UnderRow) => itemSolids(q.item, q.x, q.y, q.turn ?? 0, q.w, q.h);
  const unitOf = (r: UnderRow): Set<number> => {
    const ids = new Set<number>([r.id]);
    const addDesk = (chair: UnderRow) => {
      ids.add(chair.id);
      const t = deskTable(chair, rows);
      if (t) ids.add(t.id!);
      for (const p of onDeskTop(chair, rows)) ids.add(p.id!);
    };
    const chairOf =
      (r.desk != null ? rows.find((q) => q.id === r.desk) : undefined) ?? (isOfficeChair(r.item) ? r : undefined);
    if (chairOf) addDesk(chairOf);
    if (tableSize(r.item)) {
      const chairs = rows.filter((c) => isOfficeChair(c.item) && deskTable(c, rows)?.id === r.id);
      for (const p of ridersOf(r, rows, chairs.length > 0)) ids.add(p.id!);
      for (const c of chairs) addDesk(c);
    }
    return ids;
  };
  const bad = (r: UnderRow) =>
    !settled.has(r.id) &&
    r.desk == null &&
    (seed ? inOldUnder(r.x, r.y) && !underFits(r, rules) : inFuseOld(r.x, r.y) && !onBuilding(r, rules));
  const hide: number[] = [];
  const kept: number[] = [];
  const done = new Set<number>();
  const displaced = rows.filter(bad);
  if (!displaced.length) return { moves: [...moves.values()], hide, kept };
  const solids = new Map(rows.map((q) => [q, bodies(q)]));
  const blocked = new Uint8Array(WIDTH * WIDTH);
  for (const lead of displaced) {
    if (done.has(lead.id)) continue;
    const members = unitOf(lead);
    for (const id of members) done.add(id);
    const parts = rows.filter((q) => members.has(q.id));
    // The whole unit moves by one offset. Exclude its own pieces, but include all earlier moves in this snapshot.
    blocked.fill(0);
    for (const q of rows) {
      if (members.has(q.id)) continue;
      for (const p of parts) {
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        blockOffsets(blocked, dx - TAKEN_X, dy - TAKEN_Y, dx + TAKEN_X, dy + TAKEN_Y);
        for (const a of solids.get(p)!)
          for (const b of solids.get(q)!) blockOffsets(blocked, b.x0 - a.x1, b.y0 - a.y1, b.x1 - a.x0, b.y1 - a.y0);
      }
    }
    const fits = (dx: number, dy: number) =>
      parts.every((q) => {
        const x = q.x + dx;
        const y = q.y + dy;
        // (a piece never changes between standing on the floor and hanging on the wall)
        return hangs(q.y) === hangs(y) && underFits({ ...q, x, y }, rules) && allowed(x, y);
      });
    const wall = hangs(lead.y);
    let best: [number, number] | null = null;
    // Visit the perimeter only, keeping the original x-then-y order to break ties.
    for (let r = SEARCH_STEP; r <= SEARCH_MAX && !best; r += SEARCH_STEP) {
      let bestD = Infinity;
      for (let dx = -r; dx <= r; dx += SEARCH_STEP)
        for (let dy = -r; dy <= r; dy += Math.abs(dx) === r ? SEARCH_STEP : 2 * r) {
          if (blocked[(RADIUS + dy / SEARCH_STEP) * WIDTH + RADIUS + dx / SEARCH_STEP]) continue;
          if (!wall && (lead.y + dy > rules.floor.y1 || hangs(lead.y + dy))) continue;
          // a hung picture slides along the wall (same height; a fused building's wall has a top edge, so it may also move up or down); everything else may go anywhere on the floor
          if (wall && dy !== 0 && rules.wallTop === null) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD && fits(dx, dy)) {
            bestD = d;
            best = [dx, dy];
          }
        }
    }
    if (best) {
      for (const q of parts) {
        put(q, q.x + best[0], q.y + best[1], 'off');
        solids.set(q, bodies(q));
      }
    } else {
      // nowhere to go: hidden like a deleted piece, unless it is bound to a game table
      for (const q of parts) (q.tbl ? kept : hide).push(q.id);
    }
  }
  return { moves: [...moves.values()], hide, kept };
}
