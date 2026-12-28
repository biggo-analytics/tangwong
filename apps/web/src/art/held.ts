/**
 * The small food and drink icons a person holds in a hand while walking (the fridge snacks, a cup of coffee). One sheet of
 * 16 px cells in a row of 8, loaded the first time anyone in the house holds one. The order is the order of the cells in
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
  g.drawImage(img, (i % 8) * 16, Math.floor(i / 8) * 16, 16, 16, -8, -22, 16, 16);
  g.restore();
}
