import type { ExecutiveRow, TeamOverview, TeamView } from '@tangwong/protocol/team';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';

export interface PortfolioProps {
  house: HouseSession;
  view: TeamView;
  switchTo: (zone: string) => void;
}

type Reports = { 'team-overview': TeamOverview; 'team-executive': ExecutiveRow };

/** Invalidate all accessible projects together, cancel unfinished requests and never cache private totals. */
export function usePortfolio<K extends keyof Reports>(house: HouseSession, view: TeamView, open: boolean, path: K) {
  const [items, show] = useState<Reports[K][]>();
  const [error, fail] = useState(false);
  const [change, update] = useState(0);
  useEffect(() => {
    if (!open) return;
    let first = true;
    const unsubscribe = house.teamChanges.subscribe(() => {
      if (!first) update((n) => n + 1);
      first = false;
    });
    // A reconnect can miss another room's access revocation while this room's revision stays the same.
    const connected = house.status.subscribe((status) => {
      if (status === 'open') update((n) => n + 1);
    });
    const resume = () => {
      if (!document.hidden) update((n) => n + 1);
    };
    document.addEventListener('visibilitychange', resume);
    return () => {
      unsubscribe();
      connected();
      document.removeEventListener('visibilitychange', resume);
    };
  }, [open, house]);
  useEffect(() => {
    show(undefined);
    fail(false);
    if (!open) return;
    const controller = new AbortController();
    const delay = setTimeout(async () => {
      try {
        const response = await fetch(`/api/houses/${house.id}/${path}`, {
          cache: 'no-store',
          headers: { 'X-TW-Viewer': house.uid },
          redirect: 'error',
          mode: 'same-origin',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as Reports[K][];
        if (!Array.isArray(data)) throw new Error();
        if (!controller.signal.aborted) show(data);
      } catch {
        if (!controller.signal.aborted) fail(true);
      }
    }, 150);
    return () => {
      clearTimeout(delay);
      controller.abort();
    };
  }, [house, open, path, change, view.revision, view.zone]);
  return { items, error, reload: () => update((n) => n + 1) };
}

/** This aggregate is optional and only requested when its disclosure is expanded. */
export function Portfolio({ house, view, switchTo }: PortfolioProps) {
  const [open, setOpen] = useState(false);
  const { items, error, reload } = usePortfolio(house, view, open, 'team-overview');
  return (
    <details class="th-card" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>ภาพรวมข้ามโครงการ</summary>
      {open && (
        <div class="th-stack">
          <small>เฉพาะห้องที่คุณดูได้และเปิดงานกับภาพรวม เรียงตามงานเกินกำหนดและงานติดปัญหา</small>
          {error ? (
            <button type="button" class="th-btn" onClick={reload}>
              โหลดใหม่
            </button>
          ) : !items ? (
            <p role="status">กำลังโหลด…</p>
          ) : !items.length ? (
            <p>ยังไม่มีโครงการที่เปิดทั้งสองฟีเจอร์</p>
          ) : (
            items.map((row) => (
              <div class="th-card" key={row.zone}>
                <div class="th-bar">
                  <b>
                    {row.name} · {row.zone}
                  </b>
                  {row.zone !== view.zone ? (
                    <button type="button" class="th-btn" onClick={() => switchTo(row.zone)}>
                      ดูโครงการ
                    </button>
                  ) : (
                    <small>ห้องนี้</small>
                  )}
                </div>
                <div class="th-row">
                  <span>งานเปิด {row.open}</span>
                  <span>ของฉัน {row.mine}</span>
                  <span class={row.late ? 'th-danger' : ''}>เกินกำหนด {row.late}</span>
                  <span>ติดปัญหา {row.blocked}</span>
                  <span class="th-good">เสร็จใน 7 วัน {row.completed}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </details>
  );
}
