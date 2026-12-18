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
const LL = slot(11, 122, 'right', 26, 198);
const LU = slot(11, 32, 'right', 26, 108);
const TOP = slot(82, 6, 'down', 132, 38);
const RU = slot(153, 32, 'left', 154, 108);
const RL = slot(153, 122, 'left', 154, 198);

/** Seats round the stumps for 3 to 6 players, from the approved mock-up. */
export const LAYOUTS: Record<number, Layout> = {
  3: {
    h: 272,
    slots: [BOTTOM, slot(11, 80, 'right', 26, 162), slot(153, 80, 'left', 154, 162)],
    stumps: [
      [70, 92],
      [110, 92],
    ],
  },
  4: {
    h: 272,
    slots: [BOTTOM, slot(11, 96, 'right', 26, 178), TOP, slot(153, 96, 'left', 154, 178)],
    stumps: [
      [60, 84],
      [120, 84],
      [90, 138],
    ],
  },
  5: {
    h: 292,
    slots: [{ ...BOTTOM, y: 212, by: 254 }, LL, LU, RU, RL],
    stumps: [
      [66, 96],
      [114, 96],
      [62, 152],
      [118, 152],
    ],
  },
  6: {
    h: 292,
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
 * The largest scale at which the scene fits the room it has (`width` x `height` screen pixels), up to 6×. From 2.5× up
 * it is a whole number or a half step; below that it fits as closely as it can (a phone fits to its width), in 0.05 steps.
 */
export function sceneScale(width: number, height: number, sceneH: number): number {
  const fit = Math.min(width / SCENE_W, height / sceneH, 6);
  if (fit < 2.5) return Math.max(0.5, Math.floor(fit * 20) / 20);
  return Math.floor(fit * 2) / 2;
}
