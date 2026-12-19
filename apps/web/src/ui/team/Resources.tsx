import { thaiDay } from '@tangwong/meeting';
import {
  canLogTime,
  initialResources,
  MAX_BUDGET_SATANG,
  MAX_HOURLY_SATANG,
  MAX_TIME_ENTRIES,
  MAX_WEEK_MINUTES,
  projectTime,
  type ResourceAction,
  type ResourceState,
  resourceDay,
  resourceWeek,
  type TimeEntry,
  teamWorkload,
  timeCost,
} from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import { type Panel, statuses } from './shared';

type Page = Panel & {
  state: ResourceState;
  save: (a: ResourceAction) => Promise<boolean>;
  names: Map<string, string>;
  titles: Map<string, string>;
};
type Period = { week: string; current: string; select: (week: string) => void; planning: boolean };
const duration = (n: number) => (n < 60 ? `${n} นาที` : `${Math.floor(n / 60)} ชม.${n % 60 ? ` ${n % 60} นาที` : ''}`);
const money = (satang: number) =>
  `${(satang / 100).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`;
// Disambiguate people and tasks before approving costs or transferring ownership.
function labels(items: [string, string][]) {
  const counts = new Map<string, number>();
  for (const [, text] of items) counts.set(text, (counts.get(text) ?? 0) + 1);
  return new Map(items.map(([id, text]) => [id, counts.get(text)! > 1 ? `${text} · ${id.slice(-5)}` : text]));
}
const excess = (planned: number, capacity?: number) => planned - (capacity ?? planned);
const status = { approved: 'อนุมัติแล้ว', rejected: 'ส่งกลับ', pending: 'รออนุมัติ' };

function Week({ week, current, select, planning }: Period) {
  const first = planning ? current : '2000-01-03';
  const last = planning ? resourceDay(current, 84) : current;
  return (
    <div class="th-card th-tint">
      <div class="th-bar">
        <strong>
          {thaiDay(week)} – {thaiDay(resourceDay(week, 6))} · {resourceDay(week, 6).slice(0, 4)}
        </strong>
        <button class="th-btn" type="button" onClick={() => select(current)} disabled={week === current}>
          สัปดาห์นี้
        </button>
      </div>
      <div class="th-row">
        <button class="th-btn" type="button" disabled={week <= first} onClick={() => select(resourceDay(week, -7))}>
          ← ก่อนหน้า
        </button>
        <label class="th-field">
          เลือกวันในสัปดาห์
          <input
            type="date"
            value={week}
            min={first}
            max={resourceDay(last, 6)}
            onChange={(e) => {
              const day = e.currentTarget.value;
              if (day && e.currentTarget.validity.valid) select(resourceWeek(day));
            }}
          />
        </label>
        <button class="th-btn" type="button" disabled={week >= last} onClick={() => select(resourceDay(week, 7))}>
          ถัดไป →
        </button>
      </div>
    </div>
  );
}

function Amount({
  title,
  value,
  max,
  currency = false,
  onSave,
}: {
  title: string;
  value?: number;
  max: number;
  currency?: boolean;
  onSave: (amount: number) => void;
}) {
  const unit = currency ? 100 : 1;
  return (
    <form
      class="th-row"
      onSubmit={(e) => {
        e.preventDefault();
        const field = e.currentTarget.elements.namedItem('amount') as HTMLInputElement;
        const amount = Math.round(field.valueAsNumber * unit);
        if (amount >= 0 && amount <= max && amount / unit === field.valueAsNumber) onSave(amount);
      }}
    >
      <label class="th-field">
        {title}
        <input
          key={value}
          type="number"
          name="amount"
          inputMode={currency ? 'decimal' : 'numeric'}
          required
          min={0}
          step={1 / unit}
          max={max / unit}
          defaultValue={value === undefined ? '' : value / unit}
        />
      </label>
      <button class="th-btn" type="submit">
        บันทึก
      </button>
    </form>
  );
}

