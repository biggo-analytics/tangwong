/*
 * The words of the calendar (ADR 0057) that the page, the notices and the mails share: days, times, how something repeats.
 * A file of its own, so the first page of the app does not carry it.
 */
import type { CalRule, CalTime } from './calendar';
import { lvDayNumber } from './leave';

export const CAL_MONTHS: readonly string[] = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];
export const CAL_WEEKDAYS: readonly string[] = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

/** "09:30"; the end of a day is "24:00". */
export const calClock = (mins: number): string =>
  `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
export const calWeekday = (date: string): number => ((lvDayNumber(date) ?? 0) + 4) % 7;
/** "5 ม.ค." */
export const calDay = (date: string): string => `${Number(date.slice(8))} ${CAL_MONTHS[Number(date.slice(5, 7)) - 1]}`;
export const calYear = (date: string): number => Number(date.slice(0, 4)) + 543;
export const calPlus = (date: string, days: number): string =>
  new Date(((lvDayNumber(date) ?? 0) + days) * 86_400_000).toISOString().slice(0, 10);

/** From when to when, by the clock. What ends on the next day says so. */
export function calHours(t1: number, mins: number): string {
  const end = t1 + mins;
  return end <= 1440 ? `${calClock(t1)}–${calClock(end)} น.` : `${calClock(t1)}–${calClock(end - 1440)} น. วันถัดไป`;
}

/** "จันทร์ 4 ม.ค. 2570 · 09:30–10:30 น.", or the days of something that takes whole days. */
export function calWhen(e: Pick<CalTime, 'day' | 'days' | 't1' | 'mins'>): string {
  const long = (date: string) => `${CAL_WEEKDAYS[calWeekday(date)]} ${calDay(date)} ${calYear(date)}`;
  if (e.t1 !== undefined) return `${long(e.day)} · ${calHours(e.t1, e.mins ?? 0)}`;
  return (e.days ?? 1) > 1 ? `${long(e.day)} ถึง ${long(calPlus(e.day, e.days! - 1))}` : long(e.day);
}

/** How something repeats, in words: "ทุก 2 สัปดาห์ วันจันทร์และวันพุธ ถึง 30 มิ.ย. 2570". */
export function calRuleText(rule: CalRule, first: string): string {
  const n = rule.every > 1 ? ` ${rule.every} ` : '';
  const weekday = CAL_WEEKDAYS[calWeekday(first)]!;
  const date = Number(first.slice(8));
  const nth = Math.ceil(date / 7);
  let text: string;
  if (rule.unit === 'day') text = `ทุก${n}วัน`;
  else if (rule.unit === 'week') {
    // Monday first
    const days = [...new Set(rule.days ?? [calWeekday(first)])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const names = days.map((d) => `วัน${CAL_WEEKDAYS[d]}`);
    const list =
      days.join() === '1,2,3,4,5'
        ? 'วันจันทร์ถึงวันศุกร์'
        : days.length === 7
          ? 'ทุกวัน'
          : `${names.slice(0, -1).join(' ')}${names.length > 1 ? 'และ' : ''}${names.at(-1)}`;
    text = days.length === 7 && !n ? list : `ทุก${n}สัปดาห์ ${list}`;
  } else if (rule.unit === 'month') text = `ทุก${n}เดือน วันที่ ${date}${date > 28 ? ' (หรือวันสุดท้ายของเดือน)' : ''}`;
  else if (rule.unit === 'nth') text = `ทุก${n}เดือน วัน${weekday}${nth === 5 ? 'สุดท้ายของเดือน' : `ที่ ${nth} ของเดือน`}`;
  else text = `ทุก${n}ปี วันที่ ${calDay(first)}`;
  if (rule.until) text += ` ถึง ${calDay(rule.until)} ${calYear(rule.until)}`;
  else if (rule.count) text += ` รวม ${rule.count} ครั้ง`;
  const off = {
    keep: '',
    skip: 'เว้นวันหยุด',
    before: 'ตรงวันหยุดให้เลื่อนมาวันทำงานก่อนหน้า',
    after: 'ตรงวันหยุดให้เลื่อนไปวันทำงานถัดไป',
  }[rule.off ?? 'keep'];
  return off ? `${text} · ${off}` : text;
}

/** A reminder in words. A whole day is counted in days, at nine in the morning. */
export function calRemindText(mins: number, wholeDay: boolean): string {
  if (wholeDay) {
    const days = Math.floor(mins / 1440);
    return days === 0 ? 'วันนั้น 09:00 น.' : days === 7 ? 'ก่อน 1 สัปดาห์ 09:00 น.' : `ก่อน ${days} วัน 09:00 น.`;
  }
  if (mins === 0) return 'ตอนเริ่ม';
  if (mins < 60) return `ก่อน ${mins} นาที`;
  if (mins < 1440) return `ก่อน ${mins / 60} ชั่วโมง`;
  return mins === 10_080 ? 'ก่อน 1 สัปดาห์' : `ก่อน ${mins / 1440} วัน`;
}
