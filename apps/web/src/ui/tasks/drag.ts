/*
 * Carrying cards and columns with a mouse, a pen or a finger. Pointer events, because HTML drag and drop knows no
 * touch: a mouse lifts after a few pixels, a finger after a short press, so that a swipe still scrolls the board.
 * Nothing is changed here. The board draws the card where it was let go until the server has answered (`sent`).
 */
import { batch, signal } from '@preact/signals';

export interface Held {
  kind: 'card' | 'col';
  id: string;
  w: number;
  h: number;
}
/** Where it would land: a column, and the card or column it would come before (null = at the end). */
export interface Spot {
  col: string;
  before: string | null;
}
export const held = signal<Held | null>(null);
export const spot = signal<Spot | null>(null);
/** A move on its way to the server: what was moved, where to, and what its place was called before (see `settle`). */
export const sent = signal<(Spot & { kind: Held['kind']; id: string; was: string }) | null>(null);

const SLOP = 6;
const PRESS_MS = 240;
/** The answer takes a moment; a refusal or a lost line puts the card back after this long. */
const ANSWER_MS = 4000;
let waiting: ReturnType<typeof setTimeout> | undefined;

export function send(kind: Held['kind'], id: string, to: Spot, was: string) {
  clearTimeout(waiting);
  sent.value = { kind, id, ...to, was };
  waiting = setTimeout(() => (sent.value = null), ANSWER_MS);
}
/** Its place has another name now: the server has moved it (there, or wherever a rule sent it on to). */
export function settle(now: string | undefined) {
  if (sent.peek() && sent.peek()?.was !== now) sent.value = null;
}

/** Things in order, with one of them taken out and put before another (or at the end). */
export function reorder<T extends { id: string }>(xs: T[], moved: T | undefined, before: string | null): T[] {
  if (!moved) return xs;
  const rest = xs.filter((x) => x.id !== moved.id);
  const at = before === null ? -1 : rest.findIndex((x) => x.id === before);
  return at < 0 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)];
}

const kids = (root: Element, name: 'card' | 'col') =>
  [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)].filter((x) => !x.classList.contains('lifted'));

/** Begin to carry what was pressed, once it is clear that it is not a click or a swipe. */
export function grab(e: PointerEvent, kind: Held['kind'], id: string, drop: (to: Spot) => void) {
  const el = (e.currentTarget as HTMLElement).closest<HTMLElement>(kind === 'card' ? '[data-card]' : '[data-col]');
  const root = el?.closest<HTMLElement>('.tk-cols');
  if (!el || !root || held.peek() || !e.isPrimary || e.button !== 0) return;
  if ((e.target as Element).closest('input, textarea, select, [data-still]')) return;
  const touch = e.pointerType === 'touch';
  const [x0, y0] = [e.clientX, e.clientY];
  let [x, y] = [x0, y0];
  let ghost: HTMLElement | null = null;
  let frame = 0;
  // the last frame's length: the scrolling is as fast on a 120 Hz screen as on any other
  let last = 0;
  let ms = 16;

  const aim = () => {
    if (kind === 'col') {
      const next = kids(root, 'col').find((c) => {
        const r = c.getBoundingClientRect();
        return x < r.left + r.width / 2;
      });
      const before = next?.dataset.col ?? null;
      if (spot.peek()?.before !== before) spot.value = { col: '', before };
      return;
    }
    // the column under the pointer, or the nearest one when it is between two
    let col: HTMLElement | undefined;
    let best = Number.POSITIVE_INFINITY;
    for (const c of kids(root, 'col')) {
      const r = c.getBoundingClientRect();
      const far = Math.max(r.left - x, x - r.right, 0);
      if (far < best) [best, col] = [far, c];
    }
    if (!col) return;
    const next = kids(col, 'card').find((k) => {
      const r = k.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    const to = { col: col.dataset.col as string, before: next?.dataset.card ?? null };
    const was = spot.peek();
    if (was?.col !== to.col || was.before !== to.before) spot.value = to;
  };
  /** Near an edge the board (or the column) scrolls by itself, faster the nearer. */
  const pull = (box: Element | null, at: number, from: number, to: number, key: 'scrollLeft' | 'scrollTop') => {
    if (!box) return false;
    const edge = Math.min(64, (to - from) / 5);
    const push = at < from + edge ? at - from - edge : at > to - edge ? at - to + edge : 0;
    if (!push) return false;
    const was = box[key];
    const speed = Math.min(touch ? 0.5 : 0.8, 0.1 + Math.abs(push) / 80);
    box[key] += Math.sign(push) * Math.max(1, Math.round(speed * ms));
    return box[key] !== was;
  };
  const tick = (now: number) => {
    ms = last ? Math.min(now - last, 48) : 16;
    last = now;
    const r = root.getBoundingClientRect();
    let moved = pull(root, x, r.left, r.right, 'scrollLeft');
    if (kind === 'card') {
      const body = root.querySelector(`[data-col="${spot.peek()?.col}"] .tk-cbody`);
      const q = body?.getBoundingClientRect();
      if (q) moved = pull(body, y, q.top, q.bottom, 'scrollTop') || moved;
    }
    if (moved) aim();
    frame = requestAnimationFrame(tick);
  };
  const lift = () => {
    const r = el.getBoundingClientRect();
    ghost = document.createElement('div');
    ghost.className = 'tk tk-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    const copy = el.cloneNode(true) as HTMLElement;
    for (const x of [copy, ...copy.querySelectorAll('[data-card], [data-col]')]) {
      x.removeAttribute('data-card');
      x.removeAttribute('data-col');
    }
    ghost.append(copy);
    document.body.append(ghost);
    if (touch) navigator.vibrate?.(12);
    batch(() => {
      held.value = { kind, id, w: r.width, h: r.height };
      spot.value = null;
    });
    aim();
    frame = requestAnimationFrame(tick);
  };
  const stop = (ok: boolean) => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', key, true);
    if (!ghost) return;
    ghost.remove();
    const to = spot.peek();
    batch(() => {
      held.value = null;
      spot.value = null;
      if (ok && to) drop(to);
    });
    // letting go of a card is not a click on whatever is under it
    const hush = (c: Event) => {
      c.stopPropagation();
      c.preventDefault();
    };
    addEventListener('click', hush, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', hush, true), 60);
  };
  const move = (m: PointerEvent) => {
    if (m.pointerId !== e.pointerId) return;
    [x, y] = [m.clientX, m.clientY];
    if (!ghost) {
      if (Math.hypot(x - x0, y - y0) <= SLOP) return;
      if (touch) return stop(false); // a swipe: the board scrolls
      lift();
    }
    ghost!.style.transform = `translate(${x - x0}px, ${y - y0}px) rotate(${kind === 'card' ? 3 : 1}deg)`;
    aim();
  };
  const up = (m: PointerEvent) => m.pointerId === e.pointerId && stop(true);
  const cancel = (m: PointerEvent) => m.pointerId === e.pointerId && stop(false);
  const key = (k: KeyboardEvent) => {
    if (k.key !== 'Escape' || !ghost) return;
    k.preventDefault();
    k.stopImmediatePropagation();
    stop(false);
  };
  const timer = touch ? setTimeout(lift, PRESS_MS) : undefined;
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', key, true);
}
