// The first house's own furniture. It used to be drawn into the static map (art.js), so nobody could move it; now each
// piece is an ordinary placed decor row. Every house gets this set exactly once, by an append-only migration of the
// house server (space-do.ts), with `by` = LEGACY_BY so the pieces can be told from what people placed. Positions are map
// px, (x, y) = bottom-left of the picture, the same anchor as decor.x / decor.y, and they are where the old drawing had
// each piece, so the house looks exactly as it did.
//
// There is one pair of lists (V1 then V2, one migration each) per map version (map.ts): the lists below are the map v1
// house (every house made before map versions), and LEGACY_MAP2_* are the same migrations for a house made with map v2.
//
// To give houses more pieces later, add a NEW list with a new migration; never edit a list that has shipped.
import { type MapVersion, mapOf } from './map';

export const LEGACY_BY = 'house';

export interface LegacyPiece {
  item: string;
  x: number;
  y: number;
  turn?: number;
  flip?: boolean;
  /**
   * A game spot: it plays the first table of this game (`xo`, `pokdeng`, `dummy`) that the house runs and no other piece
   * has yet. A house that runs none gets the piece without a table, unless `ensure` names one to open for it.
   */
  game?: string;
  ensure?: string;
}

/** Version 1 (the set that moved out of art.js). */
export const LEGACY_V1: readonly LegacyPiece[] = [
  // the kitchen under the house
  { item: 'cabinet-glass-low', x: 105, y: 273 },
  { item: 'legacy-jar', x: 145, y: 275 },
  { item: 'legacy-stove', x: 183, y: 298 },
  { item: 'low-table-wood', x: 214, y: 309 },
  { item: 'legacy-clothesline', x: 164, y: 245 },
  // the two motorbikes, and the shoes and the cool box left by the pok deng mat
  { item: 'legacy-bike-red', x: 456, y: 319 },
  { item: 'legacy-bike-green', x: 456, y: 347 },
  { item: 'legacy-slippers', x: 146, y: 205 },
  { item: 'legacy-slippers', x: 197, y: 206 },
  { item: 'legacy-slippers', x: 222, y: 204 },
  { item: 'legacy-cooler', x: 114, y: 126 },
  // on the back wall: calendar, clock, a radio shelf (two planks and the photo), the tray and the broom
  { item: 'certificate-2', x: 112, y: 58 },
  { item: 'legacy-clock', x: 143, y: 56 },
  { item: 'legacy-plank', x: 220, y: 59 },
  { item: 'legacy-plank', x: 236, y: 59 },
  { item: 'photo-small-1', x: 231, y: 54 },
  { item: 'legacy-tray', x: 374, y: 61 },
  { item: 'legacy-broom', x: 436, y: 63 },
  // the three stools of the TV corner
  { item: 'legacy-stool-red', x: 494, y: 131 },
  { item: 'legacy-stool-blue', x: 522, y: 135 },
  { item: 'legacy-stool-red', x: 550, y: 129 },
  // the two floor chairs of the whisper room (turn 0 faces right, turn 1 faces left)
  { item: 'legacy-zaisu', x: 533, y: 315, turn: 0 },
  { item: 'legacy-zaisu', x: 573, y: 315, turn: 1 },
];

/**
 * Version 2: the three game spots of the first house (the XO easel with its two chairs, the pok deng mat with its cushions
 * and card table, the dummy cot) (the two fans it once had were taken out: they kept the map repainting). They were drawn into the map; now each is one piece that can be moved,
 * and the first three are bound to a table the lawn already ran (XO was never a starter game: a house with no XO table gets
 * xo-1 opened for the easel; a house that closed every pok deng or dummy table gets that piece without a table). Run by
 * its own migration after V1 (and after the `tbl` column).
 */
export const LEGACY_V2: readonly LegacyPiece[] = [
  { item: 'legacy-xo-set', x: 299, y: 304, game: 'xo', ensure: 'xo-1' },
  { item: 'legacy-pok-set', x: 127, y: 195, game: 'pokdeng' },
  { item: 'legacy-dummy-set', x: 303, y: 156, game: 'dummy' },
];
/** Every piece a first-house migration has put (or will put) in a house, in order. */
export const LEGACY_ALL: readonly LegacyPiece[] = [...LEGACY_V1, ...LEGACY_V2];

/**
 * The same two migrations for a house with map v2 (the smaller under-house: floor x 80..464, y 64..304, an entrance in the back
 * wall at x 336..384, no built-in meeting room, every game set inside). Nothing hangs over the entrance: the tray is left of it,
 * the shelf and the broom right of it. The clothes line and the motorbikes are not in it.
 */
