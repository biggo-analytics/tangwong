// Pose data and frame selection (no canvas here, so it is easy to test). The sheet rows are LimeZu's full character
// sheets (public/chars/full: 16 x 32 frames, 56 x 20 of them); art/pose-sprite.ts draws the frames this file picks.
import type { Pose } from '@tangwong/protocol';

export type Dir = 'up' | 'down' | 'left' | 'right';
/** Direction order inside a 4-direction strip of the sheet. */
export const DIR_INDEX: Record<Dir, number> = { right: 0, up: 1, left: 2, down: 3 };

export type Overlay = 'phone' | 'book';
/** The farm tools of the farming poses (art/farm-pose.ts draws them over the farm pieces). */
export type FarmTool = 'axe' | 'shovel' | 'can' | 'rod';
/** One strip of the farm sheet: its row, frames per direction, and where the tool's frames start in the tool's sheet. */
export interface FarmRow {
  row: number;
  per: number;
  tool?: FarmTool;
  ty?: number;
}
/**
 * A pose done in the farm pieces (the person's own pieces are matched to the nearest farm ones while the pose lasts).
 * Frames are `fw` x `fw` (the 16 x 32 body cell sits inside); the intro and the outro may use other strips than the loop.
 */
export interface FarmDef {
  fw: 48 | 80;
  intro?: FarmRow;
  outro?: FarmRow;
}
export interface PoseDef {
  key: Pose;
  th: string;
  /** Sheet row, and how many directions the strip has (1 = one strip, facing the camera). */
  row: number;
  dirs: 1 | 4;
  /** Frames per direction (or in the strip). */
  per: number;
  ms: number;
  /** Frames played once, then repeated, then (when the pose ends) played out. Indices are inside the direction's strip. */
  intro: number[];
  loop: number[];
  outro: number[];
  overlay?: Overlay;
  /** An action that plays once and rests a moment before it plays again (the rest is `restMs`). */
  once?: boolean;
  restMs?: number;
  /** Set for the farming poses: `row`, `per` and `tool` below describe the loop; see FarmDef. */
  farm?: FarmDef;
  tool?: FarmTool;
  /** Where the loop's tool frames start in the tool's sheet. */
  ty?: number;
}
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const POSE_DEFS: Record<Pose, PoseDef> = {
  phone: {
    key: 'phone',
    th: 'เล่นมือถือ',
    row: 6,
    dirs: 1,
    per: 12,
    ms: 150,
    intro: range(0, 2),
    loop: range(3, 8),
    outro: range(9, 11),
    overlay: 'phone',
  },
  read: {
    key: 'read',
    th: 'อ่านหนังสือ',
    row: 7,
    dirs: 1,
    per: 12,
    ms: 260,
    intro: [],
    loop: range(0, 5),
    outro: range(6, 11),
    overlay: 'book',
  },
  carry: {
    key: 'carry',
    th: 'ยกของ',
    row: 11,
    dirs: 4,
    per: 14,
    ms: 110,
    intro: range(0, 5),
    loop: range(6, 9),
    outro: range(10, 13),
  },
  pickup: {
    key: 'pickup',
    th: 'ก้มหยิบของ',
    row: 9,
    dirs: 4,
    per: 12,
    ms: 110,
    intro: [],
    loop: range(0, 11),
    outro: [],
    once: true,
    restMs: 700,
  },
  gift: {
    key: 'gift',
    th: 'ยื่นของขวัญ',
    row: 10,
    dirs: 4,
    per: 10,
    ms: 110,
    intro: [],
    loop: range(0, 9),
    outro: [],
    once: true,
    restMs: 700,
  },
  sleep: { key: 'sleep', th: 'นอน', row: 3, dirs: 1, per: 6, ms: 420, intro: [], loop: range(0, 5), outro: [] },
  // the farming poses: rows of the Farmer sheet (3 harvest, 4 dig, 5 watering, 6 chopping, 7-10 fishing), 4 directions
  water: {
    key: 'water',
    th: 'รดน้ำต้นไม้',
    row: 5,
    dirs: 4,
    per: 14,
    ms: 110,
    intro: [],
    loop: range(0, 13),
    outro: [],
    farm: { fw: 48 },
    tool: 'can',
    ty: 96,
  },
  dig: {
    key: 'dig',
    th: 'ขุดดิน',
    row: 4,
    dirs: 4,
    per: 9,
    ms: 120,
    intro: [],
    loop: range(0, 8),
    outro: [],
    farm: { fw: 48 },
    tool: 'shovel',
    ty: 96,
  },
  chop: {
    key: 'chop',
    th: 'ฟันไม้',
    row: 6,
    dirs: 4,
    per: 10,
    ms: 110,
    intro: [],
    loop: range(0, 9),
    outro: [],
    farm: { fw: 48 },
    tool: 'axe',
    ty: 96,
  },
  harvest: {
    key: 'harvest',
    th: 'เก็บผัก',
    row: 3,
    dirs: 4,
    per: 9,
    ms: 130,
    intro: [],
    loop: range(0, 8),
    outro: [],
    farm: { fw: 48 },
  },
  // throw the hook once, then wait with the line out
  fish: {
    key: 'fish',
    th: 'ตกปลา',
    row: 8,
    dirs: 4,
    per: 6,
    ms: 160,
    intro: range(0, 8),
    loop: range(0, 5),
    outro: [],
    farm: { fw: 80, intro: { row: 7, per: 9, tool: 'rod', ty: 96 } },
    tool: 'rod',
    ty: 176,
  },
};

