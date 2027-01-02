import { CAL_OFFS, CAL_UNITS, type CalRule, lvDayNumber } from '@tangwong/protocol';
import { calWeekday } from '@tangwong/protocol/calendar-words';
import type { WorkDays } from './leave-rust';
import { type Field, textKernel } from './text-wasm';
import { bytes, scratchView, wasm } from './wasm';

/*
 * The calculations of the calendar in Rust (rust/src/calendar), with the values as the host has them. Days cross the
 * boundary as days since 1970-01-01, and times of more than one day as minutes from a midnight that both sides agree on.
 */

export const DAY_MINS = 1440;
/** The rows that fit beside each other in the scratch buffer. */
const SPANS_MAX = 8192;
const BUSY_MAX = 5461;
const PEOPLE_MAX = 256;
/** One start minute and the 256 bits from cal_free, in the same order as the people in the search. */
const SLOT_BYTES = 4 + PEOPLE_MAX / 8;
/** Where a rule goes on for good. */
const EVER = 0x7fff_ffff;

export const dayNr = (date: string): number => lvDayNumber(date) ?? 0;
export const dateOf = (nr: number): string => new Date(nr * 86_400_000).toISOString().slice(0, 10);

const THAI = 7 * 3_600_000;
const MINUTE = 60_000;
/** Minutes since 1970 in Thai time, as the kernels count them. */
export const thaiMinutes = (at: number): number => Math.floor((at + THAI) / MINUTE);
/** The moment of a minute of a day in Thai time. */
export const msOf = (day: string, mins: number): number => (dayNr(day) * DAY_MINS + mins) * MINUTE - THAI;

function put(numbers: Iterable<number>): number {
  const view = scratchView();
  let at = 0;
  for (const n of numbers) {
    view.setInt32(at, n, true);
    at += 4;
  }
  return at / 4;
}

const weekBits = (days: readonly number[]) => days.reduce((bits, day) => bits | (1 << day), 0);

/** One time of something that repeats: the day of its own, which names it, and the day it is shown on. */
export type Turn = readonly [own: number, shown: number];

/** The times a rule shows from `from` to `to` (day numbers), in order; `limit` for only the first of them. */
export function calDates(start: number, rule: CalRule, work: WorkDays, from: number, to: number, limit = 0): Turn[] {
  const off = CAL_OFFS.indexOf(rule.off ?? 'keep');
  const count = wasm.cal_dates(
    start,
    CAL_UNITS.indexOf(rule.unit) + 1,
    rule.every,
    weekBits(rule.days ?? [calWeekday(dateOf(start))]),
    rule.until ? dayNr(rule.until) : EVER,
    rule.count ?? 0,
    off,
    work.week,
    off ? put(work.holidays) : 0,
    from,
    to,
    limit,
  );
  if (count < 0) throw new RangeError('bad_rule');
  const view = scratchView();
  return Array.from({ length: count }, (_, i) => {
    const at = 4096 + i * 8;
    return [view.getInt32(at, true), view.getInt32(at + 4, true)] as const;
  });
}

/** From a minute up to the minute it ends. */
export type Span = readonly [from: number, to: number];

/** The first of `mine` that shares time with one of `others`, as places in the two lists. */
export function calClash(mine: readonly Span[], others: readonly Span[]): { mine: number; other: number } | null {
  // more than fits: one after the other
  const room = SPANS_MAX - Math.min(mine.length, 1024);
  for (let i = 0; i < mine.length; i += 1024)
    for (let j = 0; j < others.length; j += room) {
      const [a, b] = [mine.slice(i, i + 1024), others.slice(j, j + room)];
      put([...a, ...b].flat());
      const hit = wasm.cal_clash(a.length, b.length);
      if (hit >= 0) return { mine: i + (hit >> 13), other: j + (hit & 8191) };
    }
  return null;
}

export interface Search {
  /** Who is busy (by place in the list of people) and when, in minutes from midnight of the first day. */
  busy: readonly (readonly [who: number, from: number, to: number])[];
  people: number;
  mins: number;
  /** The hours of the house, in minutes of a day. */
  open: number;
  close: number;
  /** The days that may be used, counted from the first. */
  days: readonly number[];
  /** Nothing starts before this minute. */
  now: number;
  limit: number;
}

