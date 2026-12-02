// Which placed piece a click on the map lands on. One rule for the double click that sits down, the desk card and the
// decorate tools. Pieces are (x, y) = bottom-left corner, `w` x `h` their picture.

export interface Pickable {
  x: number;
  y: number;
}

/**
 * The piece under (wx, wy): the one standing lowest on the map wins (it is drawn last), except that rugs and mats (floor
 * pieces) lie under everything. A rug's base is usually lower than the sofa standing on it, so by base alone it took
 * every click and the sofa could not be sat on; a rug is picked only where no other piece is.
 */
export function pickPiece<T extends Pickable>(
  list: readonly T[],
  sizeOf: (p: T) => { w: number; h: number } | null,
  isFloor: (p: T) => boolean,
  wx: number,
  wy: number,
): T | null {
  let best: T | null = null;
  let bestFloor = true;
  for (const p of list) {
    const pic = sizeOf(p);
    if (!pic || wx < p.x || wx >= p.x + pic.w || wy < p.y - pic.h || wy >= p.y) continue;
    const floor = isFloor(p);
    if (!best || (bestFloor && !floor) || (floor === bestFloor && p.y >= best.y)) {
      best = p;
      bestFloor = floor;
    }
  }
  return best;
}
