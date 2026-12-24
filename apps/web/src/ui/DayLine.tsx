import type { RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { dayLabel, untilMidnight } from '../lib/day-label';
import '../styles/day-line.css';

/** Re-render when the local day changes (midnight, or the tab wakes up on another day), so "วันนี้" never goes stale. */
export function useDayTick() {
  const [, set] = useState(0);
  useEffect(() => {
    let t = 0;
    const arm = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        set((n) => n + 1);
        arm();
      }, untilMidnight() + 1000);
    };
    const wake = () => {
      if (document.visibilityState === 'visible') {
        set((n) => n + 1);
        arm();
      }
    };
    arm();
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
}

/**
 * Marks the one date pill that is stuck at the top of a chat list: the last `li.dayline` that has scrolled up to the top.
 * The others stay ordinary dividers (see day-line.css), so pills of days you scrolled past never pile up.
 */
export function markCurrentDay(list: HTMLElement) {
  // a stuck pill sits at `top: 6px` inside the list's padding (day-line.css); anything at or above that has been passed
  const edge = list.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(list).paddingTop) || 0) + 20;
  let current: Element | null = null;
  const lines = list.querySelectorAll('li.dayline');
  for (const line of lines) {
    if (line.getBoundingClientRect().top <= edge) current = line;
    else break;
  }
  for (const line of lines) {
    if (line === current) line.setAttribute('data-current', '');
    else line.removeAttribute('data-current');
  }
}

export function useCurrentDay(list: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => markCurrentDay(el));
    };
    run();
    el.addEventListener('scroll', run, { passive: true });
    const seen = new MutationObserver(run);
    seen.observe(el, { childList: true });
    addEventListener('resize', run);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', run);
      seen.disconnect();
      removeEventListener('resize', run);
    };
  });
}

/** The line between two days of messages, with a date pill that stays at the top of the list while its day is the one being read (see `useCurrentDay`). */
export function DayLine(props: { at: number }) {
  const label = dayLabel(props.at);
  return (
    <li class={`dayline${label === 'วันนี้' ? ' today' : ''}`}>
      <hr aria-label={label} />
      <b aria-hidden="true">{label}</b>
    </li>
  );
}