/** While carrying and walking, the upper body keeps this one hold frame (the arms never swing). */
export const CARRY_HOLD = 7;
/** Rows 0-27 of the carrying frame stay, rows 28-31 (the legs) come from the walk row. */
export const CARRY_SPLIT = 28;

export interface PoseFrame {
  row: number;
  col: number;
  overlay?: Overlay;
  /** A farming pose's frame: size, and the tool with where its frame starts in the tool's sheet. */
  farm?: { fw: 48 | 80; tool?: FarmTool; ty?: number };
}

/** The strip (row, frames per direction, tool) a stage of a pose plays from. */
function stageRow(def: PoseDef, stage: 'intro' | 'loop' | 'outro'): FarmRow {
  const o = stage === 'loop' ? undefined : def.farm?.[stage];
  return o ?? { row: def.row, per: def.per, tool: def.tool, ty: def.ty };
}
function frameOf(def: PoseDef, dir: Dir, stage: 'intro' | 'loop' | 'outro', i: number): PoseFrame {
  const r = stageRow(def, stage);
  const col = def.dirs === 1 ? i : DIR_INDEX[dir] * r.per + i;
  return {
    row: r.row,
    col,
    ...(def.overlay ? { overlay: def.overlay } : {}),
    ...(def.farm ? { farm: { fw: def.farm.fw, ...(r.tool ? { tool: r.tool, ty: r.ty } : {}) } } : {}),
  };
}

/** The sheet column of frame `i` of a pose facing `dir`. */
export function poseCol(def: PoseDef, dir: Dir, i: number): number {
  return def.dirs === 1 ? i : DIR_INDEX[dir] * def.per + i;
}

/** The frame to show `elapsed` ms after the pose began: the intro once, then the loop (an action rests between plays). */
export function poseFrame(key: Pose, dir: Dir, elapsed: number): PoseFrame {
  const def = POSE_DEFS[key];
  const t = Math.max(0, elapsed);
  const introMs = def.intro.length * def.ms;
  let i: number;
  if (t < introMs) return frameOf(def, dir, 'intro', def.intro[Math.floor(t / def.ms)]!);
  else {
    const n = def.loop.length;
    const k = t - introMs;
    if (def.once) {
      const play = n * def.ms;
      const m = k % (play + (def.restMs ?? 0));
      i = m >= play ? def.loop[n - 1]! : def.loop[Math.floor(m / def.ms)]!;
    } else i = def.loop[Math.floor(k / def.ms) % n]!;
  }
  return frameOf(def, dir, 'loop', i);
}

/** The frame that plays a pose out (put the phone away, put the load down): `elapsed` ms after the outro began, or null when it is over. */
export function poseOutro(key: Pose, dir: Dir, elapsed: number): PoseFrame | null {
  const def = POSE_DEFS[key];
  const i = Math.floor(elapsed / def.ms);
  if (i >= def.outro.length) return null;
  return frameOf(def, dir, 'outro', def.outro[i]!);
}

/** How long the whole outro lasts. */
export const outroMs = (key: Pose) => POSE_DEFS[key].outro.length * POSE_DEFS[key].ms;

// ---------- seated with a phone or a book ----------
export type SeatKind = 'phone' | 'read';
export interface Phase {
  stage: 'idle' | 'intro' | 'loop' | 'outro';
  /** phone: the step inside the stage; read: the book-row frame (0-5 loop, 6-11 closing) */
  i: number;
}
const SEAT_MS = 150;

