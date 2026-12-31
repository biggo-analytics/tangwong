/*
 * What the calendar, the timeline and the charts work out before anything is drawn: weeks, the place of a card in
 * them, the shape of a bar, and the lines of a burndown. Pure, and every day is a "YYYY-MM-DD" in Bangkok.
 */
import { TK_SPRINT_DAYS, type TkSprint, type TkSprintStat } from '@tangwong/protocol';
import { daysBetween, plusDays } from '@tangwong/protocol/task-logic';

// the browser knows the Thai names; 4 January 2027 is a Monday
const names = (n: number, as: Intl.DateTimeFormatOptions, at: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => new Date(at(i)).toLocaleDateString('th-TH', { ...as, timeZone: 'UTC' }));
const inWeek = (i: number) => Date.UTC(2027, 0, 4 + i);
export const MONTHS = names(12, { month: 'long' }, (i) => Date.UTC(2027, i));
export const WEEKDAYS = names(7, { weekday: 'long' }, inWeek).map((x) => x.replace('วัน', ''));
export const WEEKDAYS_SHORT = names(7, { weekday: 'short' }, inWeek);
export const WEEKDAYS_NARROW = names(7, { weekday: 'narrow' }, inWeek);

/** 0 = Monday … 6 = Sunday. */
export const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
export const monday = (day: string) => plusDays(day, -weekday(day));
export const isWeekend = (day: string) => weekday(day) > 4;
export const dayNumber = (day: string) => Number(day.slice(8, 10));
const monthIndex = (day: string) => Number(day.slice(5, 7)) - 1;
/** "ธันวาคม 2569": the month and the Buddhist year. */
export const monthTitle = (day: string) => `${MONTHS[monthIndex(day)]} ${Number(day.slice(0, 4)) + 543}`;
/** "พุธ 30 ธันวาคม", with the year when it is not the year of `near`. */
export const longDay = (day: string, near = day) =>
  `${WEEKDAYS[weekday(day)]} ${dayNumber(day)} ${MONTHS[monthIndex(day)]}${
    day.slice(0, 4) === near.slice(0, 4) ? '' : ` ${Number(day.slice(0, 4)) + 543}`
  }`;
/** The first day of the month `n` months after the one `day` is in. */
export function firstOfMonth(day: string, n = 0): string {
  const m = Number(day.slice(0, 4)) * 12 + monthIndex(day) + n;
  return `${String(Math.floor(m / 12)).padStart(4, '0')}-${String((m % 12) + 1).padStart(2, '0')}-01`;
}
export const weekOf = (day: string) => Array.from({ length: 7 }, (_, i) => plusDays(monday(day), i));
/** The weeks a month is drawn with, from Monday to Sunday: from the one with the 1st to the one with the last day. */
export function monthGrid(day: string): string[][] {
  const last = plusDays(firstOfMonth(day, 1), -1);
  const weeks: string[][] = [];
  // six weeks at most: counted, so that this ends on every day somebody can type
  for (let d = monday(firstOfMonth(day)); d <= last && weeks.length < 6; d = plusDays(d, 7)) weeks.push(weekOf(d));
  return weeks;
}

/** The first and the last of two days. */
export const earlier = (a: string, b: string) => [a, b].sort()[0] as string;
export const later = (a: string, b: string) => [a, b].sort()[1] as string;

/** Days from the first to the last, both counted. */
export type Span = { from: string; to: string };
type Dated = { start: string; due: string };
/** The days a card takes: its start to its due day, or the one day it has. A start after the due day is left out. */
export function spanOf(k: Dated): Span | null {
  const to = k.due || k.start;
  if (!to) return null;
  return { from: k.start && k.start < to ? k.start : to, to };
}
export const lengthOf = (s: Span) => daysBetween(s.from, s.to) + 1;

export type Placed<T> = {
  item: T;
  /** The first and the last column (0 to 6), and the row in the week. */
  a: number;
  z: number;
  lane: number;
  /** It begins (ends) in this week, not in an earlier (later) one. */
  head: boolean;
  tail: boolean;
};
/** Places the cards of one week in rows so that none covers another: by rank, then the earliest, then the longest. */
export function packWeek<T>(items: { item: T; span: Span; rank?: number }[], week: string[]): Placed<T>[] {
  const first = week[0] as string;
  const last = week[6] as string;
  /** The days of each lane that are taken. */
  const taken: boolean[][] = [];
  const order = (a: string, z: string) => (a < z ? -1 : a > z ? 1 : 0);
  return items
    .filter((x) => x.span.from <= last && x.span.to >= first)
    .sort((x, y) => (x.rank ?? 1) - (y.rank ?? 1) || order(x.span.from, y.span.from) || order(y.span.to, x.span.to))
    .map(({ item, span }) => {
      const head = span.from >= first;
      const tail = span.to <= last;
      const a = head ? daysBetween(first, span.from) : 0;
      const z = tail ? daysBetween(first, span.to) : 6;
      let lane = taken.findIndex((days) => !days.slice(a, z + 1).some(Boolean));
      if (lane < 0) lane = taken.push([]) - 1;
      for (let i = a; i <= z; i++) (taken[lane] as boolean[])[i] = true;
      return { item, a, z, lane, head, tail };
    });
}
/**
 * With room for `rows` rows: the bars to draw, in how many rows, and how many cards each day keeps behind its "+N". A
 * card without a row that is free on all its days is drawn on the longest stretch of them that is.
 */
