import { useEffect, useState } from 'preact/hooks';

/**
 * How long to wait until the whole seconds left before `deadline` (rounded up, as a countdown shows them) next change,
 * plus a little so the change has surely happened; null once the deadline has passed.
 */
export function untilNextSecond(deadline: number, now: number): number | null {
  const left = deadline - now;
  if (left <= 0) return null;
  return (left % 1000 || 1000) + 5;
}

/**
 * The time, read again each time the whole seconds left until `deadline` change. A countdown ("12s") is then drawn once
 * a second, on the second, and a screen without a deadline is not drawn again at all. (A 250 ms tick drew a whole game
 * table four times a second, and showed each new second up to 250 ms late.)
 */
export function useCountdown(deadline: number | null | undefined): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline) return;
    let t = 0;
    const step = () => {
      const at = Date.now();
      setNow(at);
      const wait = untilNextSecond(deadline, at);
      if (wait !== null) t = window.setTimeout(step, wait);
    };
    step();
    return () => window.clearTimeout(t);
  }, [deadline]);
  return now;
}
