/** How often a poll still asks while it is told about news (`tellPolls`): only a check that nothing was missed. */
export const CHECK_MS = 5 * 60_000;

/** The house's socket is open and says when there is something new to ask for. */
let told = false;
const polls = new Set<(news: boolean) => void>();

/** From now on the polls are told when there is news (`on`), or no longer are: the connection is gone. */
export function tellPolls(on: boolean) {
  if (told === on) return;
  told = on;
  for (const wake of polls) wake(false);
}

/** There is something new: every poll asks now, or when its tab is seen again. */
export function pollNow() {
  for (const wake of polls) wake(true);
}

/**
 * Refresh on mount, then every `interval`, or every CHECK_MS while the house says when there is news. A hidden or
 * offline tab catches up when it is back. No background timers or overlapping requests.
 */
export function pollWhileVisible(refresh: () => Promise<unknown>, interval: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;
  let due = 0;
  let asked = 0;
  /** News that no finished request has covered. */
  let news = false;

  function schedule() {
    clearTimeout(timer);
    if (stopped || running || document.hidden || navigator.onLine === false) return;
    const wait = due - Date.now();
    if (wait > 0) timer = setTimeout(schedule, wait);
    else void poll();
  }

  async function poll() {
    running = true;
    // The request after news may fail, and one from before the house said so may have missed some: ask once more soon.
    const sure = told && !news;
    news = false;
    try {
      await refresh();
    } finally {
      running = false;
      asked = Date.now();
      due = news ? 0 : asked + (sure && told ? CHECK_MS : interval);
      schedule();
    }
  }

  function wake(isNews: boolean) {
    if (isNews) {
      news = true;
      due = 0;
    } else due = Math.min(due, (told ? asked : Date.now()) + interval);
    schedule();
  }

  polls.add(wake);
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('offline', schedule);
  window.addEventListener('online', schedule);
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    polls.delete(wake);
    document.removeEventListener('visibilitychange', schedule);
    window.removeEventListener('offline', schedule);
    window.removeEventListener('online', schedule);
  };
}
