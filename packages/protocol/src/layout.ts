// The room builder's rules, shared by the house server (the real check) and the web client (the ghost preview).
// Pure functions, no DOM. Everything is in tiles (16 px); (0, 0) is the top-left corner of the first house's map
// and coordinates may be negative because land can grow to the left and up.

import { type MapVersion, mapOf } from './map';

export const TILE = 16;
/** The first house's map as every house made before map v2 has it (944 × 448 px): fixed, never built over. */
export const LEGACY: TileRect = { x: 0, y: 0, w: 59, h: 28 };
/** The first house's map in each map version (see map.ts): v2 has no built-in meeting room, so it is 592 × 448 px. */
export const HOUSE_RECT: Readonly<Record<MapVersion, TileRect>> = {
  v1: LEGACY,
  v2: { x: 0, y: 0, w: 37, h: 28 },
  // map v3 has no first house: an empty rectangle, so every tile of land is a plot of the plan
  v3: { x: 0, y: 0, w: 0, h: 0 },
};
/**
 * The first house of a map v2 house that has a fused plan placed (compact-c): the under-house is one building with the room block
 * above it, and the lawn, yard, fence and stairs are gone. Only the building is the first house's map now: its floor (24 × 15 tiles,
 * x 80..464, y 64..304 px) and its walls (the back wall in rows 2 and 3, one tile of wall left, right and below).
 */
export const FUSED_RECT: TileRect = { x: 4, y: 2, w: 26, h: 18 };
/** The first house's map of this layout's house (a layout without `map` belongs to a v1 house). */
export const houseRect = (layout: Pick<Layout, 'map' | 'fuse'>): TileRect =>
  layout.fuse && mapOf(layout.map) === 'v2' ? FUSED_RECT : HOUSE_RECT[mapOf(layout.map)];

/** The pieces of land that make a house hang together: with the first house, or (map v3, which has none) just the plots. */
export const landRows = (layout: Pick<Layout, 'map' | 'fuse' | 'land'>): TileRect[] =>
  mapOf(layout.map) === 'v3' ? [...layout.land] : [houseRect(layout), ...layout.land];

export interface TileRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A floor on the land of an area (ADR 0053). */
export interface GroundRect extends TileRect {
  /** A floor style of the room builder (rooms.json); null is the lawn of the first house's map. */
  style: number | null;
  /** Nobody walks on it (water). */
  solid?: boolean | undefined;
}
/** How people inside a built room hear each other: the whole room, or only those near them. */
export type RoomVoice = 'room' | 'near';
export interface Plot extends TileRect {
  id: number;
}
/** A room's footprint including its walls (2 rows of wall face on top, 1 tile left, right and below). */
export interface Room extends TileRect {
  id: number;
  name: string;
  floor: number;
  wall: number;
  /**
   * Room ownership (older servers leave all of these out). `priv`: a private room (placed from a private ready-made
   * room) that can have an owner. `owner` is the owner's uid, `ownerName` their name, `locked` whether other people
   * must knock, `plate` a name the owner gave the door plate (otherwise "ห้องของ<name>").
   */
  priv?: boolean;
  owner?: string;
  ownerName?: string;
  locked?: boolean;
  plate?: string;
  /**
   * A meeting room (placed from the "ห้องประชุม" ready-made room): it works like the house's built-in meeting room, with its
   * own whiteboard, chat, lock and knock, stand-up and card (older servers leave it out). Its lock is the meeting's lock
   * (anyone inside may set it), not an owner's.
   */
  meet?: boolean;
  /**
   * Voice in the room (older servers leave both out). `voice`: 'room' (default) everyone inside hears each other,
   * 'near' only people inside who are also within each other's voice circle. `autoMute`: walking in turns my mic off.
   */
  voice?: RoomVoice;
  autoMute?: boolean;
}
/** A deleted room that can still be brought back with `room.undo`: until when (server time), and how many pieces come with it. */
export interface GoneRoom extends Room {
  until: number;
  pieces: number;
}
export interface Corridor extends TileRect {
  id: number;
  floor: number;
}
/** A door opened by hand (the ประตู tool): the tiles of the opening, inside one room's wall ring. */
export interface ManualDoor extends TileRect {
  id: number;
}
/**
 * An interior wall (partition) inside one room's floor: a straight run of tiles, 1 wide and at least 2 long (w = 1 for
 * a vertical wall, h = 1 for a horizontal one). The room is not stored: it is the room whose floor holds the tiles.
 */
export interface WallSeg extends TileRect {
  id: number;
}
export interface Layout {
  /** Counts every change: a cheap cache key and a debugging aid. */
  ver: number;
  land: Plot[];
  rooms: Room[];
  corridors: Corridor[];
  /** Set by areaLayout only, on the page: the ground of an area (ADR 0053), each floor over the ones before it. */
  ground?: GroundRect[];
  /** The map version of this house: 'v2' or 'v3' (absent = 'v1': the map every house made before v2 has). See map.ts. */
  map?: MapVersion;
  /**
   * Map v2 only: a fused plan is placed (see FUSED_RECT), so the first house is only the under-house building (absent: the whole
   * v2 map with its lawn and yard).
   */
  fuse?: true;
  /** Doors opened by hand (older servers leave it out). */
  doors?: ManualDoor[];
  /** Interior walls (older servers leave it out). */
  walls?: WallSeg[];
}
export const EMPTY_LAYOUT: Layout = { ver: 0, land: [], rooms: [], corridors: [] };

/** A plot is any rectangle of tiles, at least 2 × 2 and at most 64 on a side. A tap makes this size. */
export const LAND_MIN = 2;
export const LAND_SIDE_MAX = 64;
export const LAND_TAP = { w: 8, h: 8 } as const;
/**
 * Total area of new land (8192 tiles). Each plot is painted on its own canvas of at most 64 × 64 tiles, so 8192 tiles is
 * about 2 megapixels (8 MB) at most, and the map stays inside the LAND_LIMIT coordinates. The whole office-wing plan
 * alone is about 3000 tiles, and land left behind by earlier placements of it counts too.
 */
export const MAX_LAND_TILES = 8192;
/** Most cells one brush confirmation may paint or erase. */
export const MAX_PAINT_CELLS = 2048;
export const MAX_LAND_PLOTS = 64;
export const MAX_ROOMS = 40;
export const MAX_CORRIDORS = 80;
export const MAX_DOORS = 80;
/** Interior walls: a drawn run is 2 to 24 tiles, and a house holds at most this many runs. */
export const WALL_MIN = 2;
export const WALL_MAX = 24;
export const MAX_WALLS = 200;
export const ROOM_MIN = { w: 6, h: 6 } as const;
export const ROOM_MAX = { w: 24, h: 20 } as const;
export const CORRIDOR_WIDTH = 2;
export const CORRIDOR_LONG = { min: 2, max: 32 } as const;
/** Land stays inside these tile coordinates so every position fits a move frame (see move.ts). */
export const LAND_LIMIT = { min: -64, max: 255 } as const;
/**
 * A land plot must share at least this much edge with land that is already there. One tile: land painted with the brush
 * (ADR 0049) can make a neck one tile wide, and a person (10 px of feet) walks through 16 px. Plans still need 2 (PLAN_TOUCH_MIN).
 */
export const LAND_TOUCH_MIN = 1;
/** How long a deleted room can be brought back. */
export const UNDO_MS = 24 * 3_600_000;
/**
 * Style ids are small numbers (a floor's or a wall's place in the catalog, saved with the room); the client maps them onto
 * the styles it has (id mod count), so a client left open shows another style for one it does not know yet. It was 31;
 * raising the limit only lets more messages through. Never lower it: rooms already saved hold the higher ids.
 */
export const STYLE_MAX = 255;
export const ROOM_NAME_MAX = 24;

/** The zone id of a built room. People inside one hear only each other, like the whisper and meeting rooms. */
/** How long a knock that was answered "ให้เข้า" stays good: the visitor must walk in within this time. */
export const PASS_MS = 5 * 60_000;
/** After "ไว้ก่อน" the visitor may knock again once this has passed. */
export const KNOCK_WAIT_MS = 60_000;
/** A knock nobody answered goes stale after this long. */
export const KNOCK_STALE_MS = 90_000;
export const PLATE_MAX = 24;
/** The text on a private room's door plate. */
export const plateText = (r: Pick<Room, 'owner' | 'ownerName' | 'plate' | 'name' | 'id'>): string =>
  r.owner ? r.plate || `ห้องของ${r.ownerName || 'สมาชิก'}` : 'ว่าง · ให้จอง';

/** The voice mode of a room (rooms from older servers have none: the whole room). */
export const roomVoice = (r: Pick<Room, 'voice'> | undefined): RoomVoice => (r?.voice === 'near' ? 'near' : 'room');
/** What the room's voice mode is called to people (the location pill, the room menu). */
export const roomVoiceLabel = (r: Pick<Room, 'voice'> | undefined): string =>
  roomVoice(r) === 'near' ? 'ได้ยินคนใกล้ ๆ' : 'ได้ยินทั้งห้อง';

