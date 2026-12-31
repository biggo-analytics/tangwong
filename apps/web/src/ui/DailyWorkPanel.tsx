import '../styles/daily-work.css';
import { dayKey, thaiDay, type WorkChange, type WorkEvent, type WorkItem, type WorkPerson } from '@tangwong/meeting';
import { roomZone, type WorkAction } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import type { LocalMedia } from '../lib/media';
import { toast } from '../lib/store';
import {
  dueLabel,
  eventLine,
  incidentDraft,
  pendingEvening,
  statusName,
  when,
  workBrief,
  workQuery,
} from '../lib/work-summary';
import { ConfirmButton } from './common';
import type { InboxLinks } from './team/MyWork';
import { VoiceDraft } from './VoiceDraft';

const MyWork = lazyOf(() => import('./team/MyWork').then((m) => m.MyWork));

type Common = { house: HouseSession; members: WorkPerson[]; media?: LocalMedia };
export type DailyWorkProps = Common & {
  zone?: string;
  draft?: { title: string; blocker: string };
  requests?: boolean;
  inbox?: InboxLinks;
};
export type LinkProps = { house: HouseSession; id: string };
const offline = 'ยังยืนยันผลไม่ได้ เช็กการเชื่อมต่อแล้วโหลดใหม่';
const ask = (house: HouseSession, action: WorkAction) => house.ask<'work'>({ t: 'work', action });
const ownWork = (i: WorkItem, uid: string) =>
  [i.owner.uid, i.target?.uid, i.helper?.uid, i.handoff?.target.uid].includes(uid);
const label = (i: WorkItem) =>
  [i.title, i.owner.name, dueLabel(i), statusName[i.status], i.result, i.remaining, i.blocker]
    .filter(Boolean)
    .join(' · ');

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('คัดลอกแล้ว');
  } catch {
    toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วคัดลอกเอง');
  }
}

