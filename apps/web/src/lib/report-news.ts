import { signal } from '@preact/signals';
import type { MyReport } from '@tangwong/protocol';
import { api } from './api';
import { me } from './store';
import { storeGet, storeSet } from './util';

const KEY = 'tw-report-seen';
/** The seen-state is per person, so a second account on the same browser never inherits it. */
const keyOf = (uid: string) => `${KEY}:${uid}`;
/** Which result of each report this device has shown (`id` → status), so only a change counts as news. Nothing leaves the device. */
type Seen = Record<string, string>;

/** How many of this person's reports changed (closed) since they last looked, for the dot on the report button. */
export const reportNews = signal(0);
export const myReports = signal<MyReport[] | null>(null);
let asked = false;
/** Whose list and count these are. */
let owner = '';

/** Forget everything held for the previous person (sign-out, erasure, another account). */
export function clearReportNews() {
  myReports.value = null;
  reportNews.value = 0;
  asked = false;
  owner = '';
}
function forThisPerson() {
  const uid = me.peek()?.uid ?? '';
  if (uid !== owner) clearReportNews();
  owner = uid;
  return uid;
}

const fresh = (list: MyReport[], seen: Seen) => list.filter((r) => r.status !== 'open' && seen[r.id] !== r.status);

/** One fetch per page load: it needs the session, so it is a quiet no-op for someone who is not signed in. */
export async function loadReportNews(again = false) {
  const uid = forThisPerson();
  if (!uid || (asked && !again)) return;
  asked = true;
  try {
    const { reports } = await api.myReports();
    // the person may have signed out or switched while the request was on its way
    if (me.peek()?.uid !== uid) return;
    myReports.value = reports;
    reportNews.value = fresh(reports, storeGet<Seen>(keyOf(uid), {})).length;
  } catch {
    asked = false;
  }
}

/** The person has the list on screen: what it shows is seen. Only ids that are still listed are kept. */
export function markReportsSeen(list: MyReport[]) {
  const uid = forThisPerson();
  if (!uid) return;
  storeSet(keyOf(uid), Object.fromEntries(list.filter((r) => r.status !== 'open').map((r) => [r.id, r.status])));
  reportNews.value = 0;
}

/** A report was just sent: the list is stale. */
export function reportsChanged() {
  myReports.value = null;
  asked = false;
}

/** The list cached for the person signed in now, or null (never someone else's). */
export const cachedReports = () => (forThisPerson() ? myReports.value : null);
