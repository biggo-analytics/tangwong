import { signal } from '@preact/signals';
import { CAL_VIEWS, type CalEntry, type CalKind, type CalViewName } from '@tangwong/protocol/calendar';
import { calClock, calDay, calHours, calPlus, calWhen, calYear } from '@tangwong/protocol/calendar-words';
import { storeGet, storeSet } from '../../lib/util';
import { firstOfMonth, longDay, monthGrid, monthTitle, weekOf } from '../tasks/views/dates';

/** What the calendar shows, in the groups that a person switches. The colour of each is in calendar.css. */
export const LAYERS = [
  { id: 'meet', name: 'นัดหมาย', icon: 'calendar' },
  { id: 'day', name: 'วันสำคัญ', icon: 'flag' },
  { id: 'room', name: 'ห้องประชุม', icon: 'meet' },
  { id: 'event', name: 'นัดวง', icon: 'cards' },
  { id: 'task', name: 'งานครบกำหนด', icon: 'check' },
  { id: 'trello', name: 'การ์ด Trello', icon: 'kanban' },
  { id: 'plan', name: 'โครงการและสปรินต์', icon: 'target' },
  { id: 'leave', name: 'ลางาน', icon: 'coffee' },
  { id: 'holiday', name: 'วันหยุด', icon: 'sun' },
] as const;
export type Layer = (typeof LAYERS)[number]['id'];
const KINDS: Record<CalKind, [layer: Layer, name: string]> = {
  meet: ['meet', 'นัดหมาย'],
  day: ['day', 'วันสำคัญ'],
  daily: ['room', 'สแตนด์อัปประจำวัน'],
  room: ['room', 'จองห้องประชุม'],
  event: ['event', 'นัดวง'],
  card: ['task', 'การ์ดครบกำหนด'],
  check: ['task', 'รายการย่อยของฉันครบกำหนด'],
  plan: ['plan', 'โครงการครบกำหนด'],
  sprint: ['plan', 'สปรินต์'],
  leave: ['leave', 'ลางาน'],
  holiday: ['holiday', 'วันหยุด'],
  trello: ['trello', 'การ์ด Trello'],
  team: ['meet', 'นัดของทีม'],
  job: ['task', 'งานของทีม'],
};
export const layerOf = (e: Pick<CalEntry, 'k'>): Layer => KINDS[e.k][0];
/** What a team publishes stands on a page or channel of theirs; their appointments do not. */
export const kindName = (e: Pick<CalEntry, 'k' | 'list'>): string =>
  e.k === 'team' && e.list ? 'แผนเนื้อหา' : KINDS[e.k][1];
export const iconOf = (e: Pick<CalEntry, 'k'>): string => LAYERS.find((l) => l.id === layerOf(e))!.icon;

/** The names of the views, and what each looks like on a narrow page: a week has no room there. */
export const VIEW_NAMES: Record<CalViewName, string> = { month: 'เดือน', week: 'สัปดาห์', day: 'วัน', list: 'รายการ' };

/** How I look at the calendar, kept on this device. The house says how it looks to whoever picked nothing. */
interface Look {
  view?: CalViewName;
  off: Layer[];
  /** Only what I am in, what I have to do, and the days that are for everybody. */
  mine: boolean;
}
const KEY = 'tw-cal';
function readLook(): Look {
  const was = storeGet<Partial<Look> | null>(KEY, null) ?? {};
  const view = CAL_VIEWS.find((v) => v === was.view);
  return {
    ...(view && { view }),
    off: LAYERS.map((l) => l.id).filter((id) => Array.isArray(was.off) && was.off.includes(id)),
    mine: was.mine === true,
  };
}
export const look = signal<Look>(readLook());
export function setLook(change: Partial<Look>) {
  look.value = { ...look.value, ...change };
  storeSet(KEY, look.value);
}
export const shows = (e: CalEntry, { off, mine }: Look): boolean =>
  !off.includes(layerOf(e)) && (!mine || !!e.mine || asksMe(e) || e.k === 'holiday' || e.k === 'day');

