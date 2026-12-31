import { CAL_OFFS, CAL_UNITS, type CalRule, lvDayNumber } from '@tangwong/protocol';
import { calWeekday } from '@tangwong/protocol/calendar-words';
import type { WorkDays } from './leave-rust';
import { type Field, textKernel } from './text-wasm';
import { scratchView, wasm } from './wasm';

/*
 * The calculations of the calendar in Rust (rust/src/calendar), with the values as the host has them. Days cross the
 * boundary as days since 1970-01-01, and times of more than one day as minutes from a midnight that both sides agree on.
 */

export const DAY_MINS = 1440;
/** The rows that fit beside each other in the scratch buffer. */
const SPANS_MAX = 8192;
const BUSY_MAX = 5461;
/** Where a rule goes on for good. */
const EVER = 0x7fff_ffff;

export const dayNr = (date: string): number => lvDayNumber(date) ?? 0;
export const dateOf = (nr: number): string => new Date(nr * 86_400_000).toISOString().slice(0, 10);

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

/** Times at which the fewest people are busy, best first. */
export function calFree(s: Search): { from: number; away: number }[] {
  let { busy, days } = s;
  // more than fits is a search over fewer days, never one that leaves somebody's appointment out
  while (busy.length > BUSY_MAX && days.length > 1) {
    days = days.slice(0, -1);
    const end = (days.at(-1)! + 1) * DAY_MINS;
    busy = busy.filter(([, from]) => from < end);
  }
  // one day with that much in it has no time to offer
  if (busy.length > BUSY_MAX) return [];
  put(busy.flat());
  const step = 30;
  const found = wasm.cal_free(busy.length, s.people, s.mins, s.open, s.close, weekBits(days), s.now, step, s.limit);
  const view = scratchView();
  return Array.from({ length: Math.max(0, found) }, (_, i) => ({
    from: view.getInt32(i * 8, true),
    away: view.getInt32(i * 8 + 4, true),
  }));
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
