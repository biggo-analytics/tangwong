// The farming poses (watering, digging, chopping, harvesting, fishing) are played in the person's own layers (the pick-up,
// hit and idle rows of the Interiors sheet), so their clothes never change. A small tool icon of the Modern Farm pack is
// drawn in the hand of every frame. Where the hand is comes from hand-points.json (tangwong-art tools/pack_hands.py). Pure except
// the image loading.

import hands from './hand-points.json';
import type { FarmTool } from './poses';

/** The icons in the order of the cells of pack/tools.png (tangwong-art tools/pack_hands.py). */
export const TOOLS: readonly FarmTool[] = ['axe', 'shovel', 'can', 'rod'];

/** Frames per direction of the sheet rows that have hands (hand-points.json). */
const PER: Record<number, number> = { 1: 6, 9: 12, 13: 6 };
const HANDS = hands as unknown as Record<string, ([number, number] | null)[]>;
/** Where a hand rests when a frame shows none. */
const REST: [number, number] = [8, 26];

/** The working hand in frame `col` of sheet row `row`: (x, y) of the 16 x 32 cell. Frames that hide it take the nearest one before them in the same direction. */
export function handAt(row: number, col: number): [number, number] {
  const per = PER[row];
  const list = HANDS[row];
  if (!per || !list) return REST;
  const first = Math.floor(col / per) * per;
  for (let c = col; c >= first; c--) if (list[c]) return list[c]!;
  for (let c = col + 1; c < first + per; c++) if (list[c]) return list[c]!;
  return REST;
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
