import type { TeamOverview, WorkInbox } from '@tangwong/protocol/team';
import type { HouseSession } from './house';

type Replies = { 'team-overview': TeamOverview[]; 'my-work': WorkInbox };

/** Keep private work in memory for this viewer only. Invalidate before fetching a replacement,
 * including on visibility changes and reconnects where we might have missed a removal. */
export function watchWork<K extends keyof Replies>(
  house: HouseSession,
  key: K,
  publish: (data?: Replies[K], failed?: boolean) => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;
  let ready = false;
  const fetchNow = async () => {
    if (!ready || document.hidden || house.status.peek() !== 'open') return;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await fetch(`/api/houses/${encodeURIComponent(house.id)}/${key}`, {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        headers: { 'X-TW-Viewer': house.uid },
        signal: controller.signal,
      });
      if (!result.ok) throw new Error();
      const data = (await result.json()) as WorkInbox | TeamOverview[];
      if (
        key === 'team-overview'
          ? !Array.isArray(data)
          : !data || Array.isArray(data) || !Array.isArray(data.projects) || !Array.isArray(data.cards)
      )
        throw new Error();
      if (controller.signal.aborted || !ready || request !== controller) return;
      // A title, checklist or date edit need not change a board count or trigger a bell.
      // Recheck only while this inbox is visible. Room lateness changes at Bangkok midnight.
      const untilMidnight = 86_400_000 - ((house.serverNow() + 7 * 3_600_000) % 86_400_000);
      timer = setTimeout(fetchNow, key === 'my-work' ? 60_000 : untilMidnight + 1);
      publish(data as Replies[K]);
    } catch {
      if (request === controller && ready) publish(undefined, true);
    } finally {
      clearTimeout(timeout);
    }
  };
  const refresh = () => {
    if (!ready) return;
    clearTimeout(timer);
    request?.abort();
    request = undefined;
    publish();
    if (!document.hidden && house.status.peek() === 'open') timer = setTimeout(fetchNow, 220);
  };
  const off = [house.status.subscribe(refresh), house.teamChanges.subscribe(refresh)];
  if (key === 'my-work') off.push(house.tasks.boards.subscribe(refresh), house.tasks.notices.subscribe(refresh));
  document.addEventListener('visibilitychange', refresh);
  ready = true;
  refresh();
  return () => {
    ready = false;
    request?.abort();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', refresh);
    for (const unsubscribe of off) unsubscribe();
  };
}