function Workload({ page, week, current }: { page: Page; week: string; current: string }) {
  const { state, view, uid, today, save, send } = page;
  const [filter, set] = useState('all');
  const [limit, more] = useState(12);
  const rows = teamWorkload(
    state,
    view.tasks,
    view.people.map((p) => p.uid),
    today,
    week,
  );
  const overloaded = rows.filter((r) => excess(r.planned, r.capacity) > 0);
  const missing = rows.filter((r) => r.unknown || r.capacity === undefined);
  const shown =
    filter === 'mine'
      ? rows.filter((r) => r.uid === uid)
      : filter === 'over'
        ? overloaded
        : filter === 'missing'
          ? missing
          : rows;
  const { names, titles } = page;
  return (
    <>
      <div class="th-metrics">
        <span>
          เวลาตามแผน<b>{duration(rows.reduce((n, r) => n + r.planned, 0))}</b>
        </span>
        <span>
          เกินเวลาที่มี<b>{overloaded.length} คน</b>
        </span>
        <span>
          ขาดข้อมูล<b>{missing.length} คน</b>
        </span>
      </div>
      <small>นับงานเปิดตามสัปดาห์ที่วางแผน งานค้างจะยกมาสัปดาห์นี้ ทุกคนในห้องเห็นเวลาที่จัดสรรและประมาณการ</small>
      <div class="th-row">
        {Object.entries({ all: 'ทุกคน', over: 'เกินเวลาที่มี', missing: 'ขาดข้อมูล', mine: 'ของฉัน' }).map(([key, label]) => (
          <button
            type="button"
            class="th-btn"
            aria-pressed={filter === key}
            key={key}
            onClick={() => {
              set(key);
              more(12);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {!shown.length && <p class="th-muted">ไม่มีรายการในกลุ่มนี้</p>}
      {shown.slice(0, limit).map((r) => {
        const delta = excess(r.planned, r.capacity);
        const owner = names.get(r.uid);
        const editable = view.admin || r.uid === uid;
        return (
          <article class="th-card" key={r.uid}>
            <div class="th-bar">
              <strong>
                {owner ?? 'อดีตสมาชิก'} · {r.tasks.length} งาน
              </strong>
              <span
                class="th-badge"
                data-state={delta > 0 ? 'blocked' : r.capacity === undefined || r.unknown ? undefined : 'done'}
              >
                {r.capacity === undefined
                  ? 'ยังไม่ระบุเวลาที่มี'
                  : delta > 0
                    ? `เกิน ${duration(delta)}`
                    : `เหลือ ${duration(-delta)}${r.unknown ? ' ก่อนรวมงานที่ยังไม่ประเมิน' : ''}`}
              </span>
            </div>
            <div>
              {duration(r.planned)} / {r.capacity === undefined ? 'ยังไม่ระบุ' : duration(r.capacity)}
              {r.unknown > 0 && <small> · ยังไม่ประเมิน {r.unknown} งาน</small>}
            </div>
            {r.capacity !== undefined && r.capacity > 0 && (
              <progress aria-label="สัดส่วนเวลาที่ใช้ตามแผน" max={r.capacity} value={Math.min(r.planned, r.capacity)} />
            )}
            {editable && owner && (
              <details>
                <summary>จัดสรรเวลาทำงาน</summary>
                <Amount
                  title="เวลาที่มีในสัปดาห์ที่เลือก (นาที)"
                  value={r.capacity}
                  max={MAX_WEEK_MINUTES}
                  onSave={(minutes) => void save({ kind: 'capacity', uid: r.uid, minutes, week })}
                />
              </details>
            )}
            {r.tasks.map(({ task, minutes, target }) => (
              <div class="th-stack" key={task.id}>
                <div class="th-bar">
                  <span>
                    {titles.get(task.id)} · {statuses[task.status]}
                  </span>
                  <b>{minutes ? duration(minutes) : 'ยังไม่ประเมิน'}</b>
                </div>
                {editable && (
                  <details>
                    <summary>ประมาณเวลาและเลือกสัปดาห์</summary>
                    <Estimate
                      key={minutes}
                      week={week}
                      current={current}
                      minutes={minutes}
                      save={(minutes, week) => void save({ kind: 'estimate', task: task.id, minutes, week })}
                    />
                  </details>
                )}
                {view.admin && target && (
                  <div class="th-card th-tint">
                    <span>
                      แนะนำ {names.get(target)} · มีเวลาพอตามแผน ตรวจความเหมาะสมก่อนย้ายงาน การย้ายจะล้างคำขอความช่วยเหลือเดิม
                    </span>
                    <ConfirmButton
                      key={target}
                      class="th-btn"
                      label={`ย้ายงานให้ ${names.get(target)}`}
                      confirm="ยืนยันย้ายงาน"
                      onConfirm={() => void send({ kind: 'assign', id: task.id, uid: target })}
                    />
                  </div>
                )}
              </div>
            ))}
          </article>
        );
      })}
      {shown.length > limit && (
        <button class="th-btn" type="button" onClick={() => more(limit + 12)}>
          ดูสมาชิกเพิ่ม
        </button>
      )}
    </>
  );
}

function Estimate({
  week,
  current,
  minutes,
  save,
}: {
  week: string;
  current: string;
  minutes: number;
  save: (minutes: number, week: string) => void;
}) {
  const [selected, set] = useState(week);
  return (
    <div class="th-stack">
      <label class="th-field">
        สัปดาห์ที่ทำงาน
        <select value={selected} onChange={(e) => set(e.currentTarget.value)}>
          {Array.from({ length: 13 }, (_, i) => resourceDay(current, i * 7)).map((w) => (
            <option key={w} value={w}>
              {thaiDay(w)} – {thaiDay(resourceDay(w, 6))}
            </option>
          ))}
        </select>
      </label>
      <Amount
        title="เวลาที่ต้องใช้ (นาที) · ใส่ 0 เพื่อล้างแผน"
        value={minutes || undefined}
        max={MAX_WEEK_MINUTES}
        onSave={(amount) => save(amount, selected)}
      />
    </div>
  );
}

function Costs({ state, view, save, names }: Page) {
  const totals = projectTime(state.entries);
  const [selected, set] = useState('');
  const target = view.people.find((p) => p.uid === selected) ?? view.people[0];
  const rate = state.rates.find((r) => r.uid === target?.uid)?.satang;
  const balance = state.budget === undefined ? undefined : state.budget - totals.cost;
  return (
    <section class="th-card">
      <div class="th-bar">
        <h3>ต้นทุนแรงงานทั้งโครงการ</h3>
        <span class="th-badge">เฉพาะผู้ดูแล</span>
      </div>
      <strong>
        {money(totals.cost)} · อนุมัติแล้ว {duration(totals.approved)}
      </strong>
      {balance !== undefined && (
        <span class={balance < 0 ? 'th-danger' : 'th-good'}>
          {balance < 0 ? 'เกินงบ' : 'คงเหลือ'} {money(Math.abs(balance))} จากงบ {money(state.budget!)}
        </span>
      )}
      {state.budget !== undefined && state.budget > 0 && (
        <progress aria-label="สัดส่วนงบที่ใช้ไป" max={state.budget} value={Math.min(totals.cost, state.budget)} />
      )}
      <details>
        <summary>ตั้งงบและอัตราต้นทุน</summary>
        <div class="th-stack">
          <Amount
            title="งบแรงงาน (บาท)"
            currency
            max={MAX_BUDGET_SATANG}
            value={state.budget}
            onSave={(satang) => void save({ kind: 'budget', satang })}
          />
          <label class="th-field">
            สมาชิก
            <select value={target?.uid} onChange={(e) => set(e.currentTarget.value)}>
              {view.people.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {names.get(p.uid)}
                </option>
              ))}
            </select>
          </label>
          {target && (
            <Amount
              key={target.uid}
              title="ต้นทุนต่อชั่วโมง (บาท)"
              currency
              max={MAX_HOURLY_SATANG}
              value={rate}
              onSave={(satang) => void save({ kind: 'rate', uid: target.uid, satang })}
            />
          )}
          <small>ใช้อัตรา ณ วันอนุมัติ การเปลี่ยนอัตรามีผลต่อรายการที่อนุมัติภายหลังเท่านั้น</small>
        </div>
      </details>
    </section>
  );
}

function LogTime({ page, week }: { page: Page; week: string }) {
  const { view, uid, today, state, save } = page;
  const mine = view.tasks.filter((t) => canLogTime(t, uid, view.enabled));
  const [task, choose] = useState('');
  const [day, date] = useState(week === resourceWeek(today) ? today : week);
  const existing = state.entries.find((e) => e.uid === uid && e.task === task && e.day === day);
  const locked = existing?.status === 'approved';
  if (!mine.length) return <p class="th-muted">บันทึกเวลาได้เมื่องานอยู่ในความรับผิดชอบของคุณหรือคุณรับช่วยงานแล้ว</p>;
  return (
    <form
      class="th-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (locked || !mine.some((t) => t.id === task)) return;
        const fields = new FormData(e.currentTarget);
        void save({
          kind: 'log',
          task,
          day,
          minutes: Number(fields.get('minutes')),
          note: String(fields.get('note') ?? '').trim(),
        });
      }}
    >
      <h3>บันทึกเวลาของฉัน</h3>
      <label class="th-field">
        งาน
        <select value={task} required onChange={(e) => choose(e.currentTarget.value)}>
          <option value="">เลือกงาน</option>
          {mine.map((t) => (
            <option key={t.id} value={t.id}>
              {page.titles.get(t.id)} · {statuses[t.status]}
            </option>
          ))}
        </select>
      </label>
      <div class="th-row">
        <label class="th-field">
          วันที่ทำงาน
          <input
            type="date"
            required
            value={day}
            min={week}
            max={resourceWeek(today) === week ? today : resourceDay(week, 6)}
            onChange={(e) => date(e.currentTarget.value)}
          />
        </label>
        <label class="th-field">
          เวลารวม (นาที)
          <input
            key={`${task}.${day}.${existing?.updated}`}
            name="minutes"
            type="number"
            min="1"
            max="1440"
            required
            disabled={locked}
            defaultValue={existing?.minutes ?? ''}
          />
        </label>
      </div>
      <label class="th-field">
        รายละเอียดสั้น ๆ (ถ้ามี)
        <input
          key={`${task}.${day}.${existing?.updated}`}
          name="note"
          maxLength={100}
          disabled={locked}
          defaultValue={existing?.note ?? ''}
          placeholder="หลีกเลี่ยงข้อมูลส่วนบุคคลและข้อมูลลับ"
        />
      </label>
      <small>เฉพาะคุณและผู้ดูแลเห็นรายการนี้ หนึ่งรายการต่อวันต่องาน ผู้ดูแลคนอื่นเป็นผู้อนุมัติ</small>
      <button class="th-btn th-primary" disabled={locked || !task} type="submit">
        {locked ? 'อนุมัติแล้ว แก้ไขไม่ได้' : existing ? 'ส่งยอดใหม่แทนรายการเดิม' : 'ส่งเวลาให้ตรวจ'}
      </button>
    </form>
  );
}

function Entry({ page, entry, title }: { page: Page; entry: TimeEntry; title?: string }) {
  const { uid, view, save, state } = page;
  const { task, day, minutes, uid: author, status: key } = entry;
  const rate = state.rates.find((r) => r.uid === author)?.satang;
  const other = view.admin && author !== uid;
  return (
    <article class="th-card">
      <div class="th-bar">
        <strong>{title ?? 'งานที่ลบแล้ว'}</strong>
        <span class="th-badge" data-state={key === 'approved' ? 'done' : key === 'rejected' ? 'blocked' : undefined}>
          {status[key]}
        </span>
      </div>
      <div>
        {page.names.get(author) ?? 'อดีตสมาชิก'} · {day} · {duration(minutes)}
      </div>
      {entry.note && <span>{entry.note}</span>}
      {entry.reviewer && <small>ตรวจโดย {page.names.get(entry.reviewer) ?? 'อดีตสมาชิก'}</small>}
      {view.admin && entry.approvedRate !== undefined && (
        <span>
          ต้นทุน {money(timeCost(minutes, entry.approvedRate))} · {money(entry.approvedRate)}/ชม.
        </span>
      )}
      {other && key === 'pending' && (
        <>
          <small>
            {!title
              ? 'งานนี้ถูกลบแล้ว ส่งคืนให้เจ้าของตรวจสอบ'
              : rate === undefined
                ? 'ตั้งอัตราต้นทุนของสมาชิกก่อนอนุมัติ'
                : `หากอนุมัติจะเพิ่มต้นทุน ${money(timeCost(minutes, rate))}`}
          </small>
          <div class="th-row">
            <ConfirmButton
              key={rate}
              class="th-btn th-primary"
              label="อนุมัติ"
              confirm="ยืนยันอนุมัติ"
              disabled={!title || rate === undefined}
              onConfirm={() => void save({ kind: 'review', uid: author, task, day, approve: true })}
            />
            <ConfirmButton
              class="th-btn"
              label="ส่งกลับ"
              confirm="ยืนยันส่งกลับ"
              onConfirm={() => void save({ kind: 'review', uid: author, task, day, approve: false })}
            />
          </div>
        </>
      )}
      {author === uid && key !== 'approved' && (
        <ConfirmButton
          class="th-btn"
          label="ถอนรายการ"
          confirm="ยืนยันถอนรายการ"
          onConfirm={() => void save({ kind: 'withdraw', task, day })}
        />
      )}
      {other && (
        <details>
          <summary>จัดการประวัติ</summary>
          <div class="th-stack">
            <small>ลบถาวรและหักยอดที่เคยอนุมัติออกจากต้นทุนรวม</small>
            <ConfirmButton
              class="th-btn th-danger"
              label="ลบประวัติ"
              confirm="ยืนยันลบถาวร"
              onConfirm={() => void save({ kind: 'remove', uid: author, task, day })}
            />
          </div>
        </details>
      )}
    </article>
  );
}

function Timesheet({ page, week }: { page: Page; week: string }) {
  const { view, state, uid } = page;
  const [filter, set] = useState('week');
  const [limit, more] = useState(12);
  const end = resourceDay(week, 6);
  const weekly = state.entries.filter((e) => e.day >= week && e.day <= end);
  const totals = projectTime(weekly);
  const { titles } = page;
  const pending = state.entries.filter((e) => e.status === 'pending' && e.uid !== uid);
  const rows = (filter === 'pending' ? pending : filter === 'all' ? state.entries : weekly)
    .slice()
    .sort((a, b) => b.updated - a.updated);
  return (
    <>
      <h3>{view.admin ? 'ภาพรวมทีมในสัปดาห์ที่เลือก' : 'เวลาของฉันในสัปดาห์ที่เลือก'}</h3>
      <div class="th-metrics">
        <span>
          อนุมัติแล้ว<b>{duration(totals.approved)}</b>
        </span>
        <span>
          รออนุมัติ<b>{duration(totals.pending)}</b>
        </span>
        {view.admin && (
          <span>
            ต้นทุนสัปดาห์ที่เลือก<b>{money(totals.cost)}</b>
          </span>
        )}
      </div>
      {view.admin && <Costs {...page} />}
      <LogTime page={page} week={week} />
      <div class="th-bar">
        <h3>ประวัติการบันทึกเวลา</h3>
        {view.admin && (
          <small>
            {state.entries.length} / {MAX_TIME_ENTRIES} รายการ
          </small>
        )}
      </div>
      <div class="th-row">
        {Object.entries({
          week: 'สัปดาห์ที่เลือก',
          all: 'ทุกสัปดาห์',
          ...(view.admin ? { pending: `รอฉันตรวจทั้งหมด · ${pending.length}` } : {}),
        }).map(([key, text]) => (
          <button
            key={key}
            type="button"
            class="th-btn"
            aria-pressed={filter === key}
            onClick={() => {
              set(key);
              more(12);
            }}
          >
            {text}
          </button>
        ))}
      </div>
      {!rows.length && <p class="th-muted">ยังไม่มีรายการในช่วงนี้</p>}
      {rows.slice(0, limit).map((entry) => (
        <Entry
          key={`${entry.uid}.${entry.task}.${entry.day}.${entry.updated}`}
          entry={entry}
          page={page}
          title={titles.get(entry.task)}
        />
      ))}
      {rows.length > limit && (
        <button type="button" class="th-btn" onClick={() => more(limit + 12)}>
          ดูประวัติเพิ่ม
        </button>
      )}
    </>
  );
}

export function Resources(props: Panel & { feature: 'workload' | 'timesheet' }) {
  const { view, feature, today, send } = props;
  const [selected, select] = useState('');
  if (!view.enabled.includes('work') || !view.enabled.includes(feature))
    return <p class="th-muted">กรุณาเปิดงานของฉันและฟีเจอร์นี้ในการตั้งค่าห้อง</p>;
  const planning = feature === 'workload';
  const current = resourceWeek(today);
  const week = !selected || (planning ? selected < current : selected > current) ? current : selected;
  const save = (action: ResourceAction) => send({ kind: 'resource', action });
  const resources = view.resources ?? initialResources();
  const state = view.admin
    ? resources
    : { ...resources, entries: resources.entries.filter((e) => e.uid === props.uid) };
  const names = labels(view.people.map((p) => [p.uid, p.name]));
  const titles = labels(view.tasks.map((t) => [t.id, t.title]));
  const page = { ...props, state, save, names, titles };
  const key = `${view.zone}.${props.uid}.${view.admin}.${week}`;
  return (
    <div class="th-stack">
      <Week planning={planning} week={week} current={current} select={select} />
      {planning ? (
        <Workload key={key} page={page} week={week} current={current} />
      ) : (
        <Timesheet key={key} week={week} page={page} />
      )}
    </div>
  );
}
