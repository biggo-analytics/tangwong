// The farming poses (watering, digging, chopping, harvesting, fishing) are played in the person's own layers (the pick-up,
// hit and idle rows of the Interiors sheet), so their clothes never change. A small tool icon of the Modern Farm pack is
// drawn in the hand of every frame. Where the hand is comes from hand-points.json (tangwong-art tools/pack_hands.py). Pure except
// the image loading.

import hands from './hand-points.json';
import type { FarmTool } from './poses';

/**
 * The hand-sized tools of the Modern Farm tool layer (tangwong-art tools/pack_held_tools.py): 48 x 48 frames, `per` frames for each of the
 * four directions in a row of pack/held-tools.png (row 0 digs, 1 chops, 2 waters), drawn over the person's own cell, which sits one pixel lower
 * in the person's canvas than in the layer's frame.
 */
/**
 * Where a tool frame is drawn against the person's cell: down by 4 px, because the layer was made for a shorter body than the Interiors
 * sheet's and the hands sit lower here. The watering can (row 2, 14 frames a direction: right, up, left, down) is held lower still: at the
 * hip in side views (10 px), to the right of the body facing the camera (6 px over, 9 down) and behind the body, 14 down, facing away.
 */
export function layerPlace(row: number, idx: number): { dx: number; dy: number; behind: boolean } {
  const dir = row === 2 ? Math.floor(idx / 14) : -1;
  return { dx: dir === 3 ? 6 : 0, dy: dir < 0 ? 4 : dir === 1 ? 14 : dir === 3 ? 9 : 10, behind: dir === 1 };
}

/** The icons in the order of the cells of pack/tools.png (tangwong-art tools/pack_hands.py). */
export const TOOLS: readonly FarmTool[] = ['axe', 'shovel', 'can', 'rod'];

/** Frames per direction of the sheet rows that have hands (hand-points.json). */
const PER: Record<number, number> = { 1: 6, 9: 12, 13: 6 };
const HANDS = hands as unknown as Record<string, ([number, number] | null)[]>;
/** Where a hand rests when a frame shows none. */
const REST: [number, number] = [8, 26];

/**
 * The working hand in frame `col` of sheet row `row`: (x, y) of the 16 x 32 cell. Frames that hide it take the nearest one before
 * them in the same direction. Facing sideways, a hand that is found over the middle of the body (hidden behind it) is brought to
 * the front edge of the body, where the fist would hold the tool.
 */
export function handAt(row: number, col: number): [number, number] {
  const per = PER[row];
  const list = HANDS[row];
  if (!per || !list) return REST;
  const first = Math.floor(col / per) * per;
  let h: [number, number] = REST;
  for (let c = col; c >= first; c--)
    if (list[c]) {
      h = list[c]!;
      break;
    }
  if (h === REST)
    for (let c = col + 1; c < first + per; c++)
      if (list[c]) {
        h = list[c]!;
        break;
      }
  const dir = Math.floor(col / per);
  if ((dir === 0 || dir === 2) && h[0] > 4 && h[0] < 12) return [dir === 0 ? 11 : 4, Math.min(h[1], 25)];
  return h;
}

/** Whether the frame faces left (the tool is turned over to match). */
export const facesLeft = (row: number, col: number) => Math.floor(col / (PER[row] ?? 1)) === 2;

/** Whether the frame faces away from the camera (the tool is then behind the head and body). */
export const facesUp = (row: number, col: number) => Math.floor(col / (PER[row] ?? 1)) === 1;

let sheet: HTMLImageElement | null = null;
/** The icon sheet, started loading on the first ask; null until it has loaded. */
export function toolSheet(): HTMLImageElement | null {
  if (!sheet) {
    sheet = new Image();
    sheet.src = new URL('./pack/tools.png', import.meta.url).href;
  }
  return sheet.complete && sheet.naturalWidth ? sheet : null;
}

/** The rod in the hand of someone fishing from a chair: held out in front with a slow bob. (x, y) are the feet. */
export function drawSeatedRod(g: CanvasRenderingContext2D, x: number, y: number, dir: string, now: number) {
  const icons = toolSheet();
  // facing away the hand is behind the body: nothing to show
  if (!icons || dir === 'up') return;
  const left = dir === 'left';
  const bob = Math.sin(now / 700) * 4;
  g.save();
  g.translate(Math.round(x) + (dir === 'down' ? 6 : left ? -6 : 6), Math.round(y) - 9);
  if (left) g.scale(-1, 1);
  g.rotate(((-15 + bob) * Math.PI) / 180);
  g.drawImage(icons, TOOLS.indexOf('rod') * 16, 0, 16, 16, -1, -15, 16, 16);
  g.restore();
}

let layerImg: HTMLImageElement | null = null;
/** The tool layer's sheet, started loading on the first ask; null until it has loaded. */
export function layerSheet(): HTMLImageElement | null {
  if (!layerImg) {
    layerImg = new Image();
    layerImg.src = new URL('./pack/held-tools.png', import.meta.url).href;
  }
  return layerImg.complete && layerImg.naturalWidth ? layerImg : null;
}
