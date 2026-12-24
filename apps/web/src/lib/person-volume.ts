import { effect, signal } from '@preact/signals';
import { gainToPercent, MAX_GAIN, percentToGain } from './mixer';
import { me } from './store';
import { storeGet, storeSet } from './util';

/**
 * How loud one friend is for me, kept in this browser only (never sent to the house or to them).
 *
 * It is a gain from 0 to 2 on top of how near they are and of the friends' master volume: 1 is how it always was
 * (the slider shows 50%) and 2 is twice as loud (100%). Nothing is saved for a friend left at 50%.
 */
export const PERSON_KEY = 'tw-pvol-';
const cache = new Map<string, number>();
/** Bumped on every change, so a screen or the voice mesh can follow it. */
export const personRev = signal(0);

// A sign-out (including account erasure in another tab) drops the old in-memory
// levels. A different account using the same browser gets its own settings.
let account: string | undefined;
effect(() => {
  const uid = me.value?.uid;
  if (account === uid) return;
  account = uid;
  cache.clear();
  personRev.value = personRev.peek() + 1;
});
const personKey = (uid: string) => PERSON_KEY + (account ? `${account}:` : '') + uid;

const clamp = (g: number) => (Number.isFinite(g) ? Math.max(0, Math.min(MAX_GAIN, g)) : 1);

export function personGain(uid: string): number {
  let g = cache.get(uid);
  if (g === undefined) {
    g = clamp(storeGet<number>(personKey(uid), 1));
    cache.set(uid, g);
  }
  return g;
}

export const personPercent = (uid: string) => gainToPercent(personGain(uid));

export function setPersonPercent(uid: string, percent: number) {
  const g = percentToGain(percent);
  cache.set(uid, g);
  try {
    if (g === 1) localStorage.removeItem(personKey(uid));
    else storeSet(personKey(uid), g);
  } catch {
    // storage disabled: the level only lasts until the page closes
  }
  personRev.value++;
}

/** Forget what was read from storage (the data was erased, or a test starts over). */
export function clearPersonVolumes() {
  cache.clear();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PERSON_KEY)) localStorage.removeItem(k);
  } catch {
    // storage disabled
  }
  personRev.value++;
}
