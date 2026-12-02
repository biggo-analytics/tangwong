import type { Dir } from '@tangwong/protocol';

/** How long the player must keep pushing into a chair from its front before it sits them down (ms). */
export const DESK_PUSH_MS = 250;

/**
 * Does this step walk INTO an office chair from its open front, toward the desk? A chair faces the desk (`face`); its
 * open side is the opposite one. The step counts only when it heads the way the chair faces, starts on the open side
 * and lines up with the chair (within `slack` px of its middle), so brushing past it sideways, from behind or while
 * walking along the row never counts. `foot` is the chair's solid foot [x, y, w, h]; `from` the feet (x, y); `to` the
 * place the step would have gone.
 */
export function walksIntoChair(
  face: Dir,
  foot: readonly [number, number, number, number],
  from: { x: number; y: number },
  to: { x: number; y: number },
  slack = 9,
): boolean {
  const [fx, fy, fw, fh] = foot;
  const midX = fx + fw / 2;
  const midY = fy + fh / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  switch (face) {
    case 'up':
      return dy < 0 && from.y >= fy + fh - 1 && Math.abs(from.x - midX) <= slack;
    case 'down':
      return dy > 0 && from.y <= fy + 1 && Math.abs(from.x - midX) <= slack;
    case 'left':
      return dx < 0 && from.x >= fx + fw - 1 && Math.abs(from.y - midY) <= slack + 4;
    case 'right':
      return dx > 0 && from.x <= fx + 1 && Math.abs(from.y - midY) <= slack + 4;
  }
}
