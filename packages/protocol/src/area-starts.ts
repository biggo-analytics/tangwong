// What stands in a new area of a house (ADR 0053), for each way to start one. A module of its own: the house needs it when it
// makes an area and the owner's form for its pictures, and nobody else downloads it.
import { AREA_SIZES, type AreaFloor, type AreaIcon, type AreaKind, type AreaSize } from './area';
import { TILE } from './layout';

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
      ['tree-round', 0.04, 0.38],
      ['tree-pine', 0.84, 0.38],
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
      ['tree-birch-green', 0.06, 0.38],
      ['tree-apple', 0.84, 0.38],
      ['parasol-white', 0.28, 0.5],
      ['bench-wood-long', 0.25, 0.6],
      ...row('fm-grass-tufts-flowers-6', 0.75, 0.14, 0.2, 0.26, 0.7, 0.76, 0.82),
      ...row('fm-grass-tufts-flowers-7', 0.82, 0.17, 0.23, 0.73, 0.79),
      ...row('bush-pot', 0.2, 0.3, 0.79),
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
