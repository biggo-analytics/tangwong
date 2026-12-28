import '../styles/tour.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { markTourSeen, type TourStep, tourOpen, tourSeen, tourSteps } from '../lib/tour';
import type { World } from '../world/engine';

type Box = { x: number; y: number; w: number; h: number };

const PAD = 6;
const rectOf = (el: Element | null): Box | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0
    ? { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 }
    : null;
};
const union = (list: (Box | null)[]): Box | null => {
  const b = list.filter((x): x is Box => !!x);
  if (!b.length) return null;
  const x0 = Math.min(...b.map((r) => r.x));
  const y0 = Math.min(...b.map((r) => r.y));
  const x1 = Math.max(...b.map((r) => r.x + r.w));
  const y1 = Math.max(...b.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** A full-screen cover with a rectangular hole for each lit box. */
const hole = (boxes: Box[]) =>
  `path(evenodd, 'M0 0H${innerWidth}V${innerHeight}H0Z ${boxes.map((b) => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}Z`).join(' ')}')`;

const dock = (label: string) =>
  document.querySelector(`[role="toolbar"] [aria-label^="${label}"], .dock [aria-label^="${label}"]`);

type Lit = { main: Box; extra: Box[]; beside?: boolean; closed?: 'menu' | 'rail' };

/** The side panel's room list, from the ห้อง heading to the last room, as far as the panel shows it. */
function roomList(): Box | null {
  const head = document.querySelector('.side-scroll .side-h');
  const scroll = head?.closest('.side-scroll');
  if (!head || !scroll || !rectOf(head)) return null;
  // bring the heading to the top, so that as much of the list as fits is on screen
  scroll.scrollTop += head.getBoundingClientRect().top - scroll.getBoundingClientRect().top - PAD;
  // (people standing in the yard are listed without a room: their block starts with the list itself)
  const rooms = [...scroll.querySelectorAll('.room-block')].filter((b) => !b.firstElementChild?.matches('.people'));
  const all = union([head, ...rooms].map(rectOf));
  if (!all) return null;
  const view = scroll.getBoundingClientRect();
  const y = Math.max(all.y, view.top);
  const h = Math.min(all.y + all.h, view.bottom) - y;
  return { x: all.x, y, w: all.w, h };
}

/** The room list, or the button that opens it: a phone hides the panel, and a wide screen can fold it. */
function rooms(): Lit | null {
  const menu = rectOf(document.querySelector('.menu-btn'));
  if (menu) return { main: menu, extra: [], closed: 'menu' };
  const list = roomList();
  if (list) return { main: list, extra: [], beside: true };
  const rail = rectOf(document.querySelector('.rail-btn[aria-pressed]'));
  return rail ? { main: rail, extra: [], beside: true, closed: 'rail' } : null;
}

/** What a step lights up (the first box) and any extra boxes that get a ring only; null when it is not on screen. */
function boxesFor(step: TourStep, world: World | null): Lit | null {
  const vw = innerWidth;
  const vh = innerHeight;
  switch (step.target) {
    case 'me': {
      const p = world?.selfScreen();
      // a phone's text also points at the round stick in the corner
      const stick = rectOf(document.querySelector('.joy'));
      return p ? { main: { x: p.x - 28, y: p.y - 40, w: 56, h: 64 }, extra: stick ? [stick] : [] } : null;
    }
    case 'rooms':
      return rooms();
    case 'mic': {
      const main = union([rectOf(dock('ไมค์')), rectOf(dock('กล้อง'))]);
      return main ? { main, extra: [] } : null;
    }
    case 'chat': {
      const main = rectOf(dock('แชท'));
      if (!main) return null;
      const bell = rectOf(document.querySelector('.bell'));
      return { main, extra: bell ? [bell] : [] };
    }
    default: {
      // desktop: the rail's เล่น holds the activities; a phone has the round star button on the map
      const main =
        rectOf(document.querySelector('.rail [data-tour="activities"]')) ??
        rectOf(document.querySelector('[aria-label="กิจกรรมในบ้าน"]'));
      return main && main.x < vw && main.y < vh ? { main, extra: [] } : null;
    }
  }
}

/**
 * The welcome tour: five spotlights with ต่อไป / ข้าม and step dots. It starts on the first visit on this device (once, never
 * while something else owns the screen) and again from the “อื่น ๆ” menu.
 */
