import type { CalView } from '@tangwong/protocol';
import { plusDays } from '@tangwong/protocol/task-logic';
import { isWeekend, weekday } from './dates';

/** What the calendar of the house knows of one day (ADR 0058). */
export interface DayOff {
  /** The holiday by its name. */
  name?: string;
  /** Who is on leave, and for which hours. */
  away: string[];
}

/** "09:30", and "24:00" for the end of a day. */
const clock = (mins: number) => [Math.floor(mins / 60), mins % 60].map((n) => String(n).padStart(2, '0')).join(':');

/** The holidays of these days, and the leave of these people. Leave that nobody has agreed to yet is not in it. */
export function offDays(rows: CalView['rows'], days: readonly string[], people: readonly string[]) {
  const off = new Map<string, DayOff>();
  for (const e of rows) {
    const leave = e.k === 'leave' && !e.wait && !!e.uid && people.includes(e.uid);
    if (!leave && e.k !== 'holiday') continue;
    const last = plusDays(e.day, (e.days ?? 1) - 1);
    for (const d of days) {
      if (d < e.day || d > last) continue;
      const one = off.get(d) ?? { away: [] };
      off.set(d, one);
      if (leave)
        one.away.push(e.t1 === undefined ? e.title : `${e.title} ${clock(e.t1)}–${clock(e.t1 + (e.mins ?? 0))} น.`);
      else one.name = e.title;
    }
  }
  return off;
}

/** Whether the house does not work on this weekday; until it has said so, that is the weekend. */
export const isFree = (day: string, week: readonly number[] | undefined) =>
  week ? !week.includes((weekday(day) + 1) % 7) : isWeekend(day);
