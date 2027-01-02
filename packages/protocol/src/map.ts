// The first house's map comes in versions. A house keeps the map it was made with: houses made before this existed
// have 'v1' (the map with the built-in meeting room beside the house), every new house gets 'v2' (the smaller
// under-house map with an entrance in its back wall, no built-in meeting room and every game set inside). The house
// server stores it (kv 'map', absent = v1) and sends it in `welcome`; the web client picks its art and geometry by it
// (apps/web/src/art/art.js MAPS). Old clients ignore the field, and a server without it means v1.

export type MapVersion = 'v1' | 'v2' | 'v3';
/** The map every house made before map versions has. */
export const MAP_V1: MapVersion = 'v1';
/** The map a house made now gets. */
export const MAP_LATEST: MapVersion = 'v2';
/**
 * Map v3 (ADR 0048): no first house at all. A house made through the plan picker is only its ready-made plan, on empty land: none of
 * the under-house, its whisper room, lawn, yard, stairs or the 26 built-in pieces. Existing houses keep v1 or v2.
 */
export const MAP_BARE: MapVersion = 'v3';
/** A stored or received value as a map version: anything but 'v2' and 'v3' is the old map. */
export const mapOf = (value: unknown): MapVersion => (value === 'v2' || value === MAP_BARE ? value : MAP_V1);

/** Where a person arrives in the house's first map (map px; the client uses its own, a little different, until the house answers). */
export const MAP_SPAWN: Readonly<Record<MapVersion, { x: number; y: number }>> = {
  v1: { x: 344, y: 404 },
  // inside the under-house, just below the entrance in its back wall (x 336..384), on open floor
  v2: { x: 360, y: 100 },
  // there is no map of its own: the plan's entrance says (spawnOf in prefab.ts); this is only where a house with no plan left puts people
  v3: { x: 0, y: 0 },
};
