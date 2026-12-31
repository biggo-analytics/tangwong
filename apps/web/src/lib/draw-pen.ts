/**
 * The pen of the drawing surfaces. A stroke names its colour by the place in PALETTE (the schema allows 0..23), so the first eight
 * colours never move: a screen that is still on the old build draws a colour it does not know in the ink colour.
 */
export const PALETTE = [
  '#252A47',
  '#E5484D',
  '#2D4BA0',
  '#2F9D57',
  '#E7B12F',
  '#7A55C0',
  '#F08A3C',
  '#FFFFFF',
  '#8B8FA8',
  '#5A3B2E',
  '#A9744F',
  '#F4C7A1',
  '#F2A7C3',
  '#C2185B',
  '#8E1B1B',
  '#FF9E80',
  '#FFE08A',
  '#A8D672',
  '#1B6E3C',
  '#7FD6C2',
  '#3FB6E8',
  '#9CC7F5',
  '#1F2A6B',
  '#C9B6F0',
] as const;

/** The first eight: the whiteboard and the meeting board keep their small set. */
export const BASIC_COLORS = PALETTE.slice(0, 8);

/** Brush widths on the 1280 px wide picture. */
export const BRUSH_SIZES = [2, 5, 10, 18] as const;

/** The eraser's width. */
export const ERASER_WIDTH = 24;

export type Pen = { color: number; width: number; erase: boolean };

/** Choosing a colour puts the pen back in the hand, whatever was in it. */
export const pickColor = (pen: Pen, color: number): Pen => ({ ...pen, color, erase: false });

/** Clearing the board starts a clean sheet with the pen in the hand: an eraser left on would draw nothing on it. */
export const penAfterClear = (pen: Pen): Pen => (pen.erase ? { ...pen, erase: false } : pen);
