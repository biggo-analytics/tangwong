// A house's areas (ADR 0053): the house itself (area 0) and pages of land of its own that the owner adds, each one a map
// with its own furniture. Walking through a door goes from one to the other. Both sides build an area's map from here.
import { EMPTY_LAYOUT, type Layout, TILE } from './layout';

/** Areas a house may add beside itself. */
export const AREA_MAX = 1;
export const AREA_NAME_MAX = 20;
export const AREA_NAME_PATTERN = /^[^\p{Cc}]+$/u;
/** Ids of pieces in areas start above this, so they never meet the id of a piece in the house. */
export const AREA_ID_BASE = 1_000_000_000;
/** Furniture pieces in one area. */
export const AREA_DECOR_MAX = 400;
/** Deleted areas that may be waiting out their days; more cannot be added until one is restored or runs out. */
export const AREA_GONE_MAX = 10;
export const AREA_SIZES = { s: [32, 24], m: [48, 36], l: [64, 48] } as const;
export type AreaSize = keyof typeof AREA_SIZES;
export const AREA_ICONS = ['tree', 'car', 'sprout', 'ball', 'sword', 'flag', 'star'] as const;
/** What an area's ground is made of. */
export const AREA_FLOORS = ['grass', 'road', 'soil', 'brick', 'sand', 'wood'] as const;
export type AreaFloor = (typeof AREA_FLOORS)[number];
/** The ways to start an area: what the form fills in, and what stands there. */
export const AREA_KINDS = ['empty', 'race', 'veg', 'play', 'front', 'park'] as const;
export type AreaKind = (typeof AREA_KINDS)[number];
/** Nobody can be hit for this long after crossing into another area. */
export const AREA_SAFE_MS = 3000;
/** Days a deleted area is kept, whole, before it is gone for good. */
export const AREA_KEEP_MS = 7 * 86_400_000;
export type AreaIcon = (typeof AREA_ICONS)[number];
/** The side of the house the door to the area is on; the area's door is on the opposite side. */
export const AREA_DOORS = ['s', 'w', 'e'] as const;
export type AreaDoor = (typeof AREA_DOORS)[number];

export interface Area {
  id: number;
  name: string;
  icon: AreaIcon;
  size: AreaSize;
  door: AreaDoor;
  floor: AreaFloor;
  /** The start it was made from: some have ground of their own (a path, a pond). */
  kind: AreaKind;
}

/** A floor style of the room builder (rooms.json) for each floor; grass is the lawn of the first house's map. */
export const AREA_FLOOR_STYLES: Record<Exclude<AreaFloor, 'grass'>, number> = {
  road: 24,
  soil: 13,
  brick: 19,
  sand: 16,
  wood: 1,
};

/** A rectangle of another ground on an area, as fractions of its width and height. */
export interface AreaPatch {
  style: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Nobody walks on it (water). */
  solid?: boolean;
}
export const AREA_PATCHES: Partial<Record<AreaKind, AreaPatch[]>> = {
  // paths between the vegetable beds
  veg: [
    { style: 13, x: 0.46, y: 0, w: 0.08, h: 1 },
    { style: 13, x: 0, y: 0.47, w: 1, h: 0.08 },
  ],
  // a paved cross that meets a door on any side
  front: [
    { style: 22, x: 0.47, y: 0, w: 0.06, h: 1 },
    { style: 22, x: 0, y: 0.6, w: 1, h: 0.08 },
  ],
  park: [{ style: 18, x: 0.56, y: 0.14, w: 0.2, h: 0.2, solid: true }],
};

/** A deleted area that can still be brought back. */
export interface GoneArea {
  id: number;
  name: string;
  icon: AreaIcon;
  until: number;
}

/**
 * One starting piece: the item, where its base stands as a fraction of the area's width and height, how many px on from
 * there, and how many days ago it was planted (crops grow one stage a day).
 */
type Piece = readonly [item: string, x: number, y: number, dx?: number, dy?: number, days?: number];
const row = (item: string, y: number, ...xs: number[]): Piece[] => xs.map((x) => [item, x, y]);
const FENCE = 'ff-wooden-fence-type-3-brown-single';
/** A vegetable bed: wet soil four tiles by two, a crop on each tile, and its sign beside it. */
const bed = (x: number, y: number, crop: string, sign: string, days: number): Piece[] => [
  ...[0, 1].flatMap((r) =>
    [0, 1, 2, 3].flatMap((c): Piece[] => [
      [`fm-soil-wet-${1 + ((c + r) % 4)}`, x, y, c * 16, r * 16],
      [`tree-crop-${crop}`, x, y, c * 16, r * 16, days],
    ]),
  ),
  [`fc-sign-${sign}`, x, y, -18, 16],
];
/** A run of fence along one height, left and right of the middle. */
const fence = (y: number): Piece[] =>
  row(FENCE, y, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95);

