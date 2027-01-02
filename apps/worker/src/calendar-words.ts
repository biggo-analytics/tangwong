import type { CalEntry, CalNoticeKind, CalRule, CalTime } from '@tangwong/protocol';
import { calClock, calDay, calPlus, calRuleText, calWeekday, calWhen } from '@tangwong/protocol/calendar-words';
import type { HouseDraft } from './house-mail';

/*
 * What the calendar says to people: notices, pushes and mail (ADR 0057). Only guests hear of something that the rest of
 * the house does not see. The note of an appointment is never in any of it: it can hold more than a lock screen should.
 */

/** An item as these texts need it, with names in place of ids. */
export interface CalFacts {
  id: number;
  kind: 'meet' | 'day';
  time: CalTime;
  /** The place, or the room of the house. */
  where: string;
  rule?: CalRule;
  /** The day the rule starts on. */
  first: string;
}

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

/** "จ. 4 ม.ค. 09:30 น.", or the days without a time. */
export function shortWhen(t: CalTime): string {
  const day = `${WEEKDAYS[calWeekday(t.day)]} ${calDay(t.day)}`;
  if (t.t1 !== undefined) return `${day} ${calClock(t.t1)} น.`;
  return (t.days ?? 1) > 1 ? `${day}–${calDay(calPlus(t.day, t.days! - 1))}` : day;
}

/** How far away something is that people hear about beforehand. */
function ahead(mins: number, whole: boolean): string {
  if (whole) {
    const days = Math.round(mins / 1440);
    return days === 0 ? 'วันนี้' : days === 1 ? 'พรุ่งนี้' : `อีก ${days} วัน`;
  }
  if (mins < 1) return 'ถึงเวลา';
  if (mins < 60) return `อีก ${mins} นาที`;
  return mins < 1440 ? `อีก ${Math.round(mins / 60)} ชั่วโมง` : `อีก ${Math.round(mins / 1440)} วัน`;
}

/** What a notice says. `actor` is whoever did it; `left` the minutes until it starts, for a reminder. */
export function calText(kind: CalNoticeKind, f: CalFacts, actor: string, left = 0): string {
  const { title } = f.time;
  const when = shortWhen(f.time);
  switch (kind) {
    case 'new':
      return `${actor} ชวนคุณ: ${title} · ${when}`;
    case 'edit':
      return `${actor} เปลี่ยนนัด ${title} เป็น ${when}${f.where ? ` ที่${f.where}` : ''}`;
    case 'gone':
      return `${actor} ยกเลิกนัด ${title} · ${when}`;
    case 'yes':
      return `${actor} จะมา ${title} · ${when}`;
    case 'maybe':
      return `${actor} อาจจะมา ${title} · ${when}`;
    case 'no':
      return `${actor} มาไม่ได้: ${title} · ${when}`;
    case 'soon': {
      const whole = f.time.t1 === undefined;
      const at = whole ? '' : ` · ${calClock(f.time.t1!)} น.`;
      return `${ahead(left, whole)}: ${title}${at}${f.where ? ` · ${f.where}` : ''}`;
    }
  }
}

export type CalMail = Omit<HouseDraft, 'id' | 'thread' | 'action'> & { button: string };

/** One notice as a mail, or null for what the bell alone tells. A reminder by mail would come too late to help. */
export function calMail(kind: CalNoticeKind, f: CalFacts, actor: string): CalMail | null {
  if (kind !== 'new' && kind !== 'edit' && kind !== 'gone') return null;
  const text = calText(kind, f, actor);
  const facts: [string, string][] = [
    ['เรื่อง', f.time.title],
    ['เวลา', calWhen(f.time)],
  ];
  if (f.rule) facts.push(['ซ้ำ', calRuleText(f.rule, f.first)]);
  if (f.where) facts.push(['ที่', f.where]);
  facts.push([kind === 'new' ? 'ผู้ชวน' : 'ผู้แจ้ง', actor]);
  return {
    about: 'calendar',
    subject: text,
    title: { new: 'มีคนชวนคุณ', edit: 'นัดของคุณเปลี่ยน', gone: 'นัดของคุณถูกยกเลิก' }[kind],
    lines: [text],
    facts,
    button: kind === 'gone' ? 'เปิดปฏิทิน' : kind === 'new' ? 'ดูและตอบนัด' : 'เปิดนัด',
  };
}

/** What is due on a day, whoever keeps it. It takes nobody's time. */
const DUE: ReadonlySet<CalEntry['k']> = new Set(['card', 'check', 'trello', 'job']);
export const isDue = (e: CalEntry): boolean => DUE.has(e.k);

/** Most lines in the morning. The rest is a number. */
const LINES = 8;

/**
 * The day of one person in a line for the lock screen, and as a mail. Null when there is nothing. `away`: the names of
 * the others who are on leave. A lock screen only gets how many they are.
 */
export function morning(
  rows: readonly CalEntry[],
  today: string,
  away: readonly string[] = [],
): { text: string; mail: CalMail } | null {
  const timed = rows.filter((e) => e.t1 !== undefined && !isDue(e) && e.day === today);
  const tasks = rows.filter((e) => isDue(e) && !e.done);
  // what began by the clock yesterday is over by now
  const whole = rows.filter((e) => e.t1 === undefined && !isDue(e));
  const count = timed.length + tasks.length + whole.length;
  const names = [...new Set(away)];
  if (!count && !names.length) return null;
  const gone = names.length ? [`ลา ${names.length} คน`] : [];
  const parts = [
    ...whole.map((e) => e.title),
    ...timed.map((e) => `${calClock(e.t1!)} ${e.title}`),
    ...(tasks.length ? [`ครบกำหนด ${tasks.length} งาน`] : []),
  ];
  const shown = parts.slice(0, 4);
  const rest = parts.length - shown.length;
  const facts: [string, string][] = [
    ...whole.map((e): [string, string] => ['ทั้งวัน', e.title]),
    ...timed.map((e): [string, string] => [`${calClock(e.t1!)} น.`, e.place ? `${e.title} · ${e.place}` : e.title]),
    ...tasks.map((e): [string, string] => ['ครบกำหนด', e.board ? `${e.title} · ${e.board}` : e.title]),
  ];
  const title = count ? `วันนี้มี ${count} เรื่อง` : 'วันนี้ไม่มีนัด';
  return {
    text: `วันนี้: ${[...shown, ...(rest ? [`อีก ${rest} เรื่อง`] : []), ...gone].join(' · ')}`,
    mail: {
      about: 'calendar',
      subject: `${title} · ${calWhen({ day: today })}`,
      title,
      lines: [calWhen({ day: today })],
      facts: [...facts.slice(0, LINES), ...(names.length ? [['ลา', names.join(', ')] as const] : [])],
      ...(facts.length > LINES && { notes: [`และอีก ${facts.length - LINES} เรื่อง`] }),
      button: 'เปิดปฏิทิน',
    },
  };
}