/** What a room has set differently from the default, as chips: nothing for the whole room with the mic left alone. */
export const roomVoiceChips = (r: Pick<Room, 'voice' | 'autoMute'> | undefined): string[] => [
  ...(roomVoice(r) === 'near' ? ['ได้ยินคนใกล้ ๆ'] : []),
  ...(r?.autoMute ? ['ปิดไมค์อัตโนมัติ'] : []),
];

export const roomZone = (id: number) => `rm${id}`;
export const isRoomZone = (zone: string) => /^rm[1-9]\d{0,14}$/.test(zone);
/** The meeting zones: the built-in meeting room ("meet") and every built room marked as a meeting room. */
export const meetRoomZones = (layout: Pick<Layout, 'rooms'>): string[] =>
  layout.rooms.filter((r) => r.meet).map((r) => roomZone(r.id));
/** Is this zone a meeting room of the layout (a built room marked `meet`)? The built-in "meet" is not counted. */
export const isMeetRoomZone = (layout: Pick<Layout, 'rooms'>, zone: string) =>
  isRoomZone(zone) && layout.rooms.some((r) => r.meet && roomZone(r.id) === zone);
const PRIVATE_BASE = new Set(['whisper', 'meet', 'upstairs', 'rooftop', 'backyard']);
/** Zones where people hear (and near-chat with) only people in the same zone. */
export const isPrivateZone = (zone: string) => PRIVATE_BASE.has(zone) || isRoomZone(zone);

export type LayoutReason =
  | 'overlap'
  | 'no_land'
  | 'too_small'
  | 'too_big'
  | 'bad_size'
  | 'limit'
  | 'not_connected'
  | 'too_far'
  | 'has_decor'
  | 'missing'
  | 'expired'
  | 'not_wall'
  | 'door_exists'
  | 'plot_busy'
  | 'would_split'
  | 'not_inside'
  | 'has_wall'
  | 'bad_prefab'
  | 'decor_limit'
  | 'no_face'
  | 'land_cut'
  | 'room_owned';

export const LAYOUT_REASON_TH: Record<LayoutReason, string> = {
  overlap: 'ซ้อนกับของที่สร้างไว้แล้ว',
  no_land: 'ต้องอยู่บนที่ดินใหม่ทั้งหมด',
  too_small: 'เล็กเกินไป',
  too_big: 'ใหญ่เกินไป',
  bad_size: 'ขนาดนี้ไม่ได้',
  limit: 'ครบจำนวนที่สร้างได้แล้ว',
  not_connected: 'ต้องมีด้านหนึ่งติดกับที่ดินเดิม',
  too_far: 'ไกลจากบ้านเกินไป',
  has_decor: 'มีของวางอยู่ตรงนี้',
  missing: 'ไม่พบ',
  expired: 'เลยเวลากู้คืนแล้ว',
  not_wall: 'แตะที่ผนังของห้อง (ไม่ใช่มุม)',
  door_exists: 'ทางเดินนี้มีประตูแล้ว',
  plot_busy: 'มีห้อง ทางเดิน หรือของวางอยู่บนที่ดินแปลงนี้',
  would_split: 'ลบแล้วที่ดินที่เหลือจะขาดจากกัน',
  not_inside: 'วางกำแพงทั้งเส้นบนพื้นห้องเดียวกัน',
  has_wall: 'มีกำแพงกั้นห้องอยู่ตรงนี้',
  bad_prefab: 'ไม่มีห้องพร้อมใช้แบบนี้',
  decor_limit: 'ของแต่งบ้านเต็มแล้ว ใส่ห้องพร้อมใช้นี้ไม่ได้',
  no_face: 'เว้นที่ว่างใต้ห้อง 2 ช่องสำหรับผนังหน้า',
  land_cut: 'ผังนี้ตัดส่วนที่เชื่อมบ้านกับที่ดินที่ซื้อไว้ ทำให้ที่ดินแยกจากบ้าน',
  room_owned: 'เฉพาะเจ้าของห้องเท่านั้นที่แต่งห้องนี้ได้',
};

export type LayoutOp =
  | { t: 'land.add'; x: number; y: number; w: number; h: number }
  | { t: 'room.add'; x: number; y: number; w: number; h: number; floor?: number; wall?: number; name?: string }
  | {
      t: 'room.edit';
      id: number;
      x: number;
      y: number;
      w: number;
      h: number;
      floor?: number;
      wall?: number;
      name?: string;
    }
  | { t: 'room.move'; id: number; x: number; y: number }
  | { t: 'land.del'; id: number }
  | { t: 'room.del'; id: number }
  | { t: 'corridor.add'; x: number; y: number; w: number; h: number; floor?: number }
  | { t: 'corridor.del'; id: number }
  | { t: 'door.toggle'; x: number; y: number }
  | { t: 'wall.add'; x: number; y: number; w: number; h: number }
  | { t: 'wall.del'; x: number; y: number; w: number; h: number };

export type Check = { ok: true } | { ok: false; reason: LayoutReason };
const OK: Check = { ok: true };
const no = (reason: LayoutReason): Check => ({ ok: false, reason });

/** A placed piece, as far as the layout rules care: where its bottom-left corner is (map px). */
export interface Anchor {
  x: number;
  y: number;
}

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
export const overlaps = (a: TileRect, b: TileRect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const tileKey = (tx: number, ty: number) => `${tx},${ty}`;

/** How many tiles of edge two rectangles share (0 unless they touch edge to edge without overlapping). */
export function sharedEdge(a: TileRect, b: TileRect): number {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if ((a.x + a.w === b.x || b.x + b.w === a.x) && oy > 0) return oy;
  if ((a.y + a.h === b.y || b.y + b.h === a.y) && ox > 0) return ox;
  return 0;
}

/** Is this tile on a new plot (the first house's map does not count here)? */
export function onPlot(layout: Layout, tx: number, ty: number): boolean {
  for (const p of layout.land) if (tx >= p.x && tx < p.x + p.w && ty >= p.y && ty < p.y + p.h) return true;
  return false;
}
const everyTileOnPlot = (layout: Layout, r: TileRect) => {
  for (let ty = r.y; ty < r.y + r.h; ty++)
    for (let tx = r.x; tx < r.x + r.w; tx++) if (!onPlot(layout, tx, ty)) return false;
  return true;
};

/** Does a placed piece's foot (its bottom-left corner) stand inside this tile rectangle? */
export const anchorIn = (a: Anchor, r: TileRect) => {
  const tx = Math.floor(a.x / TILE);
  const ty = Math.floor((a.y - 1) / TILE);
  return tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h;
};

export function landArea(layout: Layout): number {
  return layout.land.reduce((n, p) => n + p.w * p.h, 0);
}

/** A new plot. Any size from 2 × 2, edge to edge with land that is there (the first house or another plot). */
export function checkLand(layout: Layout, r: TileRect): Check {
  if (![r.x, r.y, r.w, r.h].every(isInt)) return no('bad_size');
  if (r.w < LAND_MIN || r.h < LAND_MIN) return no('too_small');
  if (r.w > LAND_SIDE_MAX || r.h > LAND_SIDE_MAX) return no('too_big');
  if (layout.land.length >= MAX_LAND_PLOTS || landArea(layout) + r.w * r.h > MAX_LAND_TILES) return no('limit');
  if (r.x < LAND_LIMIT.min || r.y < LAND_LIMIT.min || r.x + r.w > LAND_LIMIT.max || r.y + r.h > LAND_LIMIT.max)
    return no('too_far');
  const rows = landRows(layout);
  if (rows.some((p) => overlaps(r, p))) return no('overlap');
  // one shared edge of LAND_TOUCH_MIN tiles with a single piece of land: the same rule checkLandDel keeps, so a plot
  // held on by two 1-tile corners cannot make every later deletion fail as would_split
  if (rows.length && !rows.some((p) => sharedEdge(r, p) >= LAND_TOUCH_MIN)) return no('not_connected');
  return OK;
}

/** Rows of the tall outside face under a room's south wall. */
export const FACE_ROWS = 2;
/** The 2 tiles under a room (outside its footprint) where the tall south wall face stands. */
export const faceOf = (r: TileRect): TileRect => ({ x: r.x, y: r.y + r.h, w: r.w, h: FACE_ROWS });

/** Rooms of a map v2 house may share one wall (see sharedWall). Every other house keeps rooms strictly apart. */
const canShare = (layout: Pick<Layout, 'map'>) => mapOf(layout.map) !== 'v1';
/** Fewest tiles of a shared wall line: the two corners and a doorway between them. */
export const SHARE_MIN = 4;

export interface SharedWall {
  /** The tiles both footprints hold: one line (a column or a row) of wall, or a single corner tile. */
  rect: TileRect;
  /** 'h': a horizontal wall between a room (`up`) and one below it; 'v': a column between neighbours; 'c': one corner tile. */
  dir: 'h' | 'v' | 'c';
  /** For 'h': the room whose bottom wall row is the other's top wall row (its south face is replaced by the lower room's). */
  up?: 'a' | 'b';
}
const meet = (a: TileRect, b: TileRect): TileRect | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
};
/**
 * Two footprints that overlap may do so only along ONE shared wall line, and only as a whole wall:
 * - side by side: the last wall column of one is the first wall column of the other (B.x = A.x + A.w - 1), for at
 *   least SHARE_MIN rows;
 * - stacked: the bottom wall row of the upper room is the top wall row of the lower one (B.y = A.y + A.h - 1), for at
 *   least SHARE_MIN columns; the lower room's own north wall takes the place of the upper room's outside south face;
 * - at the point where four rooms meet, a corner tile of one is the opposite corner tile of another.
 * Any other overlap (floor into floor, a wall through a room, a column of 2) is not a shared wall.
 */
