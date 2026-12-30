// The map of a house's area (ADR 0053): bare land of its size and what its ground is made of. A module of its own: only a
// page that shows an area needs it.
import { AREA_SIZES, type Area, type AreaFloor, type AreaKind } from './area';
import { EMPTY_LAYOUT, type Layout } from './layout';

/** A floor style of the room builder (rooms.json) for each floor; null is the lawn of the first house's map. */
const STYLES: Record<AreaFloor, number | null> = { grass: null, road: 24, soil: 13, brick: 19, sand: 16, wood: 1 };

/** Another floor on top of it, as fractions of the land's width and height. Nobody walks on a solid one (water). */
type Patch = readonly [style: number, x: number, y: number, w: number, h: number, solid?: true];
const PATCHES: Partial<Record<AreaKind, readonly Patch[]>> = {
  // paths between the vegetable beds
  veg: [
    [13, 0.46, 0, 0.08, 1],
    [13, 0, 0.47, 1, 0.08],
  ],
  // a paved cross that meets a door on any side
  front: [
    [22, 0.47, 0, 0.06, 1],
    [22, 0, 0.6, 1, 0.08],
  ],
  // a pond
  park: [[18, 0.56, 0.14, 0.2, 0.2, true]],
};

export function areaLayout({ size, floor, kind }: Pick<Area, 'size' | 'floor' | 'kind'>): Layout {
  const [w, h] = AREA_SIZES[size];
  const land = { x: 0, y: 0, w, h };
  const patches = (PATCHES[kind] ?? []).map(([style, px, py, pw, ph, solid]) => ({
    style,
    x: Math.round(px * w),
    y: Math.round(py * h),
    w: Math.max(1, Math.round(pw * w)),
    h: Math.max(1, Math.round(ph * h)),
    solid,
  }));
  return {
    ...EMPTY_LAYOUT,
    map: 'v3',
    land: [{ id: 1, ...land }],
    ground: [{ ...land, style: STYLES[floor] }, ...patches],
  };
}
