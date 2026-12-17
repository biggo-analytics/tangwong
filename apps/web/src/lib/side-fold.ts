import { storeGet, storeSet } from './util';

const KEY = 'tw-sidefold';

/** Is the side panel folded away (wide screens)? Remembered per device; open when nothing is saved. */
export const readSideFold = () => storeGet<boolean>(KEY, false) === true;
export const saveSideFold = (folded: boolean) => storeSet(KEY, folded);

/**
 * A press on a side tab icon in the rail: the icon of the tab that is showing folds or unfolds the panel; another tab
 * opens the panel (if folded) on that tab.
 */
export function pressSideTab<T>(active: T, pressed: T, folded: boolean): { tab: T; folded: boolean } {
  return active === pressed ? { tab: pressed, folded: !folded } : { tab: pressed, folded: false };
}
