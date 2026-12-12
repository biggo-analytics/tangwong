/** Refresh on mount and after a hidden or offline tab misses a poll. No background timers or overlapping requests. */
export function pollWhileVisible(refresh: () => Promise<unknown>, interval: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;
  let due = 0;

  function schedule() {
    clearTimeout(timer);
    if (stopped || running || document.hidden || navigator.onLine === false) return;
    const wait = due - Date.now();
    if (wait > 0) timer = setTimeout(schedule, wait);
    else void poll();
  }

  async function poll() {
    running = true;
    try {
      await refresh();
    } finally {
      running = false;
      due = Date.now() + interval;
      schedule();
    }
  }

  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('offline', schedule);
  window.addEventListener('online', schedule);
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
    window.removeEventListener('offline', schedule);
    window.removeEventListener('online', schedule);
  };
}
