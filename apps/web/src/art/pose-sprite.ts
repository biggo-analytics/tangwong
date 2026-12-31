// Draws the pose frames of a layered LimeZu character (poses.ts picks the frames) from its full sheet (art.js lzFull),
// plus the seated phone/book variants the approved mock-up (poses-pilot) composes from the same sheet:
//  - front: the phone/book frame as LimeZu drew it, cut at row 28 (normal chairs) or whole with legs and shoes (sofa, armchair)
//  - side: the legs of sit row 4 under sit row 5 (hands in front), the head 1 px lower, a side-on phone or book at the hands
//  - back: the idle-up frame with the head 1 px lower and one arm (phone) or both arms (book) hidden
// Every sprite comes with the offset to draw it at from the person's (x, y): standing sprites hang from y - 31, seated
// ones from y - 29 (the same baseline as the sit sprites of art.js).
import * as A from './art.js';
import { facesLeft, facesUp, handAt, LAYER, LAYER_DROP, layerSheet, TOOLS, toolSheet } from './farm-pose';
import { drawHeldCentered, heldReady } from './held';
import mask from './phone-mask.json';
import {
  BOX,
  BOX_PAL,
  CARRY_HOLD,
  CARRY_SPLIT,
  DIR_INDEX,
  type Dir,
  type FarmTool,
  type Overlay,
  type Phase,
  POSE_DEFS,
  type PoseFrame,
  PROP_PAL,
  type SeatKind,
  SIDE_BOOK,
  SIDE_PHONE,
  seatPhoneFrame,
} from './poses';

/** The turn of a tool that has none set: held a little more upright than drawn, so its head stays near the body. */
const REST_ROT = -25;
/** The point of each tool icon that sits in the hand (the end of the handle). */
const PIVOT: Record<FarmTool, [number, number]> = { axe: [1, 15], shovel: [1, 15], can: [2, 2], rod: [1, 15] };

export interface PoseSprite {
  c: HTMLCanvasElement;
  ox: number;
  oy: number;
}

const make = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
};

// ---------- the phone and book overlays (public/chars/props) ----------
const props: Partial<Record<Overlay, HTMLImageElement>> = {};
function prop(kind: Overlay): HTMLImageElement | null {
  let im = props[kind];
  if (!im) {
    im = new Image();
    im.src = `/chars/props/${kind}.png`;
    props[kind] = im;
  }
  return im.complete && im.naturalWidth ? im : null;
}
/** Source row (px) of an overlay's frames: the phone sheet draws them on its row 4, the book sheet on row 7. */
const OVERLAY_Y: Record<Overlay, number> = { phone: 4 * 32, book: 7 * 32 };

