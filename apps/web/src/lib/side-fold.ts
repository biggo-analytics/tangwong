import { storeGet, storeSet } from './util';

const KEY = 'tw-sidefold';

/** Is the side panel folded away (wide screens)? Remembered per device; open when nothing is saved. */
export const readSideFold = () => storeGet<boolean>(KEY, false) === true;
export const saveSideFold = (folded: boolean) => storeSet(KEY, folded);