export function sharedWall(a: TileRect, b: TileRect): SharedWall | null {
  const o = meet(a, b);
  if (!o) return null;
  if (o.w === 1 && o.h === 1) {
    const aR = a.x + a.w - 1 === o.x;
    const bR = b.x + b.w - 1 === o.x;
    const aL = a.x === o.x;
    const bL = b.x === o.x;
    const aB = a.y + a.h - 1 === o.y;
    const bB = b.y + b.h - 1 === o.y;
    const aT = a.y === o.y;
    const bT = b.y === o.y;
    // opposite corners (a's right/bottom corner is b's left/top corner and the like)
    return (aR && bL && ((aB && bT) || (aT && bB))) || (aL && bR && ((aB && bT) || (aT && bB)))
      ? { rect: o, dir: 'c' }
      : null;
  }
  if (o.w === 1 && o.h >= SHARE_MIN && (a.x + a.w - 1 === b.x || b.x + b.w - 1 === a.x)) return { rect: o, dir: 'v' };
  if (o.h === 1 && o.w >= SHARE_MIN) {
    if (a.y + a.h - 1 === b.y) return { rect: o, dir: 'h', up: 'a' };
    if (b.y + b.h - 1 === a.y) return { rect: o, dir: 'h', up: 'b' };
  }
  return null;
}
/** May `q`'s footprint stand where room `a`'s 2-row outside face would be? Only where q's wall takes its place. */
function faceYields(a: TileRect, q: TileRect): boolean {
  const s = sharedWall(a, q);
  if (!s) return false;
  const f = meet(faceOf(a), q);
  if (!f) return true;
  // stacked: the lower room's north wall and floor stand under the upper room's bottom wall, whole columns
  if (s.dir === 'h' && s.up === 'a') return true;
  return f.w === 1;
}

/**
 * The wall lines a room shares with the other rooms of a map v2 house (empty for every other house): the tiles both
 * footprints hold. `except` lists rooms that are going away too, which do not count as neighbours.
 */
export function sharedRects(layout: Layout, room: Room, except: readonly number[] = []): TileRect[] {
  if (!canShare(layout)) return [];
  const out: TileRect[] = [];
  for (const q of layout.rooms) {
    if (q.id === room.id || except.includes(q.id)) continue;
    const s = sharedWall(room, q);
    if (s) out.push(s.rect);
  }
  return out;
}

/**
 * The hand-made doors that leave with a room that is deleted. A door in the room's own walls goes unless another room
 * still uses it, and a door in a wall the room shares with a neighbour always goes (the neighbour's wall is left whole,
 * not with a doorway to nowhere; undoing the room brings it back). `also`: rooms deleted in the same step.
 */
export function doorsGoingWith(
  layout: Layout,
  room: Room,
  also: readonly number[] = [],
  orphans = orphanDoors,
): ManualDoor[] {
  const going = [room.id, ...also];
  const rest = { ...layout, rooms: layout.rooms.filter((q) => !going.includes(q.id)) };
  const lost = new Set(orphans(rest));
  const lines = sharedRects(layout, room);
  return (layout.doors ?? []).filter((d) => lines.some((l) => overlaps(d, l)) || (within(d, room) && lost.has(d)));
}

export function checkRoomBounds(layout: Layout, r: TileRect, ignore?: number): Check {
  if (![r.x, r.y, r.w, r.h].every(isInt)) return no('bad_size');
  if (r.w < ROOM_MIN.w || r.h < ROOM_MIN.h) return no('too_small');
  if (r.w > ROOM_MAX.w || r.h > ROOM_MAX.h) return no('too_big');
  if (layout.rooms.filter((q) => q.id !== ignore).length >= MAX_ROOMS) return no('limit');
  return OK;
}

/** A room footprint (walls included): size, all on new land, clear of other rooms, corridors and furniture. */
export function checkRoom(layout: Layout, r: TileRect, decor: readonly Anchor[], ignore?: number): Check {
  const bounds = checkRoomBounds(layout, r, ignore);
  if (!bounds.ok) return bounds;
  if (!everyTileOnPlot(layout, r)) return no('no_land');
  const share = canShare(layout);
  if (layout.rooms.some((q) => q.id !== ignore && overlaps(r, q) && !(share && sharedWall(r, q)))) return no('overlap');
  if (decor.some((d) => anchorIn(d, r))) return no('has_decor');
  // the tall face under the south wall is reserved too: land, no other room (or its face) and no furniture
  const face = faceOf(r);
  if (!everyTileOnPlot(layout, face)) return no('no_face');
  if (
    layout.rooms.some(
      (q) =>
        q.id !== ignore &&
        ((overlaps(face, q) && !(share && faceYields(r, q))) ||
          (overlaps(faceOf(q), r) && !(share && faceYields(q, r)))),
    )
  )
    return no('no_face');
  if (decor.some((d) => anchorIn(d, face))) return no('no_face');
  return OK;
}

/**
 * Resize a room (its new footprint, walls included). The furniture inside stays where it is, so every piece must still
 * stand on the new floor, and nothing outside the old room may end up under the new one.
 */
export function checkRoomEdit(layout: Layout, id: number, r: TileRect, decor: readonly Anchor[]): Check {
  const old = layout.rooms.find((q) => q.id === id);
  if (!old) return no('missing');
  const c = checkRoom(layout, r, [], id);
  if (!c.ok) return c;
  const floor = roomFloor(r);
  if (wallsOfRoom(layout, old).some((s) => !within(s, floor))) return no('has_wall');
  const usable = { x: r.x + 1, y: r.y, w: r.w - 2, h: r.h - 1 };
  for (const d of decor) {
    if (anchorIn(d, old)) {
      if (!anchorIn(d, usable)) return no('has_decor');
    } else if (anchorIn(d, r)) return no('has_decor');
    else if (anchorIn(d, faceOf(r))) return no('no_face');
  }
  return OK;
}

/** Move a whole room to a new top-left tile. Its furniture goes along; furniture outside must not be in the way. */
export function checkRoomMove(layout: Layout, id: number, x: number, y: number, decor: readonly Anchor[]): Check {
  const old = layout.rooms.find((q) => q.id === id);
  if (!old) return no('missing');
  if (!isInt(x) || !isInt(y)) return no('bad_size');
  const r = { x, y, w: old.w, h: old.h };
  const c = checkRoom(layout, r, [], id);
  if (!c.ok) return c;
  for (const d of decor) {
    if (anchorIn(d, old)) continue;
    if (anchorIn(d, r)) return no('has_decor');
    // furniture outside the room may not end up on its new south face (room.add refuses that too)
    if (anchorIn(d, faceOf(r))) return no('no_face');
  }
  return OK;
}

/** Return reachable row indices, starting at row zero (the house). Storage IDs stay outside the geometry. */
export function connectedPlots(rest: readonly TileRect[]): Set<number> {
  if (!rest.length) return new Set<number>();
  const seen = new Set([0]);
  const todo = [0];
  while (todo.length) {
    const a = rest[todo.pop()!]!;
    rest.forEach((b, i) => {
      if (!seen.has(i) && sharedEdge(a, b) >= LAND_TOUCH_MIN) {
        seen.add(i);
        todo.push(i);
      }
    });
  }
  return seen;
}

/** The plots of the layout that hang together with the first house (edge to edge, LAND_TOUCH_MIN tiles), by id. */
export function plotsJoined(layout: Layout, connected = connectedPlots): Set<number> {
  const rest = landRows(layout);
  const seen = connected(rest);
  const skip = rest.length - layout.land.length;
  return new Set(layout.land.filter((_, i) => seen.has(i + skip)).map((p) => p.id));
}

/** Can this plot go? Nothing may stand on it, and the land that is left must still hang together with the first house. */
export function checkLandDel(layout: Layout, id: number, decor: readonly Anchor[], connected = connectedPlots): Check {
  const plot = layout.land.find((p) => p.id === id);
  if (!plot) return no('missing');
  if (
    layout.rooms.some((r) => overlaps(r, plot) || overlaps(faceOf(r), plot)) ||
    layout.corridors.some((c) => overlaps(c, plot)) ||
    decor.some((d) => anchorIn(d, plot))
  )
    return no('plot_busy');
  const rest = landRows({ ...layout, land: layout.land.filter((p) => p.id !== id) });
  const seen = connected(rest);
  return seen.size === rest.length ? OK : no('would_split');
}

