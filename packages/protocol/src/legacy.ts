// The first house's own furniture. It used to be drawn into the static map (art.js), so nobody could move it; now each
// piece is an ordinary placed decor row. Every house gets this set exactly once, by an append-only migration of the
// house server (space-do.ts), with `by` = LEGACY_BY so the pieces can be told from what people placed. Positions are map
// px, (x, y) = bottom-left of the picture, the same anchor as decor.x / decor.y, and they are where the old drawing had
// each piece, so the house looks exactly as it did.
//
// To give houses more pieces later, add a NEW list with a new migration; never edit a list that has shipped.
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
 * and card table, the dummy cot) and the two fans. They were drawn into the map; now each is one piece that can be moved,
 * and the first three are bound to a table the lawn already ran (XO was never a starter game: a house with no XO table gets
 * xo-1 opened for the easel; a house that closed every pok deng or dummy table gets that piece without a table). Run by
 * its own migration after V1 (and after the `tbl` column).
 */
export const LEGACY_V2: readonly LegacyPiece[] = [
  { item: 'legacy-xo-set', x: 299, y: 304, game: 'xo', ensure: 'xo-1' },
  { item: 'legacy-pok-set', x: 127, y: 195, game: 'pokdeng' },
  { item: 'legacy-dummy-set', x: 303, y: 156, game: 'dummy' },
  { item: 'legacy-fan', x: 237, y: 133 },
  { item: 'legacy-fan', x: 565, y: 105 },
];
/** Every piece a first-house migration has put (or will put) in a house, in order. */
export const LEGACY_ALL: readonly LegacyPiece[] = [...LEGACY_V1, ...LEGACY_V2];
