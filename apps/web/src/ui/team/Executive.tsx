import { dayKey, thaiDay } from '@tangwong/meeting';
import type { ExecutiveRow } from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { type PortfolioProps, usePortfolio } from './Portfolio';
import './executive.css';

function duration(ms: number): string {
  if (ms < 60_000) return 'น้อยกว่า 1 นาที';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชม. ${minutes % 60} นาที`;
  return `${Math.floor(hours / 24)} วัน ${hours % 24} ชม.`;
}

function ratio(due: number, onTime: number) {
  return due ? `${Math.round((100 * onTime) / due)}% (${onTime}/${due})` : 'ไม่มีงานระบุวันส่ง';
}

function trend(row: ExecutiveRow) {
  const diff = row.delivered[3] - row.delivered[2];
  return diff ? `${diff > 0 ? 'เพิ่ม' : 'ลด'} ${Math.abs(diff)} งาน` : 'เท่าเดิม';
}

function totals(items: ExecutiveRow[]) {
  const total = { ...items[0]!, delivered: [...items[0]!.delivered] as ExecutiveRow['delivered'] };
  for (const row of items.slice(1)) {
    for (const key of [
      'open',
      'late',
      'review',
      'blocked',
      'timedBlocked',
      'blockedMs',
      'due',
      'onTime',
      'cycleMs',
      'timedDeliveries',
    ] as const) {
      total[key] += row[key];
    }
    total.longestMs = Math.max(total.longestMs, row.longestMs);
    for (const i of [0, 1, 2, 3] as const) total.delivered[i] += row.delivered[i];
  }
  return total;
}

function Deliveries({ row }: { row: ExecutiveRow }) {
  const midnight = Date.parse(`${row.today}T00:00:00+07:00`);
  const date = (offset: number) => thaiDay(dayKey(midnight - offset * 86_400_000));
  const max = Math.max(1, ...row.delivered);
  return (
    <section class="th-card">
      <h3>งานส่งมอบย้อนหลัง 28 วัน</h3>
      <div class="th-exec-chart">
        {row.delivered.map((count, i) => {
          const end = (3 - i) * 7;
          return (
            <div class="th-exec-week" key={end}>
              <span>
                {date(end + 6)} – {date(end)}
              </span>
              <span class="th-exec-track" aria-hidden="true">
                <span style={{ width: `${(100 * count) / max}%` }} />
              </span>
              <b>{count} งาน</b>
            </div>
          );
        })}
      </div>
      <p>7 วันล่าสุด {trend(row)} เมื่อเทียบกับ 7 วันก่อนหน้า</p>
      <small>นับงานที่ยังอยู่ในสถานะเสร็จแล้วตามวันที่ปิดล่าสุด รวมวันนี้ตามเวลาไทย</small>
    </section>
  );
}

const filters = { all: 'ทั้งหมด', late: 'เกินกำหนด', blocked: 'ติดปัญหา', review: 'รอตรวจ' } as const;
type Filter = keyof typeof filters;

function Projects({
  items,
  view,
  switchTo,
  filter,
  setFilter,
}: Pick<PortfolioProps, 'view' | 'switchTo'> & {
  items: ExecutiveRow[];
  filter: Filter;
  setFilter: (value: Filter) => void;
}) {
  const visible = items.filter((row) => filter === 'all' || row[filter] > 0);
  return (
    <section class="th-stack">
      <div class="th-bar">
        <h3>
          รายโครงการ · {visible.length} จาก {items.length}
        </h3>
        <label class="th-row">
          แสดงโครงการ
          <select value={filter} onChange={(event) => setFilter(event.currentTarget.value as Filter)}>
            {Object.entries(filters).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>เรียงจากงานเกินกำหนดและงานติดปัญหามากที่สุด ตัวกรองมีผลเฉพาะรายการด้านล่าง</small>
      {!visible.length && <p role="status">ไม่มีโครงการตรงกับตัวกรอง</p>}
      {visible.map((row) => (
        <article class="th-card" key={row.zone}>
          <div class="th-bar">
            <h4>
              {row.name} · {row.zone}
            </h4>
            {row.zone === view.zone ? (
              <small>ห้องนี้</small>
            ) : (
              <button
                type="button"
                class="th-btn"
                onClick={() => switchTo(row.zone)}
                aria-label={`ดูโครงการ ${row.name} · ${row.zone}`}
              >
                ดูโครงการ
              </button>
            )}
          </div>
          <div class="th-row">
            <span>เปิดอยู่ {row.open}</span>
            <span>รอตรวจ {row.review}</span>
            <span class={row.late ? 'th-danger' : ''}>เกินกำหนด {row.late}</span>
            <span class="th-badge" data-state={row.blocked ? 'blocked' : undefined}>
              ติดปัญหา {row.blocked}
            </span>
            {row.blocked > 0 && <span>นานที่สุด {row.timedBlocked ? duration(row.longestMs) : 'ไม่ทราบเวลาเริ่ม'}</span>}
          </div>
          <p>
            ส่งมอบ 7 วันล่าสุด <b>{row.delivered[3]} งาน</b> · {trend(row)} จากช่วงก่อน
          </p>
          <small>
            ส่งตรงเวลาใน 28 วัน · {ratio(row.due, row.onTime)}{' '}
            {row.blockedMs > 0 && ` · เวลาติดปัญหาสะสม ${duration(row.blockedMs)}`}
          </small>
        </article>
      ))}
    </section>
  );
}

export function Executive({ house, view, switchTo }: PortfolioProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const allowed = view.admin && view.enabled.includes('executive') && view.enabled.includes('work');
  const { items, error, reload } = usePortfolio(house, view, allowed, 'team-executive');
  if (!allowed) return null;
  if (error)
    return (
      <div class="th-card">
        <p role="alert">โหลดภาพรวมไม่ได้ กรุณาตรวจสอบสิทธิ์แล้วลองอีกครั้ง</p>
        <button type="button" class="th-btn" onClick={reload}>
          โหลดใหม่
        </button>
      </div>
    );
  if (!items) return <p role="status">กำลังโหลดโครงการ…</p>;
  if (!items.length) return <p class="th-card">ยังไม่มีโครงการที่คุณดูแลและเปิดทั้งงานของฉันกับภาพรวมผู้บริหาร</p>;
  const row = totals(items);
  const deliveries = row.delivered.reduce((sum, n) => sum + n, 0);
  return (
    <div class="th-stack">
      <div class="th-bar">
        <h3>
          {items.length} โครงการที่คุณดูแล · {thaiDay(row.today)}
        </h3>
        <button type="button" class="th-btn" onClick={reload}>
          อัปเดตภาพรวม
        </button>
      </div>
      <small>เฉพาะห้องที่เปิดทั้งงานของฉันและภาพรวมผู้บริหาร งานเปิดหนึ่งงานอาจอยู่ในหลายยอด</small>
      <div class="th-metrics">
        <div>
          <b>{row.open}</b>งานเปิด
        </div>
        <div>
          <b>{row.review}</b>รอตรวจ
        </div>
        <div>
          <b class={row.late ? 'th-danger' : ''}>{row.late}</b>เกินกำหนด
        </div>
        <div>
          <b class={row.blocked ? 'th-danger' : ''}>{row.blocked}</b>ติดปัญหา
        </div>
        <div>
          <b class="th-good">{row.delivered[3]}</b>เสร็จใน 7 วัน
        </div>
      </div>
      <Deliveries row={row} />
      <div class="th-grid">
        <section class="th-card">
          <h3>ส่งมอบ {deliveries} งานใน 28 วัน</h3>
          <p>
            ตรงเวลา · <b>{ratio(row.due, row.onTime)}</b>
          </p>
          <p>
            เริ่มถึงเสร็จเฉลี่ย · <b>{row.timedDeliveries ? duration(row.cycleMs / row.timedDeliveries) : 'ไม่มีข้อมูล'}</b>
          </p>
          <small>เฉลี่ยจาก {row.timedDeliveries} งานที่มีเวลาเริ่ม รวมเวลารอและวันหยุด</small>
        </section>
        <section class="th-card">
          <h3>เวลาติดปัญหา</h3>
          <p>
            ครั้งที่ยังค้างนานที่สุด ·{' '}
            <b>{row.timedBlocked ? duration(row.longestMs) : row.blocked ? 'ไม่ทราบเวลาเริ่ม' : 'ไม่มีงานค้าง'}</b>
          </p>
          <p>
            สะสมทุกงาน · <b>{row.blockedMs ? duration(row.blockedMs) : 'ยังไม่มีเวลาสะสม'}</b>
          </p>
          <small>
            ทราบเวลาเริ่ม {row.timedBlocked} จาก {row.blocked} งานที่ติดปัญหา ยอดสะสมรวมทุกช่วงที่บันทึกไว้ของงานที่ยังมีในระบบ
            ทั้งงานเปิดและงานที่เสร็จแล้ว
          </small>
        </section>
      </div>
      <Projects items={items} view={view} switchTo={switchTo} filter={filter} setFilter={setFilter} />
    </div>
  );
}