/** What each kind of start puts down. The middle of every edge stays clear: a door may be there. */
export const AREA_STARTS: Record<AreaKind, { name: string; icon: AreaIcon; floor: AreaFloor; pieces: Piece[] }> = {
  empty: { name: '', icon: 'tree', floor: 'grass', pieces: [] },
  race: {
    name: 'สนามขับรถ',
    icon: 'car',
    floor: 'road',
    pieces: [...row('bush-pots-big', 0.14, 0.06, 0.9), ...row('bush-pots-big', 0.94, 0.06, 0.9)],
  },
  veg: {
    name: 'สวนผัก',
    icon: 'sprout',
    floor: 'grass',
    pieces: [
      // the first soil put down is the garden's plots: left bare, to plant, water and pick
      ...[0, 1].flatMap((r) =>
        [0, 1, 2].map((c): Piece => [`fm-soil-wet-${1 + ((c + r) % 4)}`, 0.16, 0.3, c * 24, r * 24]),
      ),
      ...bed(0.66, 0.3, 'carrot', 'carrot', 2),
      ...bed(0.16, 0.66, 'tomato', 'tomato', 3),
      ...bed(0.66, 0.66, 'pumpkin', 'pumpkin', 1),
      ['fm-drinking-trough-horizontal-full', 0.56, 0.44],
      ['fm-green-watering-can-left-full', 0.56, 0.44, 40],
      ['fm-red-watering-can-full-left', 0.42, 0.56, -12],
      ...fence(0.93),
    ],
  },
  play: {
    name: 'ลานเล่น',
    icon: 'ball',
    floor: 'brick',
    pieces: [...row('bench-wood-long', 0.18, 0.18, 0.76), ['parasol-blue', 0.2, 0.75], ['parasol-green', 0.76, 0.75]],
  },
  front: {
    name: 'ลานหน้าบ้าน',
    icon: 'tree',
    floor: 'grass',
    pieces: [
      ...fence(0.93),
      ['tree-round', 0.04, 0.3],
      ['tree-pine', 0.86, 0.32],
      ['tree-oak-teal', 0.05, 0.78],
      ['bench-white', 0.3, 0.45],
      ['bench-white', 0.66, 0.45],
    ],
  },
  park: {
    name: 'ลานสวน',
    icon: 'tree',
    floor: 'grass',
    pieces: [
      ['tree-birch-green', 0.06, 0.3],
      ['tree-apple', 0.84, 0.3],
      ['parasol-white', 0.28, 0.5],
      ['bench-wood-long', 0.25, 0.6],
      ...row('fm-grass-tufts-flowers-6', 0.75, 0.14, 0.2, 0.26, 0.7, 0.76, 0.82),
      ...row('fm-grass-tufts-flowers-7', 0.82, 0.17, 0.23, 0.73, 0.79),
      ...row('bush-pot', 0.2, 0.3, 0.68),
      ['bush-pots-three', 0.62, 0.62],
    ],
  },
};

/** What a start puts down in an area of this size. The house stores exactly this, and the form shows it beforehand. */
export function startPieces(kind: AreaKind, size: AreaSize, now: number) {
  const [w, h] = AREA_SIZES[size];
  return AREA_STARTS[kind].pieces.map(([item, x, y, dx = 0, dy = 0, days = 0]) => ({
    item,
    x: Math.round(x * w) * TILE + dx,
    y: Math.round(y * h) * TILE + dy,
    at: now - days * 86_400_000,
  }));
}

/**
 * The zone of the people in an area: how every screen knows who is on which map. It is shaped like a room of its own
 * with an id no built room reaches, so a page from before areas treats them as in a private room and does not hear them.
 */
export const AREA_ZONE_BASE = 500_000_000;
/** Cars' zones start above this (car.ts). */
const AREA_ZONE_END = 1_000_000_000;
export const areaZone = (id: number): string => `rm${AREA_ZONE_BASE + id}`;
/** The area a zone stands for, 0 for every place in the house. Asked for every person in every frame. */
export const areaOfZone = (zone: string): number => {
  const n = zone.length === 11 && /^rm\d+$/.test(zone) ? Number(zone.slice(2)) : 0;
  return n > AREA_ZONE_BASE && n < AREA_ZONE_END ? n - AREA_ZONE_BASE : 0;
};

/** The map of an area: bare land of its size, with no first house on it, and what its ground is made of. */
export function areaLayout({ size, floor, kind }: Pick<Area, 'size' | 'floor' | 'kind'>): Layout {
  const [w, h] = AREA_SIZES[size];
  return { ...EMPTY_LAYOUT, map: 'v3', land: [{ id: 1, x: 0, y: 0, w, h }], ground: { floor, kind } };
}
