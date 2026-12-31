/*
 * Rules of the task boards that both sides run (ADR 0050): reminders and repeating due dates, what a column is for,
 * the numbers of a sprint, and the light description of the ready-made boards. Its own entry point, so the page loads
 * it with the boards and not before.
 */
import type { TkKit, TkSprint, TkSprintStat, TkStage } from './tasks';

const DAY_MS = 86_400_000;
/** Bangkok is UTC+7 all year. */
const BANGKOK_MS = 7 * 3_600_000;

/** The day in Bangkok at a moment, "YYYY-MM-DD". */
export const dayOf = (ms: number) => new Date(ms + BANGKOK_MS).toISOString().slice(0, 10);
/** `n` days after a day (before it when below 0). */
export const plusDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** "2026-12-31" (+ "HH:MM") in Bangkok time as a timestamp; a card with only a day is due at the end of it. */
export function dueAt(day: string, time = ''): number | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  const ms = Date.parse(`${day}T${time || '23:59'}:00Z`);
  return Number.isFinite(ms) ? ms - BANGKOK_MS : null;
}

/** {@link plusDays} for a day somebody typed, or '' where the years of four digits end. */
export const laterDay = (day: string, n: number): string => {
  const next = plusDays(day, n);
  return dueAt(next) === null ? '' : next;
};

/** Minutes before the due time, by what the card stores (cards keep the words they were saved with). */
const REMINDERS: Record<string, number | null> = {
  ไม่เตือน: null,
  ตอนครบกำหนด: 0,
  'ก่อน 10 นาที': 10,
  'ก่อน 1 ชม.': 60,
  'ก่อน 2 ชม.': 120,
  'ก่อน 1 วัน': 1440,
  'ก่อน 2 วัน': 2880,
  'ก่อน 1 สัปดาห์': 10_080,
};
export const TK_REMINDERS: readonly string[] = Object.keys(REMINDERS);
/** What a card that says nothing gets. */
export const TK_REMIND_DEFAULT = 'ก่อน 1 วัน';
/** How many minutes before the due time to remind, or null for never. */
export function reminderMinutes(rem = ''): number | null {
  const found = Object.hasOwn(REMINDERS, rem) ? REMINDERS[rem] : undefined;
  return found === undefined ? 1440 : found;
}

type Step = 'day' | 'work' | 'week' | 'week2' | 'month' | 'year';
const REPEATS: Record<string, Step | null> = {
  ไม่ทำซ้ำ: null,
  ทุกวัน: 'day',
  ทุกวันทำงาน: 'work',
  ทุกสัปดาห์: 'week',
  'ทุก 2 สัปดาห์': 'week2',
  ทุกเดือน: 'month',
  ทุกปี: 'year',
};
export const TK_REPEATS: readonly string[] = Object.keys(REPEATS);
/**
 * The next due day of a repeating card finished on `today`: at least one step on, and never in the past. `dom` is the
 * day of the month it was given at the start: after a shorter month the 31st is the 31st again. Null when there is no
 * such day left.
 */
