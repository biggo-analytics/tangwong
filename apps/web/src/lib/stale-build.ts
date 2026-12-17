import { signal } from '@preact/signals';

/** A part of the app that loads on demand could not be fetched: a newer build replaced it under this open tab. */
export const staleBuild = signal(false);
/** The person closed the notice (it stays closed until the page is loaded again). */
export const staleHidden = signal(false);
/** A call or meeting is on: the page is never reloaded for the person while it is. */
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
