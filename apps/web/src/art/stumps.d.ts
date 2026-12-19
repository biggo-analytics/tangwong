/** The pictures of ตอไม้กลางป่า, drawn in code (stumps.js). */
export type Ctx = CanvasRenderingContext2D;
/** The grass field, W x H art pixels. */
export function drawGround(g: Ctx, W: number, H: number): void;
/** One stump (cx = middle, base = ground line); returns where its top is. */
export function drawStump(
  g: Ctx,
  cx: number,
  base: number,
  seed: number,
): { top: { x: number; y: number; rx: number; ry: number } };
/** The fruit on a stump top: a sample in proportion to `mix` (a count per kind, or a total), golden cones in front. */
export function drawPile(
  g: Ctx,
  top: { x: number; y: number; rx: number; ry: number },
  mix: number | number[],
  seed: number,
): void;
/** A burrow stump with the pile for `n` items; `mine` also draws the exact count. */
export function drawBurrow(g: Ctx, cx: number, base: number, n: number, seed: number, mine: boolean): void;
/** One kind of fruit (0 apple, 1 acorn, 2 plum, 3 golden cone) as a small canvas. */
export function fruitCanvas(kind: number): HTMLCanvasElement;
/** Burrow pile stage 0–4 for a count. */
export function burrowStage(n: number): number;
/** The picture of the game in the games popup, scaled crisp to w x h. */
export function drawForestCard(g: Ctx, w: number, h: number): void;