export function foldWeek<T>(placed: Placed<T>[], rows: number): { shown: number; more: number[]; bars: Placed<T>[] } {
  const lanes = placed.reduce((n, p) => Math.max(n, p.lane + 1), 0);
  const shown = lanes > rows ? Math.max(rows - 1, 0) : lanes;
  const more = [0, 0, 0, 0, 0, 0, 0];
  const bars = placed.filter((p) => p.lane < shown);
  const free = (lane: number, d: number) => !bars.some((p) => p.lane === lane && p.a <= d && p.z >= d);
  for (const p of placed) {
    if (p.lane < shown) continue;
    let best: Placed<T> | undefined;
    for (let lane = 0; lane < shown; lane++) {
      for (let a = p.a; a <= p.z; a++) {
        let z = a - 1;
        while (z < p.z && free(lane, z + 1)) z++;
        if (z - a > (best ? best.z - best.a : -1)) {
          best = { ...p, lane, a, z, head: p.head && a === p.a, tail: p.tail && z === p.z };
        }
      }
    }
    if (best) bars.push(best);
    for (let d = p.a; d <= p.z; d++) if (!best || d < best.a || d > best.z) more[d] = (more[d] ?? 0) + 1;
  }
  return { shown, more, bars };
}

export type Grip = 'move' | 'start' | 'end';
/** The dates of a card after its bar was moved, or pulled at one end, by `n` days. An end stops at the other one. */
export function shifted(k: Dated, grip: Grip, n: number): Dated {
  if (grip === 'move') return { start: k.start && plusDays(k.start, n), due: k.due && plusDays(k.due, n) };
  const s = spanOf(k);
  if (!s) return { start: k.start, due: k.due };
  if (grip === 'start') {
    const from = plusDays(s.from, n);
    return { start: earlier(from, s.to), due: s.to };
  }
  const end = later(plusDays(s.to, n), s.from);
  // a card with one date gets the other when its bar is made longer
  return { start: k.start || (end > s.from ? s.from : ''), due: end };
}

/** Pixels a day takes on the timeline. */
export const ZOOM = { week: 54, month: 26, quarter: 9 } as const;
export type Zoom = keyof typeof ZOOM;
/**
 * The days the timeline covers: whole weeks round today, the cards and the sprints, with room to pull a bar into. A date
 * typed wrong by years does not stretch it: it goes from a year ago to two years ahead at most.
 */
export function timeRange(spans: Span[], today: string, room: number): { from: string; days: number } {
  const min = plusDays(today, -365);
  const max = plusDays(today, 730);
  let from = plusDays(today, -14);
  let to = plusDays(today, room);
  for (const s of spans) {
    from = earlier(from, later(s.from, min));
    to = later(to, earlier(s.to, max));
  }
  const a = monday(plusDays(from, -3));
  return { from: a, days: daysBetween(a, plusDays(monday(plusDays(to, 14)), 7)) };
}
/** Where a bar starts and how wide it is. A short one keeps `least` pixels, and ends where its last day ends. */
export function barBox(s: Span, from: string, px: number, days: number, least = 14): { left: number; width: number } {
  const a = Math.min(Math.max(daysBetween(from, s.from), 0), days - 1);
  const z = Math.min(Math.max(daysBetween(from, s.to) + 1, a + 1), days);
  const width = Math.max((z - a) * px, least);
  return { left: Math.max(z * px - width, 0), width };
}

/** The sprint as two lines, by day: what was left, and what the plan says. Number 0 is the moment it began. */
export function burndown(stat: TkSprintStat, s: { start: string; end: string }, unit: 'pts' | 'cards') {
  const total = unit === 'pts' ? stat.pts : stat.cards;
  const left = [total, ...stat.days.map((d) => (unit === 'pts' ? d[1] : d[2]))];
  // every day is drawn, and a sprint made before there was a limit can have any two days
  const planned = s.end && s.start ? Math.min(Math.max(daysBetween(s.start, s.end) + 1, 1), TK_SPRINT_DAYS) : 1;
  // a sprint that runs over its last day goes on with nothing planned
  const n = Math.max(planned, left.length - 1);
  const days = Array.from({ length: n + 1 }, (_, i) => plusDays(s.start, Math.max(i - 1, 0)));
  const plan = days.map((_, i) => Math.max(total * (1 - i / planned), 0));
  return { total, left, plan, days, planned };
}
/** How far it is from the plan now: 0 while it is between this morning's and tonight's place on the plan. */
export function behind(c: ReturnType<typeof burndown>): number {
  const i = c.left.length - 1;
  const now = c.left[i] ?? 0;
  const morning = c.plan[Math.max(i - 1, 0)] ?? 0;
  const tonight = c.plan[i] ?? 0;
  const by = now > morning ? now - morning : now < tonight ? now - tonight : 0;
  return Math.round(by * 10) / 10;
}

/** The finished sprints, oldest first, for the columns of the team's speed. */
export const finished = (sprints: TkSprint[], n = 8) =>
  sprints
    .filter((s): s is TkSprint & { stat: TkSprintStat } => s.state === 'done' && !!s.stat)
    .sort((a, b) => (a.ended ?? 0) - (b.ended ?? 0))
    .slice(-n);

/** Round numbers for an axis from 0 to at least `max`, with about `want` steps. */
export function ticks(max: number, want = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / want;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(([1, 2, 5, 10].find((m) => m * ten >= rough) ?? 10) * ten, 1);
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}