// Only mounted, visible views subscribe. House sockets deliver replies and invalidations in order.
function useItems(house: HouseSession, selection?: string) {
  const [items, setItems] = useState<WorkItem[]>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const connected = house.status.value === 'open';
  useEffect(() => {
    if (!connected) return;
    let active = true;
    let dirty = false;
    const refresh = async (id?: string) => {
      if (selection && id && selection !== id) return;
      if (document.hidden) {
        dirty = true;
        return;
      }
      const key = selection ?? id;
      const result = await ask(house, key ? { kind: 'get', id: key } : { kind: 'list' });
      if (!active) return;
      const latest = result?.items;
      if (!latest) return setError(result?.error ?? offline);
      if (!id || selection) setError('');
      if (!id || selection) setItems(latest);
      else
        setItems((old) => {
          if (!old) return old;
          let closed = 0;
          // Match the server's active-first view and cap closed cards even after days of live edits.
          const next = [...latest, ...old.filter((i) => i.id !== id)].filter((i) => !i.closedAt || ++closed <= 100);
          return next.sort((a, b) => Number(!!a.closedAt) - Number(!!b.closedAt));
        });
    };
    const resume = () => {
      if (!document.hidden && dirty) {
        dirty = false;
        void refresh();
      }
    };
    house.workChanges.add(refresh);
    document.addEventListener('visibilitychange', resume);
    void refresh();
    return () => {
      active = false;
      house.workChanges.delete(refresh);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [house, connected, attempt, selection]);
  return { items, error: connected ? error : 'กำลังเชื่อมต่อใหม่', retry: () => retry((n) => n + 1) };
}

function Linked({ house, id }: LinkProps) {
  const { items, error } = useItems(house, id);
  return <p>{error || (items ? (items[0] ? label(items[0]) : 'ไม่พบงานนี้แล้ว') : 'กำลังโหลด…')}</p>;
}

export function WorkLink({ house, id }: LinkProps) {
  const [show, set] = useState(false);
  return (
    <>
      <button type="button" class="btn xs" aria-expanded={show} onClick={() => set(!show)}>
        ดูสถานะงาน
      </button>
      {show && <Linked house={house} id={id} />}
    </>
  );
}

function useSave(house: HouseSession) {
  const [error, setError] = useState('');
  const [waiting, set] = useState(false);
  const lock = useRef(false);
  async function save(action: WorkChange, done: () => void) {
    if (lock.current) return;
    lock.current = true;
    set(true);
    setError('');
    const result = await ask(house, action);
    lock.current = false;
    set(false);
    if (!result || result.error) return setError(result?.error ?? offline);
    done();
  }
  return { save, busy: waiting || house.status.value !== 'open', error };
}

function Text({
  name,
  value,
  set,
  required = false,
}: {
  name: string;
  value: string;
  set: (v: string) => void;
  required?: boolean;
}) {
  return (
    <label>
      {name}
      <textarea
        rows={2}
        required={required}
        maxLength={300}
        value={value}
        onInput={(e) => set(e.currentTarget.value)}
      />
    </label>
  );
}
function Due({
  value,
  set,
  time,
  setTime,
}: {
  value: string;
  set: (value: string) => void;
  time: string;
  setTime: (time: string) => void;
}) {
  return (
    <div class="dw-line">
      <label>
        กำหนดส่ง
        <input
          type="date"
          max="9999-12-31"
          value={value}
          onInput={(e) => {
            set(e.currentTarget.value);
            if (!e.currentTarget.value) setTime('');
          }}
        />
      </label>
      {value && (
        <label>
          เวลาส่ง (เวลาไทย)
          <input type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
        </label>
      )}
    </div>
  );
}

function Create({
  house,
  zone,
  draft,
  incident,
  close,
  media,
}: DailyWorkProps & { zone: string; incident: boolean; close: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [dueTime, setTime] = useState('');
  const [blocker, setBlocker] = useState('');
  const { save, busy, error } = useSave(house);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || title.length > 140) return toast('ระบุชื่องานไม่เกิน 140 ตัวอักษร');
        void save({ kind: 'create', id, zone, title, due, dueTime, blocker, incident }, close);
      }}
    >
      <b>{incident ? 'แจ้งเหตุขัดข้อง' : 'ยืนยันงานของฉัน'}</b>
      {draft?.title && !incident && (
        <button
          type="button"
          class="btn sm"
          onClick={() => {
            setTitle(draft.title.replace(/\s+/g, ' ').trim());
            setBlocker(draft.blocker);
          }}
        >
          ใช้ข้อความจาก “วันนี้จะทำอะไร”
        </button>
      )}
      {media && (
        <VoiceDraft
          media={media}
          insertLabel={incident ? 'ใส่ชื่อเหตุ' : 'ใส่ชื่องาน'}
          onInsert={(text) => {
            const next = [title, text].join(' ').replace(/\s+/g, ' ').trim();
            if (next.length > 140) return false;
            setTitle(next);
            return true;
          }}
        />
      )}
      <label>
        {incident ? 'ชื่อเหตุขัดข้อง' : 'งานที่รับผิดชอบ'}
        <input type="text" required maxLength={140} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
      </label>
      {title.length > 140 && <small role="alert">ย่อให้เหลือ 140 ตัวอักษรก่อนบันทึก</small>}
      {!incident && <Due value={due} set={setDue} time={dueTime} setTime={setTime} />}
      <Text name={incident ? 'อาการและผลกระทบ' : 'อุปสรรคตอนเริ่ม'} value={blocker} set={setBlocker} required={incident} />
      <small>เมื่อยืนยัน ทุกคนในบ้านจะเห็นงานและประวัติ</small>
      {error && <span role="alert">{error}</span>}
      <div class="dw-line">
        <button
          class="btn sm primary"
          type="submit"
          disabled={busy || !title.trim() || title.length > 140 || (incident && !blocker.trim())}
        >
          {incident ? 'เปิดเหตุ' : 'ยืนยันแผนเช้า'}
        </button>
        <button type="button" class="btn sm" disabled={busy} onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

type Mode = 'report' | 'ask' | 'handoff';
function Edit({
  item,
  mode,
  close,
  house,
  members,
  media,
}: Common & { item: WorkItem; mode: Mode; close: () => void }) {
  const [base] = useState(item);
  const [status, setStatus] = useState<'working' | 'blocked' | 'done'>(
    base.status === 'blocked' ? 'blocked' : 'working',
  );
  const [result, setResult] = useState(base.incident ? '' : base.result);
  const [remaining, setRemaining] = useState(base.remaining);
  const [blocker, setBlocker] = useState(base.blocker);
  const [due, setDue] = useState(base.due);
  const [dueTime, setTime] = useState(base.dueTime ?? '');
  const [person, setPerson] = useState('');
  const [note, setNote] = useState(mode === 'ask' ? base.blocker : '');
  const { save, error, busy } = useSave(house);
  const report = mode === 'report';
  const sending = mode === 'handoff';
  const incident = !!base.incident;
  const changed = base.revision !== item.revision;
  const done = status === 'done';
  const invalid = report
    ? ((done || incident) && !result.trim()) ||
      (!done && !remaining.trim()) ||
      (status === 'blocked' && !blocker.trim())
    : !note.trim() || (sending && !person);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (changed || invalid) return;
        const ref = { id: base.id, revision: base.revision };
        const action: WorkChange = report
          ? { kind: 'report', ...ref, status, result, remaining, blocker, due, dueTime }
          : sending
            ? { kind: 'handoff', ...ref, target: person, note }
            : { kind: 'ask', ...ref, help: note, ...(person ? { target: person } : {}) };
        void save(action, close);
      }}
    >
      {house.viewOf(item.zone)?.lineReview && (
        <small>ผู้เริ่ม Daily อาจรวมงานนี้และข้อมูลส่งต่อในสรุปที่ตรวจแล้วส่งไปยังกลุ่ม LINE ของบ้าน</small>
      )}
      {house.viewOf(item.zone)?.slackDaily && (
        <small>ผู้เริ่ม Daily อาจรวมงานนี้ ปัญหา คำขอให้ช่วย และข้อมูลส่งต่อในสรุปที่ตรวจแล้วส่งไป Slack</small>
      )}
      {report ? (
        <>
          <label>
            สถานะงาน
            <select value={status} onChange={(e) => setStatus(e.currentTarget.value as typeof status)}>
              <option value="working">กำลังทำ</option>
              <option value="blocked">ติดปัญหา</option>
              <option value="done">{incident ? 'แก้ไขแล้ว ปิดเหตุ' : 'เสร็จแล้ว'}</option>
            </select>
          </label>
          <Text
            name={incident ? 'สิ่งที่ลองและผลที่ตรวจพบ' : 'ทำไปแล้ว'}
            value={result}
            set={setResult}
            required={done || incident}
          />
          {!done && (
            <>
              <Text name={incident ? 'ขั้นตอนถัดไป' : 'ยังเหลือ'} value={remaining} set={setRemaining} required />
              <Text
                name={incident ? 'ผลกระทบที่ยังมี' : 'ติดปัญหาอะไร'}
                value={blocker}
                set={setBlocker}
                required={status === 'blocked'}
              />
            </>
          )}
          {!incident && <Due value={due} set={setDue} time={dueTime} setTime={setTime} />}
          {done && (item.help || item.handoff) && <small>ปิดงานแล้ว คำขอให้ช่วยและคำขอส่งต่อจะปิดด้วย</small>}
        </>
      ) : (
        <>
          <label>
            {sending ? 'ผู้รับช่วงต่อ' : 'อยากให้ใครช่วย'}
            <select required={sending} value={person} onChange={(e) => setPerson(e.currentTarget.value)}>
              <option value="">{sending ? 'เลือกผู้รับช่วง' : 'ใครก็ได้ในบ้าน'}</option>
              {members
                .filter((p) => p.uid !== house.uid)
                .map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          {sending && <small>ผู้รับจะเห็นงานค้าง ผลล่าสุด ปัญหา และกำหนดส่ง คุณยังรับผิดชอบจนกว่าเขาจะกดรับ</small>}
          <Text name={sending ? 'ขั้นตอนต่อไปและลิงก์เอกสาร' : 'เรื่องที่ต้องการให้ช่วย'} value={note} set={setNote} required />
        </>
      )}
      {media && (
        <VoiceDraft
          media={media}
          insertLabel={report ? 'ใส่ผลที่ทำ' : 'ใส่รายละเอียด'}
          onInsert={(text) => {
            const next = [report ? result : note, text].filter(Boolean).join('\n');
            if (next.length > 300) return false;
            (report ? setResult : setNote)(next);
            return true;
          }}
        />
      )}
      {changed && <span role="alert">งานนี้มีอัปเดตใหม่ คัดลอกร่างไว้แล้วเปิดฟอร์มอีกครั้ง</span>}
      {error && <span role="alert">{error}</span>}
      <div class="dw-line">
        <button class="btn primary sm" type="submit" disabled={busy || invalid || changed}>
          {report ? 'บันทึกผล' : sending ? 'ส่งให้รับช่วง' : 'ส่งคำขอช่วย'}
        </button>
        <button type="button" class="btn sm" onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

function History({ house, item }: { house: HouseSession; item: WorkItem }) {
  const [events, setEvents] = useState<WorkEvent[]>();
  const [error, report] = useState('');
  const [draft, setDraft] = useState<string>();
  useEffect(() => {
    let live = true;
    void ask(house, { kind: 'history', id: item.id }).then((r) => {
      if (live) {
        setEvents(r?.events);
        report(r?.events ? '' : (r?.error ?? offline));
      }
    });
    return () => {
      live = false;
    };
  }, [item.id, item.revision, house, house.status.value]);
  if (!events) return <small>{error || 'กำลังโหลด…'}</small>;
  return (
    <section class="dw-history">
      <small>แผนเริ่มต้นและประวัติล่าสุดสูงสุด 30 รายการ</small>
      {events.map((e) => (
        <p key={e.item.revision}>{eventLine(e)}</p>
      ))}
      {item.incident &&
        (draft !== undefined ? (
          <>
            <label>
              ร่างรายงานเหตุขัดข้อง
              <textarea rows={10} value={draft} onInput={(e) => setDraft(e.currentTarget.value)} />
            </label>
            <small>ตรวจร่างก่อนคัดลอก ส่วนที่แก้จะอยู่ในหน้านี้เท่านั้น</small>
            <button type="button" class="btn sm" disabled={!draft} onClick={() => copy(draft)}>
              คัดลอกรายงาน
            </button>
          </>
        ) : (
          <button class="btn sm" type="button" onClick={() => setDraft(incidentDraft(item, events))}>
            สร้างร่างรายงาน
          </button>
        ))}
    </section>
  );
}

function Card({
  item: i,
  today,
  room,
  inbox,
  ...common
}: Common & { item: WorkItem; today: string; room: string; inbox?: InboxLinks }) {
  const { house } = common;
  const [mode, edit] = useState<Mode>();
  const [history, toggle] = useState(false);
  const { save, error, busy } = useSave(house);
  const owner = i.owner.uid === house.uid;
  const done = i.status === 'done';
  const carry = i.planDay > today;
  const ref = { id: i.id, revision: i.revision };
  const button = (title: string, kind: Extract<WorkChange, { revision: number }>['kind']) => (
    <button
      class="btn sm"
      type="button"
      disabled={busy}
      onClick={() => {
        if (kind === 'ask' || kind === 'handoff' || kind === 'report') return edit(kind);
        void save({ ...ref, kind }, () => edit(undefined));
      }}
    >
      {title}
    </button>
  );
  const showEdit = mode && owner && !done;
  return (
    <article
      class="dw-card"
      data-status={i.status}
      id={inbox ? `daily-${i.id}` : undefined}
      tabIndex={inbox ? -1 : undefined}
    >
      <div class="dw-line">
        <span class="dw-badge">{statusName[i.status]}</span>
        {i.incident && <b>เหตุขัดข้อง</b>}
        {i.closedAt && <small>ปิดงาน {when(i.closedAt)} น.</small>}
        {!done && i.reportedAt && <small>อัปเดต {when(i.reportedAt)} น.</small>}
        {!done && carry && <b>ทำต่อพรุ่งนี้</b>}
        {!done && !carry && i.reportDay !== today && <small>ยังไม่อัปเดตวันนี้</small>}
      </div>
      <strong>{i.title}</strong>
      <small>
        {i.owner.name} · {room} · {thaiDay(i.planDay)}
        {!i.incident && (
          <span class={!done && i.due && i.due < today ? 'dw-late' : ''}>
            {' '}
            · {dueLabel(i)}
            {!done && i.due && i.due < today ? ' · เลยกำหนด' : ''}
          </span>
        )}
      </small>
      {i.result && (
        <p>
          <b>{done ? 'ผล' : 'ทำแล้ว'} </b>
          {i.result}
        </p>
      )}
      {i.remaining && (
        <p>
          <b>เหลือ </b>
          {i.remaining}
        </p>
      )}
      {i.blocker && (
        <p class="dw-late">
          <b>{i.incident ? 'ผลกระทบ' : 'อุปสรรค'} </b>
          {i.blocker}
        </p>
      )}
      {i.help && (
        <p class="dw-request">
          <b>{i.helper ? `${i.helper.name} รับช่วย` : i.target ? `รอ ${i.target.name} รับช่วย` : 'รอคนช่วย'}</b>
          <br />
          {i.help}
        </p>
      )}
      {i.handoff && (
        <p class="dw-request">
          <b>รอ {i.handoff.target.name} รับช่วงต่อ</b>
          <br />
          {i.handoff.note}
        </p>
      )}
      {showEdit ? (
        <Edit {...common} item={i} mode={mode} close={() => edit(undefined)} />
      ) : (
        <div class="dw-line">
          {owner &&
            (done ? (
              button('เปิดงานอีกครั้ง', 'reopen')
            ) : (
              <>
                {button(i.incident ? 'บันทึกความคืบหน้า' : 'อัปเดตรอบเย็น', 'report')}
                {i.help ? button('ปิดคำขอช่วย', 'cancel') : button('ขอคนช่วย', 'ask')}
                {!carry && button('ทำต่อพรุ่งนี้', 'carry')}
                {i.handoff ? button('ถอนการส่งต่อ', 'withdraw') : button('ส่งต่องานก่อนลา', 'handoff')}
              </>
            ))}
          {!owner && i.help && !i.helper && (!i.target || i.target.uid === house.uid) && button('รับช่วย', 'accept')}
          {i.helper?.uid === house.uid && button('ถอนตัวจากการช่วย', 'release')}
          {i.handoff?.target.uid === house.uid && (
            <>
              {button('รับช่วงต่อ', 'takeover')}
              {button('ปฏิเสธ', 'decline')}
            </>
          )}
        </div>
      )}
      {error && <span role="alert">{error}</span>}
      <div class="dw-line">
        <button type="button" class="btn xs ghost" aria-expanded={history} onClick={() => toggle(!history)}>
          {history ? 'ซ่อนประวัติ' : 'ดูประวัติ'}
        </button>
        {(owner || house.can('board')) && (
          <ConfirmButton
            class="btn xs ghost"
            label="ลบงาน"
            confirm="ยืนยันลบพร้อมประวัติ"
            disabled={busy}
            onConfirm={() => void save({ ...ref, kind: 'remove' }, () => toggle(false))}
          />
        )}
      </div>
      {history && <History house={house} item={i} />}
    </article>
  );
}

function Memory({ house, today, media }: { house: HouseSession; today: string; media?: LocalMedia }) {
  const [input, set] = useState('');
  const [month, setMonth] = useState('');
  const [result, setResult] = useState<WorkItem[]>();
  const [error, fail] = useState('');
  const [pending, wait] = useState(false);
  const seq = useRef(0);
  const [query, setQuery] = useState('');
  const [selected, pick] = useState('');
  useEffect(() => {
    // A previously visible result may have been deleted or redacted.
    const invalidate = () => {
      seq.current++;
      wait(false);
      setResult(undefined);
      pick('');
    };
    house.workChanges.add(invalidate);
    return () => {
      house.workChanges.delete(invalidate);
    };
  }, [house]);
  async function find() {
    const parsed = workQuery(input, today);
    if (!parsed.q || parsed.q.split(' ').length > 8) return fail('ใส่ชื่อปัญหาหรือคำค้น 1–8 คำ เช่น iOS');
    const period = parsed.month || month;
    const id = ++seq.current;
    wait(true);
    fail('');
    setResult(undefined);
    pick('');
    const r = await ask(house, { kind: 'find', q: parsed.q, ...(period ? { month: period } : {}) });
    if (id !== seq.current) return;
    wait(false);
    setQuery([parsed.q, period].filter(Boolean).join(' · '));
    if (!r?.items) return fail(r?.error ?? offline);
    setResult(r.items);
  }
  return (
    <section class="dw-search" aria-label="ผลการค้นหาความจำออฟฟิศ">
      <b>ความจำออฟฟิศ</b>
      <small>ค้นงานและประวัติที่แชร์ทั้งบ้าน แสดง 40 งานล่าสุด</small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void find();
        }}
      >
        <label>
          คำถามหรือคำค้น
          <input
            type="text"
            placeholder="เดือนก่อนเคยเจอปัญหา iOS ไหม"
            maxLength={80}
            value={input}
            onInput={(e) => set(e.currentTarget.value)}
          />
        </label>
        <label>
          เดือนที่เกิดเรื่อง (เว้นว่างได้)
          <input type="month" max="9999-12" value={month} onInput={(e) => setMonth(e.currentTarget.value)} />
        </label>
        {media && (
          <VoiceDraft
            media={media}
            insertLabel="ใส่คำถาม"
            onInsert={(text) => {
              if (text.length > 80) return false;
              set(text);
              return true;
            }}
          />
        )}
        <button class="btn sm primary" type="submit" disabled={pending || !input.trim()}>
          {pending ? 'กำลังค้น…' : 'ค้นหา'}
        </button>
      </form>
      {error && <small role="alert">{error}</small>}
      {result && (
        <small role="status">
          {query} · {result.length ? `พบ ${result.length} งาน` : 'ไม่พบในประวัติที่เก็บไว้'}
        </small>
      )}
      {result?.map((i) => (
        <article class="dw-card" key={i.id}>
          <b>{i.title}</b>
          <p>
            {i.closedAt
              ? `ปิดโดย ${i.owner.name} · ${when(i.closedAt)}`
              : `ผู้รับผิดชอบ ${i.owner.name} · ${statusName[i.status]}`}
          </p>
          <p>{i.result ? `ผลที่บันทึกล่าสุด · ${i.result}` : 'ยังไม่มีผลยืนยัน'}</p>
          <button type="button" class="btn sm" onClick={() => pick(selected === i.id ? '' : i.id)}>
            ดูที่มาและวิธีที่ลอง
          </button>
          {selected === i.id && <History house={house} item={i} />}
        </article>
      ))}
    </section>
  );
}

