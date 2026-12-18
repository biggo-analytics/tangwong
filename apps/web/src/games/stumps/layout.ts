import type { Dir } from '../../art/art';

/** The scene is always 180 art pixels wide, so it scales by whole numbers (2× on a phone, 4× on a desktop panel). */
export const SCENE_W = 180;

export interface Slot {
  /** Where the seated person is drawn (top-left of the 16 px sprite) and which way they face. */
  x: number;
  y: number;
  dir: Dir;
  /** The ground line of this player's burrow stump (its middle and bottom). */
  bx: number;
  by: number;
}
export interface Layout {
  h: number;
  /** Slot 0 is the bottom one (you); the rest go clockwise round the table. */
  slots: Slot[];
  /** Stump middles and ground lines. */
  stumps: [number, number][];
}

const slot = (x: number, y: number, dir: Dir, bx: number, by: number): Slot => ({ x, y, dir, bx, by });

/** A rectangle in screen pixels over the scene. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const CHIP_W = 76;
export const CHIP_H = 54;
export const CARD_W = 44;
export const CARD_H = 56;
export const CARD_GAP = 3;
/** Width and height of a speech bubble over the scene (its widest, two lines). */
export const BUBBLE_W = 96;
export const BUBBLE_H = 44;
/** The diameter of the timer ring in art pixels: about 1.3 × the 33 px tall sprite. */
export const RING_ART = 43;

// Left and right columns keep their characters clear of the edge (the timer ring is 43 art px wide), the burrow of each
// sits under that person's basket chip, and the stumps sit in the middle between the columns.
const ME = slot(82, 226, 'up', 26, 256);
const lslot = (y: number) => slot(16, y, 'right', 30, y + 86);
const rslot = (y: number) => slot(148, y, 'left', 150, y + 86);
const TOP = slot(82, 8, 'down', 125, 28);

/** Seats round the stumps for 3 to 6 players. */
export const LAYOUTS: Record<number, Layout> = {
  3: {
    h: 292,
    slots: [ME, lslot(100), rslot(100)],
    stumps: [
      [68, 80],
      [112, 80],
    ],
  },
  4: {
    h: 292,
    slots: [ME, lslot(110), TOP, rslot(110)],
    stumps: [
      [68, 118],
      [112, 118],
      [90, 186],
    ],
  },
  5: {
    h: 292,
    slots: [ME, lslot(112), lslot(8), rslot(8), rslot(112)],
    stumps: [
      [68, 104],
      [112, 104],
      [68, 168],
      [112, 168],
    ],
  },
  6: {
    h: 292,
    slots: [ME, lslot(112), lslot(8), TOP, rslot(8), rslot(112)],
    stumps: [
      [68, 104],
      [112, 104],
      [68, 168],
      [112, 168],
      [90, 212],
    ],
  },
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** The basket chip under a person (it never leaves the scene). */
export const chipRect = (sl: Slot, s: number): Rect => ({
  x: clamp((sl.x + 8) * s - CHIP_W / 2, 0, SCENE_W * s - CHIP_W),
  y: (sl.y + 36) * s,
  w: CHIP_W,
  h: CHIP_H,
});
/** My burrow chip, under my burrow. */
export const stashRect = (sl: Slot, s: number): Rect => ({
  x: clamp(sl.bx * s - CHIP_W / 2, 0, SCENE_W * s - CHIP_W),
  y: (sl.by + 5) * s,
  w: CHIP_W,
  h: CHIP_H,
});
export const stumpRect = (st: [number, number], s: number): Rect => ({
  x: (st[0] - 20) * s,
  y: (st[1] - 24) * s,
  w: 40 * s,
  h: 30 * s,
});
export const burrowRect = (sl: Slot, s: number): Rect => ({
  x: (sl.bx - 15) * s,
  y: (sl.by - 20) * s,
  w: 30 * s,
  h: 24 * s,
});
export const charRect = (sl: Slot, s: number): Rect => ({ x: sl.x * s, y: sl.y * s, w: 16 * s, h: 33 * s });
/** Which side of the scene a column is on: bubbles and cards of the right column open to the left. */
export const onRight = (sl: Slot) => sl.x >= 100;
export const bubbleRect = (sl: Slot, s: number): Rect => ({
  x: onRight(sl) ? sl.x * s - 4 - BUBBLE_W : (sl.x + 18) * s,
  y: sl.y * s - 2,
  w: BUBBLE_W,
  h: BUBBLE_H,
});
export const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * The largest scale at which the scene fits the room it has (`width` x `height` screen pixels), up to 6×. From 2.5× up
 * it is a whole number or a half step; below that it fits as closely as it can (a phone fits to its width), in 0.05 steps.
 */
export function sceneScale(width: number, height: number, sceneH: number): number {
  const fit = Math.min(width / SCENE_W, height / sceneH, 6);
  if (fit < 2.5) return Math.max(0.5, Math.floor(fit * 20) / 20);
  return Math.floor(fit * 2) / 2;
}
