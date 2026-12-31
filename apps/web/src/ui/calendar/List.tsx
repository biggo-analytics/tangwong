import type { CalEntry } from '@tangwong/protocol';
import { CAL_MONTHS } from '@tangwong/protocol/calendar-words';
import { dayNumber, later, longDay, WEEKDAYS_SHORT, weekday } from '../tasks/views/dates';
import { type OnEntry, Row } from './Bits';
import { endOf, keyOf } from './look';

/** Some weeks as a list, by day. What goes on for days stands at its first day, and at today while it goes on. */
export function List(p: {
  rows: CalEntry[];
  from: string;
  to: string;
  now: string;
  onEntry: OnEntry;
  onDay: (day: string) => void;
  onMore?: () => void;
}) {
  const { now, from } = p;
  const days = new Map<string, CalEntry[]>();
  const put = (day: string, ...e: CalEntry[]) => days.set(day, [...(days.get(day) ?? []), ...e]);
  if (now >= from && now <= p.to) put(now);
  for (const e of p.rows) {
    // what goes on past midnight belongs to the day it began
    if (e.t1 !== undefined && e.day < from) continue;
    const first = later(e.day, from);
    put(first, e);
    if (first < now && endOf(e) >= now) put(now, e);
  }
  const order = [...days].sort(([a], [b]) => (a < b ? -1 : 1));
  return (
    <div class="cal-list">
      {order.map(([day, rows]) => (
        <section key={day} class={day === now ? 'today' : day < now ? 'past' : ''} aria-label={longDay(day, now)}>
          <button type="button" class="cal-ld" aria-label={`ดู${longDay(day, now)}ทั้งวัน`} onClick={() => p.onDay(day)}>
            <b class="cal-num">{dayNumber(day)}</b>
            <small>
              {WEEKDAYS_SHORT[weekday(day)]} {CAL_MONTHS[Number(day.slice(5, 7)) - 1]}
            </small>
          </button>
          {rows.length ? (
            <ul>
              {rows.map((e) => (
                <Row key={keyOf(e)} e={e} day={day} onOpen={p.onEntry} />
              ))}
            </ul>
          ) : (
            <p class="muted">วันนี้ว่าง</p>
          )}
        </section>
      ))}
      {!order.length && <p class="muted cal-none">ไม่มีอะไรในช่วงนี้</p>}
      {p.onMore && (
        <button type="button" class="btn" onClick={p.onMore}>
          ดูช่วงถัดไป
        </button>
      )}
    </div>
  );
}