const views = ['งานของฉัน', 'ทั้งทีม', 'รอคนช่วย', 'เหตุขัดข้อง', 'ปิดแล้ว', 'รอผลรอบเย็น'] as const;
export function DailyWork(props: DailyWorkProps) {
  const { house, zone, requests } = props;
  const { items, error, retry } = useItems(house);
  const [filter, setFilter] = useState<number>(requests ? 2 : zone ? 1 : 0);
  const [create, open] = useState<'plan' | 'incident'>();
  const [memory, search] = useState(false);
  const [limit, more] = useState(10);
  const [today, setDay] = useState(() => dayKey(house.serverNow()));
  useEffect(() => {
    const now = house.serverNow();
    const midnight = Date.parse(`${today}T00:00:00+07:00`) + 86_400_000;
    const timer = setTimeout(() => setDay(dayKey(house.serverNow())), Math.max(1, midnight - now + 1));
    return () => clearTimeout(timer);
  }, [house, today]);
  const list = (items ?? []).filter((i) => {
    if (zone && i.zone !== zone) return false;
    if (filter === 5) return pendingEvening(i, today);
    if (filter === 4) return i.status === 'done';
    if (filter === 2) return !!i.help;
    if (filter === 3) return i.incident;
    if (i.closedAt && dayKey(i.closedAt) !== today) return false;
    return filter === 1 || ownWork(i, house.uid);
  });
  const pending = list.filter((i) => i.status !== 'done');
  const waiting = pending.filter((i) => i.help && !i.helper).length;
  const rooms = house.layout.value.rooms;
  const ledger = (
    <section class="dw" aria-label="ติดตามงานรายวัน">
      <div class="dw-line">
        <b>
          {requests ? 'คำขอจากงาน' : 'งานรายวัน'} · {thaiDay(today)}
        </b>
        {!requests && (
          <button type="button" class="btn xs" aria-expanded={memory} onClick={() => search(!memory)}>
            ค้นความจำออฟฟิศ
          </button>
        )}
      </div>
      {memory && <Memory house={house} today={today} media={props.media} />}
      {zone && !create && (
        <div class="dw-line">
          <button type="button" class="btn primary sm" onClick={() => open('plan')}>
            + เพิ่มแผนเช้า
          </button>
          <button type="button" class="btn sm" onClick={() => open('incident')}>
            เปิดห้องเหตุขัดข้อง
          </button>
        </div>
      )}
      {zone && create && (
        <Create
          {...props}
          zone={zone}
          incident={create === 'incident'}
          close={() => {
            setFilter(1);
            open(undefined);
          }}
        />
      )}
      {error && (
        <div role="alert">
          {error}{' '}
          <button type="button" class="btn xs" onClick={retry}>
            โหลดใหม่
          </button>
        </div>
      )}
      {!requests && (
        <div class="dw-line">
          <select
            aria-label="แสดงงาน"
            value={filter}
            onChange={(e) => {
              setFilter(Number(e.currentTarget.value));
              more(10);
            }}
          >
            {views.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
          {!!list.length && (
            <button type="button" class="btn xs" onClick={() => copy(workBrief(list, today))}>
              คัดลอกสรุป
            </button>
          )}
        </div>
      )}
      {!items && !error && <small>กำลังโหลด…</small>}
      {items &&
        (list.length ? (
          <small>
            ทั้งหมด {list.length} · ค้าง {pending.length} · รอคนช่วย {waiting}
          </small>
        ) : (
          <small>
            {filter === 2
              ? 'ยังไม่มีคำขอช่วยจากงาน'
              : zone
                ? 'ยังไม่มีงานในมุมมองนี้'
                : 'ยังไม่มีงาน เพิ่มแผนได้ที่ห้องประชุม → สแตนด์อัป → ติดตามงาน'}
          </small>
        ))}
      {list.slice(0, limit).map((item) => (
        <Card
          key={item.id}
          {...props}
          today={today}
          item={item}
          room={rooms.find((r) => roomZone(r.id) === item.zone)?.name ?? 'ห้องประชุม'}
        />
      ))}
      {list.length > limit && (
        <button type="button" class="btn sm" onClick={() => more(limit + 10)}>
          ดูเพิ่มอีก 10 งาน
        </button>
      )}
    </section>
  );
  if (!props.inbox) return ledger;
  return (
    <>
      <MyWork
        {...props.inbox}
        house={house}
        today={today}
        daily={(items ?? []).filter((i) => !i.closedAt && i.status !== 'done' && ownWork(i, house.uid))}
        openDaily={(id) => {
          setFilter(0);
          more(items?.length ?? 10);
          requestAnimationFrame(() => document.getElementById(`daily-${id}`)?.focus());
        }}
      />
      {ledger}
    </>
  );
}