export const LEGACY_MAP2_V1: readonly LegacyPiece[] = [
  // the kitchen under the house
  { item: 'cabinet-glass-low', x: 90, y: 112 },
  { item: 'legacy-jar', x: 130, y: 114 },
  { item: 'legacy-stove', x: 156, y: 134 },
  { item: 'low-table-wood', x: 190, y: 138 },
  { item: 'legacy-slippers', x: 226, y: 300 },
  { item: 'legacy-slippers', x: 314, y: 300 },
  { item: 'legacy-cooler', x: 104, y: 153 },
  // on the back wall (nothing hangs over the entrance gap at x 336..384: the tray is left of it, the shelf and broom right)
  { item: 'certificate-2', x: 112, y: 58 },
  { item: 'legacy-clock', x: 143, y: 56 },
  { item: 'legacy-plank', x: 400, y: 59 },
  { item: 'legacy-plank', x: 416, y: 59 },
  { item: 'photo-small-1', x: 411, y: 54 },
  { item: 'legacy-tray', x: 304, y: 61 },
  { item: 'legacy-broom', x: 436, y: 63 },
  // the three stools of the TV corner
  { item: 'legacy-stool-red', x: 238, y: 131 },
  { item: 'legacy-stool-blue', x: 266, y: 135 },
  { item: 'legacy-stool-red', x: 294, y: 129 },
  // the two floor chairs of the whisper room
  { item: 'legacy-zaisu', x: 403, y: 128, turn: 0 },
  { item: 'legacy-zaisu', x: 443, y: 128, turn: 1 },
];
export const LEGACY_MAP2_V2: readonly LegacyPiece[] = [
  { item: 'board-xo', x: 88, y: 292, game: 'xo', ensure: 'xo-1' },
  { item: 'legacy-pok-set', x: 88, y: 232, game: 'pokdeng' },
  { item: 'legacy-dummy-set', x: 222, y: 220, game: 'dummy' },
  { item: 'spy-set', x: 346, y: 232, game: 'spy', ensure: 'spy-1' },
  { item: 'board-hos', x: 164, y: 292, game: 'hos', ensure: 'hos-1' },
  { item: 'board-makruk', x: 308, y: 292, game: 'makruk', ensure: 'mkr-1' },
  { item: 'board-chess', x: 384, y: 292, game: 'chess', ensure: 'chs-1' },
];

/**
 * The two lists of a map v2 house as they were before the under-house shrank (floor x 80..528, y 64..320, entrance x 384..432,
 * whisper room on the right edge). Houses made then hold their furniture here, so the under-house migration (under-house.ts)
 * finds each piece by item and this position and puts it where the same entry of the lists above now stands. Never edit.
 */
export const LEGACY_MAP2_V1_WIDE: readonly LegacyPiece[] = [
  { item: 'cabinet-glass-low', x: 90, y: 112 },
  { item: 'legacy-jar', x: 130, y: 114 },
  { item: 'legacy-stove', x: 156, y: 134 },
  { item: 'low-table-wood', x: 190, y: 138 },
  { item: 'legacy-slippers', x: 250, y: 314 },
  { item: 'legacy-slippers', x: 358, y: 314 },
  { item: 'legacy-cooler', x: 104, y: 161 },
  { item: 'certificate-2', x: 112, y: 58 },
  { item: 'legacy-clock', x: 143, y: 56 },
  { item: 'legacy-plank', x: 440, y: 59 },
  { item: 'legacy-plank', x: 456, y: 59 },
  { item: 'photo-small-1', x: 451, y: 54 },
  { item: 'legacy-tray', x: 356, y: 61 },
  { item: 'legacy-broom', x: 476, y: 63 },
  { item: 'legacy-stool-red', x: 271, y: 131 },
  { item: 'legacy-stool-blue', x: 299, y: 135 },
  { item: 'legacy-stool-red', x: 327, y: 129 },
  { item: 'legacy-zaisu', x: 468, y: 128, turn: 0 },
  { item: 'legacy-zaisu', x: 508, y: 128, turn: 1 },
];
export const LEGACY_MAP2_V2_WIDE: readonly LegacyPiece[] = [
  { item: 'board-xo', x: 88, y: 306, game: 'xo', ensure: 'xo-1' },
  { item: 'legacy-pok-set', x: 88, y: 240, game: 'pokdeng' },
  { item: 'legacy-dummy-set', x: 222, y: 228, game: 'dummy' },
  { item: 'spy-set', x: 346, y: 240, game: 'spy', ensure: 'spy-1' },
  { item: 'board-hos', x: 172, y: 306, game: 'hos', ensure: 'hos-1' },
  { item: 'board-makruk', x: 362, y: 306, game: 'makruk', ensure: 'mkr-1' },
  { item: 'board-chess', x: 446, y: 306, game: 'chess', ensure: 'chs-1' },
];

/** The two migrations' lists of a map version, and everything they put in a house of that map. */
export function legacySet(map: MapVersion | string | undefined): {
  first: readonly LegacyPiece[];
  games: readonly LegacyPiece[];
  all: readonly LegacyPiece[];
} {
  // map v3 has none of the first house's furniture, and no later migration may bring it back
  if (mapOf(map) === 'v3') return { first: [], games: [], all: [] };
  const v2 = mapOf(map) === 'v2';
  const first = v2 ? LEGACY_MAP2_V1 : LEGACY_V1;
  const games = v2 ? LEGACY_MAP2_V2 : LEGACY_V2;
  return { first, games, all: [...first, ...games] };
}