export function nextRepeat(day: string, rep: string | undefined, today: string, dom = 0): string | null {
  const step = rep && Object.hasOwn(REPEATS, rep) ? REPEATS[rep] : null;
  if (!step || dueAt(day) === null) return null;
  const months = (n: number) => {
    const d = new Date(`${day}T00:00:00Z`);
    const want = dom || d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    // the 31st becomes the last day of a shorter month
    d.setUTCDate(Math.min(want, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    return d.toISOString().slice(0, 10);
  };
  const weekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  if (step === 'month' || step === 'year') {
    const size = step === 'year' ? 12 : 1;
    for (let n = 1; n < 1200; n++) {
      const next = months(n * size);
      if (next >= today) return next;
    }
    return null;
  }
  const size = { day: 1, work: 1, week: 7, week2: 14 }[step];
  const behind = Math.max(0, daysBetween(day, today));
  let next = laterDay(day, Math.max(1, Math.ceil(behind / size)) * size);
  // a weekend is two days long: counted, so that this ends for every day a member can type
  if (step === 'work') for (let i = 0; i < 2 && next && weekend(next); i++) next = laterDay(next, 1);
  return next || null;
}

/** What a column is for: what its owner said, or a guess from its name (boards made before columns had one). */
export function stageOf(list: { name: string; stage?: TkStage | undefined }): TkStage {
  if (list.stage) return list.stage;
  const n = list.name.toLowerCase();
  const is = (re: RegExp) => re.test(n);
  if (is(/เสร็จ|เรียบร้อย|ปิดงาน|\bdone\b|complete|finished|shipped|released/) && !is(/ไม่เสร็จ|ยังไม่|\bnot\b/)) return 'done';
  if (is(/ตรวจ|รีวิว|ทดสอบ|อนุมัติ|review|\bqa\b|\btest|verify|approv/)) return 'review';
  if (is(/กำลัง|ดำเนินการ|doing|progress|\bwip\b|working/)) return 'doing';
  if (is(/backlog|คลังงาน|ไอเดีย|สักวัน|icebox|\bidea|someday/)) return 'backlog';
  if (is(/รอทำ|ต้องทำ|พร้อมทำ|ถัดไป|sprint|สปรินต์|to[ -]?do|\bnext\b|\bready\b|สัปดาห์นี้|วันนี้/)) return 'todo';
  return '';
}

/** One card as the numbers of a sprint need it: its points and when it was finished. */
export type SprintCard = { pts?: number | undefined; doneAt?: number | null | undefined };
const round = (n: number) => Math.round(n * 10) / 10;

/**
 * How a sprint went (or is going) by its cards: totals, and what was left at the end of each day from `start` to
 * `upto`. A card counts from the first day whenever it was added, so the line only goes down when work is finished.
 */
export function sprintStat(cards: SprintCard[], start: string, upto: string): TkSprintStat {
  const pts = cards.reduce((n, c) => n + (c.pts ?? 0), 0);
  const done = cards.filter((c) => c.doneAt);
  const days: TkSprintStat['days'] = [];
  if (dueAt(start) !== null && dueAt(upto) !== null)
    for (let day = start, n = 0; day <= upto && n < 120; day = plusDays(day, 1), n++) {
      const over = done.filter((c) => dayOf(c.doneAt as number) <= day);
      days.push([day, round(pts - over.reduce((s, c) => s + (c.pts ?? 0), 0)), cards.length - over.length]);
    }
  return {
    cards: cards.length,
    done: done.length,
    pts: round(pts),
    donePts: round(done.reduce((n, c) => n + (c.pts ?? 0), 0)),
    days,
  };
}

/** Points (and cards) finished per sprint, averaged over the last three that are over; null before the first one ends. */
export function velocity(sprints: Pick<TkSprint, 'state' | 'stat' | 'ended'>[]): { pts: number; cards: number } | null {
  const last = sprints
    .filter((s) => s.state === 'done' && s.stat)
    .sort((a, b) => (b.ended ?? 0) - (a.ended ?? 0))
    .slice(0, 3);
  if (!last.length) return null;
  const mean = (f: (s: TkSprintStat) => number) => round(last.reduce((n, s) => n + f(s.stat!), 0) / last.length);
  return { pts: mean((s) => s.donePts), cards: mean((s) => s.done) };
}

/** The ready-made boards as the picker shows them. The Worker makes the columns by these names, in this order. */
export const TK_KIT_INFO: Record<TkKit, { name: string; about: string; color: string; lists: string[] }> = {
  agile: {
    name: 'Agile Sprint',
    about: 'วางแผนเป็นรอบ 2 สัปดาห์ มีคลังงาน แต้มงาน และกราฟงานคงเหลือ',
    color: '#2f6f5e',
    lists: ['Backlog', 'Sprint นี้', 'กำลังทำ', 'รอตรวจ', 'เสร็จแล้ว'],
  },
  kanban: {
    name: 'Kanban',
    about: 'งานไหลไปเรื่อยๆ ไม่แบ่งรอบ จำกัดงานที่ทำพร้อมกัน',
    color: '#3f6fb5',
    lists: ['รอทำ', 'กำลังทำ', 'รอตรวจ', 'เสร็จแล้ว'],
  },
  bugs: {
    name: 'ติดตามบั๊ก',
    about: 'รับแจ้ง คัดความรุนแรง แก้ แล้วทดสอบก่อนปิด',
    color: '#a5483c',
    lists: ['แจ้งเข้ามา', 'ยืนยันแล้ว', 'กำลังแก้', 'รอทดสอบ', 'ปิดแล้ว'],
  },
  retro: {
    name: 'ทบทวนงาน (Retro)',
    about: 'คุยกันหลังจบรอบ โหวตเรื่องสำคัญ แล้วตกลงสิ่งที่จะทำ',
    color: '#4c6a91',
    lists: ['ไปได้ดี', 'ควรปรับ', 'อยากลอง', 'ตกลงจะทำ'],
  },
  roadmap: {
    name: 'แผนงานระยะยาว',
    about: 'วางว่าจะทำอะไรช่วงไหน เห็นภาพบนไทม์ไลน์',
    color: '#7a5aa8',
    lists: ['ไอเดีย', 'ไตรมาสถัดไป', 'ไตรมาสนี้', 'กำลังทำ', 'เสร็จแล้ว'],
  },
  event: {
    name: 'จัดงาน / อีเวนต์',
    about: 'เตรียมงานตั้งแต่สถานที่จนถึงวันจริง',
    color: '#b0762a',
    lists: ['ต้องเตรียม', 'กำลังจัดการ', 'รอยืนยัน', 'พร้อมแล้ว'],
  },
  week: {
    name: 'แผนประจำสัปดาห์',
    about: 'จัดงานของตัวเองหรือทีมเล็กๆ ลงแต่ละวัน',
    color: '#3b7f8c',
    lists: ['สัปดาห์นี้', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสฯ', 'ศุกร์', 'เสร็จแล้ว'],
  },
  blank: { name: 'บอร์ดว่าง', about: 'เริ่มจากศูนย์ เพิ่มคอลัมน์เอง', color: '#5d6470', lists: [] },
};
