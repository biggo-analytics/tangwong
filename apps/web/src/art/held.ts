/**
 * The small food and drink icons a person holds in a hand while walking (the fridge snacks, a cup of coffee). One sheet of
 * 10 px cells in a row of 8, loaded the first time anyone in the house holds one. The order is the order of the cells in
 * tangwong-art tools/pack_held.py.
 */
export const HELD = [
  'carrot',
  'corn',
  'tomato',
  'coffee',
  'apple',
  'banana',
  'orange',
  'strawberry',
  'pumpkin',
  'watermelon',
  'baguette',
  'cheese',
  'egg',
  'croissant',
  'grapes',
  'lemon',
  'beer',
] as const;
export type Held = (typeof HELD)[number];

let sheet: HTMLImageElement | null = null;
/** The sheet, started loading on the first ask; null until it has loaded. */
function heldSheet(): HTMLImageElement | null {
  if (!sheet) {
    sheet = new Image();
    sheet.src = new URL('./pack/held.png', import.meta.url).href;
  }
  return sheet.complete && sheet.naturalWidth ? sheet : null;
}

/** Draw the icon in a hand: `x` is the hand's side of the person, `y` the feet; `left` mirrors it for someone facing left. */
export function drawHeld(g: CanvasRenderingContext2D, id: string, x: number, y: number, left: boolean) {
  const i = (HELD as readonly string[]).indexOf(id);
  const img = i < 0 ? null : heldSheet();
  if (!img) return;
  g.save();
  g.translate(x, y);
  if (left) g.scale(-1, 1);
  g.drawImage(img, (i % 8) * 10, Math.floor(i / 8) * 10, 10, 10, -5, -15, 10, 10);
  g.restore();
}

/** Whether the icon sheet has loaded (it starts loading on the first ask). */
export const heldReady = () => heldSheet() !== null;

/** Draw the icon centred on (cx, cy) of g; false while the sheet is still loading or the id is unknown. */
export function drawHeldCentered(g: CanvasRenderingContext2D, id: string, cx: number, cy: number): boolean {
  const i = (HELD as readonly string[]).indexOf(id);
  const img = i < 0 ? null : heldSheet();
  if (!img) return false;
  g.drawImage(img, (i % 8) * 10, Math.floor(i / 8) * 10, 10, 10, Math.round(cx - 5), Math.round(cy - 5), 10, 10);
  return true;
}