/** Days in the list at once. */
const LIST_DAYS = 42;
/** The days that a view shows. A day comes with its week, so the next one is there already. */
export function rangeOf(view: CalViewName, day: string): [from: string, to: string] {
  if (view === 'list') return [day, calPlus(day, LIST_DAYS - 1)];
  const weeks = view === 'month' ? monthGrid(day) : [weekOf(day)];
  return [weeks[0]![0]!, weeks.at(-1)![6]!];
}
export function step(view: CalViewName, day: string, n: number): string {
  if (view === 'month') return firstOfMonth(day, n);
  return calPlus(day, n * { week: 7, day: 1, list: LIST_DAYS }[view]);
}
/** "4 – 10 ม.ค. 2570", "28 ธ.ค. 2569 – 3 ม.ค. 2570". */
export function daysText(from: string, to: string): string {
  const year = calYear(to);
  if (from === to) return `${calDay(to)} ${year}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} – ${calDay(to)} ${year}`;
  return `${calDay(from)}${calYear(from) === year ? '' : ` ${calYear(from)}`} – ${calDay(to)} ${year}`;
}
export function titleOf(view: CalViewName, day: string): string {
  if (view === 'month') return monthTitle(day);
  if (view === 'day') return `${longDay(day)} ${calYear(day)}`;
  return daysText(...rangeOf(view, day));
}

/** The last day of an entry that takes whole days. What goes on past midnight counts for the day it began. */
export const endOf = (e: Pick<CalEntry, 'day' | 'days' | 't1'>): string =>
  e.t1 === undefined && e.days ? calPlus(e.day, e.days - 1) : e.day;
export const touches = (e: CalEntry, day: string): boolean => e.day <= day && endOf(e) >= day;
/** Tasks are due at a time, they do not take any. */
export const isDue = (e: Pick<CalEntry, 'k'>): boolean => ['card', 'check', 'trello', 'job'].includes(e.k);
/** Something waits for me: an invitation, leave that I may agree to, or my own that was sent back to be changed. */
export const asksMe = (e: CalEntry): boolean => e.my === 'ask' || (!!e.wait && (!e.mine || e.wait === 'back'));
/** What is still open about an entry, and who has the next word. */
export const openOf = (e: CalEntry): string =>
  e.my === 'ask' ? 'รอคุณตอบ' : !e.wait ? '' : !e.mine ? 'รอคุณอนุมัติ' : e.wait === 'back' ? 'รอคุณแก้ไข' : 'รออนุมัติ';
/** Leave of somebody in an appointment, or of anybody when it is for the whole house. What is only asked for does not count. */
export const isAway = (x: CalEntry, who: readonly string[], all?: boolean): boolean =>
  x.k === 'leave' && !x.wait && !!x.uid && (!!all || who.includes(x.uid));
type When = Pick<CalEntry, 'k' | 'day' | 'days' | 't1' | 'mins'>;
/** Whether two entries share any time. What is due takes its whole day here. */
export function meets(a: When, b: When): boolean {
  if (a.t1 === undefined || b.t1 === undefined || isDue(a) || isDue(b)) return a.day <= endOf(b) && b.day <= endOf(a);
  const from = (e: When) => (Date.parse(e.day) - Date.parse(a.day)) / 60_000 + e.t1!;
  return from(a) < from(b) + (b.mins ?? 0) && from(b) < from(a) + (a.mins ?? 0);
}
/** When it is, in full; for a task, until when. */
export const whenOf = (e: CalEntry): string =>
  isDue(e)
    ? `ครบกำหนดวัน${calWhen({ day: e.day })}${e.t1 === undefined ? '' : ` ก่อน ${calClock(e.t1)} น.`}`
    : calWhen(e);
export const keyOf = (e: CalEntry): string => `${e.k} ${e.id} ${e.own ?? e.day}`;

const ANSWER = { ask: 'ยังไม่ได้ตอบ', yes: 'คุณจะมา', maybe: 'คุณอาจจะมา', no: 'คุณไม่มา' };
/** All of an entry in one line, for the name of its button. */
export function labelOf(e: CalEntry): string {
  const when =
    e.t1 !== undefined && !isDue(e)
      ? `${longDay(e.day)} ${calHours(e.t1, e.mins ?? 0)}`
      : e.day === endOf(e)
        ? longDay(e.day)
        : `${longDay(e.day)} ถึง ${longDay(endOf(e))}`;
  const open = e.my ? ANSWER[e.my] : openOf(e);
  return [e.title, when, kindName(e), e.board, e.list, e.done && 'เสร็จแล้ว', open].filter(Boolean).join(', ');
}
