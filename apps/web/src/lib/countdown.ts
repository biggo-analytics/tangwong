import { useEffect, useReducer } from 'preact/hooks';

/**
 * How long to wait until the whole seconds left before `deadline` (rounded up, as a countdown shows them) next change,
 * or null once the deadline has passed.
 */
export function untilNextSecond(deadline: number, now: number): number | null {
  const left = deadline - now;
  if (left <= 0) return null;
  return left % 1000 || 1000;
}

/**
 * The time, read again each time the whole seconds left until `deadline` change. A countdown ("12s") is then drawn once
 * a second, on the second, and a screen without a deadline is not drawn again at all. (A 250 ms tick drew a whole game
 * table four times a second, and showed each new second up to 250 ms late.)
 */
export function useCountdown(deadline: number | null | undefined): number {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  // Read wall time on every render so a delayed tick or a changed deadline never shows stale seconds.
  const now = Date.now();
  const wait = deadline ? untilNextSecond(deadline, now) : null;
  const next = wait === null ? null : now + wait;
  useEffect(() => {
    if (next === null) return;
    let timer = 0;
    const step = () => {
      const remaining = next - Date.now();
      if (remaining > 0) timer = window.setTimeout(step, remaining);
      else tick(undefined);
    };
    step();
    return () => window.clearTimeout(timer);
  }, [next]);
  return now;
}
