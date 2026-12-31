import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { useDialog, useOutsideClose } from '../common';

/** The size of an element, kept up to date. */
export function useSize<T extends HTMLElement>(onSize: (w: number, h: number) => void) {
  const ref = useRef<T>(null);
  const tell = useRef(onSize);
  tell.current = onSize;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => tell.current(el.clientWidth, el.clientHeight);
    read();
    // read in the next frame: a change of the page inside the observer's own call is reported as an error
    let frame = 0;
    const see = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    });
    see.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      see.disconnect();
    };
  }, []);
  return ref;
}

/** Where a small window belongs: beside this box of the page, or in the middle without one. */
export type Anchor = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'> | null;
export const anchorOf = (el: Element): Anchor => el.getBoundingClientRect();

const GAP = 8;

/** A small window over the calendar beside what it is about; on a narrow page a sheet at the bottom. */
export function Pop(p: {
  at: Anchor;
  sheet: boolean;
  label: string;
  class?: string;
  onClose: () => void;
  children: ComponentChildren;
}) {
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, true, p.onClose);
  useOutsideClose(true, p.onClose, box);
  useLayoutEffect(() => {
    const el = box.current;
    const room = el?.offsetParent;
    if (!el || !room || p.sheet) return;
    const place = () => {
      // measured from the calendar, since what blurs the page behind a window also moves what is fixed inside it
      const all = room.getBoundingClientRect();
      const { offsetWidth: w, offsetHeight: h } = el;
      let x = (all.width - w) / 2;
      let y = 40;
      if (p.at) {
        const left = p.at.left - all.left;
        const after = p.at.right - all.left + GAP;
        const before = left - w - GAP;
        x = after + w + GAP <= all.width ? after : before >= GAP ? before : left;
        y = p.at.top - all.top;
      }
      el.style.left = `${Math.max(GAP, Math.min(x, all.width - w - GAP))}px`;
      el.style.top = `${Math.max(GAP, Math.min(y, all.height - h - GAP))}px`;
    };
    place();
    let frame = 0;
    const see = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    });
    see.observe(el);
    see.observe(room);
    return () => {
      cancelAnimationFrame(frame);
      see.disconnect();
    };
  }, [p.at, p.sheet]);
  return (
    <>
      {p.sheet && <div class="cal-veil" aria-hidden="true" />}
      <div
        ref={box}
        class={`cal-pop${p.sheet ? ' sheet' : ''}${p.class ? ` ${p.class}` : ''}`}
        role="dialog"
        aria-label={p.label}
        tabIndex={-1}
      >
        {p.children}
      </div>
    </>
  );
}
