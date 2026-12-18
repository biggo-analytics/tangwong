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
const BOTTOM = slot(82, 196, 'up', 40, 228);
const LL = slot(3, 122, 'right', 26, 198);
const LU = slot(3, 32, 'right', 26, 108);
const TOP = slot(82, 6, 'down', 132, 38);
const RU = slot(161, 32, 'left', 154, 108);
const RL = slot(161, 122, 'left', 154, 198);

/** Seats round the stumps for 3 to 6 players, from the approved mock-up. */
export const LAYOUTS: Record<number, Layout> = {
  3: {
    h: 262,
    slots: [BOTTOM, slot(3, 80, 'right', 26, 162), slot(161, 80, 'left', 154, 162)],
    stumps: [
      [70, 92],
      [110, 92],
    ],
  },
  4: {
    h: 262,
    slots: [BOTTOM, slot(3, 96, 'right', 26, 178), TOP, slot(161, 96, 'left', 154, 178)],
    stumps: [
      [60, 84],
      [120, 84],
      [90, 138],
    ],
  },
  5: {
    h: 278,
    slots: [{ ...BOTTOM, y: 212, by: 254 }, LL, LU, RU, RL],
    stumps: [
      [66, 96],
      [114, 96],
      [62, 152],
      [118, 152],
    ],
  },
  6: {
    h: 278,
    slots: [{ ...BOTTOM, y: 212, by: 254 }, LL, LU, TOP, RU, RL],
    stumps: [
      [66, 90],
      [114, 90],
      [62, 146],
      [118, 146],
      [90, 182],
    ],
  },
};

/**
 * A scale for the width the scene gets: whole numbers 2× from 360 px and up to 4× from 720 px; below 360 px it fits the
 * width. It also never makes the scene taller than `maxH` (a share of the screen height), so my own seat, stump and
 * burrow at the bottom are always on screen, going down to 1× and then to fit-to-height.
 */
export function sceneScale(width: number, sceneH = 264, maxH = Number.POSITIVE_INFINITY): number {
  const byWidth = width >= SCENE_W * 2 ? Math.min(4, Math.floor(width / SCENE_W)) : Math.max(0.5, width / SCENE_W);
  const byHeight = maxH / sceneH;
  if (byHeight >= byWidth) return byWidth;
  return Math.max(0.5, byHeight >= 1 ? Math.floor(byHeight * 2) / 2 : byHeight);
}
