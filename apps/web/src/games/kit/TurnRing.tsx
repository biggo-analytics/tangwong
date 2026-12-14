import { useEffect, useRef } from 'preact/hooks';

/** How often the ring moves on: about a pixel a step, which the eye sees as smooth, on a third of the screen's frames. */
export const RING_STEP_MS = 50;

/** How much of the ring is gone (its stroke-dashoffset, 0 to 100) `left` ms before a deadline that was `total` ms away. */
export const ringGone = (left: number, total: number) => (total > 0 && left > 0 ? 100 * (1 - left / total) : 100);

/**
 * The ring around the seat whose turn it is: full when this deadline first shows and empty at the deadline, or empty
 * when the turn has no deadline. A timer moves it on every RING_STEP_MS. (A CSS animation of the stroke had the browser
 * restyle and repaint it on every screen frame, and giving the animation a new run time on every redraw of the table
 * re-timed it from its start: the ring was empty at half time.)
 */
export function TurnRing(p: { deadline: number | null | undefined; on?: boolean; label?: string }) {
  const rect = useRef<SVGRectElement>(null);
  const on = p.on ?? true;
  const deadline = p.deadline ?? null;
  useEffect(() => {
    const r = rect.current;
    if (!r) return;
    if (!on) {
      r.style.strokeDashoffset = '';
      return;
    }
    const total = deadline === null ? 0 : deadline - Date.now();
    let t = 0;
    const step = () => {
      const left = deadline === null ? 0 : deadline - Date.now();
      r.style.strokeDashoffset = ringGone(left, total).toFixed(2);
      if (left > 0) t = window.setTimeout(step, Math.min(RING_STEP_MS, left));
    };
    step();
    return () => window.clearTimeout(t);
  }, [on, deadline]);
  const rim = <rect ref={rect} x="2" y="2" width="60" height="60" rx="14" pathLength={100} />;
  return p.label ? (
    <svg class="ring" viewBox="0 0 64 64" preserveAspectRatio="none" role="img" aria-label={p.label}>
      {rim}
    </svg>
  ) : (
    <svg class="ring" viewBox="0 0 64 64" preserveAspectRatio="none" aria-hidden="true">
      {rim}
    </svg>
  );
}