export function checkCorridorBounds(layout: Layout, r: TileRect, wide = false): Check {
  if (![r.x, r.y, r.w, r.h].every(isInt)) return no('bad_size');
  const short = Math.min(r.w, r.h);
  const long = Math.max(r.w, r.h);
  if (short !== CORRIDOR_WIDTH && !(wide && short === 4)) return no(short < CORRIDOR_WIDTH ? 'too_small' : 'bad_size');
  if (long < CORRIDOR_LONG.min) return no('too_small');
  if (long > CORRIDOR_LONG.max) return no('too_big');
  if (layout.corridors.length >= MAX_CORRIDORS) return no('limit');
  return OK;
}

/**
 * A straight corridor, 2 tiles wide. It may cross other corridors (that is how bends are made) and may run into a
 * room: inside it just joins the floor, and the walls it crosses get doors (see doorsOf).
 */
export function checkCorridor(layout: Layout, r: TileRect, decor: readonly Anchor[], wide = false): Check {
  const bounds = checkCorridorBounds(layout, r, wide);
  if (!bounds.ok) return bounds;
  if (!everyTileOnPlot(layout, r)) return no('no_land');
  if (decor.some((d) => anchorIn(d, r))) return no('has_decor');
  return OK;
}

const tilesOf = (r: TileRect): [number, number][] => {
  const out: [number, number][] = [];
  for (let ty = r.y; ty < r.y + r.h; ty++) for (let tx = r.x; tx < r.x + r.w; tx++) out.push([tx, ty]);
  return out;
};
/** Is the whole of `r` inside `outer`? */
const within = (r: TileRect, outer: TileRect) =>
  r.x >= outer.x && r.y >= outer.y && r.x + r.w <= outer.x + outer.w && r.y + r.h <= outer.y + outer.h;
/** Which way an interior wall runs: horizontal (1 tall) or vertical (1 wide). */
export const wallDir = (s: TileRect): 'h' | 'v' => (s.h === 1 ? 'h' : 'v');

/** The room whose floor holds all of this rectangle. */
export function roomHolding(layout: Layout, r: TileRect): Room | undefined {
  return layout.rooms.find((q) => within(r, roomFloor(q)));
}
/** The interior walls that stand on a room's floor. */
export const wallsOfRoom = (layout: Layout, room: TileRect): WallSeg[] =>
  (layout.walls ?? []).filter((s) => within(s, roomFloor(room)));

export function checkWallBounds(r: TileRect): Check {
  if (![r.x, r.y, r.w, r.h].every(isInt)) return no('bad_size');
  if (r.w !== 1 && r.h !== 1) return no('bad_size');
  const len = Math.max(r.w, r.h);
  if (len < WALL_MIN || Math.min(r.w, r.h) < 1) return no('too_small');
  if (len > WALL_MAX) return no('too_big');
  return OK;
}

/**
 * A new interior wall: a straight run of 2 to 24 tiles with every tile on the floor of one room (it may touch the
 * room's own walls), clear of furniture, and adding at least one tile that is not already a wall. It may cross or
 * join other interior walls: that is how L, T and + shapes are made.
 */
export function checkWall(layout: Layout, r: TileRect, decor: readonly Anchor[]): Check {
  const bounds = checkWallBounds(r);
  if (!bounds.ok) return bounds;
  if (!roomHolding(layout, r)) return no('not_inside');
  if (decor.some((d) => anchorIn(d, r))) return no('has_decor');
  const dir = wallDir(r);
  const have = new Set<string>();
  for (const s of layout.walls ?? [])
    if (wallDir(s) === dir) for (const [tx, ty] of tilesOf(s)) have.add(tileKey(tx, ty));
  if (tilesOf(r).every(([tx, ty]) => have.has(tileKey(tx, ty)))) return no('overlap');
  if ((layout.walls ?? []).length >= MAX_WALLS) return no('limit');
  return OK;
}

/** Does an erase line touch this wall? A line of 2 or more tiles only erases walls that run the same way (so drawing
 *  along one wall of an L leaves the other); a single tile erases every wall through it. */
const erases = (r: TileRect, s: TileRect) => overlaps(s, r) && (Math.max(r.w, r.h) < 2 || wallDir(s) === wallDir(r));

export function checkWallDelBounds(r: TileRect): Check {
  if (![r.x, r.y, r.w, r.h].every(isInt)) return no('bad_size');
  if (r.w < 1 || r.h < 1 || (r.w !== 1 && r.h !== 1)) return no('bad_size');
  if (Math.max(r.w, r.h) > WALL_MAX) return no('too_big');
  return OK;
}

/** Erase interior wall tiles along a straight line: there must be a wall (running the same way) to erase. */
export function checkWallDel(layout: Layout, r: TileRect): Check {
  const bounds = checkWallDelBounds(r);
  if (!bounds.ok) return bounds;
  const hit = (layout.walls ?? []).some((s) => erases(r, s));
  return hit ? OK : no('missing');
}

/** The interior wall that covers this tile (a horizontal one first), if any. */
export const wallAt = (layout: Layout, tx: number, ty: number): WallSeg | undefined => {
  const hit = (layout.walls ?? []).filter((s) => tx >= s.x && tx < s.x + s.w && ty >= s.y && ty < s.y + s.h);
  return hit.find((s) => wallDir(s) === 'h') ?? hit[0];
};

export interface WallPlan {
  /** Stored walls to delete. */
  remove: number[];
  /** Walls to store (merged or cut), in tiles. */
  insert: TileRect[];
  /** Hand-made doors that no longer sit on a wall. */
  dropDoors: number[];
}

/**
 * What a wall.add or wall.del does to the stored walls. An added run joins every run of the same direction it overlaps
 * or touches end to end (so a drawn line stays one wall); an erase cuts the tiles out of every run it crosses, and
 * a piece left only 1 tile long goes too. Hand-made doors that lose their wall go with it.
 */
export function planWalls(layout: Layout, op: Extract<LayoutOp, { t: 'wall.add' | 'wall.del' }>): WallPlan {
  const walls = layout.walls ?? [];
  const r: TileRect = { x: op.x, y: op.y, w: op.w, h: op.h };
  const remove: number[] = [];
  const insert: TileRect[] = [];
  if (op.t === 'wall.add') {
    const dir = wallDir(r);
    let [x0, y0, x1, y1] = [r.x, r.y, r.x + r.w, r.y + r.h];
    for (const s of walls) {
      if (wallDir(s) !== dir) continue;
      const joins =
        dir === 'h'
          ? s.y === r.y && s.x <= r.x + r.w && s.x + s.w >= r.x
          : s.x === r.x && s.y <= r.y + r.h && s.y + s.h >= r.y;
      if (!joins) continue;
      remove.push(s.id);
      x0 = Math.min(x0, s.x);
      y0 = Math.min(y0, s.y);
      x1 = Math.max(x1, s.x + s.w);
      y1 = Math.max(y1, s.y + s.h);
    }
    insert.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    return { remove, insert, dropDoors: [] };
  }
  for (const s of walls) {
    if (!erases(r, s)) continue;
    remove.push(s.id);
    const h = wallDir(s) === 'h';
    const from = h ? s.x : s.y;
    const len = h ? s.w : s.h;
    let start = -1;
    for (let i = 0; i <= len; i++) {
      const tx = h ? from + i : s.x;
      const ty = h ? s.y : from + i;
      const keep = i < len && !(tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h);
      if (keep && start < 0) start = i;
      if (!keep && start >= 0) {
        if (i - start >= WALL_MIN)
          insert.push(
            h ? { x: from + start, y: s.y, w: i - start, h: 1 } : { x: s.x, y: from + start, w: 1, h: i - start },
          );
        start = -1;
      }
    }
  }
  const left = [...walls.filter((s) => !remove.includes(s.id)), ...insert.map((t) => ({ ...t, id: 0 }))];
  const dropDoors = (layout.doors ?? [])
    .filter((d) => wallsOfDoorFloor(layout, d) && !doorFits(left, d))
    .map((d) => d.id);
  return { remove, insert, dropDoors };
}

/** Does this hand-made door lie on a room's floor (so it is a door in an interior wall, not in a room's own wall)? */
const wallsOfDoorFloor = (layout: Layout, d: TileRect) => !!roomHolding(layout, d);
/** Does a door (2 tiles along a wall) sit entirely on interior wall tiles that run the same way? */
function doorFits(walls: readonly TileRect[], d: TileRect): boolean {
  const dir = d.w === 2 && d.h === 1 ? 'h' : d.w === 1 && d.h === 2 ? 'v' : null;
  if (!dir) return false;
  return tilesOf(d).every(([tx, ty]) =>
    walls.some((s) => wallDir(s) === dir && tx >= s.x && tx < s.x + s.w && ty >= s.y && ty < s.y + s.h),
  );
}

/** One check for every layout operation (the ghost preview and the server both call this). */
export function validateOp(layout: Layout, op: LayoutOp, decor: readonly Anchor[] = []): Check {
  switch (op.t) {
    case 'land.add':
      return checkLand(layout, op);
    case 'room.add':
      return checkRoom(layout, op, decor);
    case 'corridor.add':
      return checkCorridor(layout, op, decor);
    case 'room.edit':
      return checkRoomEdit(layout, op.id, op, decor);
    case 'room.move':
      return checkRoomMove(layout, op.id, op.x, op.y, decor);
    case 'land.del':
      return checkLandDel(layout, op.id, decor);
    case 'room.del':
      return layout.rooms.some((r) => r.id === op.id) ? OK : no('missing');
    case 'corridor.del':
      return layout.corridors.some((c) => c.id === op.id) ? OK : no('missing');
    case 'door.toggle': {
      const r = toggleDoor(layout, op.x, op.y);
      return r.ok ? OK : r;
    }
    case 'wall.add':
      return checkWall(layout, op, decor);
    case 'wall.del':
      return checkWallDel(layout, op);
  }
}

