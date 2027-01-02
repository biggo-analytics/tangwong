import type { CalAnswer, CalDraft, CalEntry, CalItem, CalScope, Member } from '@tangwong/protocol';
import {
  CAL_ALSO,
  CAL_GUESTS_MAX,
  CAL_NOTE_MAX,
  CAL_PLACE_MAX,
  CAL_REMIND,
  CAL_TITLE_MAX,
} from '@tangwong/protocol/calendar';
import { calClock, calPlus, calRemindText, calWeekday } from '@tangwong/protocol/calendar-words';
import { daysBetween } from '@tangwong/protocol/task-logic';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import '../styles/calendar-form.css';
import { loadAgenda } from './calendar/agenda';
import { Off } from './calendar/Bits';
import { type Spot, tryTo } from './calendar/data';
import { Finder } from './calendar/Finder';
import { isAway, meets } from './calendar/look';
import { Repeat } from './calendar/Repeat';
import { Icon, Modal } from './common';
import { DatePick, Pick, Row, Switch } from './LeaveKit';

export { CalendarTools } from './calendar/Tools';

/*
 * Making and changing an appointment or an important date (ADR 0057). One time of something that repeats has less to
 * change: its people, its rule and its reminder belong to all of it.
 */

type Mine = Extract<CalAnswer, { is: 'me' }>;
const QUARTERS = Array.from({ length: 96 }, (_, i) => i * 15);
const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720, 1440];
/** "45 นาที", "1 ชม. 30 นาที". */
const lengthText = (mins: number) =>
  [mins >= 60 && `${Math.floor(mins / 60)} ชม.`, mins % 60 && `${mins % 60} นาที`].filter(Boolean).join(' ');
const endText = (t1: number, mins: number) =>
  `${calClock((t1 + mins) % 1440 || (t1 + mins === 1440 ? 1440 : 0))}${t1 + mins > 1440 ? ' วันถัดไป' : ''}`;
/** Reminders of whole days are counted in days. */
const WHOLE = [0, 1440, 2880, 10_080];

/** The same draft for whole days, or by the clock; its reminder goes along as well as it can. */
function takeDays(d: CalDraft, whole: boolean): CalDraft {
  if (whole === (d.t1 === undefined)) return d;
  const { t1: _t1, mins: _mins, days: _days, remind, ...rest } = d;
  const lead = whole ? WHOLE.filter((x) => x <= (remind ?? 0)).at(-1) : remind || 10;
  return {
    ...rest,
    ...(remind !== undefined && { remind: lead as CalDraft['remind'] }),
    ...(!whole && { t1: 540, mins: 60 }),
  };
}

