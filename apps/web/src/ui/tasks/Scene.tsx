import { useLayoutEffect, useRef } from 'preact/hooks';
import type { paintScene } from '../../art/board-view';
import { mode } from '../../lib/store';

/** The drawing itself comes after the words: a board never waits for it, and has a plain colour until it is here. */
let paint: typeof paintScene | undefined;
const painter = () =>
  import('../../art/board-view').then(
    (m) => {
      paint = m.paintScene;
    },
    () => {},
  );

/** Views are drawn for this many milliseconds a frame: a page full of boards opens at once and they follow. */
const FRAME = 8;
const waiting = new Set<() => void>();
let left = FRAME;
const run = () => {
  const full = left === FRAME;
  for (const draw of waiting) {
    if (left <= 0) break;
    waiting.delete(draw);
    const t = performance.now();
    draw();
    left -= performance.now() - t;
  }
  if (full && left < FRAME)
    requestAnimationFrame(() => {
      left = FRAME;
      run();
    });
};
const soon = (draw: () => void) => {
  waiting.add(draw);
  run();
};

/**
 * The pixel view of a board, behind its columns and on its tile. One pixel of it is `px` wide on the screen, so its
 * edges stay sharp. It lies on the lower edge of its box and is drawn again only when the box outgrows it: a window that
 * gets smaller (the keyboard of a phone) cuts it, and does not move the hills.
 */
export function Scene({ color, seed, px }: { color: string; seed: string; px: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const night = mode.value === 'night';
  useLayoutEffect(() => {
    const el = canvas.current;
    const box = el?.parentElement;
    const g = el?.getContext('2d');
    if (!el || !box || !g) return;
    let [W, H] = [0, 0];
    const draw = () => {
      const [w, h] = [Math.ceil(box.clientWidth / px), Math.ceil(box.clientHeight / px)];
      if (!paint || (w <= W && h <= H)) return;
      W = Math.max(w, W);
      H = Math.max(h, H);
      el.width = W;
      el.height = H;
      el.style.width = `${W * px}px`;
      el.style.height = `${H * px}px`;
      const data = new Uint8ClampedArray(paint(W, H, color, seed, night).buffer as ArrayBuffer);
      g.putImageData(new ImageData(data, W, H), 0, 0);
    };
    let here = true;
    const go = () => here && soon(draw);
    if (paint) go();
    else painter().then(go);
    const watch = new ResizeObserver(go);
    watch.observe(box);
    return () => {
      here = false;
      waiting.delete(draw);
      watch.disconnect();
    };
  }, [color, seed, px, night]);
  return <canvas class="tk-view" ref={canvas} style={{ background: color }} />;
}
