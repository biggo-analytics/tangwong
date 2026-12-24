import { clearNotices } from './notices';
import { endPush, pushHouses } from './push';
import { clearReportNews } from './report-news';
import { me, toasts } from './store';
import { storeSet } from './util';

const key = 'tw-signout';

function reset() {
  me.value = null;
  toasts.value = [];
  clearReportNews();
}

/** Cookies are shared by tabs. Unmount live rooms, media and drafts in the others too. */
export function watchSignOut() {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key && event.newValue && (me.peek() === undefined || event.newValue === me.peek()?.uid)) {
      reset();
      clearNotices(event.newValue);
    }
  };
  addEventListener('storage', onStorage);
  return () => removeEventListener('storage', onStorage);
}

/** Call after a successful server response. Erasure already removed all local settings and ended push. */
export function finishSignOut(erased = false) {
  const uid = me.peek()?.uid;
  reset();
  if (uid) clearNotices(uid);
  if (!erased) {
    if (pushHouses().length) {
      storeSet('tw-push', []);
      void endPush();
    }
    storeSet('tw-label', null);
  }
  if (!uid) return;
  try {
    localStorage.setItem(key, uid);
    localStorage.removeItem(key);
  } catch {
    // A disabled storage area limits this notification to the current tab.
  }
}
