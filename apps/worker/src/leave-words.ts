import { LV_DAY_MINS, type LvNoticeKind, type LvNoticeMore, type LvPart, type LvPay } from '@tangwong/protocol';
import type { HouseDraft } from './house-mail';

/*
 * What leave says to people: notices, cards in a chat room and mail (ADR 0056). None of it ever holds the reason, and
 * an approver's own words are only announced: whoever may read them opens the request.
 */

/** A request as these texts need it, with names in place of ids. */
export interface LeaveFacts {
  id: number;
  no: string;
  name: string;
  type: string;
  from: string;
  to: string;
  part: LvPart;
  t1: string;
  t2: string;
  mins: number;
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const year = (d: string) => Number(d.slice(0, 4)) + 543;
/** "29–30 ธ.ค.", or "30 ธ.ค.–2 ม.ค." from one month into another. */
export const range = (a: string, b: string) =>
  a === b ? day(a) : `${a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) : day(a)}–${day(b)}`;
export const length = (mins: number) =>
  mins % (LV_DAY_MINS / 2) === 0 ? `${mins / LV_DAY_MINS} วัน` : `${Math.round((mins / 60) * 10) / 10} ชม.`;
export const leaveWhat = (f: LeaveFacts) => `${f.type} ${range(f.from, f.to)} · ${length(f.mins)}`;

/** With the year, and the part of the day: a mail may be read much later. */
function when(f: LeaveFacts): string {
  const last = `${day(f.to)} ${year(f.to)}`;
  if (f.from === f.to) {
    const part = { full: '', am: ' ครึ่งเช้า', pm: ' ครึ่งบ่าย', hours: ` ${f.t1}–${f.t2} น.` }[f.part];
    return last + part;
  }
  const first = year(f.from) === year(f.to) ? day(f.from) : `${day(f.from)} ${year(f.from)}`;
  return `${first}${f.part === 'pm' ? ' (ครึ่งบ่าย)' : ''} ถึง ${last}${f.part === 'am' ? ' (ครึ่งเช้า)' : ''}`;
}

export const PAY_TEXT: Record<LvPay | '', string> = {
  full: 'ได้ค่าจ้าง',
  part: 'ได้บางส่วน',
  none: 'ไม่ได้ค่าจ้าง',
  '': '-',
};

/** What a notice says. `actor` is whoever did it. */
export function noticeText(kind: LvNoticeKind, more: LvNoticeMore | '', f: LeaveFacts, actor: string): string {
  const what = leaveWhat(f);
  switch (more) {
    case 'edit':
      return `${f.name} แก้ไขคำขอ${what} แล้ว รอคุณอนุมัติ`;
    case 'back':
      return `คำขอ${what} ต้องแก้ไขก่อน แล้วส่งใหม่ได้เลย`;
    case 'undo':
      return `${f.name} ขอยกเลิก${what} ที่อนุมัติไปแล้ว รอคุณตอบ`;
    case 'undone':
      return `ยกเลิก${what} ให้คุณแล้ว`;
    case 'kept':
      return `ไม่อนุมัติให้ยกเลิก${what}`;
    case 'remind':
      return `คำขอ${what} ของ ${f.name} ยังรอคุณตอบ`;
    case 'nudge':
      return `${f.name} ฝากเตือนว่าคำขอ${what} ยังรอคุณตอบ`;
    case 'rise':
      return `คำขอ${what} ของ ${f.name} ยังไม่มีใครตอบ คุณช่วยตอบแทนได้`;
    case 'file':
      return `${f.name} แนบเอกสารของ${what} แล้ว`;
    case 'filed':
      return `${actor} ยื่น${what} แทนคุณ`;
    case 'cover':
      return kind === 'cancelled'
        ? `${f.name} ไม่ได้ลา ${range(f.from, f.to)} แล้ว ไม่ต้องดูแลงานแทน`
        : `${f.name} ลา ${range(f.from, f.to)} และฝากงานไว้กับคุณ`;
  }
  if (kind === 'wait') return `${f.name} ขอ${what} รอคุณอนุมัติ`;
  if (kind === 'auto') return `${f.name} ลา${what}`;
  if (kind === 'ok') return `อนุมัติ${what} แล้ว`;
  if (kind === 'no') return `ไม่อนุมัติ${what}`;
  return `${f.name} ยกเลิกคำขอ${what}`;
}

const TITLES: Record<LvNoticeKind | LvNoticeMore, string> = {
  wait: 'คำขอลารอคุณอนุมัติ',
  edit: 'คำขอลาแก้ไขแล้ว รอคุณอนุมัติ',
  undo: 'คำขอยกเลิกวันลารอคุณตอบ',
  remind: 'คำขอลายังรอคุณตอบ',
  nudge: 'คำขอลายังรอคุณตอบ',
  rise: 'คำขอลาที่ค้างอยู่รอคุณตอบ',
  ok: 'คำขอลาได้รับอนุมัติแล้ว',
  no: 'คำขอลาไม่ได้รับอนุมัติ',
  back: 'คำขอลาต้องแก้ไขก่อน',
  undone: 'ยกเลิกวันลาแล้ว',
  kept: 'ไม่อนุมัติให้ยกเลิกวันลา',
  cancelled: 'มีการยกเลิกคำขอลา',
  auto: 'คนในทีมแจ้งลา',
  file: 'มีเอกสารแนบเพิ่ม',
  cover: 'มีคนฝากงานไว้กับคุณ',
  filed: 'มีคนยื่นลาแทนคุณ',
};
/** These ask the reader for an answer. */
const ASKS = new Set<string>(['wait', 'edit', 'undo', 'remind', 'nudge', 'rise']);

export type LeaveMail = Omit<HouseDraft, 'id' | 'thread' | 'action'> & { button: string };

export interface MailMore {
  /** Who did it, and whether they left a message with it. */
  actor: string;
  note: boolean;
  /** "2 จาก 3", when there is more than one step. */
  step?: string;
  /** The first day back at work. */
  returns?: string;
}

/** One notice as a mail, or null for news that is not worth one. */
export function leaveMail(
  kind: LvNoticeKind,
  more: LvNoticeMore | '',
  f: LeaveFacts,
  extra: MailMore,
): LeaveMail | null {
  if (more === 'file') return null;
  const key = more || kind;
  const text = noticeText(kind, more, f, extra.actor);
  const asks = ASKS.has(key);
  const lines = [text];
  if (extra.note) lines.push(`${extra.actor} เขียนข้อความถึงคุณด้วย เปิดอ่านได้ในบ้าน`);
  // whoever looks after the work hears when, and not what kind of leave it is
  const facts: [string, string][] =
    more === 'cover'
      ? [
          ['ผู้ลา', f.name],
          ['วันที่', when(f)],
        ]
      : [
          ...(f.no ? [['เลขที่', f.no] as [string, string]] : []),
          ['ผู้ลา', f.name],
          ['ประเภท', f.type],
          ['วันที่', when(f)],
          ['จำนวน', length(f.mins)],
        ];
  if (asks && extra.step) facts.push(['ขั้นอนุมัติ', extra.step]);
  if (extra.actor && (key === 'ok' || key === 'no' || key === 'undone' || key === 'kept'))
    facts.push(['ผู้ตอบ', extra.actor]);
  if (extra.returns && (key === 'ok' || key === 'cover'))
    facts.push(['กลับมาทำงาน', `${day(extra.returns)} ${year(extra.returns)}`]);
  return {
    about: 'leave',
    subject: text,
    title: kind === 'cancelled' && more === 'cover' ? 'ไม่ต้องดูแลงานแทนแล้ว' : TITLES[key],
    lines,
    facts,
    button: asks ? 'ดูและตอบคำขอ' : 'เปิดใบลา',
  };
}

/** One mail in the morning for everything that still waits for somebody. */
export function waitingMail(items: readonly LeaveFacts[]): LeaveMail {
  const title = `คำขอลา ${items.length} รายการรอคุณตอบ`;
  const shown = items.slice(0, 10);
  return {
    about: 'leave',
    subject: title,
    title,
    lines: ['คำขอเหล่านี้ยังไม่มีใครตอบ'],
    facts: shown.map((f) => [f.name, leaveWhat(f)] as const),
    ...(items.length > shown.length && { notes: [`และอีก ${items.length - shown.length} รายการ`] }),
    button: 'เปิดรายการที่รอ',
  };
}

/** Somebody is asked to answer in the place of an approver for some days. */
export function standWords(name: string, from: string, to: string): { text: string; mail: LeaveMail } {
  const text = `${name} ให้คุณตอบคำขอลาแทน ${range(from, to)}`;
  return {
    text,
    mail: {
      about: 'leave',
      subject: text,
      title: 'คุณเป็นผู้อนุมัติแทน',
      lines: [text, 'คำขอที่รอตอบในช่วงนั้นจะมาถึงคุณด้วย'],
      facts: [
        ['แทน', name],
        ['ตั้งแต่', `${day(from)} ${year(from)}`],
        ['ถึง', `${day(to)} ${year(to)}`],
      ],
      button: 'เปิดรายการที่รอ',
    },
  };
}

export const waitingText = (n: number) => `มีคำขอลา ${n} รายการรอคุณตอบ`;
