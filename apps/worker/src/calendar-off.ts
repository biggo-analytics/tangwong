import { CAL_OFF_DAYS, type CalAway, type CalOffDay, type LvHoliday, type LvSpan } from '@tangwong/protocol';
import { thHolidayShort } from '@tangwong/protocol/holidays';
import { DAY_MINS, dateOf, dayNr, thaiMinutes } from './calendar-rust';
import { type ClockSpan, leaveAway, type WorkDays } from './leave-rust';

/*
 * Who is away and when the house is closed, from today on for some days (ADR 0058). An open page shows it at the rooms and
 * beside the people without opening the calendar. Which times those are is computed in Rust (`leave/away.rs`).
 */

/** Leave as the one who is told may know it. */
export interface OffRow {
  uid: string;
  span: LvSpan | ClockSpan;
  /** What kind, when they may know that too. */
  type?: string;
}

/** The last day that a page is told about. */
export const offUntil = (today: string): string => dateOf(dayNr(today) + CAL_OFF_DAYS - 1);

/** Leave that a team room keeps as two moments. */
export function clockSpan(start: number, end: number): ClockSpan {
  const [first, last] = [thaiMinutes(start), thaiMinutes(end)];
  const day = (at: number) => dateOf(Math.floor(at / DAY_MINS));
  return { from: day(first), to: day(last), start: first % DAY_MINS, end: last % DAY_MINS };
}

/** The days on which something is off, in order. Nobody is away on a day that the house does not work anyway. */
export function offDays(
  rows: readonly OffRow[],
  today: string,
  work: WorkDays,
  holidays: readonly LvHoliday[],
): CalOffDay[] {
  const days = new Map<string, CalOffDay>();
  const last = offUntil(today);
  for (const { day, name } of holidays)
    if (day >= today && day <= last) days.set(day, { day, off: thHolidayShort(day, name) });
  const people = [...new Set(rows.map((r) => r.uid))];
  const place = new Map(people.map((uid, i) => [uid, i]));
  const spans = rows.map(({ uid, span }) => ({ who: place.get(uid)!, span }));
  for (const { day, who, from, to } of leaveAway(spans, today, CAL_OFF_DAYS, work)) {
    const uid = people[who]!;
    const one = days.get(day) ?? { day };
    days.set(day, one);
    one.away ??= [];
    let away: CalAway | undefined = one.away.at(-1);
    if (away?.uid !== uid) {
      const types = rows.filter((r) => r.uid === uid && r.type && r.span.from <= day && r.span.to >= day);
      away = { uid, ...(types.length && { type: [...new Set(types.map((r) => r.type))].join(' · ') }) };
      one.away.push(away);
    }
    // no times at all is the whole day
    if (to - from < DAY_MINS) {
      away.at ??= [];
      away.at.push([from, to]);
    }
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}