export function Tour({ world, blocked }: { world: World | null; blocked: boolean }) {
  const touch = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
  const steps = useMemo(() => tourSteps(touch), [touch]);
  const [step, setStep] = useState(0);
  const [boxes, setBoxes] = useState<Lit | null>(null);
  const [layout, relayout] = useState(0);
  const open = tourOpen.value;
  const next = useRef<HTMLButtonElement>(null);
  const skip = useRef<HTMLButtonElement>(null);

  // the first visit: wait a moment for the map and the toolbar to be there, and start only if nothing else is on the screen
  useEffect(() => {
    if (tourSeen() || open || blocked || !world) return;
    const t = setTimeout(() => {
      if (!tourSeen() && !tourOpen.value) {
        setStep(0);
        tourOpen.value = true;
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [open, blocked, world]);

  const shown = open && !blocked;
  useEffect(() => {
    if (shown) markTourSeen();
  }, [shown]);

  // a step whose target is not on this screen (a toolbar folded into “อื่น ๆ”) is skipped
  useLayoutEffect(() => {
    if (!shown) return;
    const cur = steps[step];
    const b = cur ? boxesFor(cur, world) : null;
    if (b) setBoxes(b);
    else if (step < steps.length - 1) setStep(step + 1);
    else {
      setBoxes(null);
      tourOpen.value = false;
    }
  }, [shown, step, world, steps, layout]);

  // measure again when the window changes: a frame later so the map has moved its camera, and once the drawer has slid
  useEffect(() => {
    if (!shown) return;
    let frame = 0;
    let slid = 0;
    const measure = () => relayout((n) => n + 1);
    const on = () => {
      cancelAnimationFrame(frame);
      clearTimeout(slid);
      frame = requestAnimationFrame(measure);
      slid = window.setTimeout(measure, 300);
    };
    addEventListener('resize', on);
    return () => {
      removeEventListener('resize', on);
      cancelAnimationFrame(frame);
      clearTimeout(slid);
    };
  }, [shown]);

  // the card draws once its boxes are measured, so the first step has no button yet when `shown` turns true
  const drawn = boxes !== null;
  useEffect(() => {
    if (shown && drawn) next.current?.focus({ focusVisible: true } as FocusOptions);
  }, [shown, step, drawn]);

  const close = () => {
    tourOpen.value = false;
    setStep(0);
  };
  useEffect(() => {
    if (!shown) return;
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape') close();
      // The overlay blocks the house. Cycle its two buttons even when WebKit skips buttons on Tab.
      if (e.key === 'Tab' && !e.defaultPrevented && !e.altKey && !e.ctrlKey && !e.metaKey && next.current) {
        e.preventDefault();
        const target = document.activeElement === next.current && skip.current ? skip.current : next.current;
        target.focus({ focusVisible: true } as FocusOptions);
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [shown]);

  if (!shown || !boxes) return null;
  const cur = steps[step];
  if (!cur) return null;
  const { main, extra, beside, closed } = boxes;
  const last = step === steps.length - 1;
  const tw = Math.min(280, innerWidth - 24);
  let top = main.y + main.h + 12;
  if (top + 170 > innerHeight) top = Math.max(8, main.y - 170);
  let left = Math.max(12, Math.min(innerWidth - tw - 12, main.x));
  // beside the box, so the card never hides what it is about
  if (beside && main.x + main.w + 12 + tw <= innerWidth - 12) {
    left = main.x + main.w + 12;
    top = Math.max(8, Math.min(main.y, innerHeight - 170));
  }
  const text = (closed && cur.closed?.[closed]) || cur.text;
  return (
    <div class="tour" role="dialog" aria-modal="true" aria-label="ทัวร์แนะนำบ้าน">
      <div class="tour-dim" style={{ clipPath: hole([main, ...extra]) }} />
      <div
        class="tour-spot"
        style={{ left: `${main.x}px`, top: `${main.y}px`, width: `${main.w}px`, height: `${main.h}px` }}
      />
      {extra.map((b) => (
        <div
          key={`${b.x},${b.y}`}
          class="tour-ring"
          style={{ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` }}
        />
      ))}
      <div class="tour-tip" style={{ top: `${top}px`, left: `${left}px`, maxWidth: `${tw}px` }}>
        <h5>{cur.title}</h5>
        <p>{text}</p>
        <div class="tour-row">
          <span class="tour-steps" aria-hidden="true">
            {steps.map((s, i) => (
              <i key={s.title} class={i === step ? 'on' : ''} />
            ))}
          </span>
          {!last && (
            <button type="button" class="btn sm" ref={skip} onClick={close}>
              ข้าม
            </button>
          )}
          <button type="button" class="btn sm primary" ref={next} onClick={() => (last ? close() : setStep(step + 1))}>
            {last ? 'เริ่มเลย' : 'ต่อไป'}
          </button>
        </div>
      </div>
    </div>
  );
}