/**
 * The phone or book while seated, `elapsed` ms after it came out: the phone is taken out (3 steps), looped, and put away
 * after `loopMs` (forever when `loopMs` is Infinity); the book has no take-out frames, it loops and closes at the end.
 */
export function seatPhase(kind: SeatKind, elapsed: number, loopMs = Number.POSITIVE_INFINITY): Phase {
  const t = Math.max(0, elapsed);
  if (kind === 'read') {
    if (t < loopMs) return { stage: 'loop', i: Math.floor(t / 260) % 6 };
    return { stage: 'outro', i: 6 + Math.floor((t - loopMs) / 260) };
  }
  if (t < 3 * SEAT_MS) return { stage: 'intro', i: Math.floor(t / SEAT_MS) };
  if (t < 3 * SEAT_MS + loopMs) return { stage: 'loop', i: Math.floor((t - 3 * SEAT_MS) / SEAT_MS) % 6 };
  return { stage: 'outro', i: Math.floor((t - 3 * SEAT_MS - loopMs) / SEAT_MS) };
}
/** Whether a seated phone or book is over (the outro has played out). */
export const seatDone = (kind: SeatKind, ph: Phase) =>
  kind === 'phone' ? ph.stage === 'outro' && ph.i >= 3 : ph.stage === 'outro' && ph.i >= 12;

/** Phone-row frame of a front-facing seated phone phase (the sheet frames 0-2, 3-8, 9-11). */
export function seatPhoneFrame(ph: Phase): number {
  return ph.stage === 'intro' ? ph.i : ph.stage === 'loop' ? 3 + ph.i : 9 + Math.min(2, ph.i);
}

/** Which seated variant to draw: facing the camera, away from it, or sideways. */
export type SeatView = 'front' | 'back' | 'side';
export const seatView = (dir: Dir): SeatView => (dir === 'down' ? 'front' : dir === 'up' ? 'back' : 'side');

// ---------- side-on phone and book (a few hand-drawn pixels in the pack's own colours) ----------
export const SIDE_PHONE = ['OOO', 'GCO', 'SCO', 'SCO', 'SCO', 'SCO', 'OOO'];
export const SIDE_BOOK = ['.OOO.', 'OCPPO', 'OCPPO', 'OCPPO', 'OYYYO', '.OOO.'];
export const PROP_PAL: Record<string, string> = {
  O: '#3A3A50',
  C: '#3B7AA2',
  S: '#6DBBC9',
  G: '#D8F1F7',
  P: '#F4EEDC',
  Y: '#F2B22B',
};
/** The cardboard box carried instead of a big piece. */
export const BOX = [
  'XXXXXXXXXXXX',
  'XbbbbttbbbbX',
  'XbhbbttbbbbX',
  'XbbbbttbbbbX',
  'XbbbbbbbbbbX',
  'XbbbbbbbbbbX',
  'XXXXXXXXXXXX',
];
export const BOX_PAL: Record<string, string> = { X: '#3A2E22', b: '#C98E55', h: '#DDAA73', t: '#EBD7B5' };

/** A carried piece is drawn as itself when it is at most 24 px wide and 32 px tall, otherwise as the box. */
export const CARRY_MAX_W = 24;
export const CARRY_MAX_H = 32;
export const carryMode = (w: number, h: number): 'real' | 'box' =>
  w <= CARRY_MAX_W && h <= CARRY_MAX_H ? 'real' : 'box';

// ---------- sleeping in a bed or on a futon ----------
export type SleepLayout =
  | { kind: 'upright'; cover: number }
  | { kind: 'futon'; dx: number; dy: number; cover: number }
  | { kind: 'side'; dx: number; dy: number; cover: number };

/**
 * How the head cell of the sleep row sits on a bed (the way LimeZu's guide does it: bed, then head, then the bed's own
 * blanket part again over the chin). `cover` is the first row (upright, futon) or the number of columns (side) of the
 * bed picture that is drawn again over the head. null for pieces with no layout (the old lying chibi is used).
 */
export function sleepLayout(itemId: string): SleepLayout | null {
  if (/^bed-tall-/.test(itemId) || /^bed-double-/.test(itemId)) return { kind: 'upright', cover: 17 };
  if (/^futon-/.test(itemId)) return { kind: 'futon', dx: 8, dy: -5, cover: 12 };
  if (/^bed-hosp-side-/.test(itemId)) return { kind: 'side', dx: 13, dy: 1, cover: 16 };
  if (/^bed-(grey-blue|sky|olive|green|purple|tan|gold|grey-frame-blue|red-frame-sky)$/.test(itemId)) {
    return { kind: 'side', dx: 17, dy: 2, cover: 20 };
  }
  return null;
}

