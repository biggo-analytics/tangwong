import type { Look } from '@tangwong/protocol';

const SEEN = 'tw-lz-seen';
const seen = () => {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return false;
  }
};
export const markSeen = () => {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    // private mode: the dialog may come again, which does no harm
  }
};

/** Does this person still wear the classic figure, and has the dialog not been dealt with in this browser? */
export const needsNewLook = (look: Look | undefined | null) => !!look && !look.lz && !seen();
