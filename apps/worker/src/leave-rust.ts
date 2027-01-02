import { LV_PARTS, LV_WEEK, type LvSpan, lvDayNumber } from '@tangwong/protocol';
import { scratchView, wasm } from './wasm';

/*
 * The rules of leave in Rust (rust/src/leave.rs), with dates and times as the host has them. `lvMinutes`, `lvClash` and
 * `lvFiling` in the protocol package are the reference: the form shows its preview with those.
 */

/** The days a house works: a bit for each weekday, and its holidays as day numbers in order. */
export interface WorkDays {
  week: number;
  holidays: readonly number[];
}

const nr = (date: string) => lvDayNumber(date) ?? 0;
const dateOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
const clock = (time: string | undefined) => (time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : 0);

/** `holidays` must be in order, as SQL gives them. */
export function workDays(week: readonly number[] | undefined, holidays: readonly string[]): WorkDays {
  return { week: (week ?? LV_WEEK).reduce((bits, day) => bits | (1 << day), 0), holidays: holidays.map(nr) };
}

function put(numbers: readonly number[]): number {
  const view = scratchView();
  numbers.forEach((n, i) => {
    view.setInt32(i * 4, n, true);
  });
  return numbers.length;
}

const plain = (s: LvSpan) =>
  [nr(s.from), nr(s.to), LV_PARTS.indexOf(s.part), clock(s.t1), clock(s.t2)] as const satisfies number[];

/** Working minutes of a request. Undefined for one that makes no sense, 0 when nobody works then. */
export function leaveMinutes(s: LvSpan, days: WorkDays, every = false): number | undefined {
  const count = put(days.holidays);
  const mins = wasm.leave_minutes(...plain(s), days.week, Number(every), count);
  return mins < 0 ? undefined : mins;
}

/** Which of the others shares any time with it: its place in the list, or -1. */
export function leaveClash(s: LvSpan, others: readonly LvSpan[]): number {
  put(others.flatMap(plain));
  return wasm.leave_clash(...plain(s), others.length);
}

export interface FilingRules {
  /** Days a request must be made ahead, how many days back it may start, and the most days in one (0: no limit). */
  ahead: number;
  back: number;
  longest: number;
}
export type Barrier = 'late' | 'past' | 'far' | 'long';

/** The first thing that stands in the way of filing it today. */
export function leaveBarrier(from: string, today: string, rules: FilingRules, mins: number): Barrier | null {
  const bits = wasm.leave_rules(nr(from), nr(today), rules.ahead, rules.back, rules.longest, mins);
  // too far back is always too late as well, and it is the more useful thing to say
  if (bits & 2) return 'past';
  if (bits & 1) return 'late';
  if (bits & 4) return 'far';
  return bits & 8 ? 'long' : null;
}

/** Minutes handed on from one period to the next. */
export const leaveCarry = (days: number, adjustedDays: number, spentMins: number, limitDays: number): number =>
  wasm.leave_carry(days, adjustedDays, spentMins, limitDays);

export const LEAVE_STATE = { wait: 0, back: 1, ok: 2, no: 3, cancelled: 4, undo: 5 } as const;
export type LeaveState = keyof typeof LEAVE_STATE;
const STATES = Object.keys(LEAVE_STATE) as LeaveState[];
export const LEAVE_EVENT = { yes: 0, no: 1, back: 2, resend: 3, withdraw: 4 } as const;
export type LeaveEvent = keyof typeof LEAVE_EVENT;

/** Where a request goes next, or null when that cannot be done from where it stands. */
export function leaveStep(
  at: { state: LeaveState; step: number; steps: number; begun: boolean },
  event: LeaveEvent,
): { state: LeaveState; step: number } | null {
  const next = wasm.leave_step(LEAVE_STATE[at.state], LEAVE_EVENT[event], at.step, at.steps, Number(at.begun));
  return next < 0 ? null : { state: STATES[next & 255]!, step: next >> 8 };
}

/** When somebody hears of a waiting request again, or null for never. `first` is the first day of the leave. */
export function leaveRemind(asked: number, workingDays: number, first: string, days: WorkDays): number | null {
  const at = wasm.leave_remind(asked, workingDays, nr(first), days.week, put(days.holidays));
  return Number.isNaN(at) ? null : at;
}

/** Leave by the clock that may go over days: from a minute of the first day until one of the last. */
export interface ClockSpan {
  from: string;
  to: string;
  start: number;
  end: number;
}
/** A part of one day that somebody is away, in minutes of that day. */
export interface AwayTime {
  day: string;
  who: number;
  from: number;
  to: number;
}
/** What `leave_away` calls leave by the clock, behind the parts of an ordinary request. */
const CLOCK = LV_PARTS.length;
/** The times that fit in one answer, and the rows that fit in one question beside the holidays. */
const TIMES_MAX = 4096;
const ROWS_MAX = 2000;

/**
 * When people are away, from a day on for some days (31 at most), on the days that the house works: day after day, and
 * in the order of `who`. What touches, or what only lunch keeps apart, is one time.
 */
export function leaveAway(
  rows: readonly { who: number; span: LvSpan | ClockSpan }[],
  from: string,
  days: number,
  work: WorkDays,
): AwayTime[] {
  // a person's rows stay together: only then two halves of a day become a whole one
  const all = [...rows].sort((a, b) => a.who - b.who);
  const room = Math.min(ROWS_MAX, Math.floor(TIMES_MAX / days));
  const first = nr(from);
  const out: AwayTime[] = [];
  for (let at = 0; at < all.length; ) {
    let end = Math.min(at + room, all.length);
    while (end < all.length && end > at + 1 && all[end]!.who === all[end - 1]!.who) end--;
    const part = all.slice(at, end);
    at = end;
    put([
      ...work.holidays,
      ...part.flatMap(({ who, span }) =>
        'part' in span ? [who, ...plain(span)] : [who, nr(span.from), nr(span.to), CLOCK, span.start, span.end],
      ),
    ]);
    const count = wasm.leave_away(first, days, work.week, work.holidays.length, part.length);
    if (count < 0) throw new RangeError('bad_away');
    const view = scratchView();
    for (let i = 0; i < count; i++) {
      const [day, who, start, stop] = [0, 4, 8, 12].map((n) => view.getInt32(i * 16 + n, true)) as [
        number,
        number,
        number,
        number,
      ];
      out.push({ day: dateOf(first + day), who, from: start, to: stop });
    }
  }
  return all.length > room ? out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.who - b.who)) : out;
}

/** The first day of work after the leave, or null in a house that never works. */
export function leaveReturn(last: string, days: WorkDays): string | null {
  const day = wasm.leave_return(nr(last), days.week, put(days.holidays));
  return day < 0 ? null : dateOf(day);
}