/** The floor of a room (inside its walls), in tiles. */
export const roomFloor = (r: TileRect): TileRect => ({ x: r.x + 1, y: r.y + 2, w: r.w - 2, h: r.h - 3 });

// ---------------------------------------------------------------------------------------------------------------
// Derived geometry: floors, walls, doors, solids, zones. Nothing here is stored.

export type WallPart = 'n0' | 'n1' | 'side' | 'bot' | 'ih' | 'iv';
/** ih (interior, horizontal) and iv (interior, vertical) are pieces of the walls drawn inside a room; they end like
 *  bot and side. n0, n1 and bot: which end of a run this tile is (L = left end, M = middle, R = right end, S = alone).
 *  side: T = top end, M = middle, B = bottom end, S = alone. */
export type WallEnd = 'L' | 'M' | 'R' | 'S' | 'T' | 'B';
export interface WallTile {
  tx: number;
  ty: number;
  part: WallPart;
  end: WallEnd;
  room: number;
}
export interface Door {
  /** The opening in the wall, in tiles. */
  x: number;
  y: number;
  w: number;
  h: number;
  side: 'n' | 's' | 'w' | 'e';
  room: number;
  /** The corridor that opened it (0 for a door opened by hand). */
  corridor: number;
  manual?: boolean;
  /** A gap in an interior wall (side is then 'n' for a horizontal wall, 'w' for a vertical one). */
  inner?: boolean;
}
export interface RoomGeo {
  id: number;
  name: string;
  floor: number;
  wall: number;
  footprint: TileRect;
  inner: TileRect;
}
/**
 * A door the player walks through that opens by itself: one 2-tile unit of a doorway. A north or south unit is 2 wide;
 * a side (west or east) unit is 1 wide and 2 tall.
 */
export interface AutoDoor {
  room: number;
  /**
   * The other rooms whose wall this door is in (a doorway in a wall two rooms share): the door belongs to all of them, so every one's
   * lock applies to it. Left out for a door of one room.
   */
  also?: number[];
  side: 'n' | 's' | 'w' | 'e';
  /** The unit's tiles: a north door is 2 rows high, a south door is the 1 row of the thin wall, a side door is 1 wide. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Left edge and top of the door area (32 × 32; a side door 16 × 32), in map px. A south door stands in the tall face under the room. */
  px: number;
  top: number;
}
export interface Derived {
  /** Walkable bounds (map px): the first house and all plots. */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  rooms: RoomGeo[];
  walls: WallTile[];
  doors: Door[];
  /** Tiles of door openings: key "tx,ty" → corridor id (drawn with its floor), or minus the room id for a door opened by hand. */
  holes: Map<string, number>;
  /** Wall rectangles (map px), merged into runs. */
  solids: [number, number, number, number][];
  zones: { id: string; name: string; r: [number, number, number, number]; room: number }[];
  /** Is this tile land (the first house's map or a plot)? */
  isLand(tx: number, ty: number): boolean;
  /** The tall outside face under each room's south wall (tiles), whatever is solid of it or not. */
  faces: { room: number; rect: TileRect; tiles?: { tx: number; end: 'L' | 'M' | 'R' | 'S' }[] }[];
  /** Every doorway cut into 2-tile automatic doors (north, south and, in a wall two rooms or a hallway face, west and east). */
  autoDoors: AutoDoor[];
  /** The columns of wall two rooms share side by side (map v2 only; empty otherwise): drawn as one thin wall. */
  sharedCols: TileRect[];
}
export interface DeriveOptions {
  /** Every doorway of a wall stays a closed wall (for painting: the doors are drawn on top of a continuous wall). */
  closed?: boolean;
}

const legacyBounds = (h: TileRect) => ({ x0: 0, y0: 0, x1: (h.x + h.w) * TILE, y1: (h.y + h.h) * TILE });

/**
 * The openings corridors cut into a room's walls. A wall tile (not a corner) opens when a corridor reaches it across the
 * wall: the corridor covers the tile just outside the wall or just inside it, and runs across the wall (its long side
 * points through the wall, or it is square). A corridor that only runs along a wall, outside, inside or inside the
 * wall itself, cuts nothing, so a long corridor never deletes a whole wall. The opening is the run of such tiles, at
 * least 2 long (a lone tile is widened by one), so any 2-wide corridor that meets a wall gets a doorway, whether it
 * stops at the wall, crosses it mid-length or goes on into the floor, and however it is lined up.
 */
function doorsOf(room: Room, corridors: Corridor[]): Door[] {
  const out: Door[] = [];
  const { x, y, w, h } = room;
  const cover = (tx: number, ty: number, across: 'v' | 'h') =>
    corridors.find(
      (c) => tx >= c.x && tx < c.x + c.w && ty >= c.y && ty < c.y + c.h && (across === 'v' ? c.h >= c.w : c.w >= c.h),
    );
  type Seg = {
    side: Door['side'];
    n: number;
    at: (i: number) => [number, number];
    hit: (i: number) => Corridor | undefined;
    rect: (a: number, b: number) => TileRect;
  };
  const segs: Seg[] = [
    {
      side: 'n',
      n: w - 2,
      at: (i) => [x + 1 + i, y],
      hit: (i) => cover(x + 1 + i, y - 1, 'v') ?? cover(x + 1 + i, y + 2, 'v'),
      rect: (a, b) => ({ x: x + 1 + a, y, w: b - a + 1, h: 2 }),
    },
    {
      side: 's',
      n: w - 2,
      at: (i) => [x + 1 + i, y + h - 1],
      hit: (i) => cover(x + 1 + i, y + h, 'v') ?? cover(x + 1 + i, y + h - 2, 'v'),
      rect: (a, b) => ({ x: x + 1 + a, y: y + h - 1, w: b - a + 1, h: 1 }),
    },
    {
      side: 'w',
      n: h - 3,
      at: (i) => [x, y + 2 + i],
      hit: (i) => cover(x - 1, y + 2 + i, 'h') ?? cover(x + 1, y + 2 + i, 'h'),
      rect: (a, b) => ({ x, y: y + 2 + a, w: 1, h: b - a + 1 }),
    },
    {
      side: 'e',
      n: h - 3,
      at: (i) => [x + w - 1, y + 2 + i],
      hit: (i) => cover(x + w, y + 2 + i, 'h') ?? cover(x + w - 2, y + 2 + i, 'h'),
      rect: (a, b) => ({ x: x + w - 1, y: y + 2 + a, w: 1, h: b - a + 1 }),
    },
  ];
  for (const seg of segs) {
    const hits = Array.from({ length: seg.n }, (_, i) => seg.hit(i));
    const on = hits.map((c) => !!c);
    // a doorway is never a single tile: widen a lone tile by one neighbour
    for (let i = 0; i < seg.n; i++)
      if (hits[i] && !hits[i - 1] && !hits[i + 1]) {
        if (i + 1 < seg.n) on[i + 1] = true;
        else if (i - 1 >= 0) on[i - 1] = true;
      }
    for (let i = 0; i < seg.n; i++) {
      if (!on[i]) continue;
      let j = i;
      while (j + 1 < seg.n && on[j + 1]) j++;
      const c = hits.slice(i, j + 1).find(Boolean) ?? seg.hit(i) ?? hits.find(Boolean)!;
      out.push({ ...seg.rect(i, j), side: seg.side, room: room.id, corridor: c.id });
      i = j;
    }
  }
  return out;
}

/** Which wall segment of a room a tile is in (corners are not doors): where a hand-made 2-tile door would go. */
function wallDoorRect(room: Room, tx: number, ty: number): { side: Door['side']; rect: TileRect } | null {
  const { x, y, w, h } = room;
  const pick = (v: number, lo: number, hi: number) => (v + 1 <= hi ? v : v - 1 >= lo ? v - 1 : null);
  if (tx >= x + 1 && tx <= x + w - 2) {
    const a = pick(tx, x + 1, x + w - 2);
    if (a !== null && (ty === y || ty === y + 1)) return { side: 'n', rect: { x: a, y, w: 2, h: 2 } };
    if (a !== null && ty === y + h - 1) return { side: 's', rect: { x: a, y: ty, w: 2, h: 1 } };
  }
  if (ty >= y + 2 && ty <= y + h - 2 && (tx === x || tx === x + w - 1)) {
    const b = pick(ty, y + 2, y + h - 2);
    if (b !== null) return { side: tx === x ? 'w' : 'e', rect: { x: tx, y: b, w: 1, h: 2 } };
  }
  return null;
}

/** A single toggle only reads the 3 × 3 neighbourhood of the tap. The Worker can compute just those openings. */
export function doorwayProbe(layout: Layout, _tx: number, _ty: number): (x: number, y: number) => number | undefined {
  const holes = derive(layout).holes;
  return (x, y) => holes.get(tileKey(x, y));
}

