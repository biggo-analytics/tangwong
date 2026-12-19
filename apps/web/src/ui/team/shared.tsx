import { bangkokClock, dayKey, thaiDay } from '@tangwong/meeting';
import type { TeamAction, TeamFeature, TeamTask, TeamView } from '@tangwong/protocol/team';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

export type Screen = TeamFeature | 'settings';
export type Panel = {
  view: TeamView;
  uid: string;
  today: string;
  send: (action: TeamAction) => Promise<boolean>;
  open: (screen: Screen) => void;
};
export const statuses = {
  planned: 'วางแผน',
  working: 'กำลังทำ',
  review: 'รอตรวจ',
  blocked: 'ติดปัญหา',
  done: 'เสร็จแล้ว',
} as const;
export const when = (at: number) => `${thaiDay(dayKey(at))} · ${bangkokClock(at)} น.`;
export const person = (view: TeamView, uid: string) => view.people.find((p) => p.uid === uid)?.name ?? 'อดีตสมาชิก';
export const late = (t: TeamTask, today: string) => !!t.due && t.due < today && t.status !== 'done';

export function External({ url, children }: { url: string; children?: ComponentChildren }) {
  try {
    const target = new URL(url);
    if (target.protocol === 'https:' && !target.username && !target.password)
      return (
        <a href={target.href} target="_blank" rel="noreferrer noopener">
          {children ?? target.hostname} ↗
        </a>
      );
  } catch {
    // A malformed or old link should never prevent opening the rest of the room.
  }
  return <span class="th-muted">ลิงก์ไม่ถูกต้อง</span>;
}

export function People({ view, value, set }: { view: TeamView; value: string; set: (uid: string) => void }) {
  return (
    <label class="th-field">
      ผู้รับผิดชอบ
      <select value={value} onChange={(e) => set(e.currentTarget.value)} required>
        <option value="">เลือกสมาชิก</option>
        {view.people.map((p) => (
          <option key={p.uid} value={p.uid}>
            {p.name}
            {view.people.some((q) => q.name === p.name && q.uid !== p.uid) ? ` · ${p.uid.slice(-5)}` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A dropped card opens the same confirmation form as its keyboard/touch move control. */
export function Column({
  title,
  count,
  state,
  drop,
  children,
}: {
  title: string;
  count: number;
  state?: string;
  drop?: (id: string) => void;
  children: ComponentChildren;
}) {
  const [over, setOver] = useState(false);
  return (
    <section
      aria-label={title}
      class="th-column th-stack"
      data-state={state}
      data-over={over}
      onDragOver={(e) => {
        if (!drop || !e.dataTransfer?.types.includes('application/x-team-card')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer?.getData('application/x-team-card');
        if (id) drop?.(id);
      }}
    >
      <div class="th-bar">
        <h3>{title}</h3>
        <span class="th-badge">{count}</span>
      </div>
      {!count && <small>ยังไม่มีงาน</small>}
      {children}
    </section>
  );
}

export function drag(id: string, enabled: boolean) {
  return enabled
    ? {
        draggable: true,
        onDragStart: (e: DragEvent) => e.dataTransfer?.setData('application/x-team-card', id),
      }
    : {};
}