/** The futon laid under someone who sleeps on the floor. */
export const FLOOR_FUTON = 'futon-sky';

// ---------- the pose row of the emotion menu: pixel icons ----------
const OUTLINE = '#3A2E22';
export const POSE_ICONS: Record<Pose, { rows: string[]; pal: Record<string, string> }> = {
  phone: {
    rows: [
      '..XXXXX..',
      '.XbbbbbX.',
      '.XbwwwbX.',
      '.XbwwwbX.',
      '.XbwwwbX.',
      '.XbwwwbX.',
      '.XbbdbbX.',
      '.XbbbbbX.',
      '..XXXXX..',
    ],
    pal: { X: OUTLINE, b: '#4B6FB8', w: '#BFE3F5', d: '#E6EEF8' },
  },
  read: {
    rows: [
      '.........',
      'XXXXXXXXX',
      'XwwwXwwwX',
      'XbbwXwbbX',
      'XwwwXwwwX',
      'XbbwXwbbX',
      'XwwwXwwwX',
      'XXXXXXXXX',
      '.........',
    ],
    pal: { X: OUTLINE, w: '#FFF8EC', b: '#E8A93A' },
  },
  carry: {
    rows: [
      '.........',
      'XXXXXXXXX',
      'XbbbtbbbX',
      'XbbbtbbbX',
      'XbhbbbbbX',
      'XbbbbbbbX',
      'XbbbbbbbX',
      'XXXXXXXXX',
      '.........',
    ],
    pal: { X: OUTLINE, b: '#C98E55', h: '#DDAA73', t: '#EBD7B5' },
  },
  pickup: {
    rows: [
      '...XXX...',
      '...XaX...',
      '...XaX...',
      'XXXXaXXXX',
      'XaaaaaaaX',
      '.XaaaaaX.',
      '..XaaaX..',
      '...XaX...',
      '....X....',
    ],
    pal: { X: OUTLINE, a: '#7C86E8' },
  },
  gift: {
    rows: [
      '..XX.XX..',
      '.XrrXrrX.',
      'XXXXrXXXX',
      'XppprpppX',
      'XppprpppX',
      'XrrrrrrrX',
      'XppprpppX',
      'XppprpppX',
      'XXXXXXXXX',
    ],
    pal: { X: OUTLINE, r: '#E5455A', p: '#F4A8C0' },
  },
  sleep: {
    rows: [
      'XXXXX....',
      '...X.....',
      '..X......',
      '.XXXXX.XX',
      '......X..',
      '.....X...',
      '....XXX..',
      '.........',
      '.........',
    ],
    pal: { X: '#5B60F0' },
  },
  water: {
    rows: [
      '....XXX..',
      '...XbbbX.',
      'XX.XbbbXX',
      'XbXXbbbbX',
      '.XbbbbbbX',
      '..XbbbbX.',
      '..XXXXXX.',
      '.d.d.d...',
      '..d.d.d..',
    ],
    pal: { X: OUTLINE, b: '#6C8FA8', d: '#5BC0EB' },
  },
  dig: {
    rows: [
      '......XX.',
      '.....XhhX',
      '....XhX.X',
      '...XhX...',
      '..XhX....',
      '.XbbX....',
      'XbbbbX...',
      'XbbbbX...',
      '.XXXX....',
    ],
    pal: { X: OUTLINE, h: '#B0793E', b: '#B8C4CC' },
  },
  chop: {
    rows: [
      '.XXXX....',
      'XbbbbX..X',
      'XbbbbbXhX',
      'XbbbbXhX.',
      '.XXXXhX..',
      '....XhX..',
      '...XhX...',
      '..XhX....',
      '...X.....',
    ],
    pal: { X: OUTLINE, h: '#B0793E', b: '#B8C4CC' },
  },
  harvest: {
    rows: [
      '..X.X.X..',
      '.XgXgXgX.',
      '..XgXgX..',
      '..XoooX..',
      '..XoooX..',
      '...XooX..',
      '...XoX...',
      '....X....',
      '.........',
    ],
    pal: { X: OUTLINE, g: '#5FAE4B', o: '#E8873A' },
  },
  fish: {
    rows: [
      '.........',
      '...XXXX..',
      '..XbbbbXX',
      '.XbwXbbbX',
      'XbbbbbbX.',
      '.XbbbbbXX',
      '..XXXXX.X',
      '.........',
      '.........',
    ],
    pal: { X: OUTLINE, b: '#4B9CC8', w: '#FFFFFF' },
  },
};