export function CalendarForm(p: {
  house: HouseSession;
  members: Member[];
  rooms: ReadonlyMap<string, string>;
  draft: CalDraft;
  /** What is changed; left out for something new. */
  item?: CalItem;
  scope: CalScope;
  /** Open with the search for a time. */
  find?: boolean;
  now: string;
  /** Ask for leave at this time in place of an appointment, in a house that uses the form. */
  onLeave?: ((at: Spot) => void) | undefined;
  onClose: () => void;
  onDone: (day?: string) => void;
}) {
  const { house, item, scope } = p;
  const [d, setD] = useState<CalDraft>(() => ({
    ...p.draft,
    // a new one brings itself up; somebody who does not want that takes it away
    ...(!item && p.draft.remind === undefined && { remind: 10 as const }),
  }));
  const set = (part: Partial<CalDraft>) => setD((was) => ({ ...was, ...part }));
  const [find, setFind] = useState(!!p.find);
  const [mine, setMine] = useState<Mine | null>(null);
  const [no, setNo] = useState('');
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLInputElement>(null);
  const people = useRef<HTMLElement>(null);
  const online = house.status.value === 'open';
  useEffect(loadAgenda, []);
  // whoever came for a free time finds the people and the times in sight, not under the edge of the window
  useEffect(() => {
    if (p.find) people.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  useEffect(() => {
    if (!online || mine) return;
    void tryTo(house, { op: 'me' }).then((got) => typeof got !== 'string' && got.is === 'me' && setMine(got));
  }, [online]);

  const one = scope === 'one' && !!item?.rule;
  const meet = d.kind === 'meet';
  const timed = d.t1 !== undefined;
  const [t1, mins] = [d.t1 ?? 540, d.mins ?? 60];
  const last = calPlus(d.day, (d.days ?? 1) - 1);
  const guests = d.guests ?? [];
  const others = p.members.filter((m) => m.uid !== (item?.uid ?? house.uid));
  const off = new Map(mine?.days.holidays.map((h) => [h.day, h.name]));
  const holiday = [...off].find(([day]) => day >= d.day && day <= last)?.[1];
  const work = { week: mine?.days.week ?? [1, 2, 3, 4, 5], holidays: [...off.keys()] };

  // whoever picks the day and the people sees who of them is on leave then; afterwards the details say the same
  const [then, setThen] = useState<CalEntry[]>([]);
  useEffect(() => {
    if (!online || !meet) return;
    let live = true;
    void tryTo(house, { op: 'view', from: d.day, to: last, also: [...CAL_ALSO] }).then(
      (got) => live && typeof got !== 'string' && got.is === 'view' && setThen(got.view.rows),
    );
    return () => {
      live = false;
    };
  }, [online, meet, d.day, last]);
  const who = [item?.uid ?? house.uid, ...guests];
  const away = meet && <Off off={then.filter((x) => isAway(x, who, d.all) && meets({ ...d, k: d.kind }, x))} />;

  /** Another day: a rule of one weekday goes along. */
  const goTo = ({ day, t1 }: Spot) => {
    const { rule } = d;
    const alone = rule?.unit === 'week' && (rule.days?.length ?? 1) === 1 && rule.days?.[0] === calWeekday(d.day);
    set({ day, ...(t1 !== undefined && { t1 }), ...(alone && { rule: { ...rule, days: [calWeekday(day)] } }) });
  };

  const save = async (e: Event) => {
    e.preventDefault();
    const name = d.title.trim();
    if (!name) {
      setNo('ใส่ชื่อนัดก่อน');
      return title.current?.focus();
    }
    setBusy(true);
    setNo('');
    const { days, ...rest } = d;
    const body = { ...rest, title: name, ...(!timed && days && days > 1 && { days }) };
    const own = item?.one && scope !== 'all' ? { own: item.one.own } : {};
    const got = await tryTo(house, item ? { op: 'edit', id: item.id, scope, ...own, ...body } : { op: 'new', ...body });
    setBusy(false);
    if (typeof got === 'string') return setNo(got);
    toast(item ? 'บันทึกแล้ว' : guests.length || d.all ? 'สร้างนัดและแจ้งทุกคนแล้ว' : 'เพิ่มในปฏิทินแล้ว');
    p.onDone(got.is === 'done' ? got.day : undefined);
  };

  const lengths = [...new Set([...LENGTHS, mins])].sort((a, b) => a - b);
  const starts = [...new Set([...QUARTERS, t1])].sort((a, b) => a - b);
  const reminds = CAL_REMIND.filter((m) => timed || WHOLE.includes(m));
  return (
    <Modal
      open
      title={
        item ? (one ? 'แก้ไขเฉพาะครั้งนี้' : scope === 'next' ? 'แก้ไขครั้งนี้และหลังจากนี้' : 'แก้ไข') : meet ? 'นัดใหม่' : 'วันสำคัญใหม่'
      }
      icon={meet ? 'calendar' : 'flag'}
      size="md"
      sheet
      onClose={p.onClose}
    >
      <form class="lv cal-form" onSubmit={save}>
        {!item && (
          <fieldset class="tabs cal-kinds" aria-label="ชนิด">
            <button type="button" aria-pressed={meet} onClick={() => set({ kind: 'meet' })}>
              นัดหมาย
            </button>
            <button
              type="button"
              aria-pressed={!meet}
              onClick={() => setD((was) => ({ ...takeDays(was, true), kind: 'day' }))}
            >
              วันสำคัญ
            </button>
            {p.onLeave && !p.find && (
              <button
                type="button"
                onClick={() => p.onLeave?.({ day: d.day, ...(timed && { t1, mins }) })}
                aria-haspopup="dialog"
              >
                ขอลา
              </button>
            )}
          </fieldset>
        )}
        <input
          ref={title}
          class="cal-title"
          data-initial-focus={!p.find || undefined}
          aria-label="ชื่อ"
          placeholder={meet ? 'นัดเรื่องอะไร' : 'วันอะไร เช่น ส่งงานลูกค้า'}
          maxLength={CAL_TITLE_MAX}
          value={d.title}
          onInput={(e) => set({ title: e.currentTarget.value })}
        />
        <section class="nsgrp">
          <div class="nscard">
            <Row label={timed ? 'วันที่' : 'วัน'} icon="calendar">
              <DatePick label="วันที่" value={d.day} off={off} onPick={(day) => goTo({ day })} />
              {!timed && (
                <>
                  <span class="cal-to">ถึง</span>
                  <DatePick
                    label="วันสุดท้าย"
                    value={last}
                    off={off}
                    onPick={(to) => set({ days: Math.min(60, Math.max(1, daysBetween(d.day, to) + 1)) })}
                  />
                </>
              )}
              {holiday && <span class="cal-to">ตรงกับวันหยุด {holiday}</span>}
            </Row>
            {timed && (
              <Row label="เวลา" icon="clock">
                <Pick
                  search
                  label="เวลาเริ่ม"
                  icon="clock"
                  value={calClock(t1)}
                  items={starts.map((m) => ({ id: String(m), text: calClock(m), on: m === t1 }))}
                  onPick={(id) => set({ t1: Number(id) })}
                />
                <span class="cal-to">ถึง</span>
                <Pick
                  label="เวลาจบ"
                  icon="clock"
                  value={endText(t1, mins)}
                  items={lengths.map((m) => ({
                    id: String(m),
                    text: endText(t1, m),
                    hint: lengthText(m),
                    on: m === mins,
                  }))}
                  onPick={(id) => set({ mins: Number(id) })}
                />
              </Row>
            )}
            <Switch
              label="ทั้งวัน"
              hint={timed ? 'ไม่ระบุเวลา' : 'ไม่ทับเวลานัดอื่น'}
              on={!timed}
              onChange={(whole) => setD((was) => takeDays(was, whole))}
            />
            {!one && (
              <Repeat
                day={d.day}
                rule={d.rule}
                work={work}
                off={off}
                onChange={(rule) => setD(({ rule: _rule, ...was }) => ({ ...was, ...(rule && { rule }) }))}
              />
            )}
            {one && away}
          </div>
        </section>
        {meet && !one && (
          <section class="nsgrp" ref={people}>
            <h6>คนในนัด</h6>
            <div class="nscard">
              <Switch
                label="ชวนทั้งบ้าน"
                hint="รวมคนที่เข้าบ้านทีหลัง"
                on={!!d.all}
                onChange={(all) => set({ all, guests: all ? [] : guests })}
              />
              {!d.all && (
                <Row label="ชวน" icon="friends">
                  <Pick
                    search
                    multi
                    label="ชวน"
                    icon="plus"
                    value={guests.length ? `${guests.length} คน` : 'เลือกคน'}
                    empty="ไม่พบสมาชิก"
                    items={others.map((m) => ({ id: m.uid, text: m.name, on: guests.includes(m.uid) }))}
                    onPick={(uid) =>
                      set({
                        guests: guests.includes(uid)
                          ? guests.filter((x) => x !== uid)
                          : [...guests, uid].slice(0, CAL_GUESTS_MAX),
                      })
                    }
                  />
                </Row>
              )}
              {away}
              {!d.all && guests.length > 0 && (
                <div class="cal-chips">
                  {guests.map((uid) => {
                    const name = p.members.find((m) => m.uid === uid)?.name ?? 'อดีตสมาชิก';
                    return (
                      <button
                        type="button"
                        key={uid}
                        aria-label={`เอา ${name} ออก`}
                        onClick={() => set({ guests: guests.filter((x) => x !== uid) })}
                      >
                        {name}
                        <Icon name="close" />
                      </button>
                    );
                  })}
                </div>
              )}
              {timed && (
                <button type="button" class="lvdel add" aria-expanded={find} onClick={() => setFind(!find)}>
                  <Icon name="search" />
                  {find ? 'ซ่อนเวลาว่าง' : 'หาเวลาที่ว่างตรงกัน'}
                </button>
              )}
              {timed && find && mine && (
                <Finder
                  house={house}
                  uids={[item?.uid ?? house.uid, ...(d.all ? others.map((m) => m.uid) : guests)]}
                  members={p.members}
                  at={{ day: d.day, t1, mins }}
                  zone={d.zone}
                  skip={item?.id}
                  now={p.now}
                  cfg={mine.cfg}
                  onPick={goTo}
                />
              )}
            </div>
          </section>
        )}
        <section class="nsgrp">
          <div class="nscard">
            {meet && p.rooms.size > 0 && (
              <Row label="ห้องประชุมในบ้าน" icon="meet">
                <Pick
                  label="ห้องประชุมในบ้าน"
                  value={(d.zone && p.rooms.get(d.zone)) || 'ไม่ใช้ห้อง'}
                  items={[
                    { id: '', text: 'ไม่ใช้ห้อง', on: !d.zone },
                    ...[...p.rooms].map(([zone, name]) => ({ id: zone, text: name, on: zone === d.zone })),
                  ]}
                  onPick={(zone) => setD(({ zone: _zone, ...was }) => ({ ...was, ...(zone && { zone }) }))}
                />
              </Row>
            )}
            <Row label="สถานที่หรือลิงก์" icon="pin">
              <input
                class="lvtxt"
                aria-label="สถานที่หรือลิงก์"
                placeholder="ไม่ระบุ"
                maxLength={CAL_PLACE_MAX}
                value={d.place ?? ''}
                onInput={(e) => set({ place: e.currentTarget.value })}
              />
            </Row>
            {!one && (
              <Row label="เตือน" icon="bell">
                <Pick
                  up
                  label="เตือน"
                  value={d.remind === undefined ? 'ไม่เตือน' : calRemindText(d.remind, !timed)}
                  items={[
                    { id: '', text: 'ไม่เตือน', on: d.remind === undefined },
                    ...reminds.map((m) => ({ id: String(m), text: calRemindText(m, !timed), on: m === d.remind })),
                  ]}
                  onPick={(id) =>
                    setD(({ remind: _remind, ...was }) => ({
                      ...was,
                      ...(id && { remind: Number(id) as CalDraft['remind'] }),
                    }))
                  }
                />
              </Row>
            )}
            {!one && (
              <Switch
                label={meet ? 'เห็นเฉพาะคนในนัด' : 'เห็นเฉพาะฉัน'}
                hint={d.vis === 'guests' ? (d.zone ? 'คนอื่นเห็นแค่ว่ามีคนใช้ห้อง' : 'คนอื่นไม่เห็นในปฏิทิน') : 'ตอนนี้ทุกคนในบ้านเห็นนัดนี้'}
                on={d.vis === 'guests'}
                onChange={(on) => set({ vis: on ? 'guests' : 'house' })}
              />
            )}
          </div>
        </section>
        <textarea
          class="cal-text"
          aria-label="รายละเอียด"
          placeholder="รายละเอียด วาระ หรือลิงก์เอกสาร"
          rows={3}
          maxLength={CAL_NOTE_MAX}
          value={d.note ?? ''}
          onInput={(e) => set({ note: e.currentTarget.value })}
        />
        {no && (
          <p class="lvbad" role="alert">
            {no}
          </p>
        )}
        <div class="cal-save">
          <button type="button" class="btn" onClick={p.onClose}>
            ยกเลิก
          </button>
          <button type="submit" class="btn primary" disabled={busy}>
            {busy ? 'กำลังบันทึก…' : 'บันทึก'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
