import { signal } from '@preact/signals';

/** A part of the app that loads on demand could not be fetched: a newer build replaced it under this open tab. */
export const staleBuild = signal(false);
/** The person closed the notice (it stays closed until the page is loaded again). */
export const staleHidden = signal(false);
/** A house call is on. Only the manual recovery hint changes during a call. */
export const staleBusy = signal(false);
export const reloadIn = signal(0);

export const markStale = () => {
  staleBuild.value = true;
};

/**
 * A chunk that the page tried to preload and could not get (Vite sends this event on a failed dynamic import). The event is
 * not cancelled: Vite then rethrows the error, which each screen already handles (a retry card, or nothing for a panel).
 */
export function watchPreloadErrors(): () => void {
  const on = () => {
    markStale();
  };
  addEventListener('vite:preloadError', on);
  return () => removeEventListener('vite:preloadError', on);
}

/** A missing lazy chunk alone is not proof of a deploy. Confirm the release again before interrupting a call. */
export function watchReleases(build: number, reload = () => location.reload()) {
  let stopped = false;
  let checking = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const worker = navigator.serviceWorker;
  const check = async (confirm?: number) => {
    if (checking || stopped || timer || navigator.onLine === false) return;
    checking = true;
    try {
      const response = await fetch('/build.json', {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      const next = response.ok && (await response.json()).build;
      if (stopped || !Number.isSafeInteger(next) || next < 1e12 || next === build) return;
      // Per history entry, so all tabs reload independently even if storage is disabled.
      if (Date.now() - history.state?.twReload < 120_000) return;
      if (confirm === next) {
        history.replaceState({ ...history.state, twReload: Date.now() }, '');
        reload();
        return;
      }
      void worker
        ?.getRegistration()
        .then((r) => r?.update())
        .catch(() => undefined);
      const end = Date.now() + 15_000;
      reloadIn.value = 15;
      timer = setInterval(() => {
        reloadIn.value = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        if (reloadIn.peek()) return;
        clearInterval(timer);
        timer = undefined;
        void check(next);
      }, 1000);
    } catch {
      // Offline, timed out, or a non-JSON edge response. Keep the working page and try again.
    } finally {
      checking = false;
    }
  };
  const refresh = (event?: Event) => {
    // WebKit fires this during navigation and rejects new requests from the departing document.
    if (event?.type === 'visibilitychange' && document.hidden) return;
    void check();
  };
  const reply = (event: MessageEvent) => {
    if (event.data === 'tw:watching') event.ports[0]?.postMessage(true);
  };
  const events = ['online', 'pageshow', 'visibilitychange', 'vite:preloadError'];
  for (const event of events) addEventListener(event, refresh);
  worker?.addEventListener('controllerchange', refresh);
  worker?.addEventListener('message', reply);
  const poll = setInterval(refresh, 60_000);
  refresh();
  return () => {
    stopped = true;
    clearInterval(timer);
    clearInterval(poll);
    reloadIn.value = 0;
    worker?.removeEventListener('controllerchange', refresh);
    worker?.removeEventListener('message', reply);
    for (const event of events) removeEventListener(event, refresh);
  };
}
