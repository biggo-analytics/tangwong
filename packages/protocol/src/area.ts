// A house's areas (ADR 0053): the house itself (area 0) and pages of land of its own that the owner adds, each one a map
// with its own furniture. Walking through a door goes from one to the other. The map of an area is made in area-ground.ts,
// what stands on a new one in area-starts.ts.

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

/** A deleted area that can still be brought back. */
export interface GoneArea {
  id: number;
  name: string;
  icon: AreaIcon;
  until: number;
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
