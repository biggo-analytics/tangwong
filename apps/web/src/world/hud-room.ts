/**
 * Room for what floats over the map. The HUD, the dock and the joystick cover the edges of the canvas, so the camera may
 * go past the map by that much, and it centres things in the part left uncovered.
 */

/** How much of each side of the canvas is covered, in CSS px. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };

const TOP = '.menu-btn, .loc, .topr, .small-activities, .floor-controls';
const BOTTOM = '.dock, .joy, .lookback';
/** A panel on the right side (the decorating catalog): the camera may go past the map by its width. */
const SIDE = '.decor.cat';
/** Never give up more than this share of a side, so that a short screen still shows mostly map. */
const MOST = 0.4;

/**
 * The covered strips, from where the elements really are (the top bar wraps to two rows on a phone). `safe` is the
 * device's safe area, of which only what reaches into the canvas counts.
 */
export function coveredBy(
  canvas: Box,
  top: Box[],
  bottom: Box[],
  safe: Insets,
  view: { width: number; height: number },
  side: Box[] = [],
) {
  const shown = (b: Box) => b.width > 0 && b.height > 0;
  const down = Math.max(0, ...top.filter(shown).map((b) => b.bottom - canvas.top));
  const up = Math.max(0, ...bottom.filter(shown).map((b) => canvas.bottom - b.top));
  const tall = canvas.height * MOST;
  const wide = canvas.width * MOST;
  // only a panel that sits in the right half counts (a bottom sheet on a phone is the bottom strip's business)
  const beside = Math.max(
    0,
    ...side.filter((b) => shown(b) && b.left > canvas.left + canvas.width / 2).map((b) => canvas.right - b.left),
  );
  return {
    top: Math.min(tall, Math.max(down, safe.top - Math.max(0, canvas.top))),
    bottom: Math.min(tall, Math.max(up, safe.bottom - Math.max(0, view.height - canvas.bottom))),
    left: Math.min(wide, Math.max(0, safe.left - Math.max(0, canvas.left))),
    right: Math.min(
      Math.max(wide, canvas.width * 0.55),
      Math.max(beside, safe.right - Math.max(0, view.width - canvas.right)),
    ),
  };
}

/**
 * Read the HUD that lies over `canvas`. The safe area comes through its `scroll-padding` (app.css). `side` counts the
 * catalog panel too: only while the camera is free, so that opening the panel never moves a camera that follows us.
 */
export function hudInsets(canvas: HTMLElement, side = false): Insets {
  const boxes = (selector: string) =>
    [...(canvas.parentElement?.querySelectorAll(selector) ?? [])].map((el) => el.getBoundingClientRect());
  const style = getComputedStyle(canvas);
  const px = (side: string) => Number.parseFloat(style.getPropertyValue(`scroll-padding-${side}`)) || 0;
  return coveredBy(
    canvas.getBoundingClientRect(),
    boxes(TOP),
    boxes(BOTTOM),
    { top: px('top'), right: px('right'), bottom: px('bottom'), left: px('left') },
    { width: window.innerWidth, height: window.innerHeight },
    // the panel is fixed over the page, not inside the map's box like the rest of the HUD
    side ? [...canvas.ownerDocument.querySelectorAll(SIDE)].map((el) => el.getBoundingClientRect()) : [],
  );
}

/**
 * Where the camera starts along one axis, in map px. `view` is what the canvas shows; `before` and `after` are covered
 * at its two ends. It may run past the map by those, so that each edge of the map can be brought out from under them.
 * A map that fits in the uncovered part stays centred on the canvas, moved only as far as keeps it uncovered. A larger
 * one goes where `want` says, within those limits.
 */
export function cameraAt(lo: number, hi: number, view: number, before: number, after: number, want: number): number {
  const a = lo - before;
  const b = hi - view + after;
  const fits = hi - lo <= view - before - after;
  const at = fits ? lo + (hi - lo - view) / 2 : want;
  return Math.min(Math.max(at, Math.min(a, b)), Math.max(a, b));
}

/** The camera start that puts `point` in the middle of the uncovered part. */
export function centredOn(point: number, view: number, before: number, after: number): number {
  return point - before - (view - before - after) / 2;
}
