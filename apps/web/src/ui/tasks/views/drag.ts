/*
 * Press and drag with a mouse, a pen or a finger. A mouse picks up after a few pixels. A finger has to rest on the thing
 * first, so the same place can still be scrolled with it. (The browser's own drag and drop does not work with a finger.)
 */
import { useEffect } from 'preact/hooks';

export interface Drag {
  /** Picked up: from here on the pointer belongs to the drag. */
  start: () => void;
  move: (x: number, y: number) => void;
  /** Let go over this place. */
  drop: (x: number, y: number) => void;
  /** Always the last call after `start`, also when it was given up (Escape, a second finger, a phone call). */
  stop: () => void;
}
/** Something is being carried. */
let carried = false;
const HOLD_MS = 260;
const EDGE = 44;

/** The click that follows a drag, or a press that closed a menu, is the end of that and not a press on what is under it. */
export function eatClick(ms: number) {
  const eat = (c: Event) => {
    c.preventDefault();
    c.stopPropagation();
  };
  addEventListener('click', eat, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', eat, { capture: true }), ms);
}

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
    // only towards an edge it was taken to: what is picked up beside one stays put
    const pull = (v: number, v0: number, a: number, z: number) =>
      v < Math.min(a + EDGE, v0 - 6)
        ? Math.max(v - a - EDGE, -EDGE)
        : v > Math.max(z - EDGE, v0 + 6)
          ? Math.min(v - z + EDGE, EDGE)
          : 0;
    const dx = Math.round(pull(at.x, from.x, r.left, r.right) / 4);
    const dy = Math.round(pull(at.y, from.y, r.top, r.bottom) / 4);
    if (!dx && !dy) return;
    const was = [pane.scrollLeft, pane.scrollTop];
    pane.scrollBy(dx, dy);
    if (was[0] !== pane.scrollLeft || was[1] !== pane.scrollTop) to.move(at.x, at.y);
  };
  const begin = () => {
    on = true;
    carried = true;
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
    carried = false;
    eatClick(60);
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
  // no menu comes from the long press
  addEventListener('contextmenu', (c) => finger && c.preventDefault(), o);
}
/**
 * The finger that carries something must not scroll what is under it. The browser looks for this listener when the finger
 * comes down, before anybody knows that it will be a drag, so it is there all the time (on the view, not on the page).
 */
export function useCarry(view: { current: HTMLElement | null }, key?: unknown) {
  useEffect(() => {
    const el = view.current;
    const still = (e: TouchEvent) => {
      if (carried && e.cancelable) e.preventDefault();
    };
    el?.addEventListener('touchmove', still, { passive: false });
    return () => el?.removeEventListener('touchmove', still);
  }, [key]);
}

/** The element under a point that carries this data attribute, looking through the thing that is dragged. */
export const under = (x: number, y: number, attr: string): HTMLElement | null =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>(`[data-${attr}]`) ?? null;
