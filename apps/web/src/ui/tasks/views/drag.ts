/*
 * Press and drag with a mouse, a pen or a finger. A mouse picks up after a few pixels. A finger has to rest on the thing
 * first, so the same place can still be scrolled with it. (The browser's own drag and drop does not work with a finger.)
 */
export interface Drag {
  /** Picked up: from here on the pointer belongs to the drag. */
  start: () => void;
  move: (x: number, y: number) => void;
  /** Let go over this place. */
  drop: (x: number, y: number) => void;
  /** Always the last call after `start`, also when it was given up (Escape, a second finger, a phone call). */
  stop: () => void;
}
const HOLD_MS = 260;
const EDGE = 44;

/** Call it from `pointerdown`. `pane` scrolls by itself while the pointer is near its edge. */
export function drag(e: PointerEvent, to: Drag, pane?: HTMLElement | null) {
  if (e.button !== 0 || !e.isPrimary) return;
  const finger = e.pointerType === 'touch';
  const from = { x: e.clientX, y: e.clientY };
  const at = { ...from };
  const off = new AbortController();
  const o = { signal: off.signal };
  let on = false;
  let frame = 0;
  const glide = () => {
    frame = requestAnimationFrame(glide);
    const r = pane?.getBoundingClientRect();
    if (!r || !pane) return;
    const pull = (v: number, a: number, z: number) =>
      v < a + EDGE ? Math.max(v - a - EDGE, -EDGE) : v > z - EDGE ? Math.min(v - z + EDGE, EDGE) : 0;
    const dx = Math.round(pull(at.x, r.left, r.right) / 4);
    const dy = Math.round(pull(at.y, r.top, r.bottom) / 4);
    if (!dx && !dy) return;
    const was = [pane.scrollLeft, pane.scrollTop];
    pane.scrollBy(dx, dy);
    if (was[0] !== pane.scrollLeft || was[1] !== pane.scrollTop) to.move(at.x, at.y);
  };
  const begin = () => {
    on = true;
    if (finger) navigator.vibrate?.(8);
    to.start();
    to.move(at.x, at.y);
    glide();
  };
  const hold = finger ? setTimeout(begin, HOLD_MS) : undefined;
  const end = (drop: boolean) => {
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    off.abort();
    if (!on) return;
    // the click that follows the release is the end of the drag, not a press on what is under it
    const eat = (c: Event) => {
      c.preventDefault();
      c.stopPropagation();
    };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, { capture: true }), 60);
    if (drop) to.drop(at.x, at.y);
    to.stop();
  };
  addEventListener(
    'pointermove',
    (m) => {
      if (m.pointerId !== e.pointerId) return;
      at.x = m.clientX;
      at.y = m.clientY;
      if (on) return to.move(at.x, at.y);
      const far = Math.hypot(at.x - from.x, at.y - from.y);
      if (finger ? far > 9 : far > 4) finger ? end(false) : begin();
    },
    o,
  );
  addEventListener('pointerup', (u) => u.pointerId === e.pointerId && end(true), o);
  addEventListener('pointercancel', (u) => u.pointerId === e.pointerId && end(false), o);
  addEventListener('blur', () => end(false), o);
  addEventListener(
    'keydown',
    (k) => {
      if (!on || k.key !== 'Escape') return;
      k.stopImmediatePropagation();
      k.preventDefault();
      end(false);
    },
    { capture: true, ...o },
  );
  // once it is picked up, the finger moves the thing and not the page; no menu comes from the long press
  addEventListener('touchmove', (t) => on && t.cancelable && t.preventDefault(), { passive: false, ...o });
  addEventListener('contextmenu', (c) => finger && c.preventDefault(), o);
}

/** The element under a point that carries this data attribute, looking through the thing that is dragged. */
export const under = (x: number, y: number, attr: string): HTMLElement | null =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>(`[data-${attr}]`) ?? null;