/** Times at which the fewest people are busy, best first. The people away are positions in the original list. */
export function calFree(s: Search): { from: number; away: number[] }[] {
  if (!Number.isInteger(s.people) || s.people < 1 || s.people > PEOPLE_MAX) return [];
  let { busy, days } = s;
  // more than fits is a search over fewer days, never one that leaves somebody's appointment out
  while (busy.length > BUSY_MAX && days.length > 1) {
    days = days.slice(0, -1);
    const end = (days.at(-1)! + 1) * DAY_MINS;
    busy = busy.filter(([, from]) => from < end);
  }
  // one day with that much in it has no time to offer
  if (busy.length > BUSY_MAX) return [];
  const input = scratchView();
  let used = 0;
  try {
    for (const [who, from, to] of busy) {
      input.setInt32(used, who, true);
      input.setInt32(used + 4, from, true);
      input.setInt32(used + 8, to, true);
      used += 12;
    }
    const step = 30;
    const found = wasm.cal_free(busy.length, s.people, s.mins, s.open, s.close, weekBits(days), s.now, step, s.limit);
    if (found <= 0) return [];
    used = Math.max(used, found * SLOT_BYTES);
    const view = scratchView();
    return Array.from({ length: found }, (_, i) => {
      const at = i * SLOT_BYTES;
      const away: number[] = [];
      for (let who = 0; who < s.people; who++)
        if (view.getUint8(at + 4 + (who >> 3)) & (1 << (who & 7))) away.push(who);
      return { from: view.getInt32(at, true), away };
    });
  } finally {
    bytes().fill(0, 0, used);
  }
}

/** Where the calendar shows something that begins, and may end, at a moment. */
export type Moment = { day: string; days?: number; t1?: number; mins?: number };
/** More than any room of a house keeps. What is over it is left out. */
const MOMENTS_MAX = 4096;

/**
 * Things kept as moments (milliseconds) that touch the days from `from` to `to`, in the order in which they begin, and at
 * most `limit` of them. Whatever lasts a day or longer is whole days; without an end it takes no time.
 */
export function calMoments<T>(
  rows: readonly T[],
  momentOf: (row: T) => readonly [start: number, end?: number],
  from: string,
  to: string,
  limit = MOMENTS_MAX,
): { row: T; at: Moment }[] {
  const all = rows.slice(0, MOMENTS_MAX);
  const input = scratchView();
  all.forEach((row, i) => {
    const [start, end = Number.NaN] = momentOf(row);
    input.setFloat64(i * 16, start, true);
    input.setFloat64(i * 16 + 8, end, true);
  });
  const count = wasm.cal_moments(all.length, dayNr(from), dayNr(to), limit);
  // the list that it made there may have needed more memory, and then the view from before the call sees nothing
  const view = scratchView();
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const n = (at: number) => view.getInt32(i * 16 + at, true);
    const [day, first, length] = [dateOf(n(4)), n(8), n(12)];
    return {
      row: all[n(0)]!,
      at: first < 0 ? { day, ...(length > 1 && { days: length }) } : { day, t1: first, mins: length },
    };
  });
}

export interface IcsEntry {
  /** Letters, digits, `-` and `.`: ours, never something that a person wrote. */
  id: string;
  day: string;
  days?: number;
  t1?: number;
  mins?: number;
  /** Milliseconds. */
  changed: number;
  title: string;
  place?: string;
  about?: string;
  url?: string;
  /** Nobody is busy because of it, such as a holiday. */
  free?: boolean;
}

/** What stands behind the @ in the name of an entry. The same for every address of the site, or entries would double. */
const NAMESPACE = 'tangwong';

/** The file that other calendar programs read (RFC 5545). */
export function calIcs(name: string, entries: readonly IcsEntry[]): string {
  const fields: Field[] = [
    ['n', name],
    ['h', NAMESPACE],
  ];
  for (const e of entries) {
    const length = e.t1 === undefined ? (e.days ?? 1) : Math.max(1, e.mins ?? 0);
    fields.push(
      ['e', e.id],
      ['s', [dayNr(e.day), e.t1 ?? -1, length, Math.floor(e.changed / 1000)].join()],
      ['t', e.title],
      ['p', e.place ?? ''],
      ['d', e.about ?? ''],
      ['u', e.url ?? ''],
    );
    if (e.free) fields.push(['f', '']);
  }
  return textKernel(fields, () => wasm.cal_ics());
}
