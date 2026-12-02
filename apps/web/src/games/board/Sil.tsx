import { useLayoutEffect, useRef } from 'preact/hooks';

/** The warm gold of the hover outline (the picked-piece frame in pixel.ts is a different, flat #ffe08a square frame). */
const HOVER_GOLD = '#ffd25e';

/**
 * A piece's own silhouette: a 1 art px gold outline traced round its pixels with the sprite drawn on top of it. The sprite
 * is 1 px bigger on every side than the piece. `fade` thins the picture itself (the ghost of a mark not yet placed).
 */
export function silhouette(src: CanvasImageSource, w: number, h: number, fade = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w + 2;
  c.height = h + 2;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const t = document.createElement('canvas');
  t.width = c.width;
  t.height = c.height;
  const tg = t.getContext('2d')!;
  for (const [dx, dy] of [
    [0, 1],
    [2, 1],
    [1, 0],
    [1, 2],
  ] as const)
    tg.drawImage(src, dx, dy);
  tg.globalCompositeOperation = 'source-in';
  tg.fillStyle = HOVER_GOLD;
  tg.fillRect(0, 0, t.width, t.height);
  g.drawImage(t, 0, 0);
  g.globalAlpha = fade;
  g.drawImage(src, 1, 1);
  return c;
}

/**
 * The hover effect of a board button: a canvas inside the button, hidden until the button is hovered or focused (see
 * `.bk-sil` in board.css), placed by the sprite's own top-left corner (art px, relative to the button) so the effect
 * follows the picture and not the button, which may be stretched over the row above (chess).
 */
export function Sil(p: {
  src: CanvasImageSource | null | undefined;
  w: number;
  h: number;
  /** Art px from the button's top-left to the sprite's top-left. */
  x: number;
  y: number;
  K: number;
  /** A faint ghost (the mark about to be placed) instead of the piece itself. */
  ghost?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv || !p.src) return;
    const s = silhouette(p.src, p.w, p.h, p.ghost ? 0.45 : 1);
    cv.width = s.width;
    cv.height = s.height;
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(s, 0, 0);
  }, [p.src, p.w, p.h, p.ghost]);
  if (!p.src) return null;
  return (
    <canvas
      ref={ref}
      class={`bk-sil${p.ghost ? ' ghost' : ''}`}
      style={{
        left: `${(p.x - 1) * p.K}px`,
        top: `${(p.y - 1) * p.K}px`,
        width: `${(p.w + 2) * p.K}px`,
        height: `${(p.h + 2) * p.K}px`,
      }}
    />
  );
}
