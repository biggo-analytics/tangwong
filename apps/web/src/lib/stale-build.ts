import { signal } from '@preact/signals';

/** A part of the app that loads on demand could not be fetched: a newer build replaced it under this open tab. */
export const staleBuild = signal(false);
/** The person closed the notice (it stays closed until the page is loaded again). */
export const staleHidden = signal(false);
/** A house call is on. Only the manual recovery hint changes during a call. */
export const staleBusy = signal(false);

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

/**
 * A missing lazy chunk alone is not proof of a deploy, so ask the server which build it serves. A different build only
 * shows the "new version" bar: the page never reloads by itself, the person presses the button when it suits them.
 */
export function watchReleases(build: number) {
  let stopped = false;
  let checking = false;
  let seen = build;
  let released = false;
  const worker = navigator.serviceWorker;
  const check = async () => {
    if (checking || stopped || navigator.onLine === false) return;
    checking = true;
    try {
      const response = await fetch('/build.json', {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      const next = response.ok && (await response.json()).build;
      if (stopped || !Number.isSafeInteger(next) || next < 1e12) return;
      if (next === build) {
        // The release was rolled back: drop only the notice this check raised.
        if (released) staleBuild.value = released = false;
        seen = build;
        return;
      }
      if (next === seen && released) return;
      seen = next;
      if (!released) staleHidden.value = false;
      released = true;
      markStale();
      void worker
        ?.getRegistration()
        .then((r) => r?.update())
        .catch(() => undefined);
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
    clearInterval(poll);
    worker?.removeEventListener('controllerchange', refresh);
    worker?.removeEventListener('message', reply);
    for (const event of events) removeEventListener(event, refresh);
  };
}
