import { signal } from '@preact/signals';
import { isNativeApp } from './standalone';

/** A part of the app that loads on demand could not be fetched: a newer build replaced it under this open tab. */
export const staleBuild = signal(false);
/** The person closed this release notice. */
export const staleHidden = signal(false);
/** A meeting, call or device is active. Never interrupt it for a release. */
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

// A stale CDN response or an offline shell must never send the app into a reload loop.
function refreshNativeHome(next: number) {
  if (
    location.pathname !== '/' ||
    location.search ||
    location.hash ||
    document.hidden ||
    navigator.onLine === false ||
    staleBusy.peek() ||
    staleHidden.peek() ||
    !document.querySelector('main.welcome, main.lobby') ||
    document.querySelector(
      'dialog[open], [role="dialog"], details[open], input:focus, textarea:focus, [contenteditable]:focus, [aria-busy=true]',
    )
  )
    return;
  try {
    const key = 'tw-auto-build';
    if (sessionStorage.getItem(key) === String(next)) return;
    sessionStorage.setItem(key, String(next));
  } catch {
    return; // Keep the manual button if storage is unavailable.
  }
  location.reload();
}

/** Only an authoritative release marker can refresh an untouched native home screen. */
export function watchReleases(build: number) {
  const native = isNativeApp();
  let editing = false;
  const protect = () => {
    if (location.pathname === '/') editing = true;
  };
  const signIn = (e: Event) => {
    if (e.target instanceof Element && e.target.closest('a[href^="/api/auth/"]')) protect();
  };
  let stopped = false;
  let checking = false;
  let seen = build;
  let released = false;
  const worker = navigator.serviceWorker;
  const check = async () => {
    if (checking || stopped || navigator.onLine === false || (native && document.hidden)) return;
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
      if (next === seen && released) {
        if (native && !editing) refreshNativeHome(next);
        return;
      }
      seen = next;
      if (native || !released) staleHidden.value = false;
      released = true;
      markStale();
      void worker
        ?.getRegistration()
        .then((r) => r?.update())
        .catch(() => undefined);
      if (native && !editing) refreshNativeHome(next);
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
  if (native) {
    events.push('tw:active', 'focus');
    document.addEventListener('input', protect, true);
    document.addEventListener('change', protect, true);
    document.addEventListener('click', signIn, true);
  }
  for (const event of events) addEventListener(event, refresh);
  worker?.addEventListener('controllerchange', refresh);
  worker?.addEventListener('message', reply);
  const poll = setInterval(refresh, native ? 10_000 : 60_000);
  refresh();
  return () => {
    stopped = true;
    clearInterval(poll);
    document.removeEventListener('input', protect, true);
    document.removeEventListener('change', protect, true);
    document.removeEventListener('click', signIn, true);
    worker?.removeEventListener('controllerchange', refresh);
    worker?.removeEventListener('message', reply);
    for (const event of events) removeEventListener(event, refresh);
  };
}
