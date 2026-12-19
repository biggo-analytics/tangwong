import { effect, signal } from '@preact/signals';
import { storeGet, storeSet } from '../lib/util';

const key = 'tw-festival-display';
const saved = storeGet<unknown>(key, null);
export const festivalDisplay = signal<'full' | 'still' | 'off'>(saved === 'still' || saved === 'off' ? saved : 'full');

let previous = festivalDisplay.peek();
effect(() => {
  const current = festivalDisplay.value;
  if (current !== previous) storeSet(key, current);
  previous = current;
});
