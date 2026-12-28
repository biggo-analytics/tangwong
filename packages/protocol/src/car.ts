// Cars: pieces of furniture (item `car-<n>`, see apps/web/src/art/decor.ts) that people sit in and drive. A car's place is
// its placed piece (x, y = bottom-left corner of the picture of the view it shows); who sits where is kept by the house
// only while they are connected. Both sides use the geometry here, so a car blocks and is boarded the same everywhere.
import { roomZone } from './layout';

/** The cars of the pack: 1..6 are small (2 seats), the rest take 4. */
export const CAR_MODELS = 26;
const SMALL = 6;
/** The way a car points on each view of its piece, in turn order. */
export const CAR_DIRS = ['right', 'down', 'left', 'up'] as const;
export type CarDir = (typeof CAR_DIRS)[number];
export const CAR_DIR_COUNT = CAR_DIRS.length;

/** The model number of a catalog item, or 0 when it is not a car. */
export function carModel(item: string): number {
  const m = /^car-(\d{1,2})$/.exec(item);
  const n = m ? Number(m[1]) : 0;
  return n <= CAR_MODELS ? n : 0;
}
/** Seats of a car (0 for anything else). Seat 0 is the driver's. */
export const carSeats = (item: string): number => {
  const n = carModel(item);
  return n === 0 ? 0 : n <= SMALL ? 2 : 4;
};
export const CAR_SEATS_MAX = 4;

/** How deep the part of a car's picture that blocks walking is, up from its bottom edge. */
export const carBodyDepth = (pictureH: number): number => pictureH - 15;

/**
 * The zone of the people in a car. It has the form of a built room's zone (with an id no room reaches), so that voice and
 * near chat keep it private, also on clients left open from before there were cars.
 */
const CAR_ZONE_BASE = 1_000_000_000;
export const carZone = (id: number): string => roomZone(CAR_ZONE_BASE + id);
/** The car of a zone, or 0. */
export const carOfZone = (zone: string): number => {
  const m = /^rm(\d+)$/.exec(zone);
  const n = m ? Number(m[1]) - CAR_ZONE_BASE : 0;
  return Math.max(0, n);
};

/** The farthest one driving report may move a car (px): a car at full speed covers far less between two reports. */
export const CAR_STEP_MAX = 200;
/** How near (px) to the body of a car one has to stand to get in; the house is more lenient than the screen. */
export const CAR_REACH = 26;
export const CAR_REACH_HOUSE = 120;

/** A car that someone sits in: the session id on each seat, and its place while it is being driven. */
export interface CarState {
  id: number;
  seats: (number | null)[];
  at?: { x: number; y: number; turn: number };
}
