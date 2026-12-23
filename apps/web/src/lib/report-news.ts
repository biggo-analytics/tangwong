import { signal } from '@preact/signals';
import type { MyReport } from '@tangwong/protocol';
import { api } from './api';
import { storeGet, storeSet } from './util';

const KEY = 'tw-report-seen';
/** Which result of each report this device has shown (`id` → status), so only a change counts as news. Nothing leaves the device. */
type Seen = Record<string, string>;

/** How many of this person's reports changed (closed) since they last looked, for the dot on the report button. */
export const reportNews = signal(0);
export const myReports = signal<MyReport[] | null>(null);
let asked = false;

const fresh = (list: MyReport[], seen: Seen) => list.filter((r) => r.status !== 'open' && seen[r.id] !== r.status);

/** One fetch per page load: it needs the session, so it is a quiet no-op for someone who is not signed in. */
export async function loadReportNews(again = false) {
  if (asked && !again) return;
  asked = true;
  try {
    const { reports } = await api.myReports();
    myReports.value = reports;
    reportNews.value = fresh(reports, storeGet<Seen>(KEY, {})).length;
  } catch {
    asked = false;
  }
}

/** The person has the list on screen: what it shows is seen. Only ids that are still listed are kept. */
export function markReportsSeen(list: MyReport[]) {
  storeSet(KEY, Object.fromEntries(list.filter((r) => r.status !== 'open').map((r) => [r.id, r.status])));
  reportNews.value = 0;
}

/** A report was just sent: the list is stale. */
export function reportsChanged() {
  myReports.value = null;
  asked = false;
}
