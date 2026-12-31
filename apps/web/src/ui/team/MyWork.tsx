import { type Item, thaiDay, type WorkItem } from '@tangwong/meeting';
import type { WorkInbox } from '@tangwong/protocol/team';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { watchWork } from '../../lib/work-read';
import { statusName } from '../../lib/work-summary';
import { statuses } from './shared';
import { orderWork, type Source } from './work-order';
import './my-work.css';

export type InboxLinks = {
  meetings: { zone: string; name: string; item: Item }[];
  openTab?: (tab: string) => void;
  openCard?: (board: number, card: number) => void;
};
type Props = InboxLinks & {
  house: HouseSession;
  daily: WorkItem[];
  today: string;
  openDaily: (id: string) => void;
};
const labels = { board: 'บอร์ด', project: 'โครงการ', daily: 'รายวัน', meeting: 'ประชุม' };
type Row = {
  key: string;
  source: Source;
  title: string;
  detail: string;
  due: string;
  blocked?: boolean;
  open: () => void;
};
const filters = ['ทุกงาน', 'เกินกำหนด', 'วันนี้', 'ติดปัญหา'];

export function MyWork({ house, daily, today, meetings, openCard, openTab, openDaily }: Props) {
  const [inbox, set] = useState<WorkInbox>();
  const [failed, fail] = useState(false);
  const [revision, reload] = useState(0);
  const [filter, select] = useState(0);
  const [source, choose] = useState<Source | ''>('');
  const [query, search] = useState('');
  const [limit, more] = useState(8);
  useEffect(
    () =>
      watchWork(house, 'my-work', (data, error) => {
        set(data);
        fail(!!error);
      }),
    [house, revision],
  );
  const rows: Row[] = [];
  for (const row of inbox?.cards ?? [])
    rows.push({
      key: `b:${row.card}:${row.item}`,
      source: 'board',
      title: row.title,
      due: row.due,
      detail: `${row.name}${row.item ? ' · เช็กลิสต์' : ''}`,
      open: () => openCard?.(row.board, row.card),
    });
  for (const row of inbox?.projects ?? [])
    rows.push({
      key: `p:${row.zone}:${row.id}`,
      source: 'project',
      title: row.title,
      due: row.due,
      blocked: row.status === 'blocked',
      detail: `${row.name} · ${statuses[row.status]}`,
      open: () => openTab?.(`team:${row.zone}:${row.id}`),
    });
  for (const row of daily)
    rows.push({
      key: `d:${row.id}`,
      source: 'daily',
      title: row.title,
      due: row.due,
      blocked: row.status === 'blocked',
      detail: `${row.owner.name} · ${statusName[row.status]}`,
      open: () => openDaily(row.id),
    });
  for (const { zone, name, item } of meetings)
    rows.push({
      key: `m:${zone}:${item.id}`,
      source: 'meeting',
      title: item.text,
      due: item.due ?? '',
      detail: name,
      open: () => document.getElementById(`assigned-${zone}-${item.id}`)?.focus(),
    });
  const { shown, counts } = orderWork(rows, today, source, filter, query);
  const late = (r: Row) => !!r.due && r.due < today;
  return (
    <section class="wi" aria-label="รวมงานที่ยังเปิด">
      <div class="wi-bar">
        <h3>งานที่ยังเปิด</h3>
        <button
          type="button"
          class="btn xs"
          disabled={house.status.value !== 'open'}
          onClick={() => reload(revision + 1)}
        >
          โหลดงานใหม่
        </button>
      </div>
      <div class="wi-bar">
        <input
          type="search"
          aria-label="ค้นงานทุกแหล่ง"
          placeholder="ค้นงาน บอร์ด หรือโครงการ"
          value={query}
          onInput={(e) => {
            search(e.currentTarget.value);
            more(8);
          }}
        />
        <select
          aria-label="แหล่งงาน"
          value={source}
          onChange={(e) => {
            choose(e.currentTarget.value as Source | '');
            more(8);
          }}
        >
          <option value="">ทุกแหล่ง</option>
          {Object.entries(labels).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div class="wi-bar">
        {filters.map((label, id) => (
          <button
            key={label}
            type="button"
            class="btn xs"
            aria-pressed={id === filter}
            onClick={() => {
              select(id);
              more(8);
            }}
          >
            {label} · {counts[id]}
          </button>
        ))}
      </div>
      {!inbox && (
        <small role="status">
          {failed || house.status.value !== 'open'
            ? 'ยังโหลดงานจากบอร์ดและโครงการไม่ได้ ลองโหลดงานใหม่'
            : 'กำลังโหลดงานจากบอร์ดและโครงการ…'}
        </small>
      )}
      {inbox?.truncated && <small>แสดงงานบอร์ดและโครงการอย่างละไม่เกิน 250 งาน เรียงตามวันส่ง ดูงานอื่นได้ที่ต้นทาง</small>}
      {!shown.length && inbox && <p>ไม่พบงานที่ตรงกับตัวกรอง</p>}
      {shown.slice(0, limit).map((row) => (
        <button key={row.key} type="button" class="wi-row" onClick={row.open}>
          <span>
            <b>{row.title}</b>
            <small>
              {labels[row.source]} · {row.detail}
            </small>
          </span>
          <span data-late={late(row)}>
            {row.due ? (row.due === today ? 'วันนี้' : `${late(row) ? 'เลยกำหนด · ' : ''}${thaiDay(row.due)}`) : 'ไม่ระบุวัน'}{' '}
            ›
          </span>
        </button>
      ))}
      {shown.length > limit && (
        <button type="button" class="btn sm" onClick={() => more(limit + 20)}>
          ดูเพิ่ม · เหลือ {shown.length - limit} งาน
        </button>
      )}
    </section>
  );
}
