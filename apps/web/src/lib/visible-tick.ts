import { useEffect, useState } from 'preact/hooks';

/** For visual updates only. Keep media playback and signalling independent of tab visibility. */
export function visibleInterval(update: () => void, ms: number) {
  let timer: ReturnType<typeof setInterval> | undefined;
  function sync() {
    clearInterval(timer);
    if (!document.hidden) {
      timer = setInterval(update, ms);
      update();
    }
  }
  if (!document.hidden) timer = setInterval(update, ms);
  document.addEventListener('visibilitychange', sync);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', sync);
  };
}

/** Redraw time-derived labels on resume and while visible. Pass null when nothing is changing. */
export function useVisibleTick(ms: number | null) {
  const [, tick] = useState(0);
  useEffect(() => (ms === null ? undefined : visibleInterval(() => tick((n) => n + 1), ms)), [ms]);
}
