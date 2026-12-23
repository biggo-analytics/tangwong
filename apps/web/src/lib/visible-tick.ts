import { useEffect, useState } from 'preact/hooks';

/**
 * For visual updates only. Keep media playback and signalling independent of tab visibility.
 * While `hold` is true nothing is seen either (a full-screen view covers the page): the timer stops, and runs once when it ends.
 */
export function visibleInterval(
  update: () => void,
  ms: number,
  hold?: { value: boolean; subscribe(f: () => void): () => void },
) {
  let timer: ReturnType<typeof setInterval> | undefined;
  const away = () => document.hidden || !!hold?.value;
  function sync() {
    clearInterval(timer);
    timer = undefined;
    if (!away()) {
      timer = setInterval(update, ms);
      update();
    }
  }
  if (!away()) timer = setInterval(update, ms);
  document.addEventListener('visibilitychange', sync);
  // (a signal calls its subscriber once at once: that call only reads the state the timer was just made for)
  let first = true;
  const unsubscribe = hold?.subscribe(() => {
    if (first) first = false;
    else sync();
  });
  return () => {
    clearInterval(timer);
    unsubscribe?.();
    document.removeEventListener('visibilitychange', sync);
  };
}

/** Redraw time-derived labels on resume and while visible. Pass null when nothing is changing. */
export function useVisibleTick(ms: number | null) {
  const [, tick] = useState(0);
  useEffect(() => (ms === null ? undefined : visibleInterval(() => tick((n) => n + 1), ms)), [ms]);
}