export type DoorToggle =
  | { ok: true; action: 'add'; room: number; rect: TileRect }
  | { ok: true; action: 'remove'; id: number; rect: TileRect }
  | { ok: false; reason: LayoutReason };

/**
 * The ประตู tool: tap a wall tile and a 2-tile door opens there; tap a hand-made door and it closes. A doorway a
 * corridor already opened cannot be closed by hand (move or delete the corridor instead).
 */
export function toggleDoor(layout: Layout, tx: number, ty: number, probe = doorwayProbe): DoorToggle {
  if (!isInt(tx) || !isInt(ty)) return no('bad_size') as DoorToggle;
  const at = probe(layout, tx, ty);
  const held = at(tx, ty);
  if (held !== undefined) {
    if (held > 0) return { ok: false, reason: 'door_exists' };
    const m = (layout.doors ?? []).find((o) => tx >= o.x && tx < o.x + o.w && ty >= o.y && ty < o.y + o.h);
    return m ? { ok: true, action: 'remove', id: m.id, rect: m } : { ok: false, reason: 'missing' };
  }
  for (const room of layout.rooms) {
    const hit = wallDoorRect(room, tx, ty);
    if (!hit) continue;
    // a doorway in a wall shared with the room below is cut by the lower room's north wall (2 rows), not by this one
    if (
      canShare(layout) &&
      hit.side === 's' &&
      layout.rooms.some(
        (q) =>
          q !== room &&
          sharedWall(room, q)?.dir === 'h' &&
          q.y === room.y + room.h - 1 &&
          tx >= q.x + 1 &&
          tx <= q.x + q.w - 2,
      )
    )
      continue;
    let r = hit.rect;
    // a doorway in a wall column two rooms share is a doorway of both: all of its rows must be side-wall rows of each
    // (the neighbour's corner and north wall rows are not), so it is shifted by one row, or refused
    if (r.w === 1 && canShare(layout)) {
      const ok = (c: TileRect) =>
        layout.rooms.every(
          (q) =>
            q === room ||
            !overlaps(q, c) ||
            ((c.x === q.x || c.x === q.x + q.w - 1) && c.y >= q.y + 2 && c.y + c.h - 1 <= q.y + q.h - 2),
        );
      const fit = [r, { ...r, y: r.y - 1 }, { ...r, y: r.y + 1 }].find(
        (c) => ok(c) && ty >= c.y && ty < c.y + c.h && c.y >= room.y + 2 && c.y + c.h - 1 <= room.y + room.h - 2,
      );
      if (!fit) return { ok: false, reason: 'not_wall' };
      r = fit;
    }
    for (let yy = r.y; yy < r.y + r.h; yy++)
      for (let xx = r.x; xx < r.x + r.w; xx++)
        if (at(xx, yy) !== undefined) return { ok: false, reason: 'door_exists' };
    if ((layout.doors ?? []).length >= MAX_DOORS) return { ok: false, reason: 'limit' };
    return { ok: true, action: 'add', room: room.id, rect: r };
  }
  // a wall drawn inside a room: the door is 2 tiles along it
  for (const room of layout.rooms) {
    const part = wallsOfRoom(layout, room);
    for (const dir of ['h', 'v'] as const) {
      const on = (x: number, y: number) =>
        part.some((s) => wallDir(s) === dir && x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
      if (!on(tx, ty)) continue;
      // the pair that starts here, or the one that ends here: whichever is all wall and not already open
      const pairs: TileRect[] =
        dir === 'h'
          ? [
              { x: tx, y: ty, w: 2, h: 1 },
              { x: tx - 1, y: ty, w: 2, h: 1 },
            ]
          : [
              { x: tx, y: ty, w: 1, h: 2 },
              { x: tx, y: ty - 1, w: 1, h: 2 },
            ];
      const fit = pairs.filter((q) => tilesOf(q).every(([xx, yy]) => on(xx, yy)));
      if (!fit.length) continue;
      const rect = fit.find((q) => !tilesOf(q).some(([xx, yy]) => at(xx, yy) !== undefined));
      if (!rect) return { ok: false, reason: 'door_exists' };
      if ((layout.doors ?? []).length >= MAX_DOORS) return { ok: false, reason: 'limit' };
      return { ok: true, action: 'add', room: room.id, rect };
    }
  }
  return { ok: false, reason: 'not_wall' };
}

/**
 * Hand-made doors that sit in no wall of a live room (left behind when rooms were deleted before doors went with
 * them). They draw nothing, but a room placed later could pick them up as holes in its walls.
 */
export function orphanDoors(layout: Layout): ManualDoor[] {
  const live = derive(layout).doors.filter((d) => d.manual);
  return (layout.doors ?? []).filter(
    (m) => !live.some((d) => d.x === m.x && d.y === m.y && d.w === m.w && d.h === m.h),
  );
}

/** The layout without its orphan doors: what a new placement is checked against. */
export const withoutOrphanDoors = (layout: Layout, orphans = orphanDoors): Layout => {
  const gone = new Set(orphans(layout).map((d) => d.id));
  return gone.size ? { ...layout, doors: (layout.doors ?? []).filter((d) => !gone.has(d.id)) } : layout;
};

/** Merge a list of wall tiles of one kind into rectangles (runs along x, or along y when `vertical`). */
function runs(
  tiles: [number, number][],
  vertical: boolean,
  size: [number, number],
): [number, number, number, number][] {
  const sorted = [...tiles].sort((a, b) => (vertical ? a[0] - b[0] || a[1] - b[1] : a[1] - b[1] || a[0] - b[0]));
  const out: [number, number, number, number][] = [];
  let cur: [number, number, number] | null = null; // x, y, length
  const flush = () => {
    if (!cur) return;
    out.push(
      vertical
        ? [cur[0] * TILE, cur[1] * TILE, size[0] * TILE, cur[2] * TILE]
        : [cur[0] * TILE, cur[1] * TILE, cur[2] * TILE, size[1] * TILE],
    );
    cur = null;
  };
  for (const [tx, ty] of sorted) {
    if (cur && (vertical ? tx === cur[0] && ty === cur[1] + cur[2] : ty === cur[1] && tx === cur[0] + cur[2]))
      cur[2] += 1;
    else {
      flush();
      cur = [tx, ty, 1];
    }
  }
  flush();
  return out;
}

export function derive(layout: Layout, opts: DeriveOptions = {}): Derived {
  const plotKeys = new Set<string>();
  const house = houseRect(layout);
  // (map v3 has no first house, so its bounds are only its land's)
  const b =
    mapOf(layout.map) === 'v3' && layout.land.length
      ? { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
      : legacyBounds(house);
  for (const p of layout.land) {
    b.x0 = Math.min(b.x0, p.x * TILE);
    b.y0 = Math.min(b.y0, p.y * TILE);
    b.x1 = Math.max(b.x1, (p.x + p.w) * TILE);
    b.y1 = Math.max(b.y1, (p.y + p.h) * TILE);
    for (let ty = p.y; ty < p.y + p.h; ty++) for (let tx = p.x; tx < p.x + p.w; tx++) plotKeys.add(tileKey(tx, ty));
  }
  const isLand = (tx: number, ty: number) =>
    (tx >= house.x && tx < house.x + house.w && ty >= house.y && ty < house.y + house.h) ||
    plotKeys.has(tileKey(tx, ty));

  const walls: WallTile[] = [];
  const doors: Door[] = [];
  const holes = new Map<string, number>();
  const solids: Derived['solids'] = [];
  const zones: Derived['zones'] = [];
  const rooms: RoomGeo[] = [];
  const faces: Derived['faces'] = [];
  const autoDoors: AutoDoor[] = [];
  // a doorway of a room's own wall is an automatic door: a closed picture draws it as plain wall
  const shut = (d: { side: Door['side']; inner?: boolean }) => !!opts.closed && !d.inner;

  // pass 1: every room's doorways (a doorway in a wall two rooms share opens both, so all holes are known first)
  const doorsBy = new Map<number, Door[]>();
  for (const room of layout.rooms) {
    const rd = doorsOf(room, layout.corridors);
    for (const d of rd)
      if (!shut(d))
        for (let ty = d.y; ty < d.y + d.h; ty++)
          for (let tx = d.x; tx < d.x + d.w; tx++) holes.set(tileKey(tx, ty), d.corridor);
    // doors opened by hand
    const part = wallsOfRoom(layout, room);
    for (const m of layout.doors ?? []) {
      const hit = wallDoorRect(room, m.x, m.y);
      const own = hit && hit.rect.x === m.x && hit.rect.y === m.y && hit.rect.w === m.w && hit.rect.h === m.h;
      const inner = !hit && doorFits(part, m);
      if (!own && !inner) continue;
      rd.push({
        x: m.x,
        y: m.y,
        w: m.w,
        h: m.h,
        side: own ? hit.side : m.h === 1 ? 'n' : 'w',
        room: room.id,
        corridor: 0,
        manual: true,
        ...(inner ? { inner: true } : {}),
      });
      if (!shut({ side: hit?.side ?? 'n', inner: !!inner }))
        for (let ty = m.y; ty < m.y + m.h; ty++)
          for (let tx = m.x; tx < m.x + m.w; tx++)
            if (!holes.has(tileKey(tx, ty))) holes.set(tileKey(tx, ty), -room.id);
    }
    doorsBy.set(room.id, rd);
  }

  // rooms that share a wall (map v2 only; always empty for a house whose rooms keep apart)
  const shares: { a: Room; b: Room; s: SharedWall }[] = [];
  if (canShare(layout))
    for (let i = 0; i < layout.rooms.length; i++)
      for (let j = i + 1; j < layout.rooms.length; j++) {
        const s = sharedWall(layout.rooms[i]!, layout.rooms[j]!);
        if (s) shares.push({ a: layout.rooms[i]!, b: layout.rooms[j]!, s });
      }
  // a column of the outside face that a neighbour's wall takes over is not part of this room's face
  const inRoom = (q: TileRect, tx: number, ty: number) => tx >= q.x && tx < q.x + q.w && ty >= q.y && ty < q.y + q.h;
  const faceShown = (room: Room, tx: number) => {
    const f = faceOf(room);
    return !shares.some(({ a, b }) => {
      const q = a === room ? b : b === room ? a : null;
      return !!q && (inRoom(q, tx, f.y) || inRoom(q, tx, f.y + 1));
    });
  };

  for (const room of layout.rooms) {
    const { x, y, w, h } = room;
    const rd = doorsBy.get(room.id)!;
    const part = wallsOfRoom(layout, room);
    doors.push(...rd);
    // automatic doors: each north or south doorway in 2-tile units (a lone last tile overlaps the unit before it)
    const autoHere: AutoDoor[] = [];
    for (const d of rd) {
      if (d.inner) continue;
      if (d.side === 'w' || d.side === 'e') {
        // a side doorway: units 2 tall (a lone last tile overlaps the unit before it); a doorway two rooms share is one door
        if (d.h < 2) continue;
        for (let i = 0; i < d.h; i += 2) {
          const uy = i + 2 <= d.h ? d.y + i : d.y + d.h - 2;
          const twin = [...autoDoors, ...autoHere].find(
            (q) => (q.side === 'w' || q.side === 'e') && q.x === d.x && q.y === uy,
          );
          if (twin) {
            // the same door seen from the room on its other side: it obeys that room's lock too
            if (twin.room !== room.id && !twin.also?.includes(room.id)) twin.also = [...(twin.also ?? []), room.id];
            continue;
          }
          autoHere.push({
            room: room.id,
            side: d.side,
            x: d.x,
            y: uy,
            w: 1,
            h: 2,
            px: d.x * TILE,
            top: uy * TILE,
          });
        }
        continue;
      }
      if (d.w < 2) continue;
      for (let i = 0; i < d.w; i += 2) {
        const ux = i + 2 <= d.w ? d.x + i : d.x + d.w - 2;
        if (autoHere.some((q) => q.side === d.side && q.x === ux && q.y === d.y)) continue;
        autoHere.push({
          room: room.id,
          side: d.side,
          x: ux,
          y: d.y,
          w: 2,
          h: d.h,
          px: ux * TILE,
          top: d.side === 's' ? (d.y + 1) * TILE : d.y * TILE,
        });
      }
    }
    autoDoors.push(...autoHere);
    // the tall outside face under the south wall: solid, except across a doorway (the door is solid when it is shut) and
    // where a narrow corridor runs through (people must still be able to walk it)
    const face = faceOf(room);
    const shown = (tx: number) => faceShown(room, tx);
    // with shared walls the face may be cut short or meet the face of the room beside it (the same tiles of the same
    // rows): list the tiles drawn and how each ends. A tile two faces both stand on belongs to the first room.
    const tiles: { tx: number; end: 'L' | 'M' | 'R' | 'S' }[] = [];
    if (shares.length) {
      const at = (t: number) =>
        layout.rooms.filter((q) => q.y + q.h === room.y + room.h && t >= q.x && t < q.x + q.w && faceShown(q, t));
      for (let tx = face.x; tx < face.x + face.w; tx++) {
        if (!shown(tx)) continue;
        const both = at(tx);
        if (both[0] !== room) continue;
        const l = both.length > 1 ? at(tx - 1).length > 0 : tx > face.x && shown(tx - 1);
        const r = both.length > 1 ? at(tx + 1).length > 0 : tx < face.x + face.w - 1 && shown(tx + 1);
        tiles.push({ tx, end: l && r ? 'M' : l ? 'R' : r ? 'L' : 'S' });
      }
    }
    faces.push({ room: room.id, rect: face, ...(shares.length ? { tiles } : {}) });
    const gate = new Set<number>();
    for (const q of autoHere) if (q.side === 's') for (let tx = q.x; tx < q.x + q.w; tx++) gate.add(tx);
    let run = -1;
    const flush = (end: number) => {
      if (run >= 0) solids.push([run * TILE, face.y * TILE, (end - run) * TILE, FACE_ROWS * TILE]);
      run = -1;
    };
    for (let tx = face.x; tx < face.x + face.w; tx++) {
      const narrow = layout.corridors.some(
        (c) => Math.min(c.w, c.h) < 4 && tx >= c.x && tx < c.x + c.w && c.y < face.y + FACE_ROWS && c.y + c.h > face.y,
      );
      if (gate.has(tx) || narrow || !shown(tx)) flush(tx);
      else if (run < 0) run = tx;
    }
    flush(face.x + face.w);
    const solid = (tx: number, ty: number) => !holes.has(tileKey(tx, ty));
    const n0: [number, number][] = [];
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    const bot: [number, number][] = [];
    const rowEnd = (tx: number, ty: number): WallEnd => {
      const l = tx > x && solid(tx - 1, ty);
      const r = tx < x + w - 1 && solid(tx + 1, ty);
      return l && r ? 'M' : l ? 'R' : r ? 'L' : 'S';
    };
    for (let tx = x; tx < x + w; tx++) {
      if (solid(tx, y)) {
        n0.push([tx, y]);
        walls.push({ tx, ty: y, part: 'n0', end: rowEnd(tx, y), room: room.id });
      }
      if (solid(tx, y + 1)) {
        walls.push({ tx, ty: y + 1, part: 'n1', end: rowEnd(tx, y + 1), room: room.id });
      }
      if (solid(tx, y + h - 1)) {
        bot.push([tx, y + h - 1]);
        walls.push({ tx, ty: y + h - 1, part: 'bot', end: rowEnd(tx, y + h - 1), room: room.id });
      }
    }
    for (const tx of [x, x + w - 1])
      for (let ty = y + 2; ty <= y + h - 2; ty++) {
        if (!solid(tx, ty)) continue;
        // the neighbours above and below: another wall piece, or a hole (an end of the run)
        const up = ty - 1 >= y + 2 ? solid(tx, ty - 1) : true;
        const down = ty + 1 <= y + h - 2 ? solid(tx, ty + 1) : true;
        walls.push({ tx, ty, part: 'side', end: up && down ? 'M' : up ? 'B' : down ? 'T' : 'S', room: room.id });
        (tx === x ? left : right).push([tx, ty]);
      }
    // interior walls: pieces end like the bottom and side walls; any wall tile next to one (a room wall, another
    // interior wall) carries it on
    const mine = new Map<string, 'h' | 'v'>();
    for (const sg of part)
      for (const [tx, ty] of tilesOf(sg))
        if (!mine.has(tileKey(tx, ty)) || wallDir(sg) === 'h') mine.set(tileKey(tx, ty), wallDir(sg));
    const ring = (tx: number, ty: number) =>
      tx >= x &&
      tx < x + w &&
      ty >= y &&
      ty < y + h &&
      (tx === x || tx === x + w - 1 || ty <= y + 1 || ty === y + h - 1);
    const isW = (tx: number, ty: number) => !holes.has(tileKey(tx, ty)) && (ring(tx, ty) || mine.has(tileKey(tx, ty)));
    const ih: [number, number][] = [];
    const iv: [number, number][] = [];
    for (const sg of part)
      for (const [tx, ty] of tilesOf(sg)) {
        if (holes.has(tileKey(tx, ty))) continue;
        if (wallDir(sg) === 'h') {
          const l = isW(tx - 1, ty);
          const r = isW(tx + 1, ty);
          ih.push([tx, ty]);
          walls.push({ tx, ty, part: 'ih', end: l && r ? 'M' : l ? 'R' : r ? 'L' : 'S', room: room.id });
        } else {
          const up = isW(tx, ty - 1);
          const down = isW(tx, ty + 1);
          iv.push([tx, ty]);
          // where it crosses a horizontal wall, that wall's piece is the one drawn
          if (mine.get(tileKey(tx, ty)) === 'h') continue;
          walls.push({ tx, ty, part: 'iv', end: up && down ? 'M' : up ? 'B' : down ? 'T' : 'S', room: room.id });
        }
      }
    solids.push(...runs(ih, false, [1, 1]), ...runs(iv, true, [1, 1]));
    // the wall face is 2 rows high and one solid; the bottom wall is 1 row; the side walls are 1 column
    // (a door opens both face rows at once, so n0 and n1 always hold the same columns)
    solids.push(...runs(n0, false, [1, 2]));
    solids.push(...runs(left, true, [1, 1]), ...runs(right, true, [1, 1]), ...runs(bot, false, [1, 1]));
    const inner = roomFloor(room);
    rooms.push({ id: room.id, name: room.name, floor: room.floor, wall: room.wall, footprint: room, inner });
    zones.push({
      id: roomZone(room.id),
      name: room.name || `ห้อง ${room.id}`,
      r: [inner.x * TILE, inner.y * TILE, inner.w * TILE, inner.h * TILE],
      room: room.id,
    });
  }
  // a wall tile that two rooms both hold is one tile: the north wall's piece wins over the bottom wall's, that over the
  // side wall's; a row piece ends where the wall of either room ends, so it runs on across the room line
  if (shares.length) {
    const rank: Record<WallPart, number> = { n0: 0, n1: 1, bot: 2, side: 3, ih: 4, iv: 4 };
    const horiz = new Set<string>();
    for (const t of walls) if (t.part === 'n0' || t.part === 'n1' || t.part === 'bot') horiz.add(tileKey(t.tx, t.ty));
    const first = new Map<string, number>();
    const keep: WallTile[] = [];
    for (const t of walls) {
      const k = tileKey(t.tx, t.ty);
      const at = first.get(k);
      if (at === undefined) {
        first.set(k, keep.length);
        keep.push(t);
      } else if (rank[t.part] < rank[keep[at]!.part]) keep[at] = t;
    }
    const dup = new Set<string>();
    for (const { s } of shares) for (const [tx, ty] of tilesOf(s.rect)) dup.add(tileKey(tx, ty));
    walls.length = 0;
    for (const t of keep) {
      const k = tileKey(t.tx, t.ty);
      if (dup.has(k) && (t.part === 'n0' || t.part === 'n1' || t.part === 'bot')) {
        const l = horiz.has(tileKey(t.tx - 1, t.ty));
        const r = horiz.has(tileKey(t.tx + 1, t.ty));
        walls.push({ ...t, end: l && r ? 'M' : l ? 'R' : r ? 'L' : 'S' });
      } else walls.push(t);
    }
  }
  const sharedCols = shares.filter(({ s }) => s.dir === 'v').map(({ s }) => s.rect);
  return { bounds: b, rooms, walls, doors, holes, solids, zones, isLand, faces, autoDoors, sharedCols };
}

/** Is the whole box (map px) on land? The same rule as the old map edge: a 2 px margin must be land too. */
export function boxOnLand(d: Pick<Derived, 'isLand'>, l: number, t: number, w: number, h: number, margin = 2): boolean {
  const x0 = Math.floor((l - margin) / TILE);
  const x1 = Math.ceil((l + w + margin) / TILE) - 1;
  const y0 = Math.floor((t - margin) / TILE);
  const y1 = Math.ceil((t + h + margin) / TILE) - 1;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (!d.isLand(tx, ty)) return false;
  return true;
}

// ---------- land painted with a brush (ADR 0049) ----------
export type Cell = readonly [number, number];
export type PaintResult = { ok: true; insert: TileRect[]; remove: number[] } | { ok: false; reason: LayoutReason };

/** Cut a set of tiles into rectangles: runs along each row, then runs with the same span on the next row are stacked. */
export function cellsToRects(cells: ReadonlySet<string>): TileRect[] {
  const rows = new Map<number, number[]>();
  for (const k of cells) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    (rows.get(y) ?? rows.set(y, []).get(y)!).push(x);
  }
  const out: TileRect[] = [];
  let open: TileRect[] = [];
  for (const y of [...rows.keys()].sort((a, b) => a - b)) {
    const xs = rows.get(y)!.sort((a, b) => a - b);
    const runs: [number, number][] = [];
    for (const x of xs) {
      const last = runs[runs.length - 1];
      if (last && last[1] === x) last[1] = x + 1;
      else runs.push([x, x + 1]);
    }
    const next: TileRect[] = [];
    for (const [a, b] of runs) {
      const above = open.find((r) => r.x === a && r.w === b - a && r.y + r.h === y && r.h < LAND_SIDE_MAX);
      if (above) {
        above.h += 1;
        next.push(above);
      } else {
        const r = { x: a, y, w: b - a, h: 1 };
        out.push(r);
        next.push(r);
      }
    }
    open = next;
  }
  return out;
}

const rectCells = (r: TileRect): string[] => tilesOf(r).map(([x, y]) => tileKey(x, y));

/**
 * Paint tiles of land (`add`) and take tiles away (`del`) in one go. Land stays a list of rectangles: the new tiles are cut into
 * rectangles (and joined to a plot they continue exactly), and a plot that loses tiles is cut again from what is left. Every
 * tile is checked here, on both sides: new tiles lie in range, outside the first house and other land, and the land that is
 * left hangs together (edge to edge, LAND_TOUCH_MIN); erased tiles hold no room (or its face), corridor or piece.
 */
export function checkLandPaint(
  layout: Layout,
  add: readonly Cell[],
  del: readonly Cell[],
  decor: readonly Anchor[],
): PaintResult {
  const fail = (reason: LayoutReason): PaintResult => ({ ok: false, reason });
  if (!add.length && !del.length) return fail('bad_size');
  if (add.length > MAX_PAINT_CELLS || del.length > MAX_PAINT_CELLS) return fail('too_big');
  for (const [x, y] of [...add, ...del]) if (!isInt(x) || !isInt(y)) return fail('bad_size');
  const inRange = ([x, y]: Cell) =>
    x >= LAND_LIMIT.min && y >= LAND_LIMIT.min && x < LAND_LIMIT.max && y < LAND_LIMIT.max;
  if (!add.every(inRange)) return fail('too_far');
  const house = houseRect(layout);
  const owner = new Map<string, number>();
  for (const p of layout.land) for (const k of rectCells(p)) owner.set(k, p.id);
  const inHouse = (x: number, y: number) =>
    mapOf(layout.map) !== 'v3' && x >= house.x && x < house.x + house.w && y >= house.y && y < house.y + house.h;
  const addKeys = new Set(
    add.filter(([x, y]) => !owner.has(tileKey(x, y)) && !inHouse(x, y)).map(([x, y]) => tileKey(x, y)),
  );
  const delKeys = new Set(del.filter(([x, y]) => owner.has(tileKey(x, y))).map(([x, y]) => tileKey(x, y)));
  for (const k of delKeys) addKeys.delete(k);
  if (!addKeys.size && !delKeys.size) return fail('bad_size');
  // nothing stands on an erased tile
  for (const k of delKeys) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    const t = { x, y, w: 1, h: 1 };
    if (
      layout.rooms.some((r) => overlaps(r, t) || overlaps(faceOf(r), t)) ||
      layout.corridors.some((c) => overlaps(c, t)) ||
      decor.some((d) => anchorIn(d, t))
    )
      return fail('plot_busy');
  }
  if (landArea(layout) + addKeys.size - delKeys.size > MAX_LAND_TILES) return fail('limit');
  // the plots that lose tiles are cut again from what is left, together with the new tiles
  const touched = new Set([...delKeys].map((k) => owner.get(k)!));
  const remove = new Set(touched);
  const fresh = new Set(addKeys);
  for (const p of layout.land) if (touched.has(p.id)) for (const k of rectCells(p)) if (!delKeys.has(k)) fresh.add(k);
  let insert = cellsToRects(fresh);
  // a new rectangle that continues a plot exactly (same span, edge to edge) becomes one with it
  const keep = layout.land.filter((p) => !touched.has(p.id));
  const joinable = (a: TileRect, b: TileRect) =>
    (a.x === b.x && a.w === b.w && (a.y + a.h === b.y || b.y + b.h === a.y) && a.h + b.h <= LAND_SIDE_MAX) ||
    (a.y === b.y && a.h === b.h && (a.x + a.w === b.x || b.x + b.w === a.x) && a.w + b.w <= LAND_SIDE_MAX);
  const union = (a: TileRect, b: TileRect): TileRect => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: a.x === b.x && a.w === b.w ? a.w : a.w + b.w,
    h: a.y === b.y && a.h === b.h ? Math.max(a.h, b.h) : a.h + b.h,
  });
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < insert.length && !again; i++) {
      const a = insert[i]!;
      const j = keep.findIndex((p) => joinable(a, p));
      if (j >= 0) {
        const p = keep[j]!;
        remove.add(p.id);
        keep.splice(j, 1);
        insert[i] = union(a, p);
        again = true;
        continue;
      }
      const k = insert.findIndex((b, n) => n !== i && joinable(a, b));
      if (k >= 0) {
        insert[i] = union(a, insert[k]!);
        insert = insert.filter((_, n) => n !== k);
        again = true;
      }
    }
  }
  const rows = [...(mapOf(layout.map) === 'v3' ? [] : [house]), ...keep, ...insert];
  if (keep.length + insert.length > MAX_LAND_PLOTS) return fail('limit');
  if (rows.length && connectedPlots(rows).size !== rows.length)
    return fail(delKeys.size ? 'would_split' : 'not_connected');
  return { ok: true, insert, remove: [...remove] };
}