// ---------- cache (cleared when a person's look changes) ----------
const cache = new Map<string, PoseSprite>();
function cached(pid: string, key: string, build: () => PoseSprite | null): PoseSprite | null {
  const k = `${pid}|${A.lzKey(pid)}|${key}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const made = build();
  if (!made) return null;
  if (cache.size > 800) cache.clear();
  cache.set(k, made);
  return made;
}

/** One 16-wide frame cell (cut to `cut` rows) of the full sheet drawn at (x, y) of g. */
function cell(
  g: CanvasRenderingContext2D,
  full: HTMLCanvasElement,
  row: number,
  col: number,
  x: number,
  y: number,
  cut = 32,
) {
  g.drawImage(full, col * 16, row * 32, 16, cut, x, y, 16, cut);
}
function overlay(g: CanvasRenderingContext2D, kind: Overlay | undefined, col: number, x: number, y: number, cut = 32) {
  if (!kind) return;
  const im = prop(kind);
  if (im) g.drawImage(im, col * 16, OVERLAY_Y[kind], 16, cut, x, y, 16, cut);
}

/** Standing pose frame (the person's pose row of the sheet, the phone or book on top). */
export function standingSprite(pid: string, frame: PoseFrame): PoseSprite | null {
  const full = A.lzFull(pid);
  if (!full) return null;
  const ov = frame.overlay && !prop(frame.overlay) ? 'wait' : '';
  if (ov) return null;
  if (frame.hold !== undefined) {
    // eating or drinking: the phone row with the phone covered by the skin next to it, and the food or drink in its place
    const ready = heldReady();
    return cached(pid, `m${frame.col}.${frame.hold}.${ready ? 1 : 0}`, () => {
      const { c, g } = make(18, 33);
      cell(g, full, 6, frame.col, 1, 0);
      const pts = (mask as unknown as [number, number][][])[frame.col] ?? [];
      const img = g.getImageData(1, 0, 16, 32);
      const at = (x: number, y: number) => (y * 16 + x) * 4;
      const covered = new Set(pts.map(([x, y]) => y * 16 + x));
      for (const [x, y] of pts) {
        let from = -1;
        for (let d = 1; d <= 4 && from < 0; d++)
          for (const nx of [x - d, x + d])
            if (from < 0 && nx >= 0 && nx < 16 && !covered.has(y * 16 + nx) && img.data[at(nx, y) + 3])
              from = at(nx, y);
        const to = at(x, y);
        if (from >= 0) for (let k = 0; k < 4; k++) img.data[to + k] = img.data[from + k]!;
        else img.data[to + 3] = 0;
      }
      g.putImageData(img, 1, 0);
      const n = pts.length;
      const cx = n ? pts.reduce((a, [x]) => a + x, 0) / n : 8;
      const cy = n ? pts.reduce((a, [, y]) => a + y, 0) / n : 22;
      if (frame.hold) drawHeldCentered(g, frame.hold, cx + 1, cy);
      return { c, ox: -9, oy: -31 };
    });
  }
  const layer = frame.farm?.layer;
  if (layer) {
    // watering, digging, chopping: the person's own idle cell with the tool layer's frame over it. The tool is the size the pack drew
    // it and is held in the hand in every frame; whatever of it would reach below the feet (the blade in the ground, the drops on it)
    // is cut off at the foot line, so nothing is drawn under the ground. The cell sits at (16, 8) of the canvas, like the icon poses.
    const sheet = layerSheet();
    if (!sheet) return null;
    return cached(pid, `l${frame.row}.${frame.col}.${layer.row}.${layer.idx}`, () => {
      const { c, g } = make(48, 48);
      cell(g, full, frame.row, frame.col, 16, 8);
      g.save();
      g.beginPath();
      g.rect(0, 0, 48, 8 + 32);
      g.clip();
      g.drawImage(
        sheet,
        layer.idx * LAYER.size,
        layer.row * LAYER.size,
        LAYER.size,
        LAYER.size,
        0,
        8 - LAYER.cellY + LAYER_DROP,
        LAYER.size,
        LAYER.size,
      );
      g.restore();
      return { c, ox: -24, oy: -39 };
    });
  }
  const tool = frame.farm?.tool;
  if (tool) {
    // the person's own cell with the tool in the hand: the icon's handle (bottom left corner) in the fist, turned over facing left.
    // The canvas is wide and tall enough for the icon to stick out on every side; the cell sits at 16, 8.
    const icons = toolSheet();
    if (!icons) return null;
    const rot = frame.farm?.rot ?? REST_ROT;
    return cached(pid, `t${frame.row}.${frame.col}.${tool}.${rot}`, () => {
      const { c, g } = make(48, 48);
      const [hx, hy] = handAt(frame.row, frame.col);
      const i = TOOLS.indexOf(tool);
      const [pvx, pvy] = PIVOT[tool] as [number, number];
      const left = facesLeft(frame.row, frame.col);
      const drawTool = () => {
        // the grip of the icon (the end of a handle, the can's handle) sits in the fist and the icon turns about it; turned over facing left
        g.save();
        g.translate(16 + hx + (left ? 1 : 0), 8 + hy);
        if (left) g.scale(-1, 1);
        g.rotate((rot * Math.PI) / 180);
        g.drawImage(icons, i * 16, 0, 16, 16, -pvx, -pvy, 16, 16);
        g.restore();
      };
      // facing away, the tool is behind the body
      if (facesUp(frame.row, frame.col)) {
        drawTool();
        cell(g, full, frame.row, frame.col, 16, 8);
      } else {
        cell(g, full, frame.row, frame.col, 16, 8);
        drawTool();
      }
      return { c, ox: -24, oy: -39 };
    });
  }
  return cached(pid, `s${frame.row}.${frame.col}`, () => {
    const { c, g } = make(18, 33);
    cell(g, full, frame.row, frame.col, 1, 0);
    overlay(g, frame.overlay, frame.col, 1, 0);
    return { c, ox: -9, oy: -31 };
  });
}

/** One frame of a fight row of the full sheet (and the cell drawn over it), for the fight poses. */
export function fightSprite(
  pid: string,
  row: number,
  col: number,
  eff?: number,
  /** A picture drawn over the cell (the bottle that covers the phone), at its top-left in the cell. */
  over?: { img: HTMLImageElement; x: number; y: number },
): PoseSprite | null {
  const full = A.lzFull(pid);
  if (!full) return null;
  return cached(pid, `f${row}.${col}.${eff ?? ''}.${over ? `${over.x},${over.y}` : ''}`, () => {
    const { c, g } = make(18, 33);
    cell(g, full, row, col, 1, 0);
    if (eff !== undefined) cell(g, full, row, eff, 1, 0);
    if (over) g.drawImage(over.img, 1 + over.x, over.y);
    return { c, ox: -9, oy: -31 };
  });
}

/** Carrying: the lift frame `hold` (arms up, never animated) and, when walking, the legs of the walk row. */
export function carrySprite(pid: string, dir: Dir, walkIdx: number | null): PoseSprite | null {
  const full = A.lzFull(pid);
  if (!full) return null;
  const def = POSE_DEFS.carry;
  const d = DIR_INDEX[dir];
  return cached(pid, `c${d}.${walkIdx ?? 'x'}`, () => {
    const { c, g } = make(18, 33);
    if (walkIdx === null) cell(g, full, def.row, d * def.per + CARRY_HOLD, 1, 0);
    else {
      cell(g, full, def.row, d * def.per + CARRY_HOLD, 1, 0, CARRY_SPLIT);
      g.drawImage(
        full,
        (d * 6 + walkIdx) * 16,
        2 * 32 + CARRY_SPLIT,
        16,
        32 - CARRY_SPLIT,
        1,
        CARRY_SPLIT,
        16,
        32 - CARRY_SPLIT,
      );
    }
    return { c, ox: -9, oy: -31 };
  });
}

/** The sleep row's head (frame `i`, 16 x 32 cell): the caller lays it on the pillow. */
export function sleepHead(pid: string, i: number): HTMLCanvasElement | null {
  const full = A.lzFull(pid);
  if (!full) return null;
  return (
    cached(pid, `h${i}`, () => {
      const { c, g } = make(16, 32);
      cell(g, full, POSE_DEFS.sleep.row, i, 0, 0);
      return { c, ox: 0, oy: 0 };
    })?.c ?? null
  );
}
/** The sleep head turned 90 degrees clockwise (a bed seen from the side), 16 x 16: exact, no smoothing. */
export function sleepHeadSide(pid: string, i: number): HTMLCanvasElement | null {
  const full = A.lzFull(pid);
  if (!full) return null;
  return (
    cached(pid, `hs${i}`, () => {
      const { c, g } = make(16, 16);
      g.transform(0, 1, -1, 0, 8, 8);
      g.drawImage(full, i * 16, POSE_DEFS.sleep.row * 32 + 4, 16, 16, -8, -8, 16, 16);
      return { c, ox: 0, oy: 0 };
    })?.c ?? null
  );
}

// ---------- the cardboard box ----------
let boxCanvas: HTMLCanvasElement | null = null;
export function boxSprite(): HTMLCanvasElement {
  if (boxCanvas) return boxCanvas;
  const { c, g } = make(BOX[0]!.length, BOX.length);
  BOX.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = BOX_PAL[row[x]!];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  });
  boxCanvas = c;
  return c;
}

// ---------- seated with a phone or a book ----------
function skin(full: HTMLCanvasElement): string {
  const d = full.getContext('2d')!.getImageData(18 * 16 + 2, 32 + 26, 1, 1).data;
  return `rgb(${d[0]},${d[1]},${d[2]})`;
}
function drawMap(g: CanvasRenderingContext2D, map: string[], x: number, y: number, mirror: boolean, skinCol: string) {
  const w = map[0]!.length;
  map.forEach((row, yy) => {
    for (let xx = 0; xx < w; xx++) {
      const ch = row[xx]!;
      if (ch === '.') continue;
      g.fillStyle = ch === 'H' ? skinCol : PROP_PAL[ch]!;
      g.fillRect(mirror ? x + w - 1 - xx : x + xx, y + yy, 1, 1);
    }
  });
}

/**
 * Seated, facing the camera: LimeZu's own front sit frame (the phone/book frame), cut at 29 rows (the hips) when `soft` is false, as
 * for a sitter with no seat under them. On any seat facing the camera (`soft`) the whole 32 rows are drawn, legs and shoes going
 * straight down over the cushion. Nothing is drawn by hand. 16 x 32, frame row 0 at y - 29.
 */
function seatedFront(full: HTMLCanvasElement, kind: SeatKind, ph: Phase, soft: boolean): PoseSprite | null {
  const def = POSE_DEFS[kind];
  const col = kind === 'read' ? ph.i : seatPhoneFrame(ph);
  if (!prop(kind === 'read' ? 'book' : 'phone')) return null;
  const cut = soft ? 32 : 29;
  const { c, g } = make(16, 32);
  cell(g, full, def.row, col, 0, 0, cut);
  overlay(g, def.overlay, col, 0, 0, cut);
  return { c, ox: -8, oy: -29 };
}

/**
 * Seated sideways, LimeZu's own frames: the legs and shoe of sit row 4 (rows 25-30) first, then sit row 5 (hands in front)
 * with the head 1 px lower over them, then a side-on phone or book at the hands (y + 19, the approved variant ก). 16 x 32.
 */
function seatedSide(full: HTMLCanvasElement, kind: SeatKind, ph: Phase, mirror: boolean, t: number): PoseSprite {
  const { c, g } = make(16, 32);
  const col = (mirror ? 6 : 0) + (Math.floor(t / 300) % 6);
  g.drawImage(full, col * 16, 4 * 32 + 25, 16, 6, 0, 25, 16, 6);
  // the 20 top rows move down 1 px over the shoulders
  g.drawImage(full, col * 16, 5 * 32 + 20, 16, 11, 0, 20, 16, 11);
  g.drawImage(full, col * 16, 5 * 32, 16, 20, 0, 1, 16, 20);
  const sk = skin(full);
  const top = 19;
  if (kind === 'read') {
    const px = mirror ? 0 : 11;
    drawMap(g, SIDE_BOOK, px, top, mirror, sk);
    g.fillStyle = sk;
    g.fillRect(mirror ? px : px + 4, top + 5, 1, 2);
  } else {
    // the phone comes up out of the lap while taken out and goes back down when put away
    const lift = ph.stage === 'intro' ? 6 - ph.i * 2 : ph.stage === 'outro' ? Math.min(6, ph.i * 2) : 0;
    drawMap(g, SIDE_PHONE, mirror ? 2 : 11, top + lift, mirror, sk);
  }
  return { c, ox: -8, oy: -29 };
}

/** Seen from behind: idle-up frame (rows 2-28), head 1 px lower, the holding arm (phone) or both arms (book) hidden. */
function seatedBack(full: HTMLCanvasElement, kind: SeatKind, t: number): PoseSprite {
  const { c, g } = make(16, 32);
  const col = 1 * 6 + (Math.floor(t / 300) % 6);
  const tmp = make(16, 32);
  tmp.g.drawImage(full, col * 16, 32 + 18, 16, 11, 0, 18, 16, 11);
  tmp.g.drawImage(full, col * 16, 32, 16, 18, 0, 1, 16, 18);
  tmp.g.clearRect(14, 24, 2, 5); // the right arm: hand and outline
  if (kind === 'read') tmp.g.clearRect(0, 24, 2, 5); // both hands hold the book in front
  g.drawImage(tmp.c, 0, 2, 16, 27, 0, 2, 16, 27);
  return { c, ox: -8, oy: -29 };
}

/** The seated sprite of a phone or book for a seat facing `dir` (null while the sheet or overlays load). */
export function seatedSprite(
  pid: string,
  kind: SeatKind,
  dir: Dir,
  ph: Phase,
  t: number,
  soft = false,
): PoseSprite | null {
  const full = A.lzFull(pid);
  if (!full) return null;
  if (!prop(kind === 'read' ? 'book' : 'phone')) return null;
  const tick = Math.floor(t / 300) % 6;
  if (dir === 'down')
    return cached(pid, `f${kind}${ph.stage}${ph.i}${soft ? 's' : ''}`, () => seatedFront(full, kind, ph, soft));
  if (dir === 'up') return cached(pid, `b${kind}${tick}`, () => seatedBack(full, kind, t));
  const mirror = dir === 'left';
  return cached(pid, `l${kind}${mirror ? 1 : 0}${ph.stage}${ph.i}.${tick}`, () =>
    seatedSide(full, kind, ph, mirror, t),
  );
}
